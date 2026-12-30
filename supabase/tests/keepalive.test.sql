-- keepalive() for the daily ping against the Supabase Free pause (SPEC-007, CA-14).
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

select has_function('public', 'keepalive', array[]::text[], 'keepalive() exists');
select function_returns('public', 'keepalive', array[]::text[], 'boolean', 'keepalive() returns boolean');
select isnt_definer('public', 'keepalive', array[]::text[], 'keepalive() is security invoker');
select is((select proconfig from pg_proc where oid = 'public.keepalive()'::regprocedure),
          array['search_path=""'], 'keepalive() runs with an empty search_path');
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.keepalive()'::regprocedure and a.grantee = 0),
          'public has no execute on keepalive()');
select ok(has_function_privilege('anon', 'public.keepalive()', 'execute'), 'anon has execute on keepalive()');
select ok(has_function_privilege('authenticated', 'public.keepalive()', 'execute'),
          'authenticated has execute on keepalive()');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.keepalive(), false, 'keepalive() returns true for anon');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is(public.keepalive(), true, 'keepalive() returns true for authenticated');
reset role;

select * from finish();
rollback;
