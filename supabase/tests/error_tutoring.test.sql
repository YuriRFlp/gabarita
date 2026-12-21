-- Error tutor: the error_tutoring request type and import_error_tutoring (SPEC-018, CA-16 and CA-17).
begin;

create extension if not exists pgtap with schema extensions;

select plan(52);

-- Fictitious users A = ...0a and B = ...0b exist in auth.users: personal rows reference it (SPEC-007).
-- C = ...0c stands for the rows a real database already has (the owner's), so no assertion may count them.
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000c', 'c@error-tutoring.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000a', 'a@error-tutoring.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@error-tutoring.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- CA-17: enum value, catalog and privileges.
select ok('error_tutoring' = any (enum_range(null::ai_request_type)::text[]),
          'ai_request_type has the value error_tutoring');
select has_function('public', 'import_error_tutoring', array['uuid', 'jsonb'],
                    'import_error_tutoring(uuid, jsonb) exists');
select is((select prosecdef from pg_proc where oid = 'public.import_error_tutoring(uuid, jsonb)'::regprocedure),
          false, 'import_error_tutoring is security invoker');
select is((select proconfig from pg_proc where oid = 'public.import_error_tutoring(uuid, jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'import_error_tutoring has a fixed search_path');
select is((select pg_get_function_result('public.import_error_tutoring(uuid, jsonb)'::regprocedure)),
          'integer', 'import_error_tutoring returns integer');
select isnt(obj_description('public.import_error_tutoring(uuid, jsonb)'::regprocedure, 'pg_proc'), null,
            'import_error_tutoring has a comment');
select ok(has_function_privilege('authenticated', 'public.import_error_tutoring(uuid, jsonb)', 'execute'),
          'authenticated may execute import_error_tutoring');
select ok(not has_function_privilege(r.role, 'public.import_error_tutoring(uuid, jsonb)', 'execute'),
          format('%s has no execute privilege on import_error_tutoring', r.role))
from (values ('anon'), ('service_role')) r(role);
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.import_error_tutoring(uuid, jsonb)'::regprocedure and a.grantee = 0),
          'PUBLIC has no execute privilege on import_error_tutoring');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000001', '[]') $$, '42501', null,
                 'anon cannot execute import_error_tutoring');
reset role;

-- Controlled data. Subtopics s1 and s2 are fictitious, in the seeded topic banco_dados.
-- Requests ...0018-...: 01 main import (A), 02 empty list (A), 03 failing card (A), 04 other type (A),
-- 05 imported (A), 06 discarded (A), 07 of B, 08 malformed input (A), 09 invalid uuid (A).
insert into subtopics (id, topic_id, name) values
  ('00000000-0000-0000-0018-0000000005a1', 'banco_dados', 'Subtópico fictício do tutor 1'),
  ('00000000-0000-0000-0018-0000000005a2', 'banco_dados', 'Subtópico fictício do tutor 2');

insert into ai_requests (id, user_id, type, mode, prompt, status, imported_at) values
  ('00000000-0000-0000-0018-000000000001', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000002', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000003', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000004', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000005', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'imported', '2026-12-01 12:00+00'),
  ('00000000-0000-0000-0018-000000000006', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'discarded', null),
  ('00000000-0000-0000-0018-000000000007', '00000000-0000-0000-0000-00000000000b', 'error_tutoring', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000008', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'awaiting_response', null),
  ('00000000-0000-0000-0018-000000000009', '00000000-0000-0000-0000-00000000000a', 'error_tutoring', 'manual', 'p', 'awaiting_response', null);

-- The reference tables must come out of every call unchanged (CA-15).
create temp table reference_before as
  select (select count(*) from questions) as questions, (select count(*) from papers) as papers,
         (select count(*) from question_topics) as question_topics, (select count(*) from subtopics) as subtopics;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- CA-17: requests that are not open error tutorings of the caller.
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-0000000000ff', '[]') $$, 'GB001', null,
                 'a missing request fails with GB001');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000004', '[]') $$, 'GB001', null,
                 'a request of another type fails with GB001');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000005', '[]') $$, 'GB001', null,
                 'an imported request fails with GB001');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000006', '[]') $$, 'GB001', null,
                 'a discarded request fails with GB001');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000007', '[]') $$, 'GB001', null,
                 'a request of another user fails with GB001');
select throws_ok($$ select import_error_tutoring(null, '[]') $$, 'GB001', null, 'a null request id fails with GB001');

-- CA-17: malformed p_cards.
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008', '{}') $$, '22023', null,
                 'an object instead of a list fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008', '"cards"') $$, '22023', null,
                 'a string instead of a list fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008', 'null') $$, '22023', null,
                 'a JSON null fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008', null) $$, '22023', null,
                 'a SQL null fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008', '[1]') $$, '22023', null,
                 'a card that is not an object fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"front": "f", "back": "v"}]') $$, '22023', null,
                 'a card without subtopic_id fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "back": "v"}]') $$, '22023', null,
                 'a card without front fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f"}]') $$, '22023', null,
                 'a card without back fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": null, "back": "v"}]') $$,
                 '22023', null, 'a card with a null front fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f", "back": 7}]') $$,
                 '22023', null, 'a card with a non-text back fails with 22023');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000008',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f", "back": "v"},
                      {"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f"}]') $$,
                 '22023', null, 'a malformed second card fails with 22023 after a valid first one');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0018-000000000008'),
          'awaiting_response', 'the request stays open after the malformed calls');

