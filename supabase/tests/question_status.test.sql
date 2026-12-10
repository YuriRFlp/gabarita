-- Outdated questions and answer key status (SPEC-006 Amendment 1, § 10.6: CA-62, CA-66, CA-69).
begin;

create extension if not exists pgtap with schema extensions;

select plan(64);

-- Personal rows need an existing user (SPEC-007).
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@question-status.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@question-status.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- CA-69: structure
select has_type('public', 'answer_key_status', 'answer_key_status exists');
select enum_has_labels('public', 'answer_key_status', array['preliminary', 'final'], 'answer_key_status labels');
select col_type_is('public', 'papers', 'answer_key_status', 'answer_key_status',
                   'papers.answer_key_status is answer_key_status');
select col_not_null('public', 'papers', 'answer_key_status', 'papers.answer_key_status is not null');
select col_default_is('public', 'papers', 'answer_key_status', 'final', 'papers.answer_key_status defaults to final');
select isnt(col_description('public.papers'::regclass,
                            (select attnum from pg_attribute
                             where attrelid = 'public.papers'::regclass and attname = 'answer_key_status')),
            null, 'papers.answer_key_status has a comment');

select col_type_is('public', 'questions', 'outdated_reason', 'text', 'questions.outdated_reason is text');
select col_is_null('public', 'questions', 'outdated_reason', 'questions.outdated_reason is nullable');
select col_type_is('public', 'questions', 'outdated_replaced_by', 'text', 'questions.outdated_replaced_by is text');
select col_is_null('public', 'questions', 'outdated_replaced_by', 'questions.outdated_replaced_by is nullable');
select col_type_is('public', 'questions', 'outdated_at', 'timestamp with time zone',
                   'questions.outdated_at is timestamptz');
select col_is_null('public', 'questions', 'outdated_at', 'questions.outdated_at is nullable');
select isnt(col_description('public.questions'::regclass,
                            (select attnum from pg_attribute
                             where attrelid = 'public.questions'::regclass and attname = 'outdated_at')),
            null, 'questions.outdated_at has a comment');
select isnt_empty($$ select 1 from pg_constraint where conrelid = 'public.questions'::regclass
                     and conname = 'questions_outdated_complete' and contype = 'c' $$,
                  'questions_outdated_complete exists');

-- CA-69: a paper inserted without the new column is final.
insert into papers (id, exam_board_id, agency, year, position)
values ('00000000-0000-0000-0002-0000000000d1', 'fcc', 'TRT-ST', 2015, 'Analista');
select is((select answer_key_status::text from papers where id = '00000000-0000-0000-0002-0000000000d1'),
          'final', 'a paper without answer_key_status is final');
select throws_ok($$ insert into papers (exam_board_id, agency, year, position, answer_key_status)
                    values ('fcc', 'TRT-ST', 2016, 'Analista', null) $$,
                 '23502', null, 'a null answer_key_status fails with 23502');
select throws_ok($$ insert into papers (exam_board_id, agency, year, position, answer_key_status)
                    values ('fcc', 'TRT-ST', 2017, 'Analista', 'provisional') $$,
                 '22P02', null, 'an unknown answer_key_status fails with 22P02');

-- CA-69: questions_outdated_complete and the length checks (as the table owner)
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_reason)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', 'Norma fictícia substituída') $$,
                 '23514', null, 'only outdated_reason fails with 23514');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_replaced_by)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', 'NF-1:2022') $$,
                 '23514', null, 'only outdated_replaced_by fails with 23514');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_at)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', now()) $$,
                 '23514', null, 'only outdated_at fails with 23514');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_reason,
                                          outdated_replaced_by)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', 'Motivo', 'NF-1:2022') $$,
                 '23514', null, 'reason and replaced_by without outdated_at fails with 23514');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_reason,
                                          outdated_at)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', 'Motivo', now()) $$,
                 '23514', null, 'reason and outdated_at without replaced_by fails with 23514');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source, outdated_reason,
                                          outdated_replaced_by, outdated_at)
                    values ('cebraspe', 'true_false', 'x', 'C', 'user', '', 'NF-1:2022', now()) $$,
                 '23514', null, 'an empty outdated_reason fails with 23514');
