-- Review queue: one card per question, v_question_card_candidates and apply_review_events
-- (SPEC-023, CA-20, CA-21, CA-23, CA-26 and CA-27).
begin;

create extension if not exists pgtap with schema extensions;

select plan(57);

-- Fictitious users A = ...0a and B = ...0b exist in auth.users: personal rows reference it (SPEC-007).
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@review.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@review.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- Fictitious papers and questions (ADR-025): q1 final, q2 without paper, q3 outdated, q4 annulled,
-- q5 preliminary, q6 for the uniqueness tests.
insert into papers (id, exam_board_id, agency, year, position, answer_key_status) values
  ('00000000-0000-0000-0023-0000000f0001', 'cebraspe', 'TRT-REVIEW-F', 2026, 'Analista', 'final'),
  ('00000000-0000-0000-0023-0000000f0002', 'cebraspe', 'TRT-REVIEW-P', 2026, 'Analista', 'preliminary');

insert into questions (id, paper_id, exam_board_id, format, statement, answer_key, annulled, source,
                       outdated_reason, outdated_replaced_by, outdated_at) values
  ('00000000-0000-0000-0023-000000000001', '00000000-0000-0000-0023-0000000f0001', 'cebraspe', 'true_false',
   'Questão 1 de revisão', 'C', false, 'past_paper', null, null, null),
  ('00000000-0000-0000-0023-000000000002', null, 'cebraspe', 'true_false',
   'Questão 2 de revisão', 'E', false, 'user', null, null, null),
  ('00000000-0000-0000-0023-000000000003', '00000000-0000-0000-0023-0000000f0001', 'cebraspe', 'true_false',
   'Questão 3 de revisão', 'C', false, 'past_paper', 'Norma revogada', 'Lei 1/2026', '2026-12-01 03:00+00'),
  ('00000000-0000-0000-0023-000000000004', '00000000-0000-0000-0023-0000000f0001', 'cebraspe', 'true_false',
   'Questão 4 de revisão', null, true, 'past_paper', null, null, null),
  ('00000000-0000-0000-0023-000000000005', '00000000-0000-0000-0023-0000000f0002', 'cebraspe', 'true_false',
   'Questão 5 de revisão', 'E', false, 'past_paper', null, null, null),
  ('00000000-0000-0000-0023-000000000006', null, 'cebraspe', 'true_false',
   'Questão 6 de revisão', 'C', false, 'user', null, null, null);

-- CA-26: one card per question per user, through a plain unique constraint.
select ok(exists (
            select 1 from pg_constraint c
            where c.conrelid = 'public.cards'::regclass and c.conname = 'cards_user_id_question_id_key'
              and c.contype = 'u'
              and c.conkey = array[(select attnum from pg_attribute
                                    where attrelid = 'public.cards'::regclass and attname = 'user_id'),
                                   (select attnum from pg_attribute
                                    where attrelid = 'public.cards'::regclass and attname = 'question_id')]),
          'cards has the unique constraint cards_user_id_question_id_key (user_id, question_id)');
select ok((select i.indpred is null from pg_index i
           join pg_constraint c on c.conindid = i.indexrelid
           where c.conname = 'cards_user_id_question_id_key'),
          'the constraint index is not partial, so PostgREST upsert can target it');
select hasnt_index('public', 'cards', 'uq_cards_question', 'the partial index uq_cards_question is gone');
select has_index('public', 'answers', 'idx_answers_user_question', array['user_id', 'question_id'],
                 'answers has idx_answers_user_question (user_id, question_id)');

select lives_ok($$ insert into cards (user_id, type, question_id, source)
                   values ('00000000-0000-0000-0000-00000000000a', 'question',
                           '00000000-0000-0000-0023-000000000006', 'user') $$,
                'A gets a card for q6');
select throws_ok($$ insert into cards (user_id, type, question_id, source)
                    values ('00000000-0000-0000-0000-00000000000a', 'question',
                            '00000000-0000-0000-0023-000000000006', 'user') $$,
                 '23505', null, 'a second card of A for q6 fails with 23505');
select lives_ok($$ insert into cards (user_id, type, question_id, source)
                   values ('00000000-0000-0000-0000-00000000000b', 'question',
                           '00000000-0000-0000-0023-000000000006', 'user') $$,
                'B may also have a card for q6');
