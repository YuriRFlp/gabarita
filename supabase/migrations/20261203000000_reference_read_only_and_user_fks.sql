-- Multi-user structure: read-only reference tables, user_id foreign keys and account deletion (SPEC-007, ADR-014).
-- Policies and grants only on the question tables: no structural change to them here.

-- 1. Reference and content: select only, no write policy, no write grant.
do $$
declare t text;
begin
  foreach t in array array['exam_boards','rubrics','exams','topics','subtopics','incidences',
                           'papers','questions','question_topics','essay_prompts'] loop
    execute format('drop policy %I on %I', 'authenticated_' || t, t);
    execute format('create policy %I on %I for select to authenticated using (true)', 'read_' || t, t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- The batch import only writes reference tables, so the application has no use for it (SPEC-006, amendment 2).
revoke execute on function import_question_batch(uuid, jsonb, jsonb) from authenticated;

-- 2. Every personal row belongs to an existing user and goes away with it.
--    Fails loudly instead of deleting rows nobody can explain.
do $$
declare t text; orphans bigint;
begin
  foreach t in array array['materials','settings','study_sessions','schedule_items','mock_exams',
                           'answers','cards','essays','ai_requests','exam_weights',
                           'external_results'] loop
    execute format('select count(*) from %I x where not exists (select 1 from auth.users u where u.id = x.user_id)', t)
      into orphans;
    if orphans > 0 then
      raise exception 'orphan rows in %: %', t, orphans;
    end if;
    -- not valid + validate: the check runs without blocking writes for the whole table scan.
    execute format('alter table %I add constraint %I foreign key (user_id) references auth.users(id) on delete cascade not valid',
                   t, t || '_user_id_fkey');
    execute format('alter table %I validate constraint %I', t, t || '_user_id_fkey');
  end loop;
end $$;

-- truncate ignores RLS: one user could wipe every user's rows in a personal or child table.
do $$
declare t text;
begin
  foreach t in array array['materials','settings','study_sessions','schedule_items','mock_exams',
                           'answers','cards','essays','ai_requests','exam_weights','external_results',
                           'review_logs','mock_exam_questions'] loop
    execute format('revoke truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- Cascade deletes and RLS filter by user_id; these tables had no index starting with it.
create index idx_materials_user   on materials (user_id);
create index idx_mock_exams_user  on mock_exams (user_id);
create index idx_cards_user       on cards (user_id);
create index idx_essays_user      on essays (user_id);
create index idx_ai_requests_user on ai_requests (user_id);

-- 3. Deleted accounts, to re-apply deletions after restoring a backup (runbook). No policy: only the owner role reads it.
create table account_deletions (
  deleted_user_id uuid primary key,
  deleted_at      timestamptz not null default now()
);
alter table account_deletions enable row level security;
revoke all on account_deletions from anon, authenticated;
comment on table account_deletions is
  'UUID and time of each self-deleted account. Read only by the administrator to re-apply deletions after a restore; '
  'rows older than the backup retention (8 weeks) are purged by the runbook (SPEC-007).';

-- 4. Self-service account deletion without service_role in the app (the interface comes with SPEC-015).
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.account_deletions (deleted_user_id) values (uid) on conflict do nothing;
  delete from auth.users where id = uid;   -- foreign keys cascade to every personal and child row
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
comment on function public.delete_my_account() is
  'Deletes the calling user from auth.users; ON DELETE CASCADE removes all personal data (SPEC-007, ADR-014).';

-- 5. Daily keepalive against the Supabase Free 7-day pause (SPEC-007, P-8). A real query, no data returned.
create function public.keepalive() returns boolean
language sql stable security invoker set search_path = '' as $$ select true $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
comment on function public.keepalive() is 'Called daily by /api/keepalive so the project registers database activity (SPEC-007).';
