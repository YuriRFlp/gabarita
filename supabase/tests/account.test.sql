-- delete_my_account() and account_deletions (SPEC-007, CA-5 and CA-6; ADR-014 § A.3).
begin;

create extension if not exists pgtap with schema extensions;

select plan(38);

-- CA-6: function and table structure
select has_function('public', 'delete_my_account', array[]::text[], 'delete_my_account() exists');
select function_returns('public', 'delete_my_account', array[]::text[], 'void',
                        'delete_my_account() returns void');
select is_definer('public', 'delete_my_account', array[]::text[], 'delete_my_account() is security definer');
select is((select proconfig from pg_proc where oid = 'public.delete_my_account()'::regprocedure),
          array['search_path=""'], 'delete_my_account() runs with an empty search_path');
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.delete_my_account()'::regprocedure and a.grantee = 0),
          'public has no execute on delete_my_account()');
select ok(not has_function_privilege('anon', 'public.delete_my_account()', 'execute'),
          'anon has no execute on delete_my_account()');
select ok(has_function_privilege('authenticated', 'public.delete_my_account()', 'execute'),
          'authenticated has execute on delete_my_account()');

select has_table('public', 'account_deletions', 'account_deletions exists');
select col_is_pk('public', 'account_deletions', 'deleted_user_id', 'deleted_user_id is the primary key');
select col_type_is('public', 'account_deletions', 'deleted_user_id', 'uuid', 'deleted_user_id is uuid');
select col_type_is('public', 'account_deletions', 'deleted_at', 'timestamp with time zone',
                   'deleted_at is timestamptz');
select col_not_null('public', 'account_deletions', 'deleted_at', 'deleted_at is not null');
select col_default_is('public', 'account_deletions', 'deleted_at', 'now()', 'deleted_at defaults to now()');
select hasnt_fk('public', 'account_deletions',
                'account_deletions has no foreign key: its rows outlive the deleted user');
select ok((select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'account_deletions'),
          'RLS enabled on account_deletions');
select is_empty($$ select 1 from pg_policies where schemaname = 'public' and tablename = 'account_deletions' $$,
                'account_deletions has no policy');
