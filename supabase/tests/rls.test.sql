-- RLS, grants and user foreign keys on every public table, and security_invoker on the views
-- (SPEC-001, CA-6; SPEC-005, CA-14; SPEC-007, CA-1 to CA-4; SPEC-023, CA-28; SPEC-008, CA-10 and CA-13;
-- ADR-014).
begin;

create extension if not exists pgtap with schema extensions;

select plan(593);

-- Classification lists, the same as scripts/public-tables.ts (SPEC-007, CA-3 and CA-7).
-- A new table in public that is not in exactly one list makes the catalog tests fail.
create temp table personal_tables (name text primary key);
insert into personal_tables values
  ('materials'), ('settings'), ('study_sessions'), ('schedule_items'), ('mock_exams'),
  ('answers'), ('cards'), ('essays'), ('ai_requests'), ('exam_weights'), ('external_results'),
  ('user_targets');

create temp table child_tables (name text primary key);
insert into child_tables values ('review_logs'), ('mock_exam_questions');

create temp table reference_tables (name text primary key);
insert into reference_tables values
  ('exam_boards'), ('rubrics'), ('exams'), ('topics'), ('subtopics'), ('incidences'),
  ('papers'), ('questions'), ('question_topics'), ('essay_prompts'),
  ('courts'), ('positions'), ('exam_courts'), ('exam_positions'), ('position_incidences');

create temp table internal_tables (name text primary key);
insert into internal_tables values ('account_deletions');

create temp view all_tables as
  select name from personal_tables
  union all select name from child_tables
  union all select name from reference_tables
  union all select name from internal_tables;

-- Tables reachable by the app: internal tables have no grant, so the data tests skip them.
create temp view app_tables as
  select name from all_tables where name not in (select name from internal_tables);

grant select on personal_tables, child_tables, reference_tables, internal_tables, all_tables, app_tables
  to anon, authenticated;

-- CA-3: catalog
select set_eq(
  $$ select tablename::text from pg_tables where schemaname = 'public' $$,
  $$ select name from all_tables $$,
  'the tables in public are exactly the ones classified by this test'
);

select is_empty(
  $$ select name from all_tables group by name having count(*) > 1 $$,
  'no table is in more than one list'
);

select is(
  (select rowsecurity from pg_tables where schemaname = 'public' and tablename = t.name),
  true,
  format('RLS enabled on %s', t.name)
)
from all_tables t order by t.name;

select set_eq(
  $$ select c.relname::text from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and a.attname = 'user_id' and not a.attisdropped $$,
  $$ select name from personal_tables $$,
  'the tables with a user_id column are exactly the personal tables'
);

select set_eq(
  $$ select tablename::text || '.' || policyname::text from pg_policies where schemaname = 'public' $$,
  $$ select name || '.owner_' || name from personal_tables
     union all select name || '.owner_' || name from child_tables
     union all select name || '.read_' || name from reference_tables $$,
  'each table has exactly the expected owner_* or read_* policy, and internal tables have none'
);

select is_empty(
  $$ select p.tablename, p.policyname from pg_policies p
     where p.schemaname = 'public' and p.tablename in (select name from child_tables)
       and (coalesce(p.qual, '') not like '%auth.uid()%'
            or (p.cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(p.with_check, '') not like '%auth.uid()%')) $$,
  'child table policies tie the row to auth.uid() through the parent, in using and with check'
);

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and not coalesce(c.reloptions @> array['security_invoker=true'], false) $$,
  'every view in public is security_invoker'
);

select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%') $$,
  'every security definer function in public has a fixed search_path'
);

select is_empty(
  $$ select policyname from pg_policies
     where schemaname = 'public' and roles <> array['authenticated']::name[] $$,
  'no policy applies to anon, public or any role other than authenticated'
);

select is_empty(
  $$ select tablename, policyname from pg_policies
     where schemaname = 'public' and permissive <> 'PERMISSIVE' $$,
  'no restrictive policy (the owner and read rules are the whole rule)'
);