-- CA-16: one failing card undoes the whole call.
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000003',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f1", "back": "v1"},
                      {"subtopic_id": "00000000-0000-0000-0018-0000000005ff", "front": "f2", "back": "v2"}]') $$,
                 '23503', null, 'a card with an unknown subtopic fails with 23503');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0018-000000000003'),
          'awaiting_response', 'the request stays open after the failed import');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000009',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f1", "back": "v1"},
                      {"subtopic_id": "not-a-uuid", "front": "f2", "back": "v2"}]') $$,
                 '22P02', null, 'a card with an invalid uuid fails with 22P02');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0018-000000000009'),
          'awaiting_response', 'the request stays open after the invalid uuid');
select is_empty($$ select 1 from cards $$, 'no card was written by the failed calls');

-- CA-16 and CA-17: a successful import of three cards, in the given order.
select is(import_error_tutoring('00000000-0000-0000-0018-000000000001',
            '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a2", "front": "Frente 1", "back": "Verso 1 (Fonte: Norma X, 1.1)"},
              {"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "Frente 2", "back": "Verso 2 (Fonte não confirmada)"},
              {"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "Frente 3", "back": "Verso 3"}]'),
          3, 'the import returns the number of cards written');

select results_eq(
  $$ select user_id, type::text, question_id, subtopic_id, front, back, source::text from cards order by created_at $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, 'concept', null::uuid,
             '00000000-0000-0000-0018-0000000005a2'::uuid, 'Frente 1', 'Verso 1 (Fonte: Norma X, 1.1)', 'ai_manual'),
            ('00000000-0000-0000-0000-00000000000a'::uuid, 'concept', null::uuid,
             '00000000-0000-0000-0018-0000000005a1'::uuid, 'Frente 2', 'Verso 2 (Fonte não confirmada)', 'ai_manual'),
            ('00000000-0000-0000-0000-00000000000a'::uuid, 'concept', null::uuid,
             '00000000-0000-0000-0018-0000000005a1'::uuid, 'Frente 3', 'Verso 3', 'ai_manual') $$,
  'the cards are concept, ai_manual, without question, owned by A and ordered by created_at as sent');
select is((select count(*) from cards
           where state = 0 and reps = 0 and lapses = 0 and stability = 0 and difficulty = 0 and elapsed_days = 0
             and scheduled_days = 0 and learning_steps = 0 and last_review is null and not suspended),
          3::bigint, 'the cards have the default FSRS state of a new card');
select results_eq(
  $$ select extract(epoch from created_at - min(created_at) over ()) * 1000 from cards order by created_at $$,
  $$ values (0::numeric), (1::numeric), (2::numeric) $$,
  'created_at grows by 1 ms per card in the order sent');
select results_eq(
  $$ select status::text, imported_at = (select min(created_at) from cards) from ai_requests
     where id = '00000000-0000-0000-0018-000000000001' $$,
  $$ values ('imported', true) $$,
  'the request is imported, with imported_at set');

-- CA-16: importing the same request twice.
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000001',
                    '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "f", "back": "v"}]') $$,
                 'GB001', null, 'importing the same request again fails with GB001');
select is((select count(*) from cards), 3::bigint, 'the second import wrote no card');

-- CA-17: an empty list only closes the request.
select is(import_error_tutoring('00000000-0000-0000-0018-000000000002', '[]'), 0,
          'an empty list returns 0');
select results_eq(
  $$ select status::text, imported_at is not null from ai_requests where id = '00000000-0000-0000-0018-000000000002' $$,
  $$ values ('imported', true) $$,
  'an empty list closes the request');
select is((select count(*) from cards), 3::bigint, 'an empty list writes no card');

-- CA-17: B neither sees the cards of A nor imports A's request.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select is_empty($$ select 1 from cards $$, 'B sees none of the cards of A');
select throws_ok($$ select import_error_tutoring('00000000-0000-0000-0018-000000000003', '[]') $$, 'GB001', null,
                 'B cannot import an open request of A');
select is(import_error_tutoring('00000000-0000-0000-0018-000000000007',
            '[{"subtopic_id": "00000000-0000-0000-0018-0000000005a1", "front": "Frente B", "back": "Verso B"}]'),
          1, 'B imports its own request');
select results_eq($$ select user_id, front from cards $$,
                  $$ values ('00000000-0000-0000-0000-00000000000b'::uuid, 'Frente B') $$,
                  'B sees only its own card');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select count(*) from cards), 3::bigint, 'A still sees only its three cards');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0018-000000000003'),
          'awaiting_response', 'the request of A that B tried to import stays open');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$ select 1 from cards $$, 'anon reads no card');
reset role;

-- CA-15: no reference row changed.
select results_eq(
  $$ select (select count(*) from questions), (select count(*) from papers),
            (select count(*) from question_topics), (select count(*) from subtopics) $$,
  $$ select questions, papers, question_topics, subtopics from reference_before $$,
  'questions, papers, question_topics and subtopics are unchanged');

select * from finish();
rollback;
