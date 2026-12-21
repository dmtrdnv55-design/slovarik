-- Meowcabulary: журнал ошибок и воронка + сводки для владельца.
-- Запускать в Supabase → SQL Editor → New snippet → вставить всё → Run. Можно запускать повторно.
-- Смотреть: Table Editor → events / вид «Сводка» (summary_users, summary_funnel, summary_errors).

-- События от приложения. Писать может любой (и гость без входа), читать — только вы в панели Supabase.
create table if not exists public.events (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  user_id uuid default auth.uid(),
  device  text not null default '',
  kind    text not null,                 -- 'error' | 'step'
  name    text not null,
  detail  text not null default '',
  ver     text not null default '',
  plat    text not null default '',
  constraint events_sizes check (
    kind in ('error', 'step') and length(name) <= 60 and length(detail) <= 500
    and length(device) <= 40 and length(ver) <= 20 and length(plat) <= 20)
);
create index if not exists events_at on public.events (at desc);
alter table public.events enable row level security;
drop policy if exists "anyone can log" on public.events;
create policy "anyone can log" on public.events
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
grant insert on public.events to anon, authenticated;

-- Сводка по ученикам: кто когда занимался, сколько слов, были ли ошибки.
create or replace view public.summary_users with (security_invoker = true) as
select u.email,
       u.created_at::date                                         as "зарегистрирован",
       u.last_sign_in_at::date                                    as "последний вход",
       (select max(s.d) from public.stats s where s.user_id = u.id) as "последний день",
       (select count(*) from public.stats s where s.user_id = u.id and s.d > current_date - 7
          and coalesce((s.data->>'trains')::int, 0) > 0)          as "дней с тренировками за 7",
       (select coalesce(sum((s.data->>'answers')::int), 0) from public.stats s
          where s.user_id = u.id and s.d > current_date - 7)      as "ответов за 7 дней",
       (select count(*) from public.words w where w.user_id = u.id) as "слов",
       (select count(*) from public.words w where w.user_id = u.id and w.lv >= 5) as "выучено",
       (select count(*) from public.events e where e.user_id = u.id and e.kind = 'error'
          and e.at > now() - interval '7 days')                   as "ошибок за 7 дней",
       exists (select 1 from public.push_subs p where p.user_id = u.id) as "напоминания"
from auth.users u
order by "последний день" desc nulls last;

-- Воронка за 30 дней: сколько устройств дошло до каждого шага.
create or replace view public.summary_funnel with (security_invoker = true) as
select name as "шаг", count(distinct device) as "устройств", count(*) as "раз",
       max(at)::date as "последний раз"
from public.events
where kind = 'step' and at > now() - interval '30 days'
group by name
order by "устройств" desc;

-- Ошибки за 7 дней, одинаковые сгруппированы.
create or replace view public.summary_errors with (security_invoker = true) as
select name as "ошибка", left(detail, 160) as "подробности", count(*) as "раз",
       count(distinct device) as "устройств", max(at) as "последний раз", max(ver) as "версия"
from public.events
where kind = 'error' and at > now() - interval '7 days'
group by name, left(detail, 160)
order by "последний раз" desc;

-- Сводки видны только в панели Supabase, не через приложение.
revoke all on public.summary_users, public.summary_funnel, public.summary_errors from anon, authenticated;
