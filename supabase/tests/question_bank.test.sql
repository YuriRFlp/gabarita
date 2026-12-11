-- Question bank schema (SPEC-006, CA-19, CA-20, CA-25, CA-44 to CA-48, CA-56, CA-57; ADR-020, ADR-021).
begin;

create extension if not exists pgtap with schema extensions;

select plan(125);

-- Personal rows need an existing user (SPEC-007).
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-00000000000a', 'a@question-bank.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-00000000000b', 'b@question-bank.test', 'authenticated', 'authenticated',
   '00000000-0000-0000-0000-000000000000');

-- CA-44: structure
select has_type('public', 'agency_kind', 'agency_kind exists');
select enum_has_labels('public', 'agency_kind', array['court', 'other'], 'agency_kind labels');
select ok('paper_extraction' = any(enum_range(null::ai_request_type)::text[]),
          'ai_request_type has paper_extraction');

select col_type_is('public', 'papers', 'agency_kind', 'agency_kind', 'papers.agency_kind is agency_kind');
select col_not_null('public', 'papers', 'agency_kind', 'papers.agency_kind is not null');
select col_default_is('public', 'papers', 'agency_kind', 'court', 'papers.agency_kind defaults to court');
select isnt(col_description('public.papers'::regclass,
                            (select attnum from pg_attribute
                             where attrelid = 'public.papers'::regclass and attname = 'agency_kind')),
            null, 'papers.agency_kind has a comment');

select col_type_is('public', 'questions', 'commentary_source', 'content_source',
                   'questions.commentary_source is content_source');
select col_is_null('public', 'questions', 'commentary_source', 'questions.commentary_source is nullable');
select col_type_is('public', 'questions', 'reviewed_at', 'timestamp with time zone',
                   'questions.reviewed_at is timestamptz');
select col_is_null('public', 'questions', 'reviewed_at', 'questions.reviewed_at is nullable');
select col_is_null('public', 'questions', 'answer_key', 'questions.answer_key is nullable');

select col_type_is('public', 'topics', 'court_only', 'boolean', 'topics.court_only is boolean');
select col_not_null('public', 'topics', 'court_only', 'topics.court_only is not null');
select col_default_is('public', 'topics', 'court_only', 'false', 'topics.court_only defaults to false');
select col_type_is('public', 'topics', 'recency_window_years', 'smallint', 'topics.recency_window_years is smallint');
select col_is_null('public', 'topics', 'recency_window_years', 'topics.recency_window_years is nullable');
select throws_ok($$ update topics set recency_window_years = 0 where id = 'redes' $$,
                 '23514', null, 'recency_window_years 0 fails the check');
select throws_ok($$ update topics set recency_window_years = -1 where id = 'redes' $$,
                 '23514', null, 'a negative recency_window_years fails the check');

select has_index('public', 'questions', 'idx_questions_board', array['exam_board_id'],
                 'idx_questions_board indexes questions (exam_board_id)');
select is((select pg_get_expr(i.indpred, i.indrelid) from pg_index i
           where i.indexrelid = 'public.idx_questions_board'::regclass),
          '(NOT annulled)', 'idx_questions_board is partial on not annulled');

select has_table('public', 'external_results', 'external_results exists');
select columns_are('public', 'external_results',
                   array['id', 'user_id', 'topic_id', 'exam_board_id', 'platform', 'question_count', 'correct_count',
                         'guessed_correct_count', 'answered_on', 'created_at'],
                   'external_results has exactly the columns of SPEC-006 § 5.3 (no statement or option column)');
select col_is_pk('public', 'external_results', 'id', 'external_results.id is the primary key');
select col_type_is('public', 'external_results', 'user_id', 'uuid', 'external_results.user_id is uuid');
select col_not_null('public', 'external_results', 'user_id', 'external_results.user_id is not null');
select col_default_is('public', 'external_results', 'user_id', 'auth.uid()',
                      'external_results.user_id defaults to auth.uid()');
select col_not_null('public', 'external_results', 'topic_id', 'external_results.topic_id is not null');
select col_is_null('public', 'external_results', 'exam_board_id', 'external_results.exam_board_id is nullable');
select col_is_null('public', 'external_results', 'platform', 'external_results.platform is nullable');
select col_type_is('public', 'external_results', 'question_count', 'integer', 'question_count is integer');
select col_type_is('public', 'external_results', 'answered_on', 'date', 'answered_on is date');
select col_default_is('public', 'external_results', 'guessed_correct_count', '0',
                      'guessed_correct_count defaults to 0');
