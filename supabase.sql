-- Выполнить один раз в SQL Editor нового проекта Supabase.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 200),
  is_admin boolean not null default false
);
create table public.quarters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null check (end_date >= start_date)
);
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id),
  quarter_id uuid not null references public.quarters(id),
  grade integer not null check (grade between 1 and 8),
  subject text not null check (length(trim(subject)) between 1 and 100),
  title text not null check (length(trim(title)) between 1 and 200),
  description text not null check (length(trim(description)) between 1 and 5000),
  week_start date not null check (extract(isodow from week_start) = 1),
  due_date date not null check (due_date >= week_start),
  minutes integer not null check (minutes between 1 and 1440),
  status text not null default 'planned' check (status in ('planned','partial','done')),
  created_at timestamptz not null default now()
);
create index assignments_quarter_due on public.assignments(quarter_id,due_date);
create index assignments_teacher on public.assignments(teacher_id);

-- Функции читают права из защищённой таблицы, а не из изменяемых метаданных пользователя.
create function public.is_school_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = (select auth.uid()));
$$;
create function public.is_school_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = (select auth.uid()) and is_admin);
$$;
revoke all on function public.is_school_member() from public;
revoke all on function public.is_school_admin() from public;
grant execute on function public.is_school_member(), public.is_school_admin() to anon, authenticated;

create function public.validate_assignment_dates() returns trigger language plpgsql set search_path = '' as $$
declare q public.quarters;
begin
  select * into q from public.quarters where id = new.quarter_id;
  if q.id is null or new.due_date < q.start_date or new.due_date > q.end_date
     or new.week_start < date_trunc('week',q.start_date::timestamp)::date or new.week_start > q.end_date then
    raise exception 'Даты задания должны принадлежать выбранной четверти';
  end if;
  return new;
end;
$$;
create trigger assignment_dates before insert or update on public.assignments for each row execute function public.validate_assignment_dates();

alter table public.profiles enable row level security;
alter table public.quarters enable row level security;
alter table public.assignments enable row level security;
revoke all on public.profiles, public.quarters, public.assignments from anon, authenticated;
grant select (id, full_name) on public.profiles to anon;
grant select on public.profiles, public.quarters to authenticated;
grant select on public.quarters, public.assignments to anon;
grant select, insert, update, delete on public.assignments to authenticated;
create policy profiles_read on public.profiles for select to authenticated using (public.is_school_member());
create policy profiles_public_directory on public.profiles for select to anon, authenticated using (true);
create policy quarters_read on public.quarters for select to authenticated using (public.is_school_member());
create policy quarters_public_read on public.quarters for select to anon, authenticated using (true);
create policy assignments_read on public.assignments for select to authenticated using (public.is_school_member());
create policy assignments_public_read on public.assignments for select to anon, authenticated using (true);
create policy assignments_insert on public.assignments for insert to authenticated with check (public.is_school_member() and teacher_id = (select auth.uid()));
create policy assignments_update on public.assignments for update to authenticated
  using (public.is_school_member() and (teacher_id = (select auth.uid()) or public.is_school_admin()))
  with check (public.is_school_member() and (teacher_id = (select auth.uid()) or public.is_school_admin()));
create policy assignments_delete on public.assignments for delete to authenticated using (public.is_school_member() and (teacher_id = (select auth.uid()) or public.is_school_admin()));

create view public.school_directory with (security_invoker = true) as
  select id, full_name from public.profiles;
revoke all on public.school_directory from public, anon, authenticated;
grant select on public.school_directory to anon, authenticated;

-- Календарь не заполнен намеренно: внесите реальные даты школы по README.
