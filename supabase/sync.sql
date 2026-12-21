-- Meowcabulary: надёжная синхронизация между устройствами и календарь занятий в облаке.
-- Запускать в Supabase → SQL Editor → New snippet → вставить всё → Run. Можно запускать повторно.

-- 1. У каждого слова — время последнего изменения на устройстве (мс).
--    Если устройство присылает версию старше той, что уже в облаке, облако её не принимает.
alter table public.words add column if not exists mt bigint not null default 0;

create or replace function public.words_keep_newer() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mt < old.mt then return null; end if;  -- пришла устаревшая версия: оставляем свежую
  return new;
end $$;
drop trigger if exists a_words_keep_newer on public.words;
create trigger a_words_keep_newer before update on public.words
  for each row execute function public.words_keep_newer();

-- 2. Календарь занятий: сколько слов пройдено за день, отдельно по каждому устройству
--    (так телефон и компьютер не перезаписывают друг друга — в календаре они складываются).
create table if not exists public.activity (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  d       date not null,
  device  text not null,
  n       int  not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, d, device),
  constraint activity_sizes check (length(device) <= 40 and n >= 0 and n < 100000)
);
alter table public.activity enable row level security;
drop policy if exists "own activity" on public.activity;
create policy "own activity" on public.activity
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.activity to authenticated;