select fk_ok('public', 'external_results', 'topic_id', 'public', 'topics', 'id',
             'external_results.topic_id references topics(id)');
select fk_ok('public', 'external_results', 'exam_board_id', 'public', 'exam_boards', 'id',
             'external_results.exam_board_id references exam_boards(id)');
select is((select array_agg(confdeltype order by conname) from pg_constraint
           where conrelid = 'public.external_results'::regclass and contype = 'f'),
          array['r', 'r', 'c']::"char"[],
          'topic and board are on delete restrict; the user (SPEC-007) cascades');
select has_index('public', 'external_results', 'idx_external_results_user_answered', array['user_id', 'answered_on'],
                 'idx_external_results_user_answered indexes (user_id, answered_on)');
select ok((select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'external_results'),
          'RLS enabled on external_results');
select policies_are('public', 'external_results', array['owner_external_results'],
                    'external_results has only the owner_external_results policy');
select policy_roles_are('public', 'external_results', 'owner_external_results', array['authenticated'],
                        'owner_external_results applies to authenticated only');
select isnt(obj_description('public.external_results'::regclass, 'pg_class'), null,
            'external_results has a table comment');

-- CA-44 and CA-45: checks on questions (as the table owner)
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, commentary_md, source)
                    values ('cebraspe', 'true_false', 'x', 'C', 'comentário', 'past_paper') $$,
                 '23514', null, 'commentary without commentary_source fails the check');
select lives_ok($$ insert into questions (exam_board_id, format, statement, answer_key, commentary_md,
                                         commentary_source, source)
                   values ('cebraspe', 'true_false', 'x1', 'C', 'comentário', 'ai_manual', 'past_paper') $$,
                'commentary with commentary_source is accepted');

select is_empty($$ select 1 from pg_constraint where conrelid = 'public.questions'::regclass
                   and conname = 'questions_check' $$,
                'the old questions_check constraint is gone');
select isnt_empty($$ select 1 from pg_constraint where conrelid = 'public.questions'::regclass
                     and conname = 'questions_answer_key_matches_format' and contype = 'c' $$,
                  'questions_answer_key_matches_format exists');

select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source)
                    values ('cebraspe', 'true_false', 'x', null, 'user') $$,
                 '23514', null, 'true_false without key and not annulled fails');
select throws_ok($$ insert into questions (exam_board_id, format, statement, options, answer_key, source)
                    values ('fcc', 'multiple_choice', 'x', '[{"letter":"A","text":"a"}]', null, 'user') $$,
                 '23514', null, 'multiple_choice without key and not annulled fails');
select lives_ok($$ insert into questions (exam_board_id, format, statement, answer_key, annulled, source)
                   values ('cebraspe', 'true_false', 'x2', null, true, 'user') $$,
                'annulled true_false without key is accepted');
select lives_ok($$ insert into questions (exam_board_id, format, statement, options, answer_key, annulled, source)
                   values ('fcc', 'multiple_choice', 'x3', '[{"letter":"A","text":"a"}]', null, true, 'user') $$,
                'annulled multiple_choice with options and without key is accepted');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, annulled, source)
                    values ('fcc', 'multiple_choice', 'x', null, true, 'user') $$,
                 '23514', null, 'annulled multiple_choice without options fails');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source)
                    values ('cebraspe', 'true_false', 'x', 'B', 'user') $$,
                 '23514', null, 'true_false with key B still fails');
select throws_ok($$ insert into questions (exam_board_id, format, statement, answer_key, source)
                    values ('fcc', 'multiple_choice', 'x', 'B', 'user') $$,
                 '23514', null, 'multiple_choice without options still fails');
select throws_ok($$ insert into questions (exam_board_id, format, statement, options, answer_key, source)
                    values ('fcc', 'multiple_choice', 'x', '[{"letter":"A","text":"a"}]', 'F', 'user') $$,
                 '23514', null, 'multiple_choice with key F still fails');