select ok(not has_table_privilege(r, 'public.account_deletions',
                                  'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
          format('%s has no privilege on account_deletions', r))
from unnest(array['anon', 'authenticated']) r;

-- Controlled data: A = ...0a and B = ...0b with rows in every personal and child table.
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@account.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@account.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

insert into subtopics (id, topic_id, name)
values ('00000000-0000-0000-0001-000000000001', 'pdpj_stack', 'Subtópico de teste da conta');
insert into questions (id, exam_board_id, format, statement, answer_key, source)
values ('00000000-0000-0000-0003-000000000001', 'cebraspe', 'true_false', 'Questão da conta', 'C', 'user');
insert into essay_prompts (id, type, title, statement, source)
values ('00000000-0000-0000-0004-000000000001', 'technical_question', 'Tema', 'Enunciado', 'user');

insert into courts (id, acronym, name, sphere, branch, seat_state, seat_city, states, verified_at)
values ('test_court', 'TST-ACC', 'Tribunal fictício', 'state', 'state', 'MG', 'Cidade fictícia', '{MG}', '2026-12-28');
insert into positions (id, level, specialty, family)
values ('test_analyst', 'analyst', 'Especialidade fictícia', 'general_it');
insert into exams (id, status) values ('test_exam', 'expected');
insert into exam_courts (exam_id, court_id) values ('test_exam', 'test_court');
insert into exam_positions (id, exam_id, position_id, notice_title)
values ('test_exam__test_analyst', 'test_exam', 'test_analyst', 'Cargo fictício');
insert into position_incidences (exam_position_id, topic_id, value, basis)
values ('test_exam__test_analyst', 'redes', 1, 'own_notice');

do $$
declare u uuid; s text;
begin
  foreach s in array array['a', 'b'] loop
    u := ('00000000-0000-0000-0000-00000000000' || s)::uuid;
    insert into materials (user_id, subtopic_id, type, title, content_md, source)
      values (u, '00000000-0000-0000-0001-000000000001', 'note', 'Nota', '# nota', 'user');
    insert into settings (user_id) values (u);
    insert into study_sessions (id, user_id, type)
      values (('00000000-0000-0000-0007-00000000000' || s)::uuid, u, 'cycle');
    insert into schedule_items (user_id, date, type, minutes, session_id)
      values (u, current_date, 'cycle', 50, ('00000000-0000-0000-0007-00000000000' || s)::uuid);
    insert into mock_exams (id, user_id, exam_id, time_limit_min)
      values (('00000000-0000-0000-0005-00000000000' || s)::uuid, u, 'trt3', 240);
    insert into mock_exam_questions (mock_exam_id, question_id, sort_order, subject)
      values (('00000000-0000-0000-0005-00000000000' || s)::uuid, '00000000-0000-0000-0003-000000000001',
              1, 'specific');
    insert into answers (user_id, question_id, answer, correct, confidence, mock_exam_id)
      values (u, '00000000-0000-0000-0003-000000000001', 'C', true, 'certain',
              ('00000000-0000-0000-0005-00000000000' || s)::uuid);
    insert into cards (id, user_id, type, front, back, source)
      values (('00000000-0000-0000-0006-00000000000' || s)::uuid, u, 'concept', 'f', 'v', 'user');
    insert into review_logs (card_id, rating, state, due, stability, difficulty,
                             elapsed_days, last_elapsed_days, scheduled_days)
      values (('00000000-0000-0000-0006-00000000000' || s)::uuid, 3, 2, now(), 1, 5, 0, 0, 1);
    insert into essays (user_id, prompt_id, rubric_id, text, lines)
      values (u, '00000000-0000-0000-0004-000000000001', 'fumarc_redacao', 'texto', 10);
    insert into ai_requests (user_id, type, mode, prompt) values (u, 'summary', 'manual', 'prompt');
    insert into exam_weights (user_id, exam_id, weight) values (u, 'trt2', 1);
    insert into external_results (user_id, topic_id, question_count, correct_count, answered_on)
      values (u, 'redes', 10, 7, current_date);
    insert into user_targets (user_id, exam_position_id, weight) values (u, 'test_exam__test_analyst', 5);
  end loop;
end $$;

-- Rows of each user, reaching child tables through their parents.
create temp view user_rows as
  select 'materials' as t, user_id from materials
  union all select 'settings', user_id from settings
  union all select 'study_sessions', user_id from study_sessions
  union all select 'schedule_items', user_id from schedule_items
  union all select 'mock_exams', user_id from mock_exams
  union all select 'answers', user_id from answers
  union all select 'cards', user_id from cards
  union all select 'essays', user_id from essays
  union all select 'ai_requests', user_id from ai_requests
  union all select 'exam_weights', user_id from exam_weights
  union all select 'external_results', user_id from external_results
  union all select 'user_targets', user_id from user_targets
  union all select 'review_logs', c.user_id from review_logs r join cards c on c.id = r.card_id
  union all select 'mock_exam_questions', m.user_id
            from mock_exam_questions q join mock_exams m on m.id = q.mock_exam_id;

-- Child tables have no user_id: a new one must be added to user_rows and to the array below.
select set_eq(
  $$ select distinct t from user_rows where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  $$ select c.relname::text from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and a.attname = 'user_id' and not a.attisdropped
     union select unnest(array['review_logs', 'mock_exam_questions']) $$,
  'A has rows in every table with a user_id column and in the child tables'
);

-- Snapshots of B and of the reference data, compared after A leaves.
create temp table b_before as
  select * from user_rows where user_id = '00000000-0000-0000-0000-00000000000b';
create temp table review_logs_b_before as
  select * from review_logs where card_id = '00000000-0000-0000-0006-00000000000b';
create temp table reference_before as
  select 'exam_boards' as t, count(*) as n from exam_boards
  union all select 'rubrics', count(*) from rubrics
  union all select 'exams', count(*) from exams
  union all select 'topics', count(*) from topics
  union all select 'subtopics', count(*) from subtopics
  union all select 'incidences', count(*) from incidences
  union all select 'papers', count(*) from papers
  union all select 'questions', count(*) from questions
  union all select 'question_topics', count(*) from question_topics
  union all select 'essay_prompts', count(*) from essay_prompts
  union all select 'courts', count(*) from courts
  union all select 'positions', count(*) from positions
  union all select 'exam_courts', count(*) from exam_courts
  union all select 'exam_positions', count(*) from exam_positions
  union all select 'position_incidences', count(*) from position_incidences;

-- CA-6: anon cannot call it; authenticated without a user id is refused.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select public.delete_my_account() $$, '42501', null,
                 'anon cannot execute delete_my_account()');
