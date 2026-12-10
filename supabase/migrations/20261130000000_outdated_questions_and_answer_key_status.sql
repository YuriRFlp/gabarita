-- Outdated questions (norm replaced) and answer key status per paper (SPEC-006, Amendment 1, § 10.6).
-- Additive: new enum, nullable or defaulted columns, same view columns (one appended to v_question_coverage)
-- and the same import_question_batch signature, so code written for 20261123000000 keeps working.
create type answer_key_status as enum ('preliminary', 'final');

alter table papers add column answer_key_status answer_key_status not null default 'final';
comment on column papers.answer_key_status is
  'preliminary = keys may still change after appeals; questions stay in practice with a warning (SPEC-006 § 10).';

alter table questions add column outdated_reason      text check (char_length(outdated_reason) between 1 and 500);
alter table questions add column outdated_replaced_by text check (char_length(outdated_replaced_by) between 1 and 200);
alter table questions add column outdated_at          timestamptz;
alter table questions add constraint questions_outdated_complete check (
  (outdated_reason is null and outdated_replaced_by is null and outdated_at is null) or
  (outdated_reason is not null and outdated_replaced_by is not null and outdated_at is not null)
);
comment on column questions.outdated_reason is
  'Why the official key no longer holds (the norm it relies on was replaced). Set with outdated_replaced_by and '
  'outdated_at, or all three null (questions_outdated_complete).';
comment on column questions.outdated_replaced_by is
  'The norm or version that replaced the one the question relies on, e.g. ISO/IEC 27002:2022 (SPEC-006 § 10).';
comment on column questions.outdated_at is
  'Set by the owner when the norm the question relies on was replaced; independent from annulled (SPEC-006 § 10).';

-- Same signature: the new keys are optional, so batches shaped as in SPEC-006 § 5.3 keep working.
create or replace function import_question_batch(p_ai_request_id uuid, p_paper jsonb, p_questions jsonb)
returns table (paper_id uuid, imported_count int)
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
  -- Under RLS, another user's request is invisible, so it is reported like a closed one.
  perform 1 from ai_requests r
  where r.id = p_ai_request_id and r.status = 'awaiting_response'
  for update;
  if not found then
    raise exception 'AI request % is not open for import', p_ai_request_id using errcode = 'GB001';
  end if;

  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'p_questions must be a non-empty JSON array' using errcode = '22023';
  end if;

  if p_paper is not null and jsonb_typeof(p_paper) = 'object' then
    insert into papers (exam_board_id, agency, agency_kind, year, position, exam_id, source_url, answer_key_status)
    select x.exam_board_id, x.agency, x.agency_kind, x.year, x.position, x.exam_id, x.source_url,
           coalesce(x.answer_key_status, 'final')
    from jsonb_to_record(p_paper) as x(exam_board_id text, agency text, agency_kind agency_kind, year int,
                                       position text, exam_id text, source_url text,
                                       answer_key_status answer_key_status)
    returning id into v_paper_id;
  end if;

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

  update ai_requests set status = 'imported', imported_at = now() where id = p_ai_request_id;

  return query select v_paper_id, v_count;
end $$;

comment on function import_question_batch(uuid, jsonb, jsonb) is
  'Writes one import batch atomically (ADR-015): optional paper, questions, question_topics, and marks the '
  'ai_requests row as imported. Optional keys: paper answer_key_status (absent = final) and, per question, '
  'outdated_reason, outdated_replaced_by and outdated_at (absent = null). GB001 = request missing, closed or not '
  'visible; 23505 = paper or content_hash already exists; 22023 = p_questions is not a non-empty array. '
  'No business rule here (SPEC-006 § 5.3 and § 10.6).';

-- "outdated" is appended at the end: create or replace view cannot reorder or retype existing columns.
create or replace view v_question_coverage with (security_invoker = true) as
select qt.topic_id,
       q.exam_board_id,
       p.agency_kind,
       q.source,
       q.annulled,
       (q.reviewed_at is not null) as reviewed,
       count(*)::int as question_count,
       (q.outdated_at is not null) as outdated
from question_topics qt
join questions q on q.id = qt.question_id
left join papers p on p.id = q.paper_id
group by qt.topic_id, q.exam_board_id, p.agency_kind, q.source, q.annulled, (q.reviewed_at is not null),
         (q.outdated_at is not null);

-- Answers to an outdated question were graded against a key that no longer holds, so they leave the
-- firm rate while the mark exists; the rows themselves are kept (SPEC-006 § 10, E4).
create or replace view v_topic_performance with (security_invoker = true) as
with recent as (
  select a.user_id,
         qt.topic_id,
         1::bigint as answered,
         (case when a.correct and a.confidence is distinct from 'guess' then 1 else 0 end)::bigint as firm_correct
  from answers a
  join questions q on q.id = a.question_id and q.outdated_at is null
  join question_topics qt on qt.question_id = a.question_id
  where a.answered_at >= now() - interval '60 days'
  union all
  select e.user_id,
         e.topic_id,
         e.question_count::bigint,
         (e.correct_count - e.guessed_correct_count)::bigint
  from external_results e
  where e.answered_on >= (now() at time zone 'America/Sao_Paulo')::date - 60
)
select user_id,
       topic_id,
       sum(answered)::bigint as answered,
       sum(firm_correct)::bigint as firm_correct,
       round(sum(firm_correct)::numeric / nullif(sum(answered), 0), 3) as mastery_rate
from recent
group by user_id, topic_id;