-- CA-48: taxonomy filters from the seed (decisions b and c)
select set_eq($$ select id from topics where court_only $$,
              $$ values ('pdpj_stack'), ('cnj_normativos'), ('contratacoes_ti'), ('legislacao_mg'),
                        ('legislacao_tribunal') $$,
              'court_only is true exactly in the five topics of decision b');
select set_eq($$ select id from topics where recency_window_years = 5 $$,
              $$ values ('lgpd'), ('ia_ml'), ('nuvem_virtualizacao'), ('devops_cicd'), ('seg_aplicacoes'),
                        ('cnj_normativos'), ('licitacoes') $$,
              'recency_window_years is 5 exactly in the seven topics of decision c');
select is((select count(*) from topics where recency_window_years is not null and recency_window_years <> 5),
          0::bigint, 'no topic has another recency window');
select is((select count(*) from topics), 38::bigint, 'the seed still has 38 topics');

-- CA-46: import_question_batch
select has_function('public', 'import_question_batch', array['uuid', 'jsonb', 'jsonb'],
                    'import_question_batch(uuid, jsonb, jsonb) exists');
select is((select prosecdef from pg_proc where oid = 'public.import_question_batch(uuid, jsonb, jsonb)'::regprocedure),
          false, 'import_question_batch is security invoker');
select is((select proconfig from pg_proc where oid = 'public.import_question_batch(uuid, jsonb, jsonb)'::regprocedure),
          array['search_path=public, pg_temp'], 'import_question_batch has a fixed search_path');
select ok(not has_function_privilege('anon', 'public.import_question_batch(uuid, jsonb, jsonb)', 'execute'),
          'anon has no execute privilege');
select ok(not has_function_privilege('authenticated', 'public.import_question_batch(uuid, jsonb, jsonb)', 'execute'),
          'authenticated has no execute privilege (SPEC-007)');

-- Controlled data. A = ...0a, B = ...0b. Requests ...0007-...: 01 L1, 02 generated, 03 dup, 04 paper repeat,
-- 05 bad topic, 06 discarded, 07 of B, 08 empty batch.
insert into subtopics (id, topic_id, name)
values ('00000000-0000-0000-0001-0000000000b1', 'banco_dados', 'Subtópico de teste do lote');

insert into questions (exam_board_id, format, statement, answer_key, source, content_hash)
values ('fcc', 'true_false', 'Questão já existente', 'C', 'user', 'v1:test-existing');

insert into ai_requests (id, user_id, type, mode, prompt, status) values
  ('00000000-0000-0000-0007-000000000001', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000002', '00000000-0000-0000-0000-00000000000a', 'questions', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000003', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000004', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000005', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000006', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'discarded'),
  ('00000000-0000-0000-0007-000000000007', '00000000-0000-0000-0000-00000000000b', 'paper_extraction', 'manual', 'p', 'awaiting_response'),
  ('00000000-0000-0000-0007-000000000008', '00000000-0000-0000-0000-00000000000a', 'paper_extraction', 'manual', 'p', 'awaiting_response');

create temp table batch_results (label text primary key, paper_id uuid, imported_count int);
grant all on batch_results to anon, authenticated;

-- A fictitious paper with three questions: a multiple choice with AI commentary, an annulled one without key,
-- and a true/false with two topics.
create temp table l1 (paper jsonb, questions jsonb);
insert into l1 values (
  '{"exam_board_id": "fcc", "agency": "TRT-99", "agency_kind": "court", "year": 2024,
    "position": "Analista Judiciário - TI", "exam_id": null, "source_url": "https://exemplo.gov.br/prova.pdf"}',
  '[{"number": 41, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício 41",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}, {"letter": "C", "text": "c"},
                 {"letter": "D", "text": "d"}],
     "answer_key": "B", "annulled": false, "commentary_md": "Comentário fictício",
     "commentary_source": "ai_manual", "source": "past_paper", "content_hash": "v1:test-l1-41",
     "topics": [{"topic_id": "banco_dados", "subtopic_id": "00000000-0000-0000-0001-0000000000b1"}]},
    {"number": 42, "exam_board_id": "fcc", "format": "multiple_choice", "base_text": null,
     "statement": "Enunciado fictício 42",
     "options": [{"letter": "A", "text": "a"}, {"letter": "B", "text": "b"}, {"letter": "C", "text": "c"},
                 {"letter": "D", "text": "d"}, {"letter": "E", "text": "e"}],
     "answer_key": null, "annulled": true, "commentary_md": null,
     "commentary_source": null, "source": "past_paper", "content_hash": "v1:test-l1-42",
     "topics": [{"topic_id": "redes", "subtopic_id": null}]},
    {"number": 43, "exam_board_id": "fcc", "format": "true_false", "base_text": "Texto-base fictício",
     "statement": "Enunciado fictício 43", "options": null,
     "answer_key": "E", "annulled": false, "commentary_md": null,
     "commentary_source": null, "source": "past_paper", "content_hash": "v1:test-l1-43",
     "topics": [{"topic_id": "banco_dados", "subtopic_id": null}, {"topic_id": "redes", "subtopic_id": null}]}]'
);
grant select on l1 to anon, authenticated;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000001',
                                                       (select paper from l1), (select questions from l1)) $$,
                 '42501', null, 'anon cannot execute import_question_batch');