select throws_ok($$ select 1 from account_deletions $$, '42501', null, 'anon cannot read account_deletions');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$ select public.delete_my_account() $$, '42501', 'not authenticated',
                 'delete_my_account() refuses a call without auth.uid()');
select throws_ok($$ select 1 from account_deletions $$, '42501', null,
                 'authenticated cannot read account_deletions');
select throws_ok($$ insert into account_deletions (deleted_user_id)
                    values ('00000000-0000-0000-0000-00000000000b') $$, '42501', null,
                 'authenticated cannot write account_deletions');
reset role;

select is((select count(*) from auth.users
           where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')),
          2::bigint, 'the refused calls deleted nobody');
select is_empty($$ select 1 from account_deletions $$, 'the refused calls recorded no deletion');

-- CA-5: A deletes own account.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$ select public.delete_my_account() $$, 'A deletes own account');
reset role;

select is_empty($$ select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a' $$,
                'A is gone from auth.users');
select is_empty($$ select t from user_rows where user_id = '00000000-0000-0000-0000-00000000000a' $$,
                'no personal or child row of A is left');
select is_empty($$ select 1 from review_logs where card_id = '00000000-0000-0000-0006-00000000000a' $$,
                'no review log of A cards is left');
select is_empty($$ select 1 from mock_exam_questions
                   where mock_exam_id = '00000000-0000-0000-0005-00000000000a' $$,
                'no question of A mock exams is left');
select isnt_empty($$ select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000b' $$,
                  'B is still in auth.users');
select bag_eq($$ select * from user_rows where user_id = '00000000-0000-0000-0000-00000000000b' $$,
              $$ select * from b_before $$, 'B rows are unchanged in every personal and child table');
select set_eq($$ select * from review_logs where card_id = '00000000-0000-0000-0006-00000000000b' $$,
              $$ select * from review_logs_b_before $$, 'B review logs are unchanged');
select set_eq($$ select 'exam_boards' as t, count(*) as n from exam_boards
                 union all select 'rubrics', count(*) from rubrics
                 union all select 'exams', count(*) from exams
                 union all select 'topics', count(*) from topics
                 union all select 'subtopics', count(*) from subtopics
                 union all select 'incidences', count(*) from incidences
                 union all select 'papers', count(*) from papers
                 union all select 'questions', count(*) from questions
                 union all select 'question_topics', count(*) from question_topics
                 union all select 'essay_prompts', count(*) from essay_prompts
                 union all select 'courts', count(*) from courts
                 union all select 'positions', count(*) from positions
                 union all select 'exam_courts', count(*) from exam_courts
                 union all select 'exam_positions', count(*) from exam_positions
                 union all select 'position_incidences', count(*) from position_incidences $$,
              $$ select * from reference_before $$, 'reference tables keep every row');
select results_eq($$ select deleted_user_id, deleted_at from account_deletions $$,
                  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, now()) $$,
                  'account_deletions records the uuid of A and the time');

-- A second call with the same session (the token outlives the user) changes nothing.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$ select public.delete_my_account() $$, 'a repeated call with a stale session does not fail');
reset role;
select is((select count(*) from account_deletions), 1::bigint, 'the repeated call records nothing new');

select * from finish();
rollback;