select lives_ok($$ insert into cards (user_id, type, front, back, source) values
                     ('00000000-0000-0000-0000-00000000000a', 'concept', 'f1', 'v1', 'user'),
                     ('00000000-0000-0000-0000-00000000000a', 'concept', 'f2', 'v2', 'user') $$,
                'A may have several concept cards (question_id null never conflicts)');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- The statement PostgREST builds for upsert with ignoreDuplicates.
select lives_ok($$ insert into cards (type, question_id, source)
                   values ('question', '00000000-0000-0000-0023-000000000006', 'user')
                   on conflict (user_id, question_id) do nothing $$,
                'as A, insert ... on conflict (user_id, question_id) do nothing works');
select is((select count(*) from cards where question_id = '00000000-0000-0000-0023-000000000006'), 1::bigint,
          'A still has a single card for q6');
select throws_ok($$ insert into cards (type, question_id, source)
                    values ('question', '00000000-0000-0000-0023-000000000006', 'user') $$,
                 '23505', null, 'as A, a plain duplicate insert fails with 23505');

reset role;

-- CA-27: v_question_card_candidates. Answers of A to q1..q6 and of B to q1 and q6 (both have a q6 card).
insert into answers (user_id, question_id, answer, correct, confidence, answered_at) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000001', 'E', false, 'doubt',   '2026-12-10 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000001', 'E', false, 'certain', '2026-12-12 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000001', 'C', true,  'certain', '2026-12-11 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000001', null, null, null,      '2026-12-09 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000002', 'E', true,  'guess',   '2026-12-13 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000002', 'E', true,  'doubt',   '2026-12-11 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000002', 'E', true,  'doubt',   '2026-12-12 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000003', 'E', false, 'certain', '2026-12-09 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000004', 'C', false, 'certain', '2026-12-08 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000005', 'C', false, 'guess',   '2026-12-07 10:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0023-000000000006', 'E', false, 'certain', '2026-12-07 10:00+00'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0023-000000000001', 'E', false, 'doubt',   '2026-12-06 10:00+00'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0023-000000000006', 'E', false, 'doubt',   '2026-12-06 10:00+00');

select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'public.v_question_card_candidates'::regclass),
          'v_question_card_candidates has security_invoker = true');
select results_eq(
  $$ select column_name::text collate "default" from information_schema.columns
     where table_schema = 'public' and table_name = 'v_question_card_candidates' order by ordinal_position $$,
  $$ values ('user_id'), ('question_id'), ('wrong_count'), ('blank_count'), ('correct_guess_count'),
            ('correct_doubt_count'), ('correct_certain_count'), ('last_answered_at'), ('annulled'), ('outdated'),
            ('answer_key_status'), ('source') $$,
  'v_question_card_candidates has the columns of the contract, in order');
select col_type_is('public', 'v_question_card_candidates', 'wrong_count', 'integer', 'the counts are integer');
select col_type_is('public', 'v_question_card_candidates', 'answer_key_status', 'answer_key_status',
                   'answer_key_status keeps its enum type');
select col_type_is('public', 'v_question_card_candidates', 'last_answered_at', 'timestamp with time zone',
                   'last_answered_at is timestamptz');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $$ select user_id, question_id, wrong_count, blank_count, correct_guess_count, correct_doubt_count,
            correct_certain_count, last_answered_at, annulled, outdated, answer_key_status::text, source::text
     from v_question_card_candidates order by question_id $$,
  $$ values
     ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0023-000000000001'::uuid, 2, 1, 0, 0, 1,
      '2026-12-12 10:00+00'::timestamptz, false, false, 'final', 'past_paper'),
     ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0023-000000000002'::uuid, 0, 0, 1, 2, 0,
      '2026-12-13 10:00+00'::timestamptz, false, false, null, 'user'),
     ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0023-000000000003'::uuid, 1, 0, 0, 0, 0,
      '2026-12-09 10:00+00'::timestamptz, false, true, 'final', 'past_paper'),
     ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0023-000000000004'::uuid, 1, 0, 0, 0, 0,
      '2026-12-08 10:00+00'::timestamptz, true, false, 'final', 'past_paper'),
     ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0023-000000000005'::uuid, 1, 0, 0, 0, 0,
      '2026-12-07 10:00+00'::timestamptz, false, false, 'preliminary', 'past_paper') $$,
  'A sees one row per own answered question without a card, with the counts and facts, and no row of B');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq(
  $$ select user_id, question_id, wrong_count from v_question_card_candidates $$,
  $$ values ('00000000-0000-0000-0000-00000000000b'::uuid, '00000000-0000-0000-0023-000000000001'::uuid, 1) $$,
  'B sees only its own q1 row (q6 has a card)');

