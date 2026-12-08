-- Estatísticas de utilização (v269, pedido do Tiago): a app regista eventos (abrir a app, ver um cântico, pesquisar,
-- abrir partituras, ouvir gravações, descarregar PDF, folhas, mudar de perfil, erros…) e o Gestor vê um resumo em
-- «Estatísticas de utilização», ao lado da «Gestão de utilizadores». Sem IP nem localização. Guardados 400 dias.
-- Escrever: só pela função log_usage (utilizador autorizado, com limites). Ler: só pela função usage_stats (Gestor).
create table if not exists public.usage_events (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  user_id uuid not null,
  email   text,
  role    text,          -- perfil máximo da pessoa (allowed_emails.role)
  mode    text,          -- perfil em uso na app quando o evento aconteceu (cancioneiro / coro / maestro / gestor)
  ev      text not null, -- ex.: app.open, song.view, search, score.open, audio.play, pdf.download, error
  key     text,          -- ex.: o cântico (slug) ou a folha
  meta    jsonb,         -- pormenores pequenos (ex.: {"voice":true,"n":0,"q":"…"} numa pesquisa)
  sess    text,          -- sessão (uma abertura da app; nova após 30 min parada)
  ver     text           -- versão da app
);
create index if not exists usage_events_at on public.usage_events (at desc);
create index if not exists usage_events_ev_at on public.usage_events (ev, at desc);
create index if not exists usage_events_user_at on public.usage_events (user_id, at desc);
alter table public.usage_events enable row level security; -- sem políticas: só as funções abaixo e a chave de serviço
revoke all on public.usage_events from anon, authenticated;

-- Registar: até 50 eventos por chamada, até 3000 por pessoa e dia; campos curtos; o resto vem da sessão
create or replace function public.log_usage(evs jsonb) returns int language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mail text := lower(coalesce(auth.jwt() ->> 'email', '')); r text; n int;
begin
  if uid is null or not public.is_allowed() then return 0; end if;
  if jsonb_typeof(evs) <> 'array' then return 0; end if;
  if (select count(*) from public.usage_events where user_id = uid and at > now() - interval '1 day') > 3000 then return 0; end if;
  select role into r from public.allowed_emails where email = mail;
  insert into public.usage_events (at, user_id, email, role, mode, ev, key, meta, sess, ver)
  select least(now(), greatest(now() - interval '2 days', coalesce((x->>'at')::timestamptz, now()))), uid, mail, r,
         left(x->>'mode', 12), left(x->>'ev', 40), left(x->>'key', 200),
         case when length(coalesce((x->'meta')::text, '')) <= 1000 then x->'meta' end,
         left(x->>'sess', 40), left(x->>'ver', 30)
  from (select value as x from jsonb_array_elements(evs) limit 50) e
  where coalesce(x->>'ev', '') ~ '^[a-z][a-z_.]{0,39}$';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.log_usage(jsonb) from public, anon;
grant execute on function public.log_usage(jsonb) to authenticated;