select throws_ok(format($$ insert into questions (exam_board_id, format, statement, answer_key, source,
                                                 outdated_reason, outdated_replaced_by, outdated_at)
                           values ('cebraspe', 'true_false', 'x', 'C', 'user', %L, 'NF-1:2022', now()) $$,
                        repeat('m', 501)),
                 '23514', null, 'an outdated_reason of 501 characters fails with 23514');
select throws_ok(format($$ insert into questions (exam_board_id, format, statement, answer_key, source,
                                                 outdated_reason, outdated_replaced_by, outdated_at)
                           values ('cebraspe', 'true_false', 'x', 'C', 'user', 'Motivo', %L, now()) $$,
                        repeat('n', 201)),
                 '23514', null, 'an outdated_replaced_by of 201 characters fails with 23514');
select lives_ok(format($$ insert into questions (exam_board_id, format, statement, answer_key, source,
                                                outdated_reason, outdated_replaced_by, outdated_at)
                          values ('cebraspe', 'true_false', 'st-limits', 'C', 'user', %L, %L, now()) $$,
                       repeat('m', 500), repeat('n', 200)),
                'the limits (500 and 200 characters) with outdated_at are accepted');
select lives_ok($$ insert into questions (exam_board_id, format, statement, answer_key, annulled, source,
                                         outdated_reason, outdated_replaced_by, outdated_at)
                   values ('cebraspe', 'true_false', 'st-annulled', null, true, 'user', 'Motivo', 'NF-1:2022', now()) $$,
                'an annulled question can also be outdated (independent marks)');
select throws_ok($$ update questions set outdated_at = null where statement = 'st-limits' $$,
                 '23514', null, 'clearing only outdated_at of a marked question fails with 23514');
select lives_ok($$ update questions set outdated_reason = null, outdated_replaced_by = null, outdated_at = null
                   where statement = 'st-limits' $$,
                'clearing the three columns together is accepted');

-- CA-62 and CA-69: import_question_batch keeps its signature and reads the new keys.
select has_function('public', 'import_question_batch', array['uuid', 'jsonb', 'jsonb'],
                    'import_question_batch(uuid, jsonb, jsonb) still exists');
select is((select count(*) from pg_proc where proname = 'import_question_batch'
           and pronamespace = 'public'::regnamespace), 1::bigint, 'there is no second overload');
select is((select prosecdef from pg_proc where oid = 'public.import_question_batch(uuid, jsonb, jsonb)'::regprocedure),
          false, 'import_question_batch is still security invoker');
select is((select proconfig from pg_proc where oid = 'public.import_question_batch(uuid, jsonb, jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'import_question_batch keeps its fixed search_path');
select ok(not has_function_privilege('anon', 'public.import_question_batch(uuid, jsonb, jsonb)', 'execute'),
          'anon still has no execute privilege');
select ok(not has_function_privilege('authenticated', 'public.import_question_batch(uuid, jsonb, jsonb)', 'execute'),
          'authenticated has no execute privilege (SPEC-007)');

-- Requests ...0008-...: 01 L2, 02 batch without the new keys, 03 partial outdated mark.
insert into ai_requests (id, user_id, type, mode, prompt, status) values
  ('00000000-0000-0000-0008-000000000001', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0008-000000000002', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0008-000000000003', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response');

create temp table batch_results (label text primary key, paper_id uuid, imported_count int);
grant all on batch_results to authenticated;

-- L2: a fictitious paper with a preliminary key; question 42 is outdated (marked_on 2026-11-30, midnight in
-- Brasília, already converted by the data layer) and also annulled.
create temp table l2 (paper jsonb, questions jsonb);
insert into l2 values (
  '{"exam_board_id": "fcc", "agency": "TRT-97", "agency_kind": "court", "year": 2015,
    "position": "Analista Judiciário - TI", "exam_id": null, "source_url": "https://exemplo.gov.br/l2.pdf",
    "answer_key_status": "preliminary"}',
  '[{"number": 41, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício L2 41",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}],
     "answer_key": "B", "annulled": false, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:test-l2-41",
     "outdated_reason": null, "outdated_replaced_by": null, "outdated_at": null,
     "topics": [{"topic_id": "banco_dados", "subtopic_id": null}]},
    {"number": 42, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício L2 42",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}],
     "answer_key": null, "annulled": true, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:test-l2-42",
     "outdated_reason": "Cobra a versão 2013 da norma fictícia NF-1", "outdated_replaced_by": "NF-1:2022",
     "outdated_at": "2026-11-30T00:00:00-03:00",
     "topics": [{"topic_id": "redes", "subtopic_id": null}]},
    {"number": 43, "exam_board_id": "fcc", "format": "true_false", "base_text": null,
     "statement": "Enunciado fictício L2 43", "options": null,
     "answer_key": "E", "annulled": false, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:test-l2-43",
     "outdated_reason": null, "outdated_replaced_by": null, "outdated_at": null,
     "topics": [{"topic_id": "redes", "subtopic_id": null}]}]'
);
grant select on l2 to authenticated;