reset role;

-- The application cannot write the bank any more (SPEC-007): the function runs as the database owner from here on.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000001',
                                                       (select paper from l1), (select questions from l1)) $$,
                 '42501', null, 'an authenticated user cannot write the bank through the function');
reset role;

-- CA-19: paper batch
select lives_ok($$ insert into batch_results
                   select 'l1', * from import_question_batch('00000000-0000-0000-0007-000000000001',
                                                            (select paper from l1), (select questions from l1)) $$,
                'the owner imports the paper batch of A');
select is((select imported_count from batch_results where label = 'l1'), 3, 'the function reports 3 questions');
select results_eq(
  $$ select p.exam_board_id, p.agency, p.agency_kind::text, p.year, p.position, p.exam_id, p.source_url
     from papers p join batch_results r on r.paper_id = p.id where r.label = 'l1' $$,
  $$ values ('fcc'::text, 'TRT-99'::text, 'court'::text, 2024, 'Analista Judiciário - TI'::text, null::text,
             'https://exemplo.gov.br/prova.pdf'::text) $$,
  'the paper row has the batch metadata and agency_kind');
select results_eq(
  $$ select q.number, q.exam_board_id, q.format::text, q.base_text, q.answer_key, q.annulled, q.source::text,
            q.commentary_source::text, q.reviewed_at is null, q.content_hash, jsonb_array_length(q.options)
     from questions q join batch_results r on r.paper_id = q.paper_id where r.label = 'l1' order by q.number $$,
  $$ values (41, 'fcc'::text, 'multiple_choice'::text, null::text, 'B'::text, false, 'past_paper'::text,
             'ai_manual'::text, true, 'v1:test-l1-41'::text, 4),
            (42, 'fcc', 'multiple_choice', null, null, true, 'past_paper', null, true, 'v1:test-l1-42', 5),
            (43, 'fcc', 'true_false', 'Texto-base fictício', 'E', false, 'past_paper', null, true,
             'v1:test-l1-43', null) $$,
  'the three questions are linked to the paper with their columns as sent');
select results_eq(
  $$ select q.number, qt.topic_id, qt.subtopic_id
     from question_topics qt join questions q on q.id = qt.question_id
     join batch_results r on r.paper_id = q.paper_id where r.label = 'l1' order by q.number, qt.topic_id $$,
  $$ values (41, 'banco_dados'::text, '00000000-0000-0000-0001-0000000000b1'::uuid),
            (42, 'redes', null), (43, 'banco_dados', null), (43, 'redes', null) $$,
  'question_topics has every topic with the resolved subtopic');
select results_eq(
  $$ select status::text, imported_at is not null from ai_requests
     where id = '00000000-0000-0000-0007-000000000001' $$,
  $$ values ('imported'::text, true) $$,
  'the request is marked imported with imported_at');

-- CA-21 at the database level: an imported request cannot be imported again.
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000001',
                                                       null, (select questions from l1)) $$,
                 'GB001', null, 'importing an already imported request fails with GB001');

