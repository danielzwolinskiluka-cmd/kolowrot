-- =====================================================================
--  KOŁOWROT – baza danych
--  Wklej CAŁY ten plik w Supabase → SQL Editor → New query → Run.
--
--  ⚠️  ZANIM klikniesz "Run": zmień dwa kody rodziny poniżej (KROK A).
--  Skrypt można uruchomić ponownie – niczego nie skasuje.
-- =====================================================================

-- ---------------------------------------------------------------------
-- KROK A: KODY RODZINY  (zmień teksty w apostrofach!)
--   * kod dla dorosłych – podaj go tylko babci, tacie, wujkowi
--   * kod dla dziecka   – podaj go tylko dziecku
--   Wielkość liter nie ma znaczenia. Najlepiej min. 8 znaków.
-- ---------------------------------------------------------------------
create table if not exists public.family_settings (
  id int primary key default 1 check (id = 1),
  adult_code text not null,
  child_code text not null
);

insert into public.family_settings (id, adult_code, child_code)
values (1,
  'ZMIEN-MNIE-dorosly',      -- ← KOD DLA DOROSŁYCH
  'ZMIEN-MNIE-dziecko'       -- ← KOD DLA DZIECKA
)
on conflict (id) do update
  set adult_code = excluded.adult_code,
      child_code = excluded.child_code;

-- =====================================================================
--  Poniżej nic nie trzeba zmieniać.
-- =====================================================================

alter table public.family_settings enable row level security;
-- (brak reguł = nikt z aplikacji nie odczyta kodów)

-- ---------------------------------------------------------------------
-- Domownicy
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  role text not null check (role in ('adult', 'child')),
  color text not null default '#2e86de',
  created_at timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_adult() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'adult', false)
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() is not null
$$;

-- Dołączenie do rodziny kodem (wywoływane z aplikacji po rejestracji)
create or replace function public.join_family(p_code text, p_name text)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  s public.family_settings;
  r text;
  n int;
  result public.profiles;
  palette text[] := array['#e4572e', '#2e86de', '#17a589', '#8e44ad', '#f39c12', '#d81b60'];
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowany';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Podaj imię';
  end if;
  select * into s from public.family_settings where id = 1;
  if s.id is null then
    raise exception 'Brak ustawień rodziny – uruchom ponownie skrypt 01_baza.sql';
  end if;
  if s.adult_code ilike 'ZMIEN-MNIE%' or s.child_code ilike 'ZMIEN-MNIE%' then
    raise exception 'Kody rodziny nie zostały jeszcze ustawione (instrukcja, krok 2)';
  end if;
  if lower(trim(p_code)) = lower(trim(s.adult_code)) then
    r := 'adult';
  elsif lower(trim(p_code)) = lower(trim(s.child_code)) then
    r := 'child';
  else
    raise exception 'Nieprawidłowy kod rodziny';
  end if;

  select count(*) into n from public.profiles;
  insert into public.profiles (id, name, role, color)
  values (auth.uid(), trim(p_name), r, palette[(n % 6) + 1])
  on conflict (id) do update set role = excluded.role, name = excluded.name
  returning * into result;
  return result;
end
$$;

