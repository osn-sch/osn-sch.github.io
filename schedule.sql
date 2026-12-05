-- Выполнить один раз ПОСЛЕ supabase.sql. Существующие задания и профили не меняются.
begin;
create table public.school_schedule_store (
  id integer primary key check (id = 1),
  revision integer not null default 0,
  draft jsonb not null,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.school_schedule_published (
  id integer primary key check (id = 1),
  revision integer not null,
  published jsonb not null,
  published_at timestamptz not null default now()
);
create table public.school_schedule_history (
  revision integer primary key,
  document jsonb not null,
  published boolean not null,
  changed_by uuid not null references public.profiles(id),
  changed_at timestamptz not null default now()
);
alter table public.school_schedule_store enable row level security;
alter table public.school_schedule_published enable row level security;
alter table public.school_schedule_history enable row level security;
revoke all on public.school_schedule_store, public.school_schedule_published, public.school_schedule_history from anon, authenticated;
grant select on public.school_schedule_store, public.school_schedule_published to anon, authenticated;
grant select on public.school_schedule_history to authenticated;
create policy schedule_draft_read on public.school_schedule_store for select to authenticated using (public.is_school_admin());
create policy schedule_published_read on public.school_schedule_published for select to anon, authenticated using (true);
create policy schedule_history_read on public.school_schedule_history for select to authenticated using (public.is_school_admin());

-- security_invoker сохраняет RLS таблиц; учитель никогда не получает черновик.
create view public.school_schedule with (security_invoker = true) as
select s.id, s.revision, s.draft, p.published, p.published_at
from public.school_schedule_store s left join public.school_schedule_published p using (id)
where public.is_school_admin()
union all
select p.id, p.revision, null::jsonb as draft, p.published, p.published_at
from public.school_schedule_published p where not public.is_school_admin();
revoke all on public.school_schedule from anon, authenticated;
grant select on public.school_schedule to anon, authenticated;

create function public.check_school_schedule(doc jsonb, publishing boolean)
returns void language plpgsql set search_path = '' as $$
declare l jsonb; t jsonb; w jsonb; r jsonb; g jsonb; conflict text;
begin
  if doc is null or jsonb_typeof(doc) <> 'object'
     or jsonb_typeof(doc->'lessons') is distinct from 'array'
     or jsonb_typeof(doc->'teachers') is distinct from 'array'
     or jsonb_typeof(doc->'rooms') is distinct from 'array'
     or jsonb_typeof(doc->'source') is distinct from 'string'
     or length(doc->>'source') > 500
     or coalesce(doc->>'cycle_start','') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Неверный формат расписания';
  end if;
  if extract(isodow from (doc->>'cycle_start')::date) <> 1 then
    raise exception 'Начало недели А должно быть понедельником';
  end if;
  if jsonb_array_length(doc->'lessons') > 2000 or jsonb_array_length(doc->'teachers') > 200 or jsonb_array_length(doc->'rooms') > 200 then
    raise exception 'Превышен размер расписания';
  end if;
  if exists (select 1 from jsonb_array_elements(doc->'lessons') x group by x->>'id' having count(*) > 1)
     or exists (select 1 from jsonb_array_elements(doc->'teachers') x group by lower(trim(x->>'name')) having count(*) > 1)
     or exists (select 1 from jsonb_array_elements_text(doc->'rooms') x group by lower(trim(x)) having count(*) > 1) then
    raise exception 'Повторяются идентификаторы, учителя или кабинеты';
  end if;
  for r in select * from jsonb_array_elements(doc->'rooms') loop
    if jsonb_typeof(r) <> 'string' or length(trim(r #>> '{}')) not between 1 and 80 then raise exception 'Некорректный кабинет'; end if;
  end loop;
  for t in select * from jsonb_array_elements(doc->'teachers') loop
    if jsonb_typeof(t->'name') is distinct from 'string' or length(trim(t->>'name')) not between 1 and 160
       or jsonb_typeof(t->'windows') is distinct from 'array' then raise exception 'Некорректный учитель'; end if;
    for w in select * from jsonb_array_elements(t->'windows') loop
      if coalesce(w->>'day','') not in ('Пн','Вт','Ср','Чт','Пт')
         or jsonb_typeof(w->'start') is distinct from 'number' or coalesce(w->>'start','') !~ '^\d+$'
         or jsonb_typeof(w->'end') is distinct from 'number' or coalesce(w->>'end','') !~ '^\d+$' then raise exception 'Некорректное окно учителя'; end if;
      if (w->>'start')::numeric < 0 or (w->>'end')::numeric > 1440 or (w->>'start')::numeric >= (w->>'end')::numeric then raise exception 'Некорректное окно учителя'; end if;
    end loop;
  end loop;
  for l in select * from jsonb_array_elements(doc->'lessons') loop
    if jsonb_typeof(l->'id') is distinct from 'string' or coalesce(l->>'id','') !~ '^[a-zA-Z0-9-]{1,80}$'
       or coalesce(l->>'week','') not in ('A','B') or coalesce(l->>'day','') not in ('Пн','Вт','Ср','Чт','Пт')
       or jsonb_typeof(l->'start') is distinct from 'number' or coalesce(l->>'start','') !~ '^\d+$'
       or jsonb_typeof(l->'end') is distinct from 'number' or coalesce(l->>'end','') !~ '^\d+$'
       or jsonb_typeof(l->'grades') is distinct from 'array'
       or coalesce(l->>'kind','') not in ('lesson','self','activity','common')
       or jsonb_typeof(l->'subject') is distinct from 'string' or length(trim(l->>'subject')) not between 1 and 120
       or jsonb_typeof(l->'teacher_name') is distinct from 'string' or length(l->>'teacher_name') > 160
        or jsonb_typeof(l->'room') is distinct from 'string' or length(l->>'room') > 80
        or (l ? 'color_key' and coalesce(l->>'color_key','') not in ('auto','rose','coral','amber','lemon','mint','teal','sky','periwinkle','lilac','stone')) then raise exception 'Некорректное занятие'; end if;
    if (l->>'start')::numeric < 0 or (l->>'end')::numeric > 1440 or (l->>'start')::numeric >= (l->>'end')::numeric
       or jsonb_array_length(l->'grades') not between 1 and 4 then raise exception 'Некорректное время или класс'; end if;
    for g in select * from jsonb_array_elements(l->'grades') loop
      if jsonb_typeof(g) <> 'number' or (g #>> '{}') not in ('5','6','7','8') then raise exception 'Некорректный класс'; end if;
    end loop;
    if exists (select 1 from jsonb_array_elements(l->'grades') x group by x having count(*) > 1) then raise exception 'Класс повторяется в группе'; end if;
    if publishing then
      if l->>'kind' <> 'common' and (trim(l->>'teacher_name') = '' or trim(l->>'room') = '') then
        raise exception 'Не назначены учитель или кабинет: %', l->>'subject';
      end if;
      if trim(l->>'teacher_name') <> '' then
        select x into t from jsonb_array_elements(doc->'teachers') x where lower(trim(x->>'name')) = lower(trim(l->>'teacher_name'));
        if t is null then raise exception 'Учитель отсутствует в справочнике: %', l->>'teacher_name'; end if;
        if not exists (select 1 from jsonb_array_elements(t->'windows') x where x->>'day' = l->>'day'
          and (x->>'start')::integer <= (l->>'start')::integer and (x->>'end')::integer >= (l->>'end')::integer) then
          raise exception 'Вне доступного времени: %, %', l->>'teacher_name', l->>'subject';
        end if;
      end if;
      if trim(l->>'room') <> '' and not exists (select 1 from jsonb_array_elements_text(doc->'rooms') x where lower(trim(x)) = lower(trim(l->>'room'))) then
        raise exception 'Кабинет отсутствует в справочнике: %', l->>'room';
      end if;
    end if;
  end loop;
  if publishing then
    select (a->>'subject') || ' / ' || (b->>'subject') into conflict
    from jsonb_array_elements(doc->'lessons') a, jsonb_array_elements(doc->'lessons') b
    where a->>'id' < b->>'id' and a->>'week' = b->>'week' and a->>'day' = b->>'day'
      and (a->>'start')::integer < (b->>'end')::integer and (b->>'start')::integer < (a->>'end')::integer
      and ((trim(a->>'teacher_name') <> '' and lower(trim(a->>'teacher_name')) = lower(trim(b->>'teacher_name')))
        or (trim(a->>'room') <> '' and lower(trim(a->>'room')) = lower(trim(b->>'room')))
        or exists (select 1 from jsonb_array_elements(a->'grades') ga, jsonb_array_elements(b->'grades') gb where ga = gb)) limit 1;
    if conflict is not null then raise exception 'Пересечение учителя, кабинета или класса: %', conflict; end if;
  end if;
end;
$$;
revoke all on function public.check_school_schedule(jsonb, boolean) from public, anon, authenticated;

-- Единственный путь записи: проверка роли, атомарная версия, проверка публикации.
create function public.save_school_schedule(p_document jsonb, p_revision integer, p_publish boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare current_revision integer; result jsonb;
begin
  if not public.is_school_admin() then raise exception 'Расписание изменяет только администратор' using errcode = '42501'; end if;
  if p_publish is null or p_revision is null then raise exception 'Не указаны версия или режим сохранения'; end if;
  perform pg_catalog.pg_advisory_xact_lock(78314624);
  select revision into current_revision from public.school_schedule_store where id = 1 for update;
  current_revision := coalesce(current_revision, 0);
  if p_revision <> current_revision then raise exception 'Расписание изменено другим администратором. Обновите данные.' using errcode = '40001'; end if;
  perform public.check_school_schedule(p_document, p_publish);
  insert into public.school_schedule_store (id, revision, draft, updated_by)
    values (1, current_revision + 1, p_document, auth.uid())
    on conflict (id) do update set revision = excluded.revision, draft = excluded.draft, updated_by = excluded.updated_by, updated_at = now();
  if p_publish then
    insert into public.school_schedule_published (id, revision, published) values (1, current_revision + 1, p_document)
      on conflict (id) do update set revision = excluded.revision, published = excluded.published, published_at = now();
  end if;
  insert into public.school_schedule_history (revision, document, published, changed_by)
    values (current_revision + 1, p_document, p_publish, auth.uid());
  select jsonb_build_object('id',s.id,'revision',s.revision,'draft',s.draft,'published',p.published,'published_at',p.published_at) into result
    from public.school_schedule_store s left join public.school_schedule_published p using (id) where s.id = 1;
  return result;
end;
$$;
revoke all on function public.save_school_schedule(jsonb, integer, boolean) from public, anon;
grant execute on function public.save_school_schedule(jsonb, integer, boolean) to authenticated;
commit;
