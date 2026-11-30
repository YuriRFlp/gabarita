-- Question bank: agency kind, commentary source, review mark, nullable key for annulled questions,
-- topic filters, coverage view, the atomic batch import and external results (SPEC-006, ADR-014, ADR-015).
create type agency_kind as enum ('court', 'other');

-- Not used anywhere in this migration: a value added by ALTER TYPE cannot be used before it commits.
alter type ai_request_type add value 'paper_extraction';

alter table papers add column agency_kind agency_kind not null default 'court';
comment on column papers.agency_kind is
  'court = Judiciary body (courts and councils such as CNJ, CJF, CSJT); other = any other agency. '
  'Drives the practice layers (SPEC-006, ADR-014).';

alter table questions add column commentary_source content_source;
alter table questions add column reviewed_at timestamptz;
alter table questions add constraint questions_commentary_has_source
  check (commentary_md is null or commentary_source is not null);
comment on column questions.commentary_source is
  'Who wrote commentary_md; a past paper keeps source = past_paper while its commentary may come from AI (SPEC-006).';
comment on column questions.reviewed_at is
  'When the owner checked an AI-generated question; AI questions only enter practice once reviewed (SPEC-006).';

-- An annulled question has no definitive key (SPEC-006, P2 j). Every branch tests answer_key explicitly:
-- a check only fails on false, so a null key would otherwise slip through as unknown.
alter table questions alter column answer_key drop not null;
alter table questions drop constraint questions_check;
alter table questions add constraint questions_answer_key_matches_format check (
  (annulled and answer_key is null and (format = 'true_false' or options is not null)) or
  (format = 'true_false'      and answer_key is not null and answer_key in ('C', 'E')) or
  (format = 'multiple_choice' and options is not null and answer_key is not null and answer_key ~ '^[A-E]$')
);
comment on column questions.answer_key is
  'Definitive key: A..E or C/E. Null only when the question was annulled (SPEC-006).';

alter table topics add column court_only boolean not null default false;
alter table topics add column recency_window_years smallint check (recency_window_years > 0);
comment on column topics.court_only is
  'Topic charged only by courts: practice layer 2 (other agencies) does not apply. Comes from the taxonomy JSON (ADR-004).';
comment on column topics.recency_window_years is
  'Default recency cut of practice in years for fast-changing topics; null = no cut. Comes from the taxonomy JSON (ADR-004).';

-- Partial index: practice and coverage never read annulled questions.
create index idx_questions_board on questions (exam_board_id) where not annulled;

-- Only groups; eligibility (annulled, review, layer) is decided in the domain (SPEC-006 § 5.2).
create view v_question_coverage with (security_invoker = true) as
select qt.topic_id,
       q.exam_board_id,
       p.agency_kind,
       q.source,
       q.annulled,
       (q.reviewed_at is not null) as reviewed,
       count(*)::int as question_count
from question_topics qt
join questions q on q.id = qt.question_id
left join papers p on p.id = q.paper_id
group by qt.topic_id, q.exam_board_id, p.agency_kind, q.source, q.annulled, (q.reviewed_at is not null);

-- Atomic batch write (ADR-015): only writes data already validated by the domain; all or nothing.
create function import_question_batch(p_ai_request_id uuid, p_paper jsonb, p_questions jsonb)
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
    insert into papers (exam_board_id, agency, agency_kind, year, position, exam_id, source_url)
    select x.exam_board_id, x.agency, x.agency_kind, x.year, x.position, x.exam_id, x.source_url
    from jsonb_to_record(p_paper) as x(exam_board_id text, agency text, agency_kind agency_kind, year int,
                                       position text, exam_id text, source_url text)
    returning id into v_paper_id;
  end if;

  for v_question in select e.value from jsonb_array_elements(p_questions) e loop
    insert into questions (paper_id, number, exam_board_id, format, base_text, statement, options, answer_key,
                           commentary_md, commentary_source, source, annulled, content_hash)
    select v_paper_id, x.number, x.exam_board_id, x.format, x.base_text, x.statement, x.options, x.answer_key,
           x.commentary_md, x.commentary_source, x.source, x.annulled, x.content_hash
    from jsonb_to_record(v_question) as x(number int, exam_board_id text, format question_format, base_text text,
                                          statement text, options jsonb, answer_key text, commentary_md text,
                                          commentary_source content_source, source content_source,
                                          annulled boolean, content_hash text)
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
  'ai_requests row as imported. GB001 = request missing, closed or not visible; 23505 = paper or content_hash '
  'already exists; 22023 = p_questions is not a non-empty array. No business rule here (SPEC-006 § 5.3).';

revoke execute on function import_question_batch(uuid, jsonb, jsonb) from public, anon;
grant execute on function import_question_batch(uuid, jsonb, jsonb) to authenticated;

-- Aggregated results of questions solved on other platforms; no question content is stored (SPEC-006).
create table external_results (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null default auth.uid(),
  topic_id               text not null references topics(id) on delete restrict,
  exam_board_id          text references exam_boards(id) on delete restrict,
  platform               text check (platform is null or char_length(platform) between 1 and 80),
  question_count         int  not null check (question_count between 1 and 500),
  correct_count          int  not null check (correct_count >= 0),
  guessed_correct_count  int  not null default 0 check (guessed_correct_count >= 0),
  answered_on            date not null check (answered_on >= date '2000-01-01'),
  created_at             timestamptz not null default now(),
  constraint external_results_correct_within_count check (correct_count <= question_count),
  constraint external_results_guessed_within_correct check (guessed_correct_count <= correct_count)
);
create index idx_external_results_user_answered on external_results (user_id, answered_on desc);

alter table external_results enable row level security;
create policy owner_external_results on external_results for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

comment on table external_results is
  'Per-topic result of questions solved outside the app (no statement stored). Counts in '
  'v_topic_performance: answered = question_count, firm = correct_count - guessed_correct_count (docs/04).';
comment on column external_results.answered_on is
  'Calendar day in America/Sao_Paulo. A future date is rejected by the domain, not by a check (SPEC-006 § 5.3).';

-- Same columns and types as before, so the topics module reader does not change.
-- External results join the 60-day window by calendar day, since they only carry a date (docs/04 § Domínio).
create or replace view v_topic_performance with (security_invoker = true) as
with recent as (
  select a.user_id,
         qt.topic_id,
         1::bigint as answered,
         (case when a.correct and a.confidence is distinct from 'guess' then 1 else 0 end)::bigint as firm_correct
  from answers a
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