-- ---------------------------------------------------------------------
-- Dyżury (kto kiedy opiekuje się dzieckiem)
-- ---------------------------------------------------------------------
create table if not exists public.care_shifts (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  start_time time,
  end_time time,
  caregiver_id uuid references public.profiles(id) on delete set null,
  note text,
  swap_requested boolean not null default false,
  swap_note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists care_shifts_day on public.care_shifts(day);

-- ---------------------------------------------------------------------
-- Zadania dziecka (prace domowe, sprawdziany)
-- ---------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'homework' check (kind in ('homework', 'test', 'other')),
  subject text,
  title text not null,
  details text,
  due_date date not null,
  done boolean not null default false,
  done_by uuid references public.profiles(id) on delete set null,
  done_at timestamptz,
  child_reported boolean not null default false,
  child_reported_at timestamptz,
  series_id uuid,                -- wspólne dla zadań powtarzających się co tydzień
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.tasks add column if not exists series_id uuid;
create index if not exists tasks_due on public.tasks(due_date);
create index if not exists tasks_series on public.tasks(series_id);

-- Dziecko może tylko zgłosić "zrobiłem" – zatwierdza dorosły
create or replace function public.child_report_task(p_task uuid, p_value boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'child' then
    raise exception 'Tylko dziecko może zgłaszać wykonanie';
  end if;
  update public.tasks
     set child_reported = p_value,
         child_reported_at = case when p_value then now() end
   where id = p_task and not done;
end
$$;

-- ---------------------------------------------------------------------
-- Wydarzenia jednorazowe (lekarz, wywiadówka, wycieczka…)
-- ---------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  start_time time,
  title text not null,
  kind text not null default 'other' check (kind in ('doctor', 'school', 'activity', 'other')),
  place text,
  details text,
  for_child boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists events_day on public.events(day);

-- ---------------------------------------------------------------------
-- Dni wolne od szkoły (ferie, przerwy świąteczne, dni dyrektorskie…)
-- Święta ustawowe aplikacja liczy sama – nie trzeba ich tu wpisywać.
-- ---------------------------------------------------------------------
create table if not exists public.days_off (
  id uuid primary key default gen_random_uuid(),
  start_day date not null,
  end_day date not null,
  title text not null,
  kind text not null default 'other' check (kind in ('break', 'other')),
  created_at timestamptz not null default now(),
  check (end_day >= start_day)
);

-- ---------------------------------------------------------------------
-- Stały plan tygodnia (lekcje, zajęcia dodatkowe)
-- ---------------------------------------------------------------------
create table if not exists public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  weekday int not null check (weekday between 1 and 7),   -- 1 = poniedziałek
  start_time time,
  end_time time,
  title text not null,
  place text,
  bring text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Wspólne zasady
-- ---------------------------------------------------------------------
create table if not exists public.rules (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  details text,
  for_child boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Zdrowie i kontakty
-- ---------------------------------------------------------------------
create table if not exists public.info_items (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'other' check (category in ('meds', 'allergy', 'doctor', 'contact', 'other')),
  title text not null,
  details text,
  phone text,
  for_child boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Do kupienia / do zabrania
-- ---------------------------------------------------------------------
create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  done boolean not null default false,
  added_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Czat dorosłych (wiadomości, uwagi o zachowaniu, przekazania)
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  kind text not null default 'chat' check (kind in ('chat', 'praise', 'behavior', 'handover', 'important')),
  body text not null default '',
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists messages_created on public.messages(created_at);

-- ---------------------------------------------------------------------
-- Powiadomienia push
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then
    raise exception 'Brak dostępu';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end
$$;

-- Klucze do powiadomień – tworzy je sama funkcja "powiadomienia"
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  public_key text,
  private_jwk jsonb,
  cron_secret text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into public.push_config (id) values (1) on conflict (id) do nothing;
alter table public.push_config enable row level security;
-- (brak reguł = tylko serwer ma dostęp)

-- =====================================================================
--  UPRAWNIENIA (Row Level Security)
--  Pilnuje tego serwer – dziecko fizycznie nie może odczytać czatu.
-- =====================================================================
alter table public.profiles           enable row level security;
alter table public.care_shifts        enable row level security;
alter table public.tasks              enable row level security;
alter table public.events             enable row level security;
alter table public.schedule_items     enable row level security;
alter table public.days_off           enable row level security;
alter table public.rules              enable row level security;
alter table public.info_items         enable row level security;
alter table public.shopping_items     enable row level security;
alter table public.messages           enable row level security;
alter table public.push_subscriptions enable row level security;

-- Niezalogowani nie mają dostępu do niczego
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.my_role(), public.is_adult(), public.is_member(),
  public.join_family(text, text), public.child_report_task(uuid, boolean),
  public.save_push_subscription(text, text, text) to authenticated;

-- Zalogowani mogą korzystać z tabel aplikacji – a reguły RLS poniżej decydują,
-- KTO widzi i zmienia KTÓRE wiersze (nowe projekty Supabase nie dają tego automatycznie)
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.care_shifts, public.tasks, public.events, public.schedule_items, public.rules,
  public.info_items, public.shopping_items, public.messages, public.push_subscriptions, public.days_off
  to authenticated;

-- Serwer (funkcja „powiadomienia”) ma pełny dostęp – też trzeba to nadać jawnie
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tabele z prywatnymi kluczami – całkowicie zamknięte
revoke all on public.family_settings, public.push_config from authenticated;

-- profiles: każdy domownik widzi wszystkich; zmienić można tylko swoje imię i kolor
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_member());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (name, color) on public.profiles to authenticated;

-- Tabele, które widzą wszyscy domownicy, a zmieniają tylko dorośli
do $$
declare t text;
begin
  foreach t in array array['care_shifts', 'tasks', 'schedule_items', 'days_off'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_write on public.%1$s for all to authenticated using (public.is_adult()) with check (public.is_adult())', t);
  end loop;

  -- Tabele, w których dziecko widzi tylko pozycje oznaczone "widoczne dla dziecka"
  foreach t in array array['events', 'rules', 'info_items'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (public.is_adult() or (public.is_member() and for_child))', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_write on public.%1$s for all to authenticated using (public.is_adult()) with check (public.is_adult())', t);
  end loop;

  -- Tylko dla dorosłych
  foreach t in array array['shopping_items'] loop
    execute format('drop policy if exists %1$s_all on public.%1$s', t);
    execute format('create policy %1$s_all on public.%1$s for all to authenticated using (public.is_adult()) with check (public.is_adult())', t);
  end loop;
end
$$;

-- messages: tylko dorośli; pisać można tylko we własnym imieniu
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (public.is_adult());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_adult() and author_id = auth.uid());
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (public.is_adult() and author_id = auth.uid())
  with check (public.is_adult() and author_id = auth.uid());
drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete to authenticated
  using (public.is_adult() and author_id = auth.uid());

-- push_subscriptions: każdy zarządza tylko swoimi
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- =====================================================================
--  Odświeżanie na żywo (Realtime)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['profiles', 'care_shifts', 'tasks', 'events', 'schedule_items', 'days_off',
                           'rules', 'info_items', 'shopping_items', 'messages'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end
$$;

select 'Gotowe! Baza Kołowrotu jest przygotowana.' as wynik;