-- CA-25: generated batch, no paper
select lives_ok($$ insert into batch_results
                   select 'generated', * from import_question_batch('00000000-0000-0000-0007-000000000002', null,
     '[{"number": null, "exam_board_id": "cebraspe", "format": "true_false", "base_text": null,
        "statement": "Inédita fictícia 1", "options": null, "answer_key": "C", "annulled": false,
        "commentary_md": "Justificativa", "commentary_source": "ai_manual", "source": "ai_manual",
        "content_hash": "v1:test-gen-1", "topics": [{"topic_id": "ia_ml", "subtopic_id": null}]},
       {"number": null, "exam_board_id": "cebraspe", "format": "true_false", "base_text": null,
        "statement": "Inédita fictícia 2", "options": null, "answer_key": "E", "annulled": false,
        "commentary_md": "Justificativa", "commentary_source": "ai_manual", "source": "ai_manual",
        "content_hash": "v1:test-gen-2", "topics": [{"topic_id": "ia_ml", "subtopic_id": null}]}]') $$,
                'A imports a generated batch without paper');
select results_eq($$ select paper_id, imported_count from batch_results where label = 'generated' $$,
                  $$ values (null::uuid, 2) $$, 'the function reports no paper and 2 questions');
select results_eq(
  $$ select count(*), count(*) filter (where paper_id is null and number is null and not annulled
                                         and source = 'ai_manual' and commentary_source = 'ai_manual'
                                         and reviewed_at is null and exam_board_id = 'cebraspe')
     from questions where content_hash in ('v1:test-gen-1', 'v1:test-gen-2') $$,
  $$ values (2::bigint, 2::bigint) $$,
  'generated questions have no paper, no number, AI source and are not reviewed');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0007-000000000002'),
          'imported', 'the generated request is marked imported');

-- CA-20: the last question collides with a content_hash already in the bank; nothing stays.
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000003',
     '{"exam_board_id": "fcc", "agency": "TRT-98", "agency_kind": "other", "year": 2023, "position": "Analista",
       "exam_id": null, "source_url": "https://exemplo.gov.br/p.pdf"}',
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Nova 1",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-dup-1", "topics": [{"topic_id": "redes", "subtopic_id": null}]},
       {"number": 2, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Repetida",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-existing", "topics": []}]') $$,
                 '23505', null, 'a duplicate content_hash in the middle of the batch fails with 23505');
select is_empty($$ select 1 from papers where agency = 'TRT-98' $$, 'the failed batch left no paper');
select is_empty($$ select 1 from questions where content_hash = 'v1:test-dup-1' $$,
                'the failed batch left no question');
select is_empty($$ select 1 from question_topics qt join questions q on q.id = qt.question_id
                   where q.statement = 'Nova 1' $$, 'the failed batch left no question_topics');
select results_eq($$ select status::text, imported_at from ai_requests
                     where id = '00000000-0000-0000-0007-000000000003' $$,
                  $$ values ('awaiting_response'::text, null::timestamptz) $$,
                  'the request of the failed batch stays awaiting_response');

-- The paper already exists (same board, agency, year, position as L1).
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000004',
                                                       (select paper from l1),
     '[{"number": 1, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Outra",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "past_paper", "content_hash": "v1:test-repeat-1", "topics": []}]') $$,
                 '23505', null, 'a paper that already exists fails with 23505');
select is((select count(*) from papers where agency = 'TRT-99'), 1::bigint, 'the paper is still there only once');
select is((select status::text from ai_requests where id = '00000000-0000-0000-0007-000000000004'),
          'awaiting_response', 'the request of the repeated paper stays awaiting_response');

-- A failure on question_topics (unknown topic) after the first question also undoes everything.
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000005', null,
     '[{"number": null, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Boa",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "ai_manual", "content_hash": "v1:test-topic-1", "topics": [{"topic_id": "redes", "subtopic_id": null}]},
       {"number": null, "exam_board_id": "fcc", "format": "true_false", "base_text": null, "statement": "Ruim",
        "options": null, "answer_key": "C", "annulled": false, "commentary_md": null, "commentary_source": null,
        "source": "ai_manual", "content_hash": "v1:test-topic-2", "topics": [{"topic_id": "no_such_topic", "subtopic_id": null}]}]') $$,
                 '23503', null, 'an unknown topic fails with 23503');
select is_empty($$ select 1 from questions where content_hash in ('v1:test-topic-1', 'v1:test-topic-2') $$,
                'the batch with an unknown topic left no question');

