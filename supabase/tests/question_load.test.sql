-- Owner-run load of exam paper files: papers.source_key and load_exam_paper (SPEC-022, CA-15 to CA-17; ADR-026).
begin;

create extension if not exists pgtap with schema extensions;

select plan(55);

insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@question-load.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- CA-15: papers.source_key
select has_column('public', 'papers', 'source_key', 'papers.source_key exists');
select col_type_is('public', 'papers', 'source_key', 'text', 'papers.source_key is text');
select col_is_null('public', 'papers', 'source_key', 'papers.source_key is nullable');
select col_is_unique('public', 'papers', array['source_key'], 'papers.source_key is unique');
select isnt(col_description('public.papers'::regclass,
                            (select attnum from pg_attribute
                             where attrelid = 'public.papers'::regclass and attname = 'source_key')),
            null, 'papers.source_key has a comment');

select lives_ok($$ insert into papers (exam_board_id, agency, year, position, source_key)
                   values ('fcc', 'TRT-LOAD-1', 2024, 'Analista', 'fcc-trt-load-2024-analista') $$,
                'a kebab-case source_key is accepted');
select lives_ok($$ insert into papers (exam_board_id, agency, year, position, source_key)
                   values ('fcc', 'TRT-LOAD-2', 2024, 'Analista', null) $$,
                'a paper without source_key is accepted');
select lives_ok($$ insert into papers (exam_board_id, agency, year, position, source_key)
                   values ('fcc', 'TRT-LOAD-3', 2024, 'Analista', null) $$,
                'more than one paper may lack source_key');
select throws_ok(format($$ insert into papers (exam_board_id, agency, year, position, source_key)
                           values ('fcc', %L, 2024, 'Analista', %L) $$, 'TRT-BAD-' || v.n, v.key),
                 '23514', null, format('source_key %L fails the check', v.key))
from (values (1, 'FCC-trt-2024'), (2, 'fcc--trt'), (3, '-fcc'), (4, 'fcc-'), (5, 'fcc trt'), (6, 'fcc_trt'),
             (7, ''), (8, 'fcç-trt')) v(n, key);
select throws_ok($$ insert into papers (exam_board_id, agency, year, position, source_key)
                    values ('fcc', 'TRT-LOAD-4', 2024, 'Analista', 'fcc-trt-load-2024-analista') $$,
                 '23505', null, 'a repeated source_key fails with 23505');

-- CA-16: load_exam_paper
select has_function('public', 'load_exam_paper', array['jsonb', 'jsonb'], 'load_exam_paper(jsonb, jsonb) exists');
select is((select prosecdef from pg_proc where oid = 'public.load_exam_paper(jsonb, jsonb)'::regprocedure),
          false, 'load_exam_paper is security invoker');
select is((select proconfig from pg_proc where oid = 'public.load_exam_paper(jsonb, jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'load_exam_paper has a fixed search_path');
select is((select pg_get_function_result('public.load_exam_paper(jsonb, jsonb)'::regprocedure)),
          'TABLE(paper_id uuid, loaded_count integer)', 'load_exam_paper returns (paper_id, loaded_count)');
select ok((select prosrc not like '%ai_requests%' from pg_proc
           where oid = 'public.load_exam_paper(jsonb, jsonb)'::regprocedure),
          'load_exam_paper does not mention ai_requests');

-- CA-17: no API role may execute it.
select ok(not has_function_privilege(r.role, 'public.load_exam_paper(jsonb, jsonb)', 'execute'),
          format('%s has no execute privilege on load_exam_paper', r.role))
from (values ('anon'), ('authenticated'), ('service_role')) r(role);
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.load_exam_paper(jsonb, jsonb)'::regprocedure and a.grantee = 0),
          'PUBLIC has no execute privilege on load_exam_paper');

-- Controlled data: a fictitious preliminary paper with four questions (ADR-025).
insert into subtopics (id, topic_id, name)
values ('00000000-0000-0000-0001-0000000000d1', 'banco_dados', 'Subtópico fictício da carga');
insert into questions (exam_board_id, format, statement, answer_key, source, content_hash)
values ('fcc', 'true_false', 'Questão fictícia já existente', 'C', 'user', 'v1:load-existing');

create temp table ai_before as select count(*) as n, coalesce(max(created_at), 'epoch') as last from ai_requests;
create temp table load_results (label text primary key, paper_id uuid, loaded_count int);

create temp table p1 (paper jsonb, questions jsonb);
insert into p1 values (
  '{"exam_board_id": "fcc", "agency": "TRT-99", "agency_kind": "court", "year": 2025,
    "position": "Analista Judiciário - TI", "exam_id": null, "source_url": "https://exemplo.gov.br/prova.pdf",
    "answer_key_status": "preliminary", "source_key": "fcc-trt99-2025-analista-ti"}',
  '[{"number": 1, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício 1",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}, {"letter": "C", "text": "c"},
                 {"letter": "D", "text": "d"}, {"letter": "E", "text": "e"}],
     "answer_key": "D", "annulled": false, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:load-p1-1",
     "outdated_reason": null, "outdated_replaced_by": null, "outdated_at": null,
     "topics": [{"topic_id": "banco_dados", "subtopic_id": "00000000-0000-0000-0001-0000000000d1"}]},
    {"number": 2, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício 2",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}, {"letter": "C", "text": "c"},
                 {"letter": "D", "text": "d"}, {"letter": "E", "text": "e"}],
     "answer_key": null, "annulled": true, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:load-p1-2",
     "outdated_reason": null, "outdated_replaced_by": null, "outdated_at": null,
     "topics": [{"topic_id": "redes", "subtopic_id": null}]},
    {"number": 3, "exam_board_id": "fcc", "format": "true_false", "base_text": "Texto-base fictício",
     "statement": "Enunciado fictício 3", "options": null,
     "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:load-p1-3",
     "outdated_reason": "Norma fictícia substituída", "outdated_replaced_by": "Norma fictícia 2.0",
     "outdated_at": "2026-03-10T03:00:00.000Z",
     "topics": [{"topic_id": "banco_dados", "subtopic_id": null}, {"topic_id": "redes", "subtopic_id": null}]},
    {"number": 4, "exam_board_id": "fcc", "format": "true_false", "base_text": null,
     "statement": "Enunciado fictício 4", "options": null,
     "answer_key": "E", "annulled": false, "commentary_md": null, "commentary_source": null,
     "source": "past_paper", "content_hash": "v1:load-p1-4",
     "outdated_reason": null, "outdated_replaced_by": null, "outdated_at": null,
     "topics": [{"topic_id": "redes", "subtopic_id": null}]}]'
);
grant select on p1 to anon, authenticated;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from load_exam_paper((select paper from p1), (select questions from p1)) $$,
                 '42501', null, 'anon cannot execute load_exam_paper');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$ select * from load_exam_paper((select paper from p1), (select questions from p1)) $$,
                 '42501', null, 'authenticated cannot execute load_exam_paper');