-- Every policy on a personal table requires user_id = auth.uid() in using and with check, as its command needs.
select ok(
  exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.name)
  and not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = t.name
      and not (
        p.roles = array['authenticated']::name[] and (
          (p.cmd in ('SELECT', 'DELETE') and p.qual = '(user_id = auth.uid())') or
          (p.cmd = 'INSERT' and p.with_check = '(user_id = auth.uid())') or
          (p.cmd in ('UPDATE', 'ALL') and p.qual = '(user_id = auth.uid())'
                                      and p.with_check = '(user_id = auth.uid())'))
      )
  ),
  format('%s has only owner policies requiring user_id = auth.uid()', t.name))
from personal_tables t order by t.name;

-- CA-1: user_id references auth.users(id) on delete cascade, validated.
select ok(
  exists (
    select 1 from pg_constraint c
    where c.conrelid = format('public.%I', t.name)::regclass
      and c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and c.conkey = array[(select attnum from pg_attribute
                            where attrelid = format('public.%I', t.name)::regclass and attname = 'user_id')]
      and c.confkey = array[(select attnum from pg_attribute
                             where attrelid = 'auth.users'::regclass and attname = 'id')]
      and c.confdeltype = 'c'
      and c.convalidated
  ),
  format('%s.user_id references auth.users(id) on delete cascade, validated', t.name))
from personal_tables t order by t.name;

-- Cascade deletes and the RLS filter use an index that starts with user_id.
select ok(
  exists (
    select 1 from pg_index i
    where i.indrelid = format('public.%I', t.name)::regclass
      and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = format('public.%I', t.name)::regclass and attname = 'user_id')
  ),
  format('%s has an index starting with user_id', t.name))
from personal_tables t order by t.name;

-- Reference: the only policy is select for authenticated with using (true).
select ok(
  (select count(*) = 1
          and bool_and(p.cmd = 'SELECT' and p.roles = array['authenticated']::name[]
                       and p.qual = 'true' and p.with_check is null)
   from pg_policies p where p.schemaname = 'public' and p.tablename = t.name),
  format('%s has a single select-only policy for authenticated', t.name))
from reference_tables t order by t.name;

select ok(
  not has_table_privilege(r.role, format('public.%I', t.name), priv),
  format('%s has no %s privilege on %s', r.role, priv, t.name))
from reference_tables t
cross join (values ('anon'), ('authenticated')) r(role)
cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) priv
order by t.name, r.role, priv;