-- Closed, foreign, missing or empty: GB001 / 22023, nothing written.
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000006', null,
                                                       (select questions from l1)) $$,
                 'GB001', null, 'a discarded request fails with GB001');
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-0000000000ff', null,
                                                       (select questions from l1)) $$,
                 'GB001', null, 'a missing request fails with GB001');
select throws_ok($$ select * from import_question_batch('00000000-0000-0000-0007-000000000008', null, '[]') $$,
                 '22023', null, 'an empty batch fails with 22023');

reset role;
select results_eq($$ select status::text, imported_at from ai_requests
                     where id in ('00000000-0000-0000-0007-000000000007', '00000000-0000-0000-0007-000000000008')
                     order by id $$,
                  $$ values ('awaiting_response'::text, null::timestamptz), ('awaiting_response', null) $$,
                  'the request of B and the empty batch request stay awaiting_response');

-- CA-47: v_question_coverage, with controlled questions of board aocp only.
insert into papers (id, exam_board_id, agency, agency_kind, year, position) values
  ('00000000-0000-0000-0002-0000000000c1', 'aocp', 'TRT-COV', 'court', 2024, 'Analista'),
  ('00000000-0000-0000-0002-0000000000c2', 'aocp', 'PREF-COV', 'other', 2024, 'Analista');
insert into questions (id, paper_id, exam_board_id, format, statement, options, answer_key, annulled, source,
                       reviewed_at) values
  ('00000000-0000-0000-0003-0000000000c1', '00000000-0000-0000-0002-0000000000c1', 'aocp', 'multiple_choice',
   'cov 1', '[{"letter":"A","text":"a"}]', 'A', false, 'past_paper', null),
  ('00000000-0000-0000-0003-0000000000c2', '00000000-0000-0000-0002-0000000000c1', 'aocp', 'multiple_choice',
   'cov 2', '[{"letter":"A","text":"a"}]', 'A', false, 'past_paper', null),
  ('00000000-0000-0000-0003-0000000000c3', '00000000-0000-0000-0002-0000000000c1', 'aocp', 'multiple_choice',
   'cov 3', '[{"letter":"A","text":"a"}]', null, true, 'past_paper', null),
  ('00000000-0000-0000-0003-0000000000c4', '00000000-0000-0000-0002-0000000000c2', 'aocp', 'multiple_choice',
   'cov 4', '[{"letter":"A","text":"a"}]', 'A', false, 'past_paper', null),
  ('00000000-0000-0000-0003-0000000000c5', null, 'aocp', 'true_false', 'cov 5', null, 'C', false, 'ai_manual', null),
  ('00000000-0000-0000-0003-0000000000c6', null, 'aocp', 'true_false', 'cov 6', null, 'E', false, 'ai_manual', now());
insert into question_topics (question_id, topic_id) values
  ('00000000-0000-0000-0003-0000000000c1', 'redes'), ('00000000-0000-0000-0003-0000000000c1', 'banco_dados'),
  ('00000000-0000-0000-0003-0000000000c2', 'redes'),
  ('00000000-0000-0000-0003-0000000000c3', 'redes'),
  ('00000000-0000-0000-0003-0000000000c4', 'redes'),
  ('00000000-0000-0000-0003-0000000000c5', 'redes'),
  ('00000000-0000-0000-0003-0000000000c6', 'redes');

select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'public.v_question_coverage'::regclass),
          'v_question_coverage has security_invoker = true');
select col_type_is('public', 'v_question_coverage', 'question_count', 'integer', 'question_count is integer');
select col_type_is('public', 'v_question_coverage', 'agency_kind', 'agency_kind', 'agency_kind keeps its enum type');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select set_eq(
  $$ select topic_id, exam_board_id, agency_kind::text, source::text, annulled, reviewed, question_count
     from v_question_coverage where exam_board_id = 'aocp' $$,
  $$ values ('redes'::text, 'aocp'::text, 'court'::text, 'past_paper'::text, false, false, 2),
            ('redes', 'aocp', 'court', 'past_paper', true, false, 1),
            ('redes', 'aocp', 'other', 'past_paper', false, false, 1),
            ('redes', 'aocp', null, 'ai_manual', false, false, 1),
            ('redes', 'aocp', null, 'ai_manual', false, true, 1),
            ('banco_dados', 'aocp', 'court', 'past_paper', false, false, 1) $$,
  'coverage groups by topic, board, agency kind (null without paper), source, annulled and reviewed');