reset role;
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
select is_empty($$ select * from v_question_card_candidates $$, 'anon reads no row of v_question_card_candidates');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok($$ insert into cards (type, question_id, source)
                   values ('question', '00000000-0000-0000-0023-000000000001', 'past_paper')
                   on conflict (user_id, question_id) do nothing $$,
                'A gets a card for q1');
select results_eq(
  $$ select question_id from v_question_card_candidates order by question_id $$,
  $$ values ('00000000-0000-0000-0023-000000000002'::uuid), ('00000000-0000-0000-0023-000000000003'::uuid),
            ('00000000-0000-0000-0023-000000000004'::uuid), ('00000000-0000-0000-0023-000000000005'::uuid) $$,
  'a question with a card leaves the view for its owner');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq(
  $$ select question_id from v_question_card_candidates $$,
  $$ values ('00000000-0000-0000-0023-000000000001'::uuid) $$,
  'the card of A does not remove q1 from the view of B');

reset role;

-- CA-23: apply_review_events, catalog and privileges.
select has_function('public', 'apply_review_events', array['jsonb'], 'apply_review_events(jsonb) exists');
select is((select prosecdef from pg_proc where oid = 'public.apply_review_events(jsonb)'::regprocedure),
          false, 'apply_review_events is security invoker');
