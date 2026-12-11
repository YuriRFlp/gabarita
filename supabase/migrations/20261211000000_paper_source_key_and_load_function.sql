-- Owner-run load of exam paper files (SPEC-022, ADR-026). The application never writes here (ADR-014).
-- Additive: a nullable column and a new function; import_question_batch is left as is (no use, removed later).
alter table papers add column source_key text unique
  check (source_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
comment on column papers.source_key is 'id of the exam paper file the paper was loaded from (ADR-023, SPEC-022).';

-- Same JSON keys as import_question_batch, so the script reuses the mapping of import-batch.ts.
create function load_exam_paper(p_paper jsonb, p_questions jsonb)
returns table (paper_id uuid, loaded_count int)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_paper_id    uuid;
  v_question    jsonb;
  v_question_id uuid;
  v_count       int := 0;
begin
  -- Idempotency of the load hangs on source_key, so a paper without it is refused.
  if jsonb_typeof(p_paper) is distinct from 'object' or jsonb_typeof(p_paper -> 'source_key') is distinct from 'string' then
    raise exception 'p_paper must be a JSON object with source_key' using errcode = '22023';
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'p_questions must be a non-empty JSON array' using errcode = '22023';
  end if;

  insert into papers (exam_board_id, agency, agency_kind, year, position, exam_id, source_url, answer_key_status,
                      source_key)
  select x.exam_board_id, x.agency, x.agency_kind, x.year, x.position, x.exam_id, x.source_url,
         coalesce(x.answer_key_status, 'final'), x.source_key
  from jsonb_to_record(p_paper) as x(exam_board_id text, agency text, agency_kind agency_kind, year int,
                                     position text, exam_id text, source_url text,
                                     answer_key_status answer_key_status, source_key text)
  returning id into v_paper_id;

  for v_question in select e.value from jsonb_array_elements(p_questions) e loop
    insert into questions (paper_id, number, exam_board_id, format, base_text, statement, options, answer_key,
                           commentary_md, commentary_source, source, annulled, content_hash,
                           outdated_reason, outdated_replaced_by, outdated_at)
    select v_paper_id, x.number, x.exam_board_id, x.format, x.base_text, x.statement, x.options, x.answer_key,
           x.commentary_md, x.commentary_source, x.source, x.annulled, x.content_hash,
           x.outdated_reason, x.outdated_replaced_by, x.outdated_at
    from jsonb_to_record(v_question) as x(number int, exam_board_id text, format question_format, base_text text,
                                          statement text, options jsonb, answer_key text, commentary_md text,
                                          commentary_source content_source, source content_source,
                                          annulled boolean, content_hash text, outdated_reason text,
                                          outdated_replaced_by text, outdated_at timestamptz)
    returning id into v_question_id;

    insert into question_topics (question_id, topic_id, subtopic_id)
    select v_question_id, t.topic_id, t.subtopic_id
    from jsonb_to_recordset(coalesce(v_question -> 'topics', '[]'::jsonb)) as t(topic_id text, subtopic_id uuid);

    v_count := v_count + 1;
  end loop;

  return query select v_paper_id, v_count;
end $$;

comment on function load_exam_paper(jsonb, jsonb) is
  'Writes one exam paper file atomically: paper with source_key, questions and question_topics; no ai_requests. '
  'Same keys as import_question_batch; paper answer_key_status absent = final; per question outdated_* absent = null. '
  'Executed only by the database owner from questions:load (SPEC-022, ADR-026). 22023 = p_paper is not an object '
  'with source_key or p_questions is not a non-empty array; 23505 = source_key, paper or content_hash already exists; '
  '23503 = unknown board, topic or subtopic.';

-- Supabase default privileges grant execute on new public functions to every API role.
revoke execute on function load_exam_paper(jsonb, jsonb) from public, anon, authenticated, service_role;