-- The application cannot write the bank (SPEC-007): the function runs as the database owner here.
select lives_ok($$ insert into batch_results
                   select 'l2', * from import_question_batch('00000000-0000-0000-0008-000000000001',
                                                            (select paper from l2), (select questions from l2)) $$,
                'A imports L2');
select is((select imported_count from batch_results where label = 'l2'), 3, 'the function reports 3 questions');
select is((select p.answer_key_status::text from papers p join batch_results r on r.paper_id = p.id
           where r.label = 'l2'),
          'preliminary', 'L2 stores papers.answer_key_status = preliminary');
select results_eq(
  $$ select q.number, q.annulled, q.outdated_reason, q.outdated_replaced_by, q.outdated_at
     from questions q join batch_results r on r.paper_id = q.paper_id where r.label = 'l2' order by q.number $$,
  $$ values (41, false, null::text, null::text, null::timestamptz),
            (42, true, 'Cobra a versão 2013 da norma fictícia NF-1', 'NF-1:2022',
             timestamp '2026-11-30 00:00' at time zone 'America/Sao_Paulo'),
            (43, false, null, null, null) $$,
  'question 42 has the three outdated columns (midnight in Brasília); the others have them null');

-- The batch shape of SPEC-006 § 5.3, without any of the new keys, is still accepted.
select lives_ok($$ insert into batch_results
                   select 'old_shape', * from import_question_batch('00000000-0000-0000-0008-000000000002',
     '{"exam_board_id": "fcc", "agency": "TRT-96", "agency_kind": "other", "year": 2024, "position": "Analista",
       "exam_id": null, "source_url": "https://exemplo.gov.br/old.pdf"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Formato antigo",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-old-shape-1",
        "topics": [{"topic_id": "redes", "subtopic_id": null}]}]') $$,
                'a batch without answer_key_status or outdated keys is accepted');
select results_eq(
  $$ select p.answer_key_status::text, q.outdated_reason, q.outdated_replaced_by, q.outdated_at
     from papers p join questions q on q.paper_id = p.id join batch_results r on r.paper_id = p.id
     where r.label = 'old_shape' $$,
  $$ values ('final'::text, null::text, null::text, null::timestamptz) $$,
  'without the new keys the paper is final and the question is not outdated');

-- A partial outdated mark in the middle of a batch undoes everything.
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0008-000000000003',
     '{"exam_board_id": "fcc", "agency": "TRT-95", "agency_kind": "court", "year": 2024, "position": "Analista",
       "exam_id": null, "source_url": "https://exemplo.gov.br/partial.pdf", "answer_key_status": "final"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Parcial 1",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-partial-1", "topics": []},
       {"number": 2, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Parcial 2",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-partial-2", "outdated_reason": "Só o motivo",
        "outdated_replaced_by": null, "outdated_at": null, "topics": []}]') $$,
                 '23514', null, 'a batch with a partial outdated mark fails with 23514');
