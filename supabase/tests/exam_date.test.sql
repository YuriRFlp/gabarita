-- Exam date and the pull of card dues into the final stretch: settings.target_exam_date and set_card_dues
-- (SPEC-019, CA-15, CA-22 and CA-23).
begin;

create extension if not exists pgtap with schema extensions;

select plan(53);

-- Fictitious users A = ...0a and B = ...0b exist in auth.users: personal rows reference it (SPEC-007).
-- C = ...0c stands for the rows a real database already has (the owner's), so no assertion may count them.
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000c', 'c@exam-date.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000a', 'a@exam-date.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@exam-date.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- CA-22: the column and its check.
select has_column('public', 'settings', 'target_exam_date', 'settings has target_exam_date');
select col_type_is('public', 'settings', 'target_exam_date', 'date', 'settings.target_exam_date is date');
select col_is_null('public', 'settings', 'target_exam_date', 'settings.target_exam_date is nullable');
select col_hasnt_default('public', 'settings', 'target_exam_date', 'settings.target_exam_date has no default');
select isnt(col_description('public.settings'::regclass,
                            (select attnum from pg_attribute
                             where attrelid = 'public.settings'::regclass and attname = 'target_exam_date')),
            null, 'settings.target_exam_date has a column comment');
select ok(exists (select 1 from pg_constraint
                  where conrelid = 'public.settings'::regclass and contype = 'c'
                    and conname = 'settings_exam_date_requires_target'),
          'settings has the check settings_exam_date_requires_target');

insert into settings (user_id, target_exam_id, target_exam_date)
values ('00000000-0000-0000-0000-00000000000c', 'trt2', '2027-05-20');

-- B already has a date for trt2.
insert into settings (user_id, target_exam_id, target_exam_date)
values ('00000000-0000-0000-0000-00000000000b', 'trt2', '2027-03-10');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

insert into settings default values;
select is((select target_exam_date from settings), null::date, 'a new settings row has no exam date');
select throws_ok($$ update settings set target_exam_date = '2027-03-10' $$, '23514', null,
                 'an exam date without a target exam fails with 23514');
select throws_ok($$ insert into settings (user_id, target_exam_date)
                    values ('00000000-0000-0000-0000-00000000000a', '2027-03-10')
                    on conflict (user_id) do update set target_exam_date = excluded.target_exam_date $$,
                 '23514', null, 'an upsert with an exam date and no target exam fails with 23514');
select lives_ok($$ update settings set target_exam_id = 'trt2', target_exam_date = '2027-03-10' $$,
                'an exam date with target exam trt2 passes');
select is((select target_exam_date from settings), '2027-03-10'::date, 'A reads back its exam date');
select throws_ok($$ update settings set target_exam_id = null $$, '23514', null,
                 'clearing the target exam while an exam date is set fails with 23514');
select lives_ok($$ update settings set target_exam_id = null, target_exam_date = null $$,
                'clearing the target exam and the exam date together passes');
select lives_ok($$ update settings set target_exam_id = 'trt2', target_exam_date = '2027-03-10' $$,
                'A sets the date again');

-- RLS of owner_settings is unchanged: A neither reads nor writes the date of B.
select is((select count(*) from settings), 1::bigint, 'A sees only its own settings row');
select is_empty($$ select 1 from settings where user_id = '00000000-0000-0000-0000-00000000000b' $$,
                'A cannot read the exam date of B');
select is_empty($$ update settings set target_exam_date = '2027-06-01'
                   where user_id = '00000000-0000-0000-0000-00000000000b' returning 1 $$,
                'A cannot update the exam date of B');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is_empty($$ select 1 from settings $$, 'anon reads no settings row');
select is_empty($$ update settings set target_exam_date = '2027-06-01' returning 1 $$,
                'anon updates no exam date');

reset role;

select results_eq(
  $$ select user_id, target_exam_date from settings
     where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')
     order by user_id $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, '2027-03-10'::date),
            ('00000000-0000-0000-0000-00000000000b'::uuid, '2027-03-10'::date) $$,
  'the exam dates of A and B are as their owners left them');

-- CA-23: set_card_dues, catalog and privileges.
select has_function('public', 'set_card_dues', array['jsonb'], 'set_card_dues(jsonb) exists');
select is((select prosecdef from pg_proc where oid = 'public.set_card_dues(jsonb)'::regprocedure),
          false, 'set_card_dues is security invoker');
