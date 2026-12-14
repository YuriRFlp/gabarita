-- Review queue (SPEC-023): upsertable one-card-per-question key, card candidates view and the atomic review write.
-- Additive for the application in production: no table, column or policy changes.

-- A plain unique constraint behaves like the partial index (NULL question_id never conflicts) and,
-- unlike it, is usable by PostgREST upsert, which cannot send the partial index predicate.
alter table cards add constraint cards_user_id_question_id_key unique (user_id, question_id);
drop index uq_cards_question;

-- Card reconciliation groups each user's answers by question.
create index idx_answers_user_question on answers (user_id, question_id);

-- Only groups facts; whether a card is born is decided by decideQuestionCard (same split as v_question_coverage).
create view v_question_card_candidates with (security_invoker = true) as
select a.user_id,
       a.question_id,
       count(*) filter (where a.correct is false)::int                            as wrong_count,
       count(*) filter (where a.correct is null)::int                             as blank_count,
       count(*) filter (where a.correct and a.confidence = 'guess')::int          as correct_guess_count,
       count(*) filter (where a.correct and a.confidence = 'doubt')::int          as correct_doubt_count,
       count(*) filter (where a.correct and a.confidence = 'certain')::int        as correct_certain_count,
       max(a.answered_at)                                                         as last_answered_at,
       q.annulled,
       (q.outdated_at is not null)                                                as outdated,
       p.answer_key_status,
       q.source
from answers a
join questions q on q.id = a.question_id
left join papers p on p.id = q.paper_id
where not exists (select 1 from cards c where c.user_id = a.user_id and c.question_id = a.question_id)
group by a.user_id, a.question_id, q.annulled, (q.outdated_at is not null), p.answer_key_status, q.source;

comment on view v_question_card_candidates is
  'One row per (user, answered question) without a card: answer counts by outcome and confidence, last answer and '
  'the question facts the card rule needs. answer_key_status is null without a paper (SPEC-023).';

-- One review = update cards + insert review_logs; atomic and idempotent by the event id (ADR-021).
-- The optimistic lock on last_review refuses a state computed over a base that has since changed (two tabs).
create function apply_review_events(p_events jsonb)
returns table (event_id uuid, status text)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_event   jsonb;
  v_id      uuid;
  v_card_id uuid;
  v_updated int;
begin
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) = 0 then
    raise exception 'p_events must be a non-empty JSON array' using errcode = '22023';
  end if;

  for v_event in select e.value from jsonb_array_elements(p_events) with ordinality e(value, n) order by e.n loop
    -- expected_last_review must be present (null = never reviewed), so a missing key cannot pass the lock by accident.
    if jsonb_typeof(v_event) is distinct from 'object'
       or jsonb_typeof(v_event -> 'id') is distinct from 'string'
       or jsonb_typeof(v_event -> 'card_id') is distinct from 'string'
       or coalesce(jsonb_typeof(v_event -> 'expected_last_review'), 'absent') not in ('string', 'null')
       or jsonb_typeof(v_event -> 'card') is distinct from 'object'
       or jsonb_typeof(v_event -> 'card' -> 'last_review') is distinct from 'string'
       or jsonb_typeof(v_event -> 'log') is distinct from 'object' then
      raise exception 'each event must be an object with id, card_id, expected_last_review, card (with last_review) and log'
        using errcode = '22023';
    end if;

    v_id      := (v_event ->> 'id')::uuid;
    v_card_id := (v_event ->> 'card_id')::uuid;
    event_id  := v_id;

    if exists (select 1 from review_logs r where r.id = v_id) then
      status := 'already_applied';
      return next;
      continue;
    end if;

    -- Compared at millisecond precision: the application holds instants as JavaScript dates.
    update cards c
       set due            = x.due,
           stability      = x.stability,
           difficulty     = x.difficulty,
           elapsed_days   = x.elapsed_days,
           scheduled_days = x.scheduled_days,
           learning_steps = x.learning_steps,
           reps           = x.reps,
           lapses         = x.lapses,
           state          = x.state,
           last_review    = x.last_review
      from jsonb_to_record(v_event -> 'card') as x(due timestamptz, stability double precision,
                                                   difficulty double precision, elapsed_days int,
                                                   scheduled_days int, learning_steps int, reps int, lapses int,
                                                   state smallint, last_review timestamptz)
     where c.id = v_card_id
       and date_trunc('milliseconds', c.last_review)
           is not distinct from date_trunc('milliseconds', (v_event ->> 'expected_last_review')::timestamptz);
    get diagnostics v_updated = row_count;

    if v_updated = 1 then
      insert into review_logs (id, card_id, rating, state, due, stability, difficulty, elapsed_days,
                               last_elapsed_days, scheduled_days, learning_steps, reviewed_at)
      select v_id, v_card_id, x.rating, x.state, x.due, x.stability, x.difficulty, x.elapsed_days,
             x.last_elapsed_days, x.scheduled_days, x.learning_steps, x.reviewed_at
      from jsonb_to_record(v_event -> 'log') as x(rating smallint, state smallint, due timestamptz,
                                                  stability double precision, difficulty double precision,
                                                  elapsed_days int, last_elapsed_days int, scheduled_days int,
                                                  learning_steps int, reviewed_at timestamptz);
      status := 'applied';
    -- A concurrent call with the same event may have committed while the update waited for the row lock.
    elsif exists (select 1 from review_logs r where r.id = v_id) then
      status := 'already_applied';
    elsif exists (select 1 from cards c where c.id = v_card_id) then
      status := 'stale';
    else
      status := 'not_found';
    end if;
    return next;
  end loop;
end $$;

comment on function apply_review_events(jsonb) is
  'Applies review events in the given order, in one transaction: [{id, card_id, expected_last_review, card: {due, '
  'stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review}, log: '
  '{rating, state, due, stability, difficulty, elapsed_days, last_elapsed_days, scheduled_days, learning_steps, '
  'reviewed_at}}]. Status per event: applied; already_applied (review_logs.id exists); stale (cards.last_review differs '
  'from expected_last_review, compared in milliseconds); not_found (card missing or hidden by RLS). 22023 = not a '
  'non-empty array or malformed event; any constraint violation undoes every event. No business rule (SPEC-023, ADR-021).';

-- Supabase default privileges grant execute on new public functions to every API role.
revoke execute on function apply_review_events(jsonb) from public, anon, service_role;
grant execute on function apply_review_events(jsonb) to authenticated;