select is_empty($$ select 1 from papers where agency = 'TRT-95' $$, 'the failed batch left no paper');
select is_empty($$ select 1 from questions where content_hash in ('v1:test-partial-1', 'v1:test-partial-2') $$,
                'the failed batch left no question');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0008-000000000003'),
          'awaiting_response', 'the request of the failed batch stays awaiting_response');
reset role;

-- v_question_coverage: same columns plus "outdated" at the end.
select is(
  (select array_agg(attname::text || ' ' || format_type(atttypid, atttypmod) order by attnum) from pg_attribute
   where attrelid = 'public.v_question_coverage'::regclass and attnum > 0),
  array['topic_id text', 'exam_board_id text', 'agency_kind agency_kind', 'source content_source',
        'annulled boolean', 'reviewed boolean', 'question_count integer', 'outdated boolean'],
  'v_question_coverage keeps its columns and appends outdated boolean');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'public.v_question_coverage'::regclass),
          'v_question_coverage keeps security_invoker = true');

-- Controlled coverage data, board aocp only: two current and one outdated question in redes.
insert into questions (id, exam_board_id, format, statement, answer_key, source,
                       outdated_reason, outdated_replaced_by, outdated_at) values
  ('00000000-0000-0000-0003-0000000000f1', 'aocp', 'true_false', 'st cov 1', 'C', 'user', null, null, null),
  ('00000000-0000-0000-0003-0000000000f2', 'aocp', 'true_false', 'st cov 2', 'E', 'user', null, null, null),
  ('00000000-0000-0000-0003-0000000000f3', 'aocp', 'true_false', 'st cov 3', 'C', 'user',
   'Norma fictícia substituída', 'NF-2:2024', now());
insert into question_topics (question_id, topic_id) values
  ('00000000-0000-0000-0003-0000000000f1', 'redes'),
  ('00000000-0000-0000-0003-0000000000f2', 'redes'),
  ('00000000-0000-0000-0003-0000000000f3', 'redes');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select set_eq(
  $$ select topic_id, annulled, outdated, question_count from v_question_coverage where exam_board_id = 'aocp' $$,
  $$ values ('redes'::text, false, false, 2), ('redes', false, true, 1) $$,
  'coverage also groups by outdated');
reset role;

-- CA-66: v_topic_performance ignores answers to outdated questions.
select is(
  (select array_agg(attname::text || ' ' || format_type(atttypid, atttypmod) order by attnum) from pg_attribute
   where attrelid = 'public.v_topic_performance'::regclass and attnum > 0),
  array['user_id uuid', 'topic_id text', 'answered bigint', 'firm_correct bigint', 'mastery_rate numeric'],
  'v_topic_performance keeps column order and types');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'public.v_topic_performance'::regclass),
          'v_topic_performance keeps security_invoker = true');

-- Two questions: p1 only in storage_backup; p2 in storage_backup and monitoramento.
-- A: p1 = 4 answers (3 firm hits, 1 miss); p2 = 3 certain hits. B: p2 = 2 certain hits.
insert into questions (id, exam_board_id, format, statement, answer_key, source) values
  ('00000000-0000-0000-0003-0000000000a1', 'cebraspe', 'true_false', 'st perf 1', 'C', 'user'),
  ('00000000-0000-0000-0003-0000000000a2', 'cebraspe', 'true_false', 'st perf 2', 'C', 'user');
insert into question_topics (question_id, topic_id) values
  ('00000000-0000-0000-0003-0000000000a1', 'storage_backup'),
  ('00000000-0000-0000-0003-0000000000a2', 'storage_backup'),
  ('00000000-0000-0000-0003-0000000000a2', 'monitoramento');
insert into answers (user_id, question_id, answer, correct, confidence, answered_at)
select u, q, a.answer, a.correct, a.confidence::confidence_level, now() - interval '1 day'
from (values
  ('00000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0003-0000000000a1'::uuid, 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a1', 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a1', 'C', true, 'doubt'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a1', 'E', false, 'certain'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a2', 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a2', 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000a2', 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0003-0000000000a2', 'C', true, 'certain'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0003-0000000000a2', 'C', true, 'certain')
) a(u, q, answer, correct, confidence);