select ok(
  not has_table_privilege(r.role, format('public.%I', t.name),
                          'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  format('%s has no privilege at all on %s', r.role, t.name))
from internal_tables t
cross join (values ('anon'), ('authenticated')) r(role)
order by t.name, r.role;

-- truncate ignores RLS, so no table in public may grant it to anon or authenticated.
select is_empty(
  $$ select c.relname, r.role from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     cross join (values ('anon'), ('authenticated')) r(role)
     where n.nspname = 'public' and c.relkind in ('r', 'p')
       and has_table_privilege(r.role, c.oid, 'TRUNCATE') $$,
  'no table in public grants truncate to anon or authenticated'
);

-- Controlled data (as table owner, bypassing RLS). A = ...0a, B = ...0b.
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@rls.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@rls.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

insert into subtopics (id, topic_id, name)
values ('00000000-0000-0000-0001-000000000001', 'pdpj_stack', 'Subtópico de teste RLS');

insert into papers (id, exam_board_id, agency, year, position)
values ('00000000-0000-0000-0002-000000000001', 'cebraspe', 'TRT-RLS', 2026, 'Analista');

insert into questions (id, paper_id, exam_board_id, format, statement, answer_key, source) values
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0002-000000000001',
   'cebraspe', 'true_false', 'Questão 1 de teste', 'C', 'user'),
  ('00000000-0000-0000-0003-000000000002', null,
   'cebraspe', 'true_false', 'Questão 2 de teste', 'E', 'user');

insert into question_topics (question_id, topic_id)
values ('00000000-0000-0000-0003-000000000001', 'pdpj_stack');

insert into essay_prompts (id, type, title, statement, source)
values ('00000000-0000-0000-0004-000000000001', 'technical_question', 'Tema teste', 'Enunciado', 'user');

-- Catalog fixture (SPEC-008), so these tests do not depend on the seed.
insert into courts (id, acronym, name, sphere, branch, seat_state, seat_city, states, verified_at)
values ('test_court', 'TST-RLS', 'Tribunal fictício', 'state', 'state', 'MG', 'Cidade fictícia', '{MG}', '2026-12-28');
insert into positions (id, level, specialty, family)
values ('test_analyst', 'analyst', 'Especialidade fictícia', 'general_it');
insert into exams (id, status) values ('test_exam', 'expected');
insert into exam_courts (exam_id, court_id) values ('test_exam', 'test_court');
insert into exam_positions (id, exam_id, position_id, notice_title)
values ('test_exam__test_analyst', 'test_exam', 'test_analyst', 'Cargo fictício');
insert into position_incidences (exam_position_id, topic_id, value, basis)
values ('test_exam__test_analyst', 'redes', 1, 'own_notice');

-- Valid personal-row inserts, parameterized by user_id.
create temp table inserts (table_name text primary key, command text not null);
insert into inserts values
  ('materials', $$insert into materials (user_id, subtopic_id, type, title, content_md, source)
     values (%L, '00000000-0000-0000-0001-000000000001', 'note', 'Nota', '# nota', 'user')$$),
  ('settings', $$insert into settings (user_id) values (%L)
     on conflict (user_id) do update set ai_mode = excluded.ai_mode$$),
  ('study_sessions', $$insert into study_sessions (user_id, type) values (%L, 'cycle')$$),
  ('schedule_items', $$insert into schedule_items (user_id, date, type, minutes)
     values (%L, current_date, 'cycle', 50)$$),
  ('mock_exams', $$insert into mock_exams (user_id, exam_id, time_limit_min) values (%L, 'trt3', 240)$$),
  ('answers', $$insert into answers (user_id, question_id, answer, correct, confidence)
     values (%L, '00000000-0000-0000-0003-000000000001', 'C', true, 'certain')$$),
  ('cards', $$insert into cards (user_id, type, front, back, source)
     values (%L, 'concept', 'frente', 'verso', 'user')$$),
  ('essays', $$insert into essays (user_id, prompt_id, rubric_id, text, lines)
     values (%L, '00000000-0000-0000-0004-000000000001', 'fumarc_redacao', 'texto', 10)$$),
  ('ai_requests', $$insert into ai_requests (user_id, type, mode, prompt)
     values (%L, 'summary', 'manual', 'prompt')$$),
  ('exam_weights', $$insert into exam_weights (user_id, exam_id, weight) values (%L, 'trt2', 0.05)
     on conflict (user_id, exam_id) do update set weight = excluded.weight$$),
  ('external_results', $$insert into external_results (user_id, topic_id, question_count, correct_count, answered_on)
     values (%L, 'redes', 10, 7, current_date - 100)$$),
  ('user_targets', $$insert into user_targets (user_id, exam_position_id, weight)
     values (%L, 'test_exam__test_analyst', 5)
     on conflict (user_id, exam_position_id) do update set weight = excluded.weight$$);
grant select on inserts to anon, authenticated;

select set_eq($$ select table_name from inserts $$, $$ select name from personal_tables $$,
              'every personal table has a fixture insert');

do $$
declare r record;
begin
  for r in select * from inserts loop
    execute format(r.command, '00000000-0000-0000-0000-00000000000a');
    execute format(r.command, '00000000-0000-0000-0000-00000000000b');
  end loop;
end $$;

-- Parents with fixed ids for the child tables.
insert into mock_exams (id, user_id, exam_id, time_limit_min) values
  ('00000000-0000-0000-0005-00000000000a', '00000000-0000-0000-0000-00000000000a', 'trt3', 240),
  ('00000000-0000-0000-0005-00000000000b', '00000000-0000-0000-0000-00000000000b', 'trt3', 240);

insert into cards (id, user_id, type, front, back, source) values
  ('00000000-0000-0000-0006-00000000000a', '00000000-0000-0000-0000-00000000000a',
   'concept', 'f', 'v', 'user'),
  ('00000000-0000-0000-0006-00000000000b', '00000000-0000-0000-0000-00000000000b',
   'concept', 'f', 'v', 'user');

insert into mock_exam_questions (mock_exam_id, question_id, sort_order, subject) values
  ('00000000-0000-0000-0005-00000000000a', '00000000-0000-0000-0003-000000000001', 1, 'specific'),
  ('00000000-0000-0000-0005-00000000000b', '00000000-0000-0000-0003-000000000001', 1, 'specific');

insert into review_logs (card_id, rating, state, due, stability, difficulty,
                         elapsed_days, last_elapsed_days, scheduled_days) values
  ('00000000-0000-0000-0006-00000000000a', 3, 2, now() + interval '1 day', 1, 5, 0, 0, 1),
  ('00000000-0000-0000-0006-00000000000b', 3, 2, now() + interval '1 day', 1, 5, 0, 0, 1);

-- CA-1: a personal row of a user that does not exist is rejected by the foreign key.
select throws_ok(format(i.command, '00000000-0000-0000-0000-0000000000ff'), '23503', null,
                 format('%s rejects a user_id missing from auth.users', i.table_name))
from inserts i order by i.table_name;

-- Without rows, "anon sees 0 rows" would prove nothing.
select isnt_empty(format('select 1 from %I', t.name), format('%s has data for the test', t.name))
from app_tables t order by t.name;

-- Reference snapshot, to prove later that no write from anon or authenticated changed anything.
create temp table reference_snapshot (name text primary key, digest text);
do $$
declare t text; d text;
begin
  for t in select name from reference_tables loop
    execute format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) from %I x', '|', '', t)
      into d;
    insert into reference_snapshot values (t, d);
  end loop;