reset role;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$ select 1 from v_question_coverage $$, 'anon reads nothing from v_question_coverage');
reset role;

-- CA-57: external_results checks and foreign keys (as the table owner)
select throws_ok(format($$ insert into external_results (user_id, topic_id, question_count, correct_count,
                                                        guessed_correct_count, answered_on, exam_board_id, platform)
                           values ('00000000-0000-0000-0000-00000000000a', %s) $$, v.vals),
                 v.code, null, v.label)
from (values
  ($$'redes', 0, 0, 0, current_date, null, null$$, '23514', 'question_count 0 fails'),
  ($$'redes', 501, 0, 0, current_date, null, null$$, '23514', 'question_count 501 fails'),
  ($$'redes', 10, 11, 0, current_date, null, null$$, '23514', 'correct above question_count fails'),
  ($$'redes', 10, 5, 6, current_date, null, null$$, '23514', 'guessed above correct fails'),
  ($$'redes', 10, -1, 0, current_date, null, null$$, '23514', 'negative correct_count fails'),
  ($$'redes', 10, 5, -1, current_date, null, null$$, '23514', 'negative guessed_correct_count fails'),
  ($$'redes', 10, 5, 0, date '1999-12-31', null, null$$, '23514', 'answered_on before 2000 fails'),
  ($$'redes', 10, 5, 0, current_date, null, ''$$, '23514', 'empty platform fails'),
  ($$'redes', 10, 5, 0, current_date, null, repeat('x', 81)$$, '23514', 'platform above 80 characters fails'),
  ($$'no_such_topic', 10, 5, 0, current_date, null, null$$, '23503', 'unknown topic_id fails'),
  ($$'redes', 10, 5, 0, current_date, 'no_such_board', null$$, '23503', 'unknown exam_board_id fails')
) v(vals, code, label);

select lives_ok($$ insert into external_results (user_id, topic_id, question_count, correct_count,
                                                guessed_correct_count, answered_on, platform)
                   values ('00000000-0000-0000-0000-00000000000a', 'redes', 500, 500, 500, date '2000-01-01',
                           repeat('x', 80)) $$,
                'the limits (500 questions, all correct, all guessed, 2000-01-01, 80 characters) are accepted');

-- CA-56 and CA-57: v_topic_performance with external results.
select columns_are('public', 'v_topic_performance',
                   array['user_id', 'topic_id', 'answered', 'firm_correct', 'mastery_rate'],
                   'v_topic_performance keeps its columns');
select is(
  (select array_agg(attname::text || ' ' || format_type(atttypid, atttypmod) order by attnum) from pg_attribute
   where attrelid = 'public.v_topic_performance'::regclass and attnum > 0),
  array['user_id uuid', 'topic_id text', 'answered bigint', 'firm_correct bigint', 'mastery_rate numeric'],
  'v_topic_performance keeps column order and types');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'public.v_topic_performance'::regclass),
          'v_topic_performance keeps security_invoker = true');

-- A question only in storage_backup: 10 answers of A in the window, 6 firm (4 certain hits, 2 doubt hits;
-- 2 guess hits, 1 miss, 1 blank).
insert into questions (id, exam_board_id, format, statement, answer_key, source)
values ('00000000-0000-0000-0003-0000000000e1', 'cebraspe', 'true_false', 'Questão de domínio externo', 'C', 'user');
insert into question_topics (question_id, topic_id) values ('00000000-0000-0000-0003-0000000000e1', 'storage_backup');
insert into answers (user_id, question_id, answer, correct, confidence, answered_at)
select '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0003-0000000000e1', a.answer, a.correct,
       a.confidence::confidence_level, now() - interval '1 day'
from (values ('C', true, 'certain'), ('C', true, 'certain'), ('C', true, 'certain'), ('C', true, 'certain'),
             ('C', true, 'doubt'), ('C', true, 'doubt'), ('C', true, 'guess'), ('C', true, 'guess'),
             ('E', false, 'certain'), (null, null, null)) a(answer, correct, confidence);

