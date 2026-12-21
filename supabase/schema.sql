-- Meowcabulary: таблицы и защита доступа.
-- Запускать в Supabase → SQL Editor → New query → вставить всё → Run.
-- Можно запускать повторно: ничего не сломает и не удалит.

-- Слова. Каждый пользователь видит и меняет только свои.
create table if not exists public.words (
  user_id   uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id        text        not null,
  w         text        not null default '',
  tr        text        not null default '',
  ipa       text        not null default '',
  pos       text        not null default '',
  ex        text        not null default '',
  ex_ru     text        not null default '',
  forms     text        not null default '',
  "set"     text        not null default '',
  lv        smallint    not null default 0,
  due       text        not null default '',
  added     bigint      not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.words enable row level security;
drop policy if exists "own words" on public.words;
create policy "own words" on public.words
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Профиль: имя, чтобы было видно, кто есть кто.
create table if not exists public.profiles (
  user_id    uuid        primary key default auth.uid() references auth.users(id) on delete cascade,
  name       text        not null default '',
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Статистика использования по дням (только счётчики, без слов).
create table if not exists public.stats (
  user_id uuid  not null default auth.uid() references auth.users(id) on delete cascade,
  d       date  not null,
  data    jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, d)
);
alter table public.stats enable row level security;
drop policy if exists "own stats" on public.stats;
create policy "own stats" on public.stats
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Подписки на напоминания (push).
create table if not exists public.push_subs (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null,
  sub      jsonb not null,
  hour     smallint not null default 20,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
alter table public.push_subs enable row level security;
drop policy if exists "own push" on public.push_subs;
create policy "own push" on public.push_subs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Время изменения слова обновляется само.
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists words_touch on public.words;
create trigger words_touch before update on public.words
  for each row execute function public.touch_updated_at();

grant select, insert, update, delete on public.words, public.profiles, public.stats, public.push_subs to authenticated;