end $$;

-- anon: reads and writes nothing
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is_empty(format('select 1 from %I', t.name), format('anon cannot read %s', t.name))
from app_tables t order by t.name;

select throws_ok(format('insert into %I default values', t.name), '42501', null,
                 format('anon cannot insert into %s', t.name))
from app_tables t order by t.name;

-- Personal and child tables: the grant exists, RLS hides every row.
select is_empty(format('update %I set %I = %I returning 1', t.name, c.column_name, c.column_name),
                format('anon cannot update %s', t.name))
from (select name from personal_tables union all select name from child_tables) t
cross join lateral (
  select a.attname::text as column_name from pg_attribute a
  where a.attrelid = format('public.%I', t.name)::regclass and a.attnum = 1
) c
order by t.name;

select is_empty(format('delete from %I returning 1', t.name), format('anon cannot delete from %s', t.name))
from (select name from personal_tables union all select name from child_tables) t order by t.name;

-- Reference tables: the grant itself is gone.
select throws_ok(format('update %I set %I = %I', t.name, c.column_name, c.column_name), '42501', null,
                 format('anon cannot update %s', t.name))
from reference_tables t
cross join lateral (
  select a.attname::text as column_name from pg_attribute a
  where a.attrelid = format('public.%I', t.name)::regclass and a.attnum = 1
) c
order by t.name;

select throws_ok(format('delete from %I', t.name), '42501', null, format('anon cannot delete from %s', t.name))
from reference_tables t order by t.name;

select throws_ok(format('truncate %I cascade', t.name), '42501', null, format('anon cannot truncate %s', t.name))
from reference_tables t order by t.name;

reset role;