select is((select proconfig from pg_proc where oid = 'public.apply_review_events(jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'apply_review_events has a fixed search_path');
select is((select pg_get_function_result('public.apply_review_events(jsonb)'::regprocedure)),
          'TABLE(event_id uuid, status text)', 'apply_review_events returns (event_id, status)');
select ok(has_function_privilege('authenticated', 'public.apply_review_events(jsonb)', 'execute'),
          'authenticated may execute apply_review_events');
select ok(not has_function_privilege(r.role, 'public.apply_review_events(jsonb)', 'execute'),
          format('%s has no execute privilege on apply_review_events', r.role))
from (values ('anon'), ('service_role')) r(role);
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.apply_review_events(jsonb)'::regprocedure and a.grantee = 0),
          'PUBLIC has no execute privilege on apply_review_events');

set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
select throws_ok($$ select * from apply_review_events('[]'::jsonb) $$, '42501', null,
                 'anon cannot execute apply_review_events');
reset role;

-- Cards for the behaviour tests (as owner). cA1 and cB1 were last reviewed at 2026-12-10 12:00 UTC;
-- cA5 holds microseconds, as a row written by SQL now() would.
insert into cards (id, user_id, type, front, back, source, state, reps, stability, difficulty, due, last_review) values
  ('00000000-0000-0000-0023-0000000c0001', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 3, 4, 5, '2026-12-15 12:00+00', '2026-12-10 12:00+00'),
  ('00000000-0000-0000-0023-0000000c0002', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   0, 0, 0, 0, '2026-12-14 12:00+00', null),
  ('00000000-0000-0000-0023-0000000c0003', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   0, 0, 0, 0, '2026-12-14 12:00+00', null),
  ('00000000-0000-0000-0023-0000000c0004', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   0, 0, 0, 0, '2026-12-14 12:00+00', null),
  ('00000000-0000-0000-0023-0000000c0005', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   2, 3, 4, 5, '2026-12-15 12:00+00', '2026-12-10 12:00:00.123456+00'),
  ('00000000-0000-0000-0023-0000000c0006', '00000000-0000-0000-0000-00000000000a', 'concept', 'f', 'v', 'user',
   0, 0, 0, 0, '2026-12-14 12:00+00', null),
  ('00000000-0000-0000-0023-0000000c00b1', '00000000-0000-0000-0000-00000000000b', 'concept', 'f', 'v', 'user',
   2, 3, 4, 5, '2026-12-15 12:00+00', '2026-12-10 12:00+00');

-- Each payload is a one-event array; batches concatenate them. The new due is reviewed_at + 3 days.
create temp table events (name text primary key, payload jsonb not null);
grant select on events to anon, authenticated;

insert into events (name, payload)
select v.name,
       jsonb_build_array(jsonb_build_object(
         'id', v.id,
         'card_id', v.card_id,
         'expected_last_review', v.expected,
         'card', jsonb_build_object(
           'due', v.reviewed_at::timestamptz + interval '3 days', 'stability', 5.5, 'difficulty', 4.75,
           'elapsed_days', 5, 'scheduled_days', 3, 'learning_steps', 0, 'reps', v.reps, 'lapses', 0,
           'state', v.state, 'last_review', v.reviewed_at),
         'log', jsonb_build_object(
           'rating', v.rating, 'state', v.prev_state, 'due', '2026-12-15T12:00:00.000Z', 'stability', 4,
           'difficulty', 5, 'elapsed_days', 5, 'last_elapsed_days', 2, 'scheduled_days', 5, 'learning_steps', 0,
           'reviewed_at', v.reviewed_at)))
from (values
  ('e1',       '00000000-0000-0000-0023-0000000e0001', '00000000-0000-0000-0023-0000000c0001',
   '2026-12-10T12:00:00.000Z', '2026-12-15T12:00:00.000Z', 2, 4, 3, 2),
  -- Same event id, a different state and the current base: only idempotency can stop it.
  ('e1_retry', '00000000-0000-0000-0023-0000000e0001', '00000000-0000-0000-0023-0000000c0001',
   '2026-12-15T12:00:00.000Z', '2026-12-15T12:30:00.000Z', 2, 99, 4, 2),
  ('e2',       '00000000-0000-0000-0023-0000000e0002', '00000000-0000-0000-0023-0000000c0001',
   '2026-12-10T12:00:00.000Z', '2026-12-15T12:05:00.000Z', 2, 4, 4, 2),
  ('e3',       '00000000-0000-0000-0023-0000000e0003', '00000000-0000-0000-0023-0000000c00b1',
   '2026-12-10T12:00:00.000Z', '2026-12-15T12:00:00.000Z', 2, 4, 3, 2),
  ('e4',       '00000000-0000-0000-0023-0000000e0004', '00000000-0000-0000-0023-0000000c00ff',
   null,                       '2026-12-15T12:00:00.000Z', 1, 1, 3, 0),
  ('e5',       '00000000-0000-0000-0023-0000000e0005', '00000000-0000-0000-0023-0000000c0002',
   null,                       '2026-12-15T12:00:00.000Z', 1, 1, 1, 0),
  ('e6',       '00000000-0000-0000-0023-0000000e0006', '00000000-0000-0000-0023-0000000c0003',
   null,                       '2026-12-15T12:00:00.000Z', 1, 1, 3, 0),
  ('e7',       '00000000-0000-0000-0023-0000000e0007', '00000000-0000-0000-0023-0000000c0004',
   null,                       '2026-12-15T12:00:00.000Z', 1, 1, 5, 0),
  ('e8',       '00000000-0000-0000-0023-0000000e0008', '00000000-0000-0000-0023-0000000c0005',
   '2026-12-10T12:00:00.123Z', '2026-12-15T12:00:00.000Z', 2, 4, 3, 2),
  ('e9',       '00000000-0000-0000-0023-0000000e0009', '00000000-0000-0000-0023-0000000c0006',
   null,                       '2026-12-15T12:00:00.000Z', 1, 1, 3, 0),
  ('e10',      '00000000-0000-0000-0023-0000000e0010', '00000000-0000-0000-0023-0000000c0006',
   '2026-12-15T12:00:00.000Z', '2026-12-15T12:10:00.000Z', 2, 2, 3, 1)
) v(name, id, card_id, expected, reviewed_at, state, reps, rating, prev_state);

insert into events (name, payload) values
  ('no_expected',    (select payload #- '{0,expected_last_review}' from events where name = 'e5')),
  ('no_last_review', (select payload #- '{0,card,last_review}' from events where name = 'e5'));

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- CA-19 at the database level: one event applied updates the card and writes one log with the event id.
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e1')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0001'::uuid, 'applied'::text) $$,
  'an event on a card at the expected base is applied');
select results_eq(
  $$ select state, reps, last_review, due from cards where id = '00000000-0000-0000-0023-0000000c0001' $$,
  $$ values (2::smallint, 4, '2026-12-15 12:00+00'::timestamptz, '2026-12-18 12:00+00'::timestamptz) $$,
  'the card holds the state sent in the event');
select results_eq(
  $$ select id, rating, state, reviewed_at from review_logs where card_id = '00000000-0000-0000-0023-0000000c0001' $$,
  $$ values ('00000000-0000-0000-0023-0000000e0001'::uuid, 3::smallint, 2::smallint,
             '2026-12-15 12:00+00'::timestamptz) $$,
  'one review log with id = event id, the rating and the instant of the review');

-- CA-20: idempotency by the event id.
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e1_retry')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0001'::uuid, 'already_applied'::text) $$,
  'an event whose id is already logged is already_applied');
select is((select count(*) from review_logs where card_id = '00000000-0000-0000-0023-0000000c0001'), 1::bigint,
          'the repeated event writes no second log');
select is((select reps from cards where id = '00000000-0000-0000-0023-0000000c0001'), 4,
          'the repeated event does not change the card');

-- CA-21: an event computed over an old base is refused.
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e2')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0002'::uuid, 'stale'::text) $$,
  'an event whose expected_last_review differs from the card is stale');