create temp table answers_before as
select id, user_id, question_id, answer, correct, confidence, answered_at from answers
where question_id in ('00000000-0000-0000-0003-0000000000a1', '00000000-0000-0000-0003-0000000000a2');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select set_eq(
  $$ select topic_id, answered, firm_correct, mastery_rate from v_topic_performance
     where topic_id in ('storage_backup', 'monitoramento') $$,
  $$ values ('storage_backup'::text, 7::bigint, 6::bigint, 0.857::numeric),
            ('monitoramento', 3::bigint, 3::bigint, 1.000::numeric) $$,
  'before the mark, A counts the answers to both questions');

-- The application cannot mark a question any more; the owner does it from the database (SPEC-006 amendment 2).
select throws_ok($$ update questions set outdated_at = now() where id = '00000000-0000-0000-0003-0000000000a2' $$,
                 '42501', null, 'an authenticated user cannot mark a question as outdated');
reset role;
select isnt_empty($$ update questions set outdated_reason = 'Cobra a norma fictícia NF-3 revogada',
                                          outdated_replaced_by = 'NF-3:2025', outdated_at = now()
                     where id = '00000000-0000-0000-0003-0000000000a2' returning 1 $$,
                  'the database owner marks the question as outdated');
set local role authenticated;
select set_eq(
  $$ select topic_id, answered, firm_correct, mastery_rate from v_topic_performance
     where topic_id in ('storage_backup', 'monitoramento') $$,
  $$ values ('storage_backup'::text, 4::bigint, 3::bigint, 0.750::numeric) $$,
  'marked: answers to the outdated question count neither in answered nor in firm_correct');
select is((select count(*) from v_topic_performance where user_id <> auth.uid()), 0::bigint,
          'A still does not see B rows in v_topic_performance');
reset role;

select is_empty($$ select 1 from v_topic_performance
                   where user_id = '00000000-0000-0000-0000-00000000000b'
                     and topic_id in ('storage_backup', 'monitoramento') $$,
                'B, who only answered the outdated question, has no row in those topics');
select set_eq(
  $$ select id, user_id, question_id, answer, correct, confidence, answered_at from answers
     where question_id in ('00000000-0000-0000-0003-0000000000a1', '00000000-0000-0000-0003-0000000000a2') $$,
  $$ select * from answers_before $$,
  'marking the question neither deletes nor changes the answer rows');

select isnt_empty($$ update questions set outdated_reason = null, outdated_replaced_by = null, outdated_at = null
                     where id = '00000000-0000-0000-0003-0000000000a2' returning 1 $$,
                  'the database owner unmarks the question');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select set_eq(
  $$ select topic_id, answered, firm_correct, mastery_rate from v_topic_performance
     where topic_id in ('storage_backup', 'monitoramento') $$,
  $$ values ('storage_backup'::text, 7::bigint, 6::bigint, 0.857::numeric),
            ('monitoramento', 3::bigint, 3::bigint, 1.000::numeric) $$,
  'unmarked: the answers count again');
reset role;

select is((select answered from v_topic_performance
           where user_id = '00000000-0000-0000-0000-00000000000b' and topic_id = 'monitoramento'),
          2::bigint, 'unmarked: the answers of B count again');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$ select 1 from v_topic_performance $$, 'anon reads nothing from v_topic_performance');
select is_empty($$ select 1 from v_question_coverage $$, 'anon reads nothing from v_question_coverage');
select throws_ok($$ update questions set outdated_reason = 'x', outdated_replaced_by = 'y', outdated_at = now()
                   where id = '00000000-0000-0000-0003-0000000000a1' $$,
                 '42501', null, 'anon cannot mark a question as outdated');
reset role;
select is((select outdated_at from questions where id = '00000000-0000-0000-0003-0000000000a1'), null,
          'the question anon tried to mark is untouched');

select * from finish();
rollback;