-- CA-4: user A on personal tables
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select isnt_empty(
  format('select 1 from %I where user_id = %L', t.name, '00000000-0000-0000-0000-00000000000a'),
  format('A reads own rows in %s', t.name))
from personal_tables t order by t.name;

select is_empty(
  format('select 1 from %I where user_id <> %L', t.name, '00000000-0000-0000-0000-00000000000a'),
  format('A cannot read B rows in %s', t.name))
from personal_tables t order by t.name;

select is_empty(
  format('update %I set user_id = user_id where user_id = %L returning 1',
         t.name, '00000000-0000-0000-0000-00000000000b'),
  format('A cannot update B rows in %s', t.name))
from personal_tables t order by t.name;

select is_empty(
  format('delete from %I where user_id = %L returning 1',
         t.name, '00000000-0000-0000-0000-00000000000b'),
  format('A cannot delete B rows in %s', t.name))
from personal_tables t order by t.name;

select throws_ok(format(i.command, '00000000-0000-0000-0000-00000000000b'), '42501', null,
                 format('A cannot insert into %s with B user_id', i.table_name))
from inserts i order by i.table_name;

-- Control: the same insert with A's own user_id succeeds, so the failure above comes from RLS.
select lives_ok(format(i.command, '00000000-0000-0000-0000-00000000000a'),
                format('A inserts into %s with own user_id', i.table_name))
from inserts i order by i.table_name;

select isnt_empty(
  format('update %I set user_id = user_id where user_id = %L returning 1',
         t.name, '00000000-0000-0000-0000-00000000000a'),
  format('A updates own rows in %s', t.name))
from personal_tables t order by t.name;

select throws_ok(
  format('update %I set user_id = %L where user_id = %L', t.name,
         '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a'),
  '42501', null,
  format('A cannot transfer own rows in %s to B', t.name))
from personal_tables t order by t.name;

-- CA-4: user A on child tables (access derives from the parent)
select isnt_empty($$ select 1 from review_logs where card_id = '00000000-0000-0000-0006-00000000000a' $$,
                  'A reads review logs of own cards');
select is_empty($$ select 1 from review_logs where card_id <> all (
                     select id from cards where user_id = '00000000-0000-0000-0000-00000000000a') $$,
                'A cannot read review logs of B cards');
select is_empty($$ update review_logs set rating = 1
                   where card_id = '00000000-0000-0000-0006-00000000000b' returning 1 $$,
                'A cannot update review logs of B cards');
select is_empty($$ delete from review_logs
                   where card_id = '00000000-0000-0000-0006-00000000000b' returning 1 $$,
                'A cannot delete review logs of B cards');
select throws_ok($$ insert into review_logs (card_id, rating, state, due, stability, difficulty,
                                            elapsed_days, last_elapsed_days, scheduled_days)
                    values ('00000000-0000-0000-0006-00000000000b', 3, 2, now(), 1, 5, 0, 0, 1) $$,
                 '42501', null, 'A cannot insert a review log on a B card');
select lives_ok($$ insert into review_logs (card_id, rating, state, due, stability, difficulty,
                                           elapsed_days, last_elapsed_days, scheduled_days)
                   values ('00000000-0000-0000-0006-00000000000a', 3, 2, now(), 1, 5, 0, 0, 1) $$,
                'A inserts a review log on own card');
select throws_ok($$ update review_logs set card_id = '00000000-0000-0000-0006-00000000000b'
                    where card_id = '00000000-0000-0000-0006-00000000000a' $$,
                 '42501', null, 'A cannot move own review logs to a B card');

select isnt_empty($$ select 1 from mock_exam_questions
                     where mock_exam_id = '00000000-0000-0000-0005-00000000000a' $$,
                  'A reads questions of own mock exams');
select is_empty($$ select 1 from mock_exam_questions where mock_exam_id <> all (
                     select id from mock_exams where user_id = '00000000-0000-0000-0000-00000000000a') $$,
                'A cannot read questions of B mock exams');
