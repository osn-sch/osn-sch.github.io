-- Apply once to an existing project after supabase.sql and schedule.sql.
-- Public role gets read-only journal data, teacher names, and the published schedule.
begin;

grant select (id, full_name) on public.profiles to anon;
drop policy if exists profiles_public_directory on public.profiles;
create policy profiles_public_directory on public.profiles
  for select to anon, authenticated using (true);

grant select on public.quarters, public.assignments to anon;
drop policy if exists quarters_public_read on public.quarters;
create policy quarters_public_read on public.quarters
  for select to anon, authenticated using (true);
drop policy if exists assignments_public_read on public.assignments;
create policy assignments_public_read on public.assignments
  for select to anon, authenticated using (true);

create or replace view public.school_directory with (security_invoker = true) as
  select id, full_name from public.profiles;
revoke all on public.school_directory from public, anon, authenticated;
grant select on public.school_directory to anon, authenticated;

grant select on public.school_schedule_store, public.school_schedule_published to anon;
grant execute on function public.is_school_admin() to anon;
drop policy if exists schedule_published_read on public.school_schedule_published;
create policy schedule_published_read on public.school_schedule_published
  for select to anon, authenticated using (true);
grant select on public.school_schedule to anon;

commit;