select is((select proconfig from pg_proc where oid = 'public.set_card_dues(jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'set_card_dues has a fixed search_path');
select is((select pg_get_function_result('public.set_card_dues(jsonb)'::regprocedure)),
          'TABLE(target_card_id uuid, status text)', 'set_card_dues returns (target_card_id, status)');
select ok(has_function_privilege('authenticated', 'public.set_card_dues(jsonb)', 'execute'),
          'authenticated may execute set_card_dues');
select ok(not has_function_privilege(r.role, 'public.set_card_dues(jsonb)', 'execute'),
          format('%s has no execute privilege on set_card_dues', r.role))
from (values ('anon'), ('service_role')) r(role);
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.set_card_dues(jsonb)'::regprocedure and a.grantee = 0),
          'PUBLIC has no execute privilege on set_card_dues');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from set_card_dues('[]'::jsonb) $$, '42501', null,
                 'anon cannot execute set_card_dues');
reset role;

-- Cards for the behaviour tests (as owner). Every reviewed card was last reviewed at 2026-12-01 12:00 UTC and is due
-- 2027-04-01 12:00 UTC; c2 holds microseconds in both, as a row written by SQL now() would.
insert into cards (id, user_id, type, front, back, source, state, reps, lapses, stability, difficulty, elapsed_days,
                   scheduled_days, learning_steps, suspended, due, last_review) values
  ('00000000-0000-0000-0019-0000000c0001', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 1, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0002', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, true, '2027-04-01 12:00:00.456789+00', '2026-12-01 12:00:00.123456+00'),
  ('00000000-0000-0000-0019-0000000c0003', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0004', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0005', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   0, 0, 0, 0, 0, 0, 0, 0, false, '2027-04-01 12:00+00', null),
  ('00000000-0000-0000-0019-0000000c0006', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0007', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0008', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c0009', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0019-0000000c00b1', '00000000-0000-0000-0000-00000000000b', 'concept', 'f', 'v', 'user',
   2, 5, 0, 120.5, 4.25, 30, 121, 0, false, '2027-04-01 12:00+00', '2026-12-01 12:00+00');

insert into review_logs (id, card_id, rating, state, due, stability, difficulty, elapsed_days, last_elapsed_days,
                         scheduled_days, learning_steps, reviewed_at) values
  ('00000000-0000-0000-0019-0000000e0001', '00000000-0000-0000-0019-0000000c0001', 3, 2, '2026-11-01 12:00+00',
   60, 4.5, 30, 15, 30, 0, '2026-12-01 12:00+00');

insert into cards (id, user_id, type, front, back, source, state, reps, stability, difficulty, due, last_review)
values ('00000000-0000-0000-0019-0000000c00c1', '00000000-0000-0000-0000-00000000000c', 'concept', 'f', 'v', 'user',
        2, 5, 120.5, 4.25, '2027-04-01 12:00+00', '2026-12-01 12:00+00');
insert into review_logs (id, card_id, rating, state, due, stability, difficulty, elapsed_days, last_elapsed_days,
                         scheduled_days, learning_steps, reviewed_at) values
  ('00000000-0000-0000-0019-0000000e00c1', '00000000-0000-0000-0019-0000000c00c1', 3, 2, '2026-11-01 12:00+00',
   60, 4.5, 30, 15, 30, 0, '2026-12-01 12:00+00');

-- Snapshots of the test users only: rows of anyone else are outside every comparison.
create temp table cards_before as
  select * from cards
  where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
create temp table logs_before as
  select * from review_logs where card_id in (select id from cards_before);
grant select on cards_before, logs_before to anon, authenticated;

-- Each payload is a one-move array; batches concatenate them. Pulled dues are 00h00 in Brasilia (03h00 UTC).
create temp table moves (name text primary key, payload jsonb not null);
grant select on moves to anon, authenticated;

insert into moves (name, payload)
select v.name,
       jsonb_build_array(jsonb_build_object('card_id', v.card_id, 'expected_last_review', v.expected_last_review,
                                            'expected_due', v.expected_due, 'due', v.due))
from (values
  ('m1',     '00000000-0000-0000-0019-0000000c0001', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-10T03:00:00.000Z'),
  -- The stored microseconds are dropped, as a JavaScript date would.
  ('m2',     '00000000-0000-0000-0019-0000000c0002', '2026-12-01T12:00:00.123Z', '2027-04-01T12:00:00.456Z',
   '2027-02-10T03:00:00.000Z'),
  ('m3_lr',  '00000000-0000-0000-0019-0000000c0003', '2026-11-30T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-11T03:00:00.000Z'),
  ('m4_due', '00000000-0000-0000-0019-0000000c0004', '2026-12-01T12:00:00.000Z', '2027-04-02T12:00:00.000Z',
   '2027-02-11T03:00:00.000Z'),
  ('m5',     '00000000-0000-0000-0019-0000000c0005', null,                       '2027-04-01T12:00:00.000Z',
   '2027-02-12T03:00:00.000Z'),
  ('m6',     '00000000-0000-0000-0019-0000000c0006', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-12T03:00:00.000Z'),
  ('m7',     '00000000-0000-0000-0019-0000000c0007', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-13T03:00:00.000Z'),
  ('m8',     '00000000-0000-0000-0019-0000000c0008', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-13T03:00:00.000Z'),
  ('m9_null', '00000000-0000-0000-0019-0000000c0009', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   null),
  ('m_b1',   '00000000-0000-0000-0019-0000000c00b1', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-10T03:00:00.000Z'),
  ('m_gone', '00000000-0000-0000-0019-0000000c00ff', '2026-12-01T12:00:00.000Z', '2027-04-01T12:00:00.000Z',
   '2027-02-10T03:00:00.000Z')
) v(name, card_id, expected_last_review, expected_due, due);

insert into moves (name, payload)
select 'no_' || k.key, (select payload from moves where name = 'm1') #- array['0', k.key]
from (values ('card_id'), ('expected_last_review'), ('expected_due'), ('due')) k(key);
insert into moves (name, payload) values
  ('null_expected_due', jsonb_set((select payload from moves where name = 'm1'), '{0,expected_due}', 'null'));

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- One batch with every outcome, in the order sent.
select results_eq(
  $$ select target_card_id, status from set_card_dues(
       (select payload from moves where name = 'm1') || (select payload from moves where name = 'm2')
       || (select payload from moves where name = 'm3_lr') || (select payload from moves where name = 'm4_due')
       || (select payload from moves where name = 'm5') || (select payload from moves where name = 'm_b1')
       || (select payload from moves where name = 'm_gone')) $$,
  $$ values ('00000000-0000-0000-0019-0000000c0001'::uuid, 'moved'::text),
            ('00000000-0000-0000-0019-0000000c0002'::uuid, 'moved'::text),
            ('00000000-0000-0000-0019-0000000c0003'::uuid, 'skipped'::text),
            ('00000000-0000-0000-0019-0000000c0004'::uuid, 'skipped'::text),
            ('00000000-0000-0000-0019-0000000c0005'::uuid, 'moved'::text),
            ('00000000-0000-0000-0019-0000000c00b1'::uuid, 'skipped'::text),
            ('00000000-0000-0000-0019-0000000c00ff'::uuid, 'skipped'::text) $$,
  'moved when last_review and due equal the expected ones; skipped when either differs, for B''s card and a missing one');
select results_eq(
  $$ select id, due from cards where id in ('00000000-0000-0000-0019-0000000c0001',
                                            '00000000-0000-0000-0019-0000000c0002',
                                            '00000000-0000-0000-0019-0000000c0005') order by id $$,
  $$ values ('00000000-0000-0000-0019-0000000c0001'::uuid, '2027-02-10 03:00+00'::timestamptz),
            ('00000000-0000-0000-0019-0000000c0002'::uuid, '2027-02-10 03:00+00'::timestamptz),
            ('00000000-0000-0000-0019-0000000c0005'::uuid, '2027-02-12 03:00+00'::timestamptz) $$,
  'moved cards hold the due of the move');
select is_empty(
  $$ select id, type, front, back, source, suspended, stability, difficulty, elapsed_days, scheduled_days,
            learning_steps, reps, lapses, state, last_review, created_at, user_id, question_id, subtopic_id
     from cards where id in ('00000000-0000-0000-0019-0000000c0001', '00000000-0000-0000-0019-0000000c0002',
                             '00000000-0000-0000-0019-0000000c0005')
     except
     select id, type, front, back, source, suspended, stability, difficulty, elapsed_days, scheduled_days,
            learning_steps, reps, lapses, state, last_review, created_at, user_id, question_id, subtopic_id
     from cards_before $$,
  'a move changes only due: every other column of the moved cards is as before');
select is_empty(
  $$ select id, due from cards where id in ('00000000-0000-0000-0019-0000000c0003',
                                            '00000000-0000-0000-0019-0000000c0004')
     except select id, due from cards_before $$,
  'skipped cards of A keep their due');
select set_eq($$ select * from review_logs where card_id in (select id from cards_before) $$,
              $$ select * from logs_before where card_id in (select id from cards where user_id = auth.uid()) $$,
              'set_card_dues writes no review log and changes none');

-- Pulling again with the plan already applied is a no-op: the read due no longer matches.
select results_eq(
  $$ select target_card_id, status from set_card_dues((select payload from moves where name = 'm1')) $$,
  $$ values ('00000000-0000-0000-0019-0000000c0001'::uuid, 'skipped'::text) $$,
  'repeating a move already written is skipped (the due it expected is gone)');

-- CA-15: a review from another tab lands between reading the plan and writing it; the review wins.
select results_eq(
  $$ select event_id, status from apply_review_events(jsonb_build_array(jsonb_build_object(
       'id', '00000000-0000-0000-0019-0000000e0006',
       'card_id', '00000000-0000-0000-0019-0000000c0006',
       'expected_last_review', '2026-12-01T12:00:00.000Z',
       'card', jsonb_build_object('due', '2027-02-20T12:00:00.000Z', 'stability', 130.0, 'difficulty', 4.1,
                                  'elapsed_days', 16, 'scheduled_days', 64, 'learning_steps', 0, 'reps', 6,
                                  'lapses', 0, 'state', 2, 'last_review', '2026-12-17T12:00:00.000Z'),
       'log', jsonb_build_object('rating', 3, 'state', 2, 'due', '2027-04-01T12:00:00.000Z', 'stability', 120.5,
                                 'difficulty', 4.25, 'elapsed_days', 16, 'last_elapsed_days', 30,
                                 'scheduled_days', 121, 'learning_steps', 0,
                                 'reviewed_at', '2026-12-17T12:00:00.000Z')))) $$,
  $$ values ('00000000-0000-0000-0019-0000000e0006'::uuid, 'applied'::text) $$,
  'another tab reviews c6 after the plan was read');
select results_eq(
  $$ select target_card_id, status from set_card_dues(
       (select payload from moves where name = 'm6') || (select payload from moves where name = 'm7')) $$,
  $$ values ('00000000-0000-0000-0019-0000000c0006'::uuid, 'skipped'::text),
            ('00000000-0000-0000-0019-0000000c0007'::uuid, 'moved'::text) $$,
  'the card reviewed meanwhile is skipped and the other move of the batch is written');
select results_eq(
  $$ select due, stability, reps, last_review from cards where id = '00000000-0000-0000-0019-0000000c0006' $$,
  $$ values ('2027-02-20 12:00+00'::timestamptz, 130.0::double precision, 6,
             '2026-12-17 12:00+00'::timestamptz) $$,
  'the reviewed card keeps the state of the review');
select is((select due from cards where id = '00000000-0000-0000-0019-0000000c0007'),
          '2027-02-13 03:00+00'::timestamptz, 'the other card of the batch is pulled');

-- A null due in the second move undoes the first.
select throws_ok(
  $$ select * from set_card_dues(
       (select payload from moves where name = 'm8') || (select payload from moves where name = 'm9_null')) $$,
  '23502', null, 'a null due in a move fails with 23502');
select is((select due from cards where id = '00000000-0000-0000-0019-0000000c0008'),
          '2027-04-01 12:00+00'::timestamptz, 'the first move of the failed batch is undone');

-- Malformed input.
select throws_ok(format('select * from set_card_dues(%L::jsonb)', v.payload), '22023', null, v.description)
from (values (null::text, 'a null input fails with 22023'),
             ('{}',       'an object input fails with 22023'),
             ('[]',       'an empty array fails with 22023'),
             ('[1]',      'a move that is not an object fails with 22023')) v(payload, description);
select throws_ok(format('select * from set_card_dues((select payload from moves where name = %L))', m.name),
                 '22023', null, format('a move without %s fails with 22023', m.key))
from (values ('no_card_id', 'card_id'), ('no_expected_last_review', 'expected_last_review'),
             ('no_expected_due', 'expected_due'), ('no_due', 'due')) m(name, key);
select throws_ok($$ select * from set_card_dues((select payload from moves where name = 'null_expected_due')) $$,
                 '22023', null, 'a move with a null expected_due fails with 22023');
select is((select due from cards where id = '00000000-0000-0000-0019-0000000c0001'),
          '2027-02-10 03:00+00'::timestamptz, 'malformed calls leave the card unchanged');

reset role;

-- Checked as owner: the card of B was not touched by A.
select is_empty($$ select * from cards where id = '00000000-0000-0000-0019-0000000c00b1'
                   except select * from cards_before $$,
                'the card of B is unchanged after the moves of A');
select is((select count(*) from review_logs where card_id in (select id from cards_before)),
          (select count(*) from logs_before) + 1,
          'the only new review log is the one of the review from the other tab');

select * from finish();
rollback;