select is_empty($$ update mock_exam_questions set sort_order = 2
                   where mock_exam_id = '00000000-0000-0000-0005-00000000000b' returning 1 $$,
                'A cannot update questions of B mock exams');
select is_empty($$ delete from mock_exam_questions
                   where mock_exam_id = '00000000-0000-0000-0005-00000000000b' returning 1 $$,
                'A cannot delete questions of B mock exams');
select throws_ok($$ insert into mock_exam_questions (mock_exam_id, question_id, sort_order, subject)
                    values ('00000000-0000-0000-0005-00000000000b',
                            '00000000-0000-0000-0003-000000000002', 2, 'specific') $$,
                 '42501', null, 'A cannot insert a question into a B mock exam');
select lives_ok($$ insert into mock_exam_questions (mock_exam_id, question_id, sort_order, subject)
                   values ('00000000-0000-0000-0005-00000000000a',
                           '00000000-0000-0000-0003-000000000002', 2, 'specific') $$,
                'A inserts a question into own mock exam');
select throws_ok($$ update mock_exam_questions set mock_exam_id = '00000000-0000-0000-0005-00000000000b'
                    where mock_exam_id = '00000000-0000-0000-0005-00000000000a' $$,
                 '42501', null, 'A cannot move own mock exam questions to a B mock exam');

-- CA-2: authenticated reads reference tables and cannot write them
select isnt_empty(format('select 1 from %I', t.name), format('authenticated reads %s', t.name))
from reference_tables t order by t.name;

select throws_ok(format('insert into %I default values', t.name), '42501', null,
                 format('authenticated cannot insert into %s', t.name))
from reference_tables t order by t.name;

select throws_ok(format('update %I set %I = %I', t.name, c.column_name, c.column_name), '42501', null,
                 format('authenticated cannot update %s', t.name))
from reference_tables t
cross join lateral (
  select a.attname::text as column_name from pg_attribute a
  where a.attrelid = format('public.%I', t.name)::regclass and a.attnum = 1
) c
order by t.name;

select throws_ok(format('delete from %I', t.name), '42501', null,
                 format('authenticated cannot delete from %s', t.name))
from reference_tables t order by t.name;

select throws_ok(format('truncate %I cascade', t.name), '42501', null,
                 format('authenticated cannot truncate %s', t.name))
from reference_tables t order by t.name;

-- Internal tables are invisible to authenticated users.
select throws_ok(format('select 1 from %I', t.name), '42501', null,
                 format('authenticated cannot read %s', t.name))
from internal_tables t order by t.name;

reset role;

-- CA-2, checked as owner: reference tables are exactly as before the attempts.
do $$
declare t text; d text;
begin
  for t in select name from reference_tables loop
    execute format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) from %I x', '|', '', t)
      into d;
    update reference_snapshot set digest = case when digest = d then 'unchanged' else 'changed' end
    where name = t;
  end loop;
end $$;

select is((select digest from reference_snapshot where name = t.name), 'unchanged',
          format('%s is unchanged after the write attempts', t.name))
from reference_tables t order by t.name;

-- Views
select ok(
  (select 'security_invoker=true' = any(reloptions) from pg_class
   where oid = format('public.%I', v)::regclass),
  format('%s has security_invoker = true', v))
from unnest(array['v_question_card_candidates', 'v_question_coverage', 'v_topic_performance', 'v_topic_priority']) v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $$ select user_id, topic_id, answered from v_topic_performance $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, 'pdpj_stack'::text, 2::bigint) $$,
  'v_topic_performance shows A only the answers of A'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq(
  $$ select user_id, topic_id, answered from v_topic_performance $$,
  $$ values ('00000000-0000-0000-0000-00000000000b'::uuid, 'pdpj_stack'::text, 1::bigint) $$,
  'v_topic_performance shows B only the answers of B'
);

reset role;

select * from finish();
rollback;