select is_empty($$ select 1 from review_logs where id = '00000000-0000-0000-0023-0000000e0002' $$,
                'a stale event writes no log');
select results_eq(
  $$ select reps, last_review from cards where id = '00000000-0000-0000-0023-0000000c0001' $$,
  $$ values (4, '2026-12-15 12:00+00'::timestamptz) $$,
  'a stale event does not change the card');

-- CA-22 and CA-23: another user's card and a missing card.
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e3')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0003'::uuid, 'not_found'::text) $$,
  'an event on a card of B is not_found for A');
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e4')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0004'::uuid, 'not_found'::text) $$,
  'an event on a missing card is not_found');

select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e5')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0005'::uuid, 'applied'::text) $$,
  'a never reviewed card is matched by expected_last_review null');
select results_eq(
  $$ select event_id, status from apply_review_events((select payload from events where name = 'e8')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0008'::uuid, 'applied'::text) $$,
  'expected_last_review is compared in milliseconds (the stored microseconds do not make it stale)');

-- Events of the same card are chained in the given order (offline sync, SPEC-021).
select results_eq(
  $$ select event_id, status from apply_review_events(
       (select payload from events where name = 'e9') || (select payload from events where name = 'e10')) $$,
  $$ values ('00000000-0000-0000-0023-0000000e0009'::uuid, 'applied'::text),
            ('00000000-0000-0000-0023-0000000e0010'::uuid, 'applied'::text) $$,
  'two chained events of one card are applied in order, the second over the result of the first');
select results_eq(
  $$ select state, reps, last_review from cards where id = '00000000-0000-0000-0023-0000000c0006' $$,
  $$ values (2::smallint, 2, '2026-12-15 12:10+00'::timestamptz) $$,
  'the card ends with the state of the last event');

-- CA-23: a check violation in the second event undoes the first.
select throws_ok(
  $$ select * from apply_review_events(
       (select payload from events where name = 'e6') || (select payload from events where name = 'e7')) $$,
  '23514', null, 'a rating of 5 in the second event fails with 23514');
select is_empty($$ select 1 from review_logs where id in ('00000000-0000-0000-0023-0000000e0006',
                                                          '00000000-0000-0000-0023-0000000e0007') $$,
                'no log of the failed batch is left');
select ok((select reps = 0 and state = 0 and last_review is null from cards
           where id = '00000000-0000-0000-0023-0000000c0003'),
          'the card of the first event of the failed batch is unchanged');

-- CA-23: malformed input.
select throws_ok(format('select * from apply_review_events(%L::jsonb)', v.payload), '22023', null, v.description)
from (values (null::text, 'a null input fails with 22023'),
             ('{}',       'an object input fails with 22023'),
             ('[]',       'an empty array fails with 22023'),
             ('[1]',      'an event that is not an object fails with 22023')) v(payload, description);
select throws_ok($$ select * from apply_review_events((select payload from events where name = 'no_expected')) $$,
                 '22023', null, 'an event without expected_last_review fails with 22023');
select throws_ok($$ select * from apply_review_events((select payload from events where name = 'no_last_review')) $$,
                 '22023', null, 'an event whose card has no last_review fails with 22023');

reset role;

-- Checked as owner: the card of B was not touched by A.
select results_eq(
  $$ select reps, last_review from cards where id = '00000000-0000-0000-0023-0000000c00b1' $$,
  $$ values (3, '2026-12-10 12:00+00'::timestamptz) $$,
  'the card of B is unchanged after the event of A');
select is_empty($$ select 1 from review_logs where id in ('00000000-0000-0000-0023-0000000e0003',
                                                          '00000000-0000-0000-0023-0000000e0004') $$,
                'not_found events write no log');

select * from finish();
rollback;