create temp table sp_today as select (now() at time zone 'America/Sao_Paulo')::date as d;
grant select on sp_today to anon, authenticated;

insert into external_results (user_id, topic_id, exam_board_id, platform, question_count, correct_count,
                              guessed_correct_count, answered_on)
select u, t, b, p, qc, cc, gc, (select d from sp_today) - days
from (values
  -- E1 for A, today
  ('00000000-0000-0000-0000-00000000000a'::uuid, 'storage_backup', 'fcc', 'Plataforma X', 20, 15, 3, 0),
  -- A, external only in monitoramento: day 60 counts, day 61 does not
  ('00000000-0000-0000-0000-00000000000a'::uuid, 'monitoramento', null, null, 10, 5, 1, 60),
  ('00000000-0000-0000-0000-00000000000a'::uuid, 'monitoramento', null, null, 10, 10, 0, 61),
  -- B in the same topic as E1
  ('00000000-0000-0000-0000-00000000000b'::uuid, 'storage_backup', null, null, 40, 40, 0, 0)
) v(u, t, b, p, qc, cc, gc, days);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $$ select answered, firm_correct, mastery_rate from v_topic_performance where topic_id = 'storage_backup' $$,
  $$ values (30::bigint, 18::bigint, 0.600::numeric) $$,
  'E1 plus 10 answers with 6 firm: answered 30, firm 18, mastery 0.600');
select results_eq(
  $$ select answered, firm_correct, mastery_rate from v_topic_performance where topic_id = 'monitoramento' $$,
  $$ values (10::bigint, 4::bigint, 0.400::numeric) $$,
  'a topic with external results only has mastery; day 60 counts and day 61 does not');
select is((select count(*) from v_topic_performance where user_id <> auth.uid()), 0::bigint,
          'A does not see B rows in v_topic_performance');

-- CA-57: RLS of external_results between users
select is((select count(*) from external_results where user_id <> auth.uid()), 0::bigint,
          'A cannot read external results of B');
select is_empty($$ update external_results set question_count = 1
                   where user_id = '00000000-0000-0000-0000-00000000000b' returning 1 $$,
                'A cannot update external results of B');
select is_empty($$ delete from external_results
                   where user_id = '00000000-0000-0000-0000-00000000000b' returning 1 $$,
                'A cannot delete external results of B');
select throws_ok($$ insert into external_results (user_id, topic_id, question_count, correct_count, answered_on)
                    values ('00000000-0000-0000-0000-00000000000b', 'redes', 10, 5, current_date) $$,
                 '42501', null, 'A cannot insert an external result with the user_id of B');
select throws_ok($$ update external_results set user_id = '00000000-0000-0000-0000-00000000000b'
                    where topic_id = 'monitoramento' $$,
                 '42501', null, 'A cannot hand its external results to B');
select lives_ok($$ insert into external_results (topic_id, question_count, correct_count, answered_on)
                   values ('redes', 10, 5, current_date - 100) $$,
                'A inserts an external result without user_id');
select is((select user_id from external_results where topic_id = 'redes' and question_count = 10
           and answered_on = current_date - 100),
          '00000000-0000-0000-0000-00000000000a'::uuid, 'user_id defaults to the caller');
select isnt_empty($$ delete from external_results where topic_id = 'monitoramento' and answered_on =
                       (select d - 61 from sp_today) returning 1 $$,
                  'A deletes its own external result');
reset role;

select is((select count(*) from external_results where user_id = '00000000-0000-0000-0000-00000000000b'),
          1::bigint, 'the external result of B is intact');
select is((select answered from v_topic_performance
           where user_id = '00000000-0000-0000-0000-00000000000b' and topic_id = 'storage_backup'),
          40::bigint, 'B has its own external result in the view');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is_empty($$ select 1 from external_results $$, 'anon reads no external result');
select is_empty($$ select 1 from v_topic_performance $$, 'anon reads nothing from v_topic_performance');
select throws_ok($$ insert into external_results (user_id, topic_id, question_count, correct_count, answered_on)
                    values ('00000000-0000-0000-0000-00000000000a', 'redes', 10, 5, current_date) $$,
                 '42501', null, 'anon cannot insert an external result');
reset role;

select * from finish();
rollback;