reset role;

-- Invalid arguments: 22023, nothing written.
select throws_ok($$ select * from load_exam_paper(null, (select questions from p1)) $$,
                 '22023', null, 'a null p_paper fails with 22023');
select throws_ok($$ select * from load_exam_paper((select paper from p1) - 'source_key', (select questions from p1)) $$,
                 '22023', null, 'a p_paper without source_key fails with 22023');
select throws_ok($$ select * from load_exam_paper((select paper from p1), '[]') $$,
                 '22023', null, 'an empty p_questions fails with 22023');
select throws_ok($$ select * from load_exam_paper((select paper from p1), null) $$,
                 '22023', null, 'a null p_questions fails with 22023');
select throws_ok($$ select * from load_exam_paper((select paper from p1), (select questions -> 0 from p1)) $$,
                 '22023', null, 'a p_questions that is not an array fails with 22023');
select is_empty($$ select 1 from papers where source_key = 'fcc-trt99-2025-analista-ti' $$,
                'the refused calls left no paper');

-- Success, as the database owner (postgres).
select lives_ok($$ insert into load_results
                   select 'p1', * from load_exam_paper((select paper from p1), (select questions from p1)) $$,
                'the owner loads the paper');
select is((select loaded_count from load_results where label = 'p1'), 4, 'the function reports 4 questions');
select results_eq(
  $$ select p.exam_board_id, p.agency, p.agency_kind::text, p.year, p.position, p.exam_id, p.source_url,
            p.answer_key_status::text, p.source_key
     from papers p join load_results r on r.paper_id = p.id where r.label = 'p1' $$,
  $$ values ('fcc'::text, 'TRT-99'::text, 'court'::text, 2025, 'Analista Judiciário - TI'::text, null::text,
             'https://exemplo.gov.br/prova.pdf'::text, 'preliminary'::text, 'fcc-trt99-2025-analista-ti'::text) $$,
  'the paper row has the metadata, answer_key_status and source_key');
select results_eq(
  $$ select q.number, q.format::text, q.base_text, q.answer_key, q.annulled, q.source::text, q.content_hash,
            jsonb_array_length(q.options), q.reviewed_at is null
     from questions q join load_results r on r.paper_id = q.paper_id where r.label = 'p1' order by q.number $$,
  $$ values (1, 'multiple_choice'::text, null::text, 'D'::text, false, 'past_paper'::text, 'v1:load-p1-1'::text, 5, true),
            (2, 'multiple_choice', null, null, true, 'past_paper', 'v1:load-p1-2', 5, true),
            (3, 'true_false', 'Texto-base fictício', 'C', false, 'past_paper', 'v1:load-p1-3', null, true),
            (4, 'true_false', null, 'E', false, 'past_paper', 'v1:load-p1-4', null, true) $$,
  'the four questions are linked to the paper with their columns as sent');
