-- Meowcabulary: подсчёт слов для вечерних напоминаний.
-- Запускать в Supabase → SQL Editor → New snippet → вставить всё → Run. Можно запускать повторно.
-- Функцию может вызвать только сервер рассылки (секретный ключ), не приложение и не посторонние.

create or replace function public.push_due(today text)
returns table (user_id uuid, name text, endpoint text, sub jsonb, due integer)
language sql stable security definer set search_path = '' as $$
  select p.user_id,
         coalesce(nullif(pr.name, ''), split_part(u.email, '@', 1)) as name,
         p.endpoint,
         p.sub,
         (select count(*)::int from public.words w
           where w.user_id = p.user_id and w.w <> '' and (w.due = '' or w.due <= today)) as due
  from public.push_subs p
  join auth.users u on u.id = p.user_id
  left join public.profiles pr on pr.user_id = p.user_id;
$$;

revoke all on function public.push_due(text) from public, anon, authenticated;
grant execute on function public.push_due(text) to service_role;
