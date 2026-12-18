-- Exam date of the target exam and the write that brings card dues into the final stretch (SPEC-019).
-- Additive for the application in production: a nullable column, a check every current row meets and a new function.
alter table settings add column target_exam_date date;
alter table settings add constraint settings_exam_date_requires_target
  check (target_exam_id is not null or target_exam_date is null);
comment on column settings.target_exam_date is
  'Calendar day (America/Sao_Paulo) of the target exam; drives the final stretch of the review (docs/04).';

-- Pulling a card into the final stretch changes only cards.due: it is not a review, so no review_logs row.
-- The lock on last_review and due lets a review made meanwhile (another tab) win over the pull.
create function set_card_dues(p_moves jsonb)
returns table (target_card_id uuid, status text)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_move    jsonb;
  v_card_id uuid;
  v_updated int;
begin
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) = 0 then
    raise exception 'p_moves must be a non-empty JSON array' using errcode = '22023';
  end if;

  for v_move in select m.value from jsonb_array_elements(p_moves) with ordinality m(value, n) order by m.n loop
    -- expected_last_review and due must be present even when null, so a missing key cannot pass by accident;
    -- a null due reaches the update and undoes the whole call with 23502.
    if jsonb_typeof(v_move) is distinct from 'object'
       or jsonb_typeof(v_move -> 'card_id') is distinct from 'string'
       or coalesce(jsonb_typeof(v_move -> 'expected_last_review'), 'absent') not in ('string', 'null')
       or jsonb_typeof(v_move -> 'expected_due') is distinct from 'string'
       or coalesce(jsonb_typeof(v_move -> 'due'), 'absent') not in ('string', 'null') then
      raise exception 'each move must be an object with card_id, expected_last_review, expected_due and due'
        using errcode = '22023';
    end if;

    v_card_id      := (v_move ->> 'card_id')::uuid;
    target_card_id := v_card_id;

    -- Compared at millisecond precision, as in apply_review_events: the application holds JavaScript dates.
    update cards c
       set due = (v_move ->> 'due')::timestamptz
     where c.id = v_card_id
       and date_trunc('milliseconds', c.last_review)
           is not distinct from date_trunc('milliseconds', (v_move ->> 'expected_last_review')::timestamptz)
       and date_trunc('milliseconds', c.due) = date_trunc('milliseconds', (v_move ->> 'expected_due')::timestamptz);
    get diagnostics v_updated = row_count;

    status := case when v_updated = 1 then 'moved' else 'skipped' end;
    return next;
  end loop;
end $$;

comment on function set_card_dues(jsonb) is
  'Sets cards.due for each move, in the given order, in one transaction: [{card_id, expected_last_review, expected_due, '
  'due}]. Status per move: moved (last_review and due equal the expected ones, compared in milliseconds); skipped '
  '(the card changed, is missing or is hidden by RLS). 22023 = not a non-empty array or malformed move; a null due '
  '(23502) or any other violation undoes every move. Writes no other column and no review_logs row (SPEC-019, ADR-021).';

-- Supabase default privileges grant execute on new public functions to every API role.
revoke execute on function set_card_dues(jsonb) from public, anon, service_role;
grant execute on function set_card_dues(jsonb) to authenticated;