select results_eq(
  $$ select q.number, q.outdated_reason, q.outdated_replaced_by, q.outdated_at
     from questions q join load_results r on r.paper_id = q.paper_id where r.label = 'p1' order by q.number $$,
  $$ values (1, null::text, null::text, null::timestamptz),
            (2, null, null, null),
            (3, 'Norma fictícia substituída', 'Norma fictícia 2.0', '2026-03-10 00:00:00-03'::timestamptz),
            (4, null, null, null) $$,
  'outdated_reason, outdated_replaced_by and outdated_at are written as sent');
select results_eq(
  $$ select q.number, qt.topic_id, qt.subtopic_id
     from question_topics qt join questions q on q.id = qt.question_id
     join load_results r on r.paper_id = q.paper_id where r.label = 'p1' order by q.number, qt.topic_id $$,
  $$ values (1, 'banco_dados'::text, '00000000-0000-0000-0001-0000000000d1'::uuid),
            (2, 'redes', null), (3, 'banco_dados', null), (3, 'redes', null), (4, 'redes', null) $$,
  'question_topics has every topic with the resolved subtopic');

-- answer_key_status absent means final, as in import_question_batch.
select lives_ok($$ insert into load_results
                   select 'p2', * from load_exam_paper(
     '{"exam_board_id": "fcc", "agency": "TRT-98", "agency_kind": "other", "year": 2025, "position": "Técnico",
       "exam_id": null, "source_url": null, "source_key": "fcc-trt98-2025-tecnico"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Fictícia P2",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:load-p2-1", "topics": [{"topic_id": "redes", "subtopic_id": null}]}]') $$,
                'a paper without answer_key_status loads');
select is((select p.answer_key_status::text from papers p join load_results r on r.paper_id = p.id
           where r.label = 'p2'), 'final', 'an absent answer_key_status is written as final');

-- Failure: the third question repeats a hash already in the bank; the paper and questions 1 and 2 are undone.
select throws_ok($$ select * from load_exam_paper(
     '{"exam_board_id": "fcc", "agency": "TRT-97", "agency_kind": "court", "year": 2025, "position": "Analista",
       "exam_id": null, "source_url": null, "answer_key_status": "final", "source_key": "fcc-trt97-2025-analista"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Nova 1",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:load-dup-1", "topics": [{"topic_id": "redes", "subtopic_id": null}]},
       {"number": 2, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Nova 2",
        "options": null, "answer_key": "E", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:load-dup-2", "topics": [{"topic_id": "redes", "subtopic_id": null}]},
       {"number": 3, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Repetida",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:load-existing", "topics": [{"topic_id": "redes", "subtopic_id": null}]}]') $$,
                 '23505', null, 'a repeated hash in the third question fails with 23505');
select is_empty($$ select 1 from papers where source_key = 'fcc-trt97-2025-analista' or agency = 'TRT-97' $$,
                'the failed load left no paper');
select is_empty($$ select 1 from questions where content_hash in ('v1:load-dup-1', 'v1:load-dup-2') $$,
                'the failed load left neither question 1 nor question 2');
select is_empty($$ select 1 from question_topics qt join questions q on q.id = qt.question_id
                   where q.statement in ('Nova 1', 'Nova 2') $$, 'the failed load left no question_topics');

-- The same source_key twice: 23505, the first load stays alone.
select throws_ok($$ select * from load_exam_paper((select paper from p1) || '{"agency": "TRT-96"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Outra",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:load-repeat-1", "topics": []}]') $$,
                 '23505', null, 'a source_key already loaded fails with 23505');
select is((select count(*) from papers where source_key = 'fcc-trt99-2025-analista-ti'), 1::bigint,
          'the loaded paper is still there only once');

select results_eq($$ select count(*), coalesce(max(created_at), 'epoch') from ai_requests $$,
                  $$ select n, last from ai_before $$, 'ai_requests is untouched by the loads');

-- CA-17: after the load, authenticated reads the questions and topics; anon reads nothing.
grant select on load_results to anon, authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select count(*) from questions q join load_results r on r.paper_id = q.paper_id where r.label = 'p1'),
          4::bigint, 'authenticated reads the loaded questions');
select is((select count(*) from question_topics qt join questions q on q.id = qt.question_id
           join load_results r on r.paper_id = q.paper_id where r.label = 'p1'),
          5::bigint, 'authenticated reads the loaded question_topics');
select is((select source_key from papers p join load_results r on r.paper_id = p.id where r.label = 'p1'),
          'fcc-trt99-2025-analista-ti', 'authenticated reads the paper with its source_key');
reset role;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$ select 1 from papers $$, 'anon reads no paper');
select is_empty($$ select 1 from questions $$, 'anon reads no question');
select is_empty($$ select 1 from question_topics $$, 'anon reads no question_topics');
reset role;

select * from finish();
rollback;
