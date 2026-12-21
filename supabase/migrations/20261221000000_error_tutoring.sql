-- Error tutor (SPEC-018): request type and the atomic write of the concept cards it creates.
-- Additive for the application in production: an enum value and a new function; no table, column or policy changes.
alter type ai_request_type add value 'error_tutoring';

-- The new enum value is only compared inside the function body, which runs after this migration commits
-- (a value cannot be used in the transaction that adds it).
create function import_error_tutoring(p_ai_request_id uuid, p_cards jsonb)
returns int
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_card  jsonb;
  v_n     bigint;
  v_now   timestamptz := now();
  v_count int := 0;
begin
  -- Under RLS, another user's request is invisible, so it is reported like a closed one.
  perform 1 from ai_requests r
  where r.id = p_ai_request_id and r.status = 'awaiting_response' and r.type = 'error_tutoring'
  for update;
  if not found then
    raise exception 'AI request % is not an open error tutoring', p_ai_request_id using errcode = 'GB001';
  end if;

  -- An empty list is valid: every item may be outdated or every card unchecked, and the request still closes.
  if jsonb_typeof(p_cards) is distinct from 'array' then
    raise exception 'p_cards must be a JSON array' using errcode = '22023';
  end if;

  for v_card, v_n in select e.value, e.n from jsonb_array_elements(p_cards) with ordinality e(value, n) order by e.n loop
    if jsonb_typeof(v_card) is distinct from 'object'
       or jsonb_typeof(v_card -> 'subtopic_id') is distinct from 'string'
       or jsonb_typeof(v_card -> 'front') is distinct from 'string'
       or jsonb_typeof(v_card -> 'back') is distinct from 'string' then
      raise exception 'each card must be an object with subtopic_id, front and back as strings'
        using errcode = '22023';
    end if;

    -- The queue takes new cards by created_at, so 1 ms steps keep the order of the questions and of their cards.
    insert into cards (type, subtopic_id, front, back, source, created_at)
    values ('concept', (v_card ->> 'subtopic_id')::uuid, v_card ->> 'front', v_card ->> 'back', 'ai_manual',
            v_now + (v_n - 1) * interval '1 millisecond');
    v_count := v_count + 1;
  end loop;

  update ai_requests set status = 'imported', imported_at = v_now where id = p_ai_request_id;

  return v_count;
end $$;

comment on function import_error_tutoring(uuid, jsonb) is
  'Writes the concept cards of one error tutoring and closes its ai_requests row, in one transaction: '
  '[{subtopic_id, front, back}] in queue order; each card is concept, source ai_manual, owned by auth.uid(), new FSRS '
  'state, created_at = now() + (n - 1) ms. Returns the number of cards written; an empty list only closes the request. '
  'GB001 = request missing, not error_tutoring, closed or not visible; 22023 = p_cards not an array or malformed '
  'card; any constraint violation (e.g. 23503 unknown subtopic) undoes everything. No business rule (SPEC-018, ADR-021).';

-- Supabase default privileges grant execute on new public functions to every API role.
revoke execute on function import_error_tutoring(uuid, jsonb) from public, anon, service_role;
grant execute on function import_error_tutoring(uuid, jsonb) to authenticated;
