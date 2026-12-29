-- Catalog expansion: structure and checks of courts, positions, exam_courts, exam_positions, position_incidences and
-- user_targets, new columns of exams and subtopics.key (SPEC-008, CA-10 to CA-13 and the structure part of CA-28).
-- Also the seed: batch 0 next to the legacy rows (CA-8), declared bases (CA-9) and filled keys (CA-28).
begin;

create extension if not exists pgtap with schema extensions;

select plan(118);

-- CA-10: columns. Catalog names use the "C" collation, which results_eq cannot compare with literals.
create temp view catalog_columns as
  select c.relname::text as table_name, a.attname::text collate "default" as column_name,
         format_type(a.atttypid, a.atttypmod) collate "default" as type, a.attnotnull as not_null,
         pg_get_expr(d.adbin, d.adrelid) collate "default" as default_value
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped;

select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'courts' order by column_name collate "C" $$,
  $$ values ('acronym', 'text', true, null), ('branch', 'justice_branch', true, null), ('id', 'text', true, null),
            ('judicial_region', 'smallint', false, null), ('macro_region', 'macro_region', false, null),
            ('name', 'text', true, null), ('national', 'boolean', true, 'false'),
            ('seat_city', 'text', true, null), ('seat_state', 'character(2)', true, null),
            ('source_url', 'text', false, null), ('sphere', 'court_sphere', true, null),
            ('states', 'character(2)[]', true, '''{}''::bpchar[]'), ('verified_at', 'date', true, null) $$,
  'courts has the columns of the spec');
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'positions' order by column_name collate "C" $$,
  $$ values ('family', 'specialty_family', true, null::text), ('id', 'text', true, null),
            ('level', 'position_level', true, null), ('specialty', 'text', true, null) $$,
  'positions has the columns of the spec');
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'exam_courts' order by column_name collate "C" $$,
  $$ values ('court_id', 'text', true, null::text), ('exam_id', 'text', true, null) $$,
  'exam_courts has the columns of the spec');
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'exam_positions' order by column_name collate "C" $$,
  $$ values ('duration_min', 'integer', false, null::text), ('essay', 'jsonb', false, null),
            ('exam_date', 'date', false, null), ('exam_id', 'text', true, null),
            ('exam_shift', 'exam_shift', false, null), ('id', 'text', true, null),
            ('initial_salary', 'numeric(10,2)', false, null), ('notice_title', 'text', true, null),
            ('objective', 'jsonb', false, null), ('position_id', 'text', true, null),
            ('rubric_id', 'text', false, null), ('salary_year', 'smallint', false, null) $$,
  'exam_positions has the columns of the spec');
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'position_incidences' order by column_name collate "C" $$,
  $$ values ('basis', 'incidence_basis', true, null::text), ('basis_exam_position_id', 'text', false, null),
            ('exam_position_id', 'text', true, null), ('topic_id', 'text', true, null),
            ('value', 'numeric(2,1)', true, null) $$,
  'position_incidences has the columns of the spec');

-- CA-13: columns of user_targets
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'user_targets' order by column_name collate "C" $$,
  $$ values ('created_at', 'timestamp with time zone', true, 'now()'), ('enrolled', 'boolean', true, 'false'),
            ('estimated_exam_date', 'date', false, null), ('exam_position_id', 'text', true, null),
            ('updated_at', 'timestamp with time zone', true, 'now()'), ('user_id', 'uuid', true, 'auth.uid()'),
            ('weight', 'smallint', true, '0') $$,
  'user_targets has the columns of the spec');

-- CA-11: columns of exams that were added or became nullable
select results_eq(
  $$ select column_name, type, not_null, default_value from catalog_columns
     where table_name = 'exams'
       and column_name in ('status', 'notice_url', 'source_url', 'verified_at', 'revision', 'exam_board_id', 'year',
                           'court', 'position', 'duration_min', 'objective')
     order by column_name collate "C" $$,
  $$ values ('court', 'text', false, null), ('duration_min', 'integer', false, null),
            ('exam_board_id', 'text', false, null), ('notice_url', 'text', false, null),
            ('objective', 'jsonb', false, null), ('position', 'text', false, null),
            ('revision', 'smallint', true, '1'), ('source_url', 'text', false, null),
            ('status', 'exam_status', false, null), ('verified_at', 'date', false, null),
            ('year', 'integer', false, null) $$,
  'exams has the new columns, and the ones an expected exam lacks are nullable');

-- Keys
select col_is_pk('public', 'courts', 'id', 'courts: primary key');
select col_is_unique('public', 'courts', 'acronym', 'courts: acronym is unique');
select col_is_unique('public', 'courts', 'name', 'courts: name is unique');
select col_is_pk('public', 'positions', 'id', 'positions: primary key');
select col_is_unique('public', 'positions', array['level', 'specialty'], 'positions: (level, specialty) is unique');
select col_is_pk('public', 'exam_courts', array['exam_id', 'court_id'], 'exam_courts: primary key');
select col_is_pk('public', 'exam_positions', 'id', 'exam_positions: primary key');
select col_is_unique('public', 'exam_positions', array['exam_id', 'position_id'],
                     'exam_positions: (exam_id, position_id) is unique');
select col_is_pk('public', 'position_incidences', array['exam_position_id', 'topic_id'],
                 'position_incidences: primary key');
select col_is_pk('public', 'user_targets', array['user_id', 'exam_position_id'], 'user_targets: primary key');

-- Foreign keys with their on delete action: c = cascade, a = no action.
select set_eq(
  $$ select c.conrelid::regclass::text, a.attname::text, c.confrelid::regclass::text, c.confdeltype::text
     from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and cardinality(c.conkey) = 1
       and c.conrelid in ('exam_courts'::regclass, 'exam_positions'::regclass, 'position_incidences'::regclass,
                          'user_targets'::regclass, 'courts'::regclass, 'positions'::regclass) $$,
  $$ values ('exam_courts', 'exam_id', 'exams', 'c'), ('exam_courts', 'court_id', 'courts', 'a'),
            ('exam_positions', 'exam_id', 'exams', 'c'), ('exam_positions', 'position_id', 'positions', 'a'),
            ('exam_positions', 'rubric_id', 'rubrics', 'a'),
            ('position_incidences', 'exam_position_id', 'exam_positions', 'c'),
            ('position_incidences', 'topic_id', 'topics', 'c'),
            ('position_incidences', 'basis_exam_position_id', 'exam_positions', 'a'),
            ('user_targets', 'user_id', 'auth.users', 'c'),
            ('user_targets', 'exam_position_id', 'exam_positions', 'c') $$,
  'the new tables have exactly the foreign keys of the spec, with their delete actions');

select has_index('public', 'exam_courts', 'idx_exam_courts_court', 'court_id', 'index for the court detail');
select has_index('public', 'exam_positions', 'idx_exam_positions_position', 'position_id',
                 'index for the incidence basis search');
select has_index('public', 'position_incidences', 'idx_position_incidences_topic', 'topic_id',
                 'index for the map by topic');

select isnt(obj_description(format('public.%I', t)::regclass, 'pg_class'), null, format('%s has a comment', t))
from unnest(array['courts', 'positions', 'exam_courts', 'exam_positions', 'position_incidences',
                  'user_targets']) t;
select policies_are('public', t, array['read_' || t], format('%s has only the read policy', t))
from unnest(array['courts', 'positions', 'exam_courts', 'exam_positions', 'position_incidences']) t;
select policies_are('public', 'user_targets', array['owner_user_targets'],
                    'user_targets has only the owner policy');
select has_trigger('public', 'user_targets', 'trg_user_targets_updated', 'user_targets has the updated_at trigger');

-- CA-8, CA-9 and CA-28: the seed. Before the changes below, which run on the seeded rows.
select is_empty($$ select i.exam_id, i.topic_id from incidences i
                   where not exists (
                     select 1 from exam_positions p
                     join positions k on k.id = p.position_id and k.level = 'analyst'
                     join position_incidences m on m.exam_position_id = p.id
                     where p.exam_id = i.exam_id and m.topic_id = i.topic_id
                       and m.value = i.value and m.basis = 'own_notice') $$,
                'every legacy incidence has the same value in an analyst position, as own_notice');
select is_empty($$ select id from exams where status is null or source_url is null or verified_at is null $$,
                'every seeded exam has status, source and check date');
select is_empty($$ select id from exams e where not exists (select 1 from exam_courts c where c.exam_id = e.id) $$,
                'every seeded exam has a court');
select is_empty($$ select exam_position_id from position_incidences group by exam_position_id
                   having count(*) <> (select count(*) from topics) $$,
                'a position with a program has the complete matrix');
select is_empty($$ select m.exam_position_id, m.topic_id from position_incidences m
                   where m.basis = 'previous_notice' and not exists (
                     select 1 from position_incidences b
                     where b.exam_position_id = m.basis_exam_position_id and b.topic_id = m.topic_id
                       and b.value = m.value and b.basis = 'own_notice') $$,
                'a previous_notice matrix equals its basis, which is never another copy');
select is_empty($$ select id from subtopics where key is null $$, 'the seed fills the key of every subtopic');

-- CA-11: exams. The legacy rows, whatever the seed wrote on them, are valid without a status.
select lives_ok($$ update exams set status = null, notice_url = null $$,
                'the existing exams are valid with a null status');
select is_empty($$ select id from exams e
                   where exists (select 1 from incidences i where i.exam_id = e.id)
                     and (exam_board_id is null or year is null or court is null) $$,
                'the exams with the legacy matrix keep board, year and court');

insert into exams (id, status) values ('test_exam', 'expected');
select is((select revision from exams where id = 'test_exam'), 1::smallint, 'revision defaults to 1');
select throws_ok($$ insert into exams (id, revision) values ('test_x', 0) $$, '23514', null,
                 'revision below 1 is rejected');

select lives_ok($$ update exams set year = null, exam_board_id = null, status = 'expected' where id = 'test_exam' $$,
                'an expected exam needs neither year nor board');
select throws_ok($$ insert into exams (id, status) values ('test_x', 'authorized') $$,
                 '23514', 'new row for relation "exams" violates check constraint "exams_year_unless_expected"',
                 'an authorized exam without a year is rejected');
select lives_ok($$ insert into exams (id, status, year) values ('test_authorized', 'authorized', 2026) $$,
                'an authorized exam with a year needs no board');
select throws_ok(
  format($$ insert into exams (id, status, year) values ('test_x', %L, 2026) $$, s), '23514',
  'new row for relation "exams" violates check constraint "exams_board_from_board_defined"',
  format('%s without a board is rejected', s))
from unnest(array['board_defined', 'notice_published', 'exam_taken', 'result_published']) s;
select lives_ok(
  format($$ insert into exams (id, status, year, exam_board_id) values (%L, %L, 2026, 'fcc') $$, 'test_' || s, s),
  format('%s with board and year is accepted', s))
from unnest(array['board_defined', 'notice_published', 'exam_taken', 'result_published']) s;

select throws_ok(
  format($$ insert into exams (id, status, year, exam_board_id, notice_url)
            values ('test_x', %L, 2026, 'fcc', 'https://example.com/notice.pdf') $$, s), '23514',
  'new row for relation "exams" violates check constraint "exams_notice_url_after_notice"',
  format('a notice link with status %s is rejected', coalesce(s, 'null')))
from unnest(array[null, 'expected', 'authorized', 'board_defined']) s;
select lives_ok(
  format($$ update exams set notice_url = 'https://example.com/notice.pdf' where id = %L $$, 'test_' || s),
  format('a notice link with status %s is accepted', s))
from unnest(array['notice_published', 'exam_taken', 'result_published']) s;

-- CA-10: courts and positions
insert into courts (id, acronym, name, sphere, branch, seat_state, seat_city, states, verified_at)
values ('test_court', 'TST-CAT', 'Tribunal fictício', 'state', 'state', 'MG', 'Cidade fictícia', '{MG}', '2026-12-28');

select lives_ok($$ insert into courts (id, acronym, name, sphere, branch, seat_state, seat_city, national, verified_at)
                   values ('test_national', 'TST-NAC', 'Tribunal nacional fictício', 'federal', 'superior', 'DF',
                           'Cidade fictícia', true, '2026-12-28') $$,
                'a national court without states is accepted');
select throws_ok($$ update courts set national = true where id = 'test_court' $$, '23514', null,
                 'a national court with states is rejected');
select throws_ok($$ update courts set states = '{}' where id = 'test_court' $$, '23514', null,
                 'a non-national court without states is rejected');
select throws_ok($$ update courts set judicial_region = 0 where id = 'test_court' $$, '23514', null,
                 'judicial_region below 1 is rejected');
select throws_ok($$ update courts set acronym = 'TST-CAT' where id = 'test_national' $$, '23505', null,
                 'a repeated acronym is rejected');

insert into positions (id, level, specialty, family) values
  ('test_analyst', 'analyst', 'Especialidade fictícia', 'general_it'),
  ('test_technician', 'technician', 'Especialidade fictícia', 'general_it');
select throws_ok($$ insert into positions (id, level, specialty, family)
                    values ('test_x', 'analyst', 'Especialidade fictícia', 'data') $$, '23505', null,
                 'a repeated specialty at the same level is rejected');

-- CA-12: exam_positions
insert into exam_courts (exam_id, court_id) values ('test_exam', 'test_court'), ('test_authorized', 'test_court');
insert into exam_positions (id, exam_id, position_id, notice_title) values
  ('test_exam__test_analyst', 'test_exam', 'test_analyst', 'Cargo fictício'),
  ('test_authorized__test_analyst', 'test_authorized', 'test_analyst', 'Cargo fictício');

select throws_ok($$ insert into exam_positions (id, exam_id, position_id, notice_title)
                    values ('test_x', 'test_exam', 'test_analyst', 'Outro') $$, '23505', null,
                 'a position appears once per exam');
select throws_ok($$ update exam_positions set initial_salary = 1000 where id = 'test_exam__test_analyst' $$,
                 '23514', null, 'a salary without a year is rejected');
select throws_ok($$ update exam_positions set salary_year = 2026 where id = 'test_exam__test_analyst' $$,
                 '23514', null, 'a salary year without a salary is rejected');
select throws_ok($$ update exam_positions set initial_salary = 0, salary_year = 2026
                    where id = 'test_exam__test_analyst' $$, '23514', null, 'a zero salary is rejected');
select lives_ok($$ update exam_positions set initial_salary = 1000.50, salary_year = 2026
                   where id = 'test_exam__test_analyst' $$, 'a salary with its year is accepted');
select throws_ok($$ update exam_positions set duration_min = 0 where id = 'test_exam__test_analyst' $$,
                 '23514', null, 'a zero duration is rejected');
select lives_ok(format($$ update exam_positions set exam_shift = %L where id = 'test_exam__test_analyst' $$, s),
                format('exam_shift accepts %s', s))
from unnest(array['morning', 'afternoon', 'evening', 'full_day']) s;
select throws_ok($$ update exam_positions set exam_shift = 'night' where id = 'test_exam__test_analyst' $$,
                 '22P02', null, 'exam_shift rejects any other value');

-- CA-12: position_incidences
select lives_ok(format($$ insert into position_incidences (exam_position_id, topic_id, value, basis)
                          values ('test_authorized__test_analyst', 'redes', %s, 'own_notice')
                          on conflict (exam_position_id, topic_id) do update set value = excluded.value $$, v),
                format('incidence %s is accepted', v))
from unnest(array[0, 0.5, 1]) v;
select throws_ok(format($$ insert into position_incidences (exam_position_id, topic_id, value, basis)
                           values ('test_exam__test_analyst', 'redes', %s, 'own_notice') $$, v),
                 '23514', null, format('incidence %s is rejected', v))
from unnest(array[-0.5, 0.7, 1.5]) v;
select throws_ok($$ insert into position_incidences (exam_position_id, topic_id, value, basis)
                    values ('test_exam__test_analyst', 'redes', 1, 'previous_notice') $$,
                 '23514', null, 'previous_notice without its source position is rejected');
select throws_ok($$ insert into position_incidences (exam_position_id, topic_id, value, basis, basis_exam_position_id)
                    values ('test_exam__test_analyst', 'redes', 1, 'own_notice', 'test_authorized__test_analyst') $$,
                 '23514', null, 'own_notice with a source position is rejected');
select throws_ok($$ insert into position_incidences (exam_position_id, topic_id, value, basis, basis_exam_position_id)
                    values ('test_exam__test_analyst', 'redes', 1, 'previous_notice', 'test_exam__test_analyst') $$,
                 '23514', null, 'a position cannot be its own source');
select lives_ok($$ insert into position_incidences (exam_position_id, topic_id, value, basis, basis_exam_position_id)
                   values ('test_exam__test_analyst', 'redes', 1, 'previous_notice', 'test_authorized__test_analyst') $$,
                'previous_notice with its source position is accepted');
select throws_ok($$ delete from exams where id = 'test_authorized' $$, '23503', null,
                 'an exam whose incidence another position declares as basis cannot be deleted');

-- CA-13: user_targets
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@catalog.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@catalog.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');
insert into user_targets (user_id, exam_position_id, weight, updated_at)
values ('00000000-0000-0000-0000-00000000000b', 'test_exam__test_analyst', 3, '2000-01-01');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select is_empty($$ select 1 from user_targets $$, 'A cannot read the targets of B');
select lives_ok($$ insert into user_targets (exam_position_id) values ('test_exam__test_analyst') $$,
                'A inserts an own target without sending user_id');
select results_eq(
  $$ select user_id, weight, enrolled, estimated_exam_date from user_targets $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, 0::smallint, false, null::date) $$,
  'the target belongs to A, with weight 0 and not enrolled by default');
select throws_ok($$ insert into user_targets (user_id, exam_position_id)
                    values ('00000000-0000-0000-0000-00000000000b', 'test_authorized__test_analyst') $$,
                 '42501', null, 'A cannot insert a target for B');
select is_empty($$ update user_targets set weight = 9
                   where user_id = '00000000-0000-0000-0000-00000000000b' returning 1 $$,
                'A cannot update the targets of B');
select lives_ok(format($$ update user_targets set weight = %s $$, w), format('weight %s is accepted', w))
from unnest(array[0, 10]) w;
select throws_ok(format($$ update user_targets set weight = %s $$, w), '23514', null,
                 format('weight %s is rejected', w))
from unnest(array[-1, 11]) w;
reset role;

select results_eq(
  $$ select weight, updated_at from user_targets where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  $$ values (3::smallint, '2000-01-01'::timestamptz) $$, 'the target of B is unchanged');
update user_targets set weight = 4 where user_id = '00000000-0000-0000-0000-00000000000b';
select is((select updated_at from user_targets where user_id = '00000000-0000-0000-0000-00000000000b'), now(),
          'the trigger refreshes updated_at');

select lives_ok($$ delete from exams where id = 'test_exam' $$, 'an exam no basis depends on can be deleted');
select is_empty($$ select 1 from user_targets where exam_position_id = 'test_exam__test_analyst' $$,
                'its targets go away in cascade');

-- CA-28, structure: subtopics.key
select col_type_is('public', 'subtopics', 'key', 'text', 'subtopics.key is text');
select col_is_null('public', 'subtopics', 'key', 'subtopics.key is nullable during the expansion');
select col_is_unique('public', 'subtopics', array['topic_id', 'key'], '(topic_id, key) is unique');
select lives_ok($$ insert into subtopics (topic_id, name) values ('redes', 'Sem chave 1'), ('redes', 'Sem chave 2') $$,
                'several subtopics of a topic may lack a key');
select lives_ok($$ insert into subtopics (topic_id, name, key) values ('redes', 'Com chave', 'test_key_1') $$,
                'a valid key is accepted');
select lives_ok(format($$ insert into subtopics (topic_id, name, key) values ('redes', 'Limite', %L) $$, repeat('a', 64)),
                'a 64-character key is accepted');
select throws_ok(format($$ insert into subtopics (topic_id, name, key) values ('redes', 'Inválida', %L) $$, k),
                 '23514', null, format('key "%s" is rejected', replace(left(k, 12), E'\n', '\n')))
from unnest(array['', 'Test', 'chave-x', 'chave x', 'ação', E'test\n', repeat('a', 65)]) k;
select throws_ok($$ insert into subtopics (topic_id, name, key) values ('redes', 'Repetida', 'test_key_1') $$,
                 '23505', null, 'a key repeated in the same topic is rejected');
select lives_ok($$ insert into subtopics (topic_id, name, key) values ('pdpj_stack', 'Outro assunto', 'test_key_1') $$,
                'the same key in another topic is accepted');

select * from finish();
rollback;