-- Resumo para o Gestor: últimos p_days dias (1–400). Datas e horas de Lisboa.
create or replace function public.usage_stats(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(1, least(coalesce(p_days, 30), 400)); since timestamptz := now() - make_interval(days => d); out jsonb;
begin
  if public.my_rank() < 4 then raise exception 'Só o perfil Gestor vê as estatísticas.'; end if;
  with ev as (select *, (at at time zone 'Europe/Lisbon') as lt from public.usage_events where at >= since),
  ses as (select sess, min(at) a0, max(at) a1, count(*) filter (where ev = 'song.view') views, bool_or(ev = 'search') searched
          from ev where sess is not null group by sess),
  srv as (select * from public.access_log where at >= since)
  select jsonb_build_object(
    'days', d,
    'since', since,
    'first_event', (select min(at) from public.usage_events),
    'summary', (select jsonb_build_object(
        'users', count(distinct user_id),
        'sessions', count(distinct sess),
        'views', count(*) filter (where ev = 'song.view'),
        'songs', count(distinct key) filter (where ev = 'song.view'),
        'searches', count(*) filter (where ev = 'search'),
        'downloads', count(*) filter (where ev = 'pdf.download'),
        'scores', count(*) filter (where ev = 'score.open'),
        'audio', count(*) filter (where ev = 'audio.play'),
        'errors', count(*) filter (where ev in ('error', 'api.error')),
        'registered', (select count(*) from public.allowed_emails)) from ev),
    'sessions_info', (select jsonb_build_object(
        'median_min', round((percentile_cont(0.5) within group (order by extract(epoch from a1 - a0)) / 60)::numeric, 1),
        'avg_views', round(avg(views)::numeric, 1),
        'with_search', round(100.0 * avg(case when searched then 1 else 0 end), 0)) from ses),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('d', g.dd, 'users', coalesce(x.users, 0), 'sessions', coalesce(x.sessions, 0), 'views', coalesce(x.views, 0)) order by g.dd), '[]')
        from generate_series((since at time zone 'Europe/Lisbon')::date, (now() at time zone 'Europe/Lisbon')::date, interval '1 day') g(dd)
        left join (select lt::date dd, count(distinct user_id) users, count(distinct sess) sessions, count(*) filter (where ev = 'song.view') views from ev group by 1) x on x.dd = g.dd::date),
    'modes', (select coalesce(jsonb_agg(jsonb_build_object('mode', mode, 'users', users, 'sessions', sessions, 'events', events) order by events desc), '[]')
        from (select coalesce(mode, '?') mode, count(distinct user_id) users, count(distinct sess) sessions, count(*) events from ev group by 1) m),
    'features', (select coalesce(jsonb_agg(jsonb_build_object('ev', e, 'n', n, 'users', u) order by n desc), '[]')
        from (select ev e, count(*) n, count(distinct user_id) u from ev where ev not in ('error', 'api.error') group by 1) f),
    'top_songs', (select coalesce(jsonb_agg(jsonb_build_object('slug', t.key, 'title', s.title, 'n', t.n, 'users', t.u) order by t.n desc, s.title), '[]')
        from (select key, count(*) n, count(distinct user_id) u from ev where ev = 'song.view' and key is not null group by 1 order by 2 desc limit 20) t
        left join public.songs s on s.slug = t.key),
    'searches', (select jsonb_build_object(
        'total', count(*), 'voice', count(*) filter (where (meta->>'voice')::boolean),
        'empty', count(*) filter (where (meta->>'n')::int = 0),
        'empty_top', (select coalesce(jsonb_agg(jsonb_build_object('q', q, 'n', n) order by n desc), '[]')
           from (select lower(meta->>'q') q, count(*) n from ev where ev = 'search' and (meta->>'n')::int = 0 and coalesce(meta->>'q', '') <> '' group by 1 order by 2 desc limit 15) z))
        from ev where ev = 'search'),
    'downloads', (select coalesce(jsonb_agg(jsonb_build_object('what', w, 'n', n, 'users', u) order by n desc), '[]')
        from (select coalesce(meta->>'what', '?') w, count(*) n, count(distinct user_id) u from ev where ev = 'pdf.download' group by 1) x),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'n', coalesce(n, 0)) order by h), '[]')
        from generate_series(0, 23) h left join (select extract(hour from lt)::int hh, count(distinct sess) n from ev group by 1) x on x.hh = h),
    'weekdays', (select coalesce(jsonb_agg(jsonb_build_object('w', w, 'n', coalesce(n, 0)) order by w), '[]')
        from generate_series(1, 7) w left join (select extract(isodow from lt)::int ww, count(distinct sess) n from ev group by 1) x on x.ww = w),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('dev', dev, 'app', app, 'n', n) order by n desc), '[]')
        from (select coalesce(meta->>'dev', '?') dev, coalesce((meta->>'pwa')::boolean, false) app, count(distinct user_id) n from ev where ev = 'app.open' group by 1, 2) x),
    'versions', (select coalesce(jsonb_agg(jsonb_build_object('ver', ver, 'users', u, 'last', l) order by l desc), '[]')
        from (select ver, count(distinct user_id) u, max(at) l from ev where ver is not null group by 1 order by 3 desc limit 8) x),
    'people', (select coalesce(jsonb_agg(p order by (p->>'last') desc nulls last, p->>'name'), '[]') from (
        select jsonb_build_object('email', a.email, 'name', coalesce(a.name, a.email), 'role', a.role,
          'last', (select max(at) from public.usage_events u where u.email = a.email),
          'days', (select count(distinct lt::date) from ev where ev.email = a.email),
          'sessions', (select count(distinct sess) from ev where ev.email = a.email),
          'views', (select count(*) from ev where ev.email = a.email and ev.ev = 'song.view'),
          'searches', (select count(*) from ev where ev.email = a.email and ev.ev = 'search'),
          'downloads', (select count(*) from ev where ev.email = a.email and ev.ev = 'pdf.download'),
          'errors', (select count(*) from ev where ev.email = a.email and ev.ev in ('error', 'api.error')),
          'mode', (select mode from ev where ev.email = a.email group by mode order by count(*) desc limit 1),
          'server', (select count(*) from srv where srv.email = a.email)) p
        from public.allowed_emails a) pp),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('msg', m, 'n', n, 'users', u, 'last', l, 'ver', v) order by n desc), '[]')
        from (select coalesce(meta->>'msg', ev) m, count(*) n, count(distinct user_id) u, max(at) l, max(ver) v
              from ev where ev in ('error', 'api.error') group by 1 order by 2 desc limit 20) x),
    -- por folha (v272, back office): aberturas, pessoas, PDF gerados, partilhas
    'folhas', (select coalesce(jsonb_agg(jsonb_build_object('id', key, 'opens', o, 'users', u, 'pdf', p, 'share', sh, 'last', l)), '[]')
        from (select key, count(*) filter (where ev = 'folha.open') o, count(distinct user_id) filter (where ev = 'folha.open') u,
                     count(*) filter (where ev = 'folha.pdf') p, count(*) filter (where ev = 'folha.share') sh, max(at) l
              from ev where ev like 'folha.%' and key is not null group by key) x),
    -- pedidos ao servidor (access_log, desde out/2026): já existiam antes destas estatísticas
    'server', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'users', u) order by n desc), '[]')
        from (select kind, count(*) n, count(distinct user_id) u from srv where kind <> 'alerta' group by 1) x),
    'server_daily', (select coalesce(jsonb_agg(jsonb_build_object('d', g.dd, 'users', coalesce(x.users, 0)) order by g.dd), '[]')
        from generate_series((since at time zone 'Europe/Lisbon')::date, (now() at time zone 'Europe/Lisbon')::date, interval '1 day') g(dd)
        left join (select (at at time zone 'Europe/Lisbon')::date dd, count(distinct user_id) users from srv group by 1) x on x.dd = g.dd::date)
  ) into out;
  return out;
end $$;
revoke execute on function public.usage_stats(int) from public, anon;
grant execute on function public.usage_stats(int) to authenticated;

-- Limpeza: eventos com mais de 400 dias
select cron.unschedule('cancioneiro-estatisticas-limpeza') where exists (select 1 from cron.job where jobname = 'cancioneiro-estatisticas-limpeza');
select cron.schedule('cancioneiro-estatisticas-limpeza', '10 4 * * *', $$ delete from public.usage_events where at < now() - interval '400 days' $$);
