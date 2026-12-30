-- Fontes dos cânticos (back office do Gestor, fase 2 — pedido do Tiago, 8 dez). Uma linha por fonte de song_sources
-- (o id é o código usado lá). O Gestor vê, em «Gestão → Fontes», os cânticos, as vistas, as últimas corridas e a próxima,
-- e pode: esconder uma fonte na app (os cânticos que só vêm dela deixam de aparecer), suspender a sincronização
-- (o agendamento pg_cron fica parado), pedir uma corrida já, e acrescentar/retirar pastas do Drive do Coro.
-- Uma fonte de tipo novo (outro site, outro livro) continua a ser feita no código (função de sync + linha aqui).
create table if not exists public.sources (
  id         text primary key,              -- código em song_sources.source
  label      text not null,
  kind       text not null check (kind in ('drive', 'site', 'livro', 'app')),
  visible    boolean not null default true, -- false: a app esconde os cânticos que só vêm desta fonte
  suspended  boolean not null default false,-- true: o agendamento (cron_job) está parado
  cron_job   text,                          -- nome em cron.job (null: sem sincronização)
  job        text,                          -- pedido em job_requests (drive-sync, sync-cc, …)
  log_table  text check (log_table in ('sync_log', 'drive_sync_log', 'cc_sync_log', 'librone_sync_log', 'verbumdei_sync_log')), -- verbumdei (v323)
  url        text,
  notes      text,
  config     jsonb not null default '{}',   -- coro_clu: {"roots": [{"name": "missa", "id": "<pasta do Drive>", "songs": true}, …]}
  sort       int not null default 0,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.sources enable row level security;
drop policy if exists "fontes ler" on public.sources;
create policy "fontes ler" on public.sources for select to authenticated using (public.is_allowed());
revoke all on public.sources from anon, authenticated;
grant select (id, label, kind, visible, sort) on public.sources to authenticated; -- a app só precisa disto; o resto vai por source_stats
grant all on public.sources to service_role;

insert into public.sources (id, label, kind, cron_job, job, log_table, url, sort, config) values
  ('original', 'Cancioneiro', 'site', 'cancioneiro-verificacao-semanal', 'sync-songs', 'sync_log', 'https://cancioneiro.marriaga.com', 1, '{}'),
  ('coro_clu', 'Coro', 'drive', 'cancioneiro-drive-semanal', 'drive-sync', 'drive_sync_log', null, 2,
   '{"roots": [{"name": "missa", "id": "1Rd37zBWre5iv03lr89E9b-kxhqUX6o58", "songs": true}, {"name": "gestos", "id": "1GCfBC-xv0LiuZZnkJobyoQihp33p2Ozy", "songs": true}, {"name": "cancioneiros", "id": "1K9sQfKoop2nLsCOVy8HOLAbuf-Px0ZH6", "songs": false}]}'),
  ('songbook', 'Songbook', 'livro', null, null, null, null, 3, '{}'),
  ('canti2024', 'CANTI 2024', 'livro', null, null, null, null, 4, '{}'),
  ('coros_companhia', 'Coros & Companhia', 'site', 'cancioneiro-coros-companhia-semanal', 'sync-cc', 'cc_sync_log', 'https://www.coros-e-companhia.pt', 5, '{}'),
  ('librone', 'Librone dei canti', 'site', 'cancioneiro-librone-semanal', 'sync-librone', 'librone_sync_log', 'https://www.libronedeicanti.it', 6, '{}'),
  ('novos', 'Novos Cânticos', 'app', null, null, null, null, 7, '{}')
on conflict (id) do nothing;

-- Resumo curto de uma corrida (os registos podem ter listas de centenas de títulos): listas → {n, first (até 5)}
create or replace function public.source_brief(j jsonb) returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(key, case when jsonb_typeof(value) = 'array'
    then jsonb_build_object('n', jsonb_array_length(value), 'first', (select coalesce(jsonb_agg(v), '[]') from (select v from jsonb_array_elements(value) v limit 5) f))
    else value end), '{}') from jsonb_each(coalesce(j, '{}'))
$$;
revoke execute on function public.source_brief(jsonb) from public, anon;

-- Resumo para o Gestor: uma entrada por fonte, com os números dos últimos p_days dias (1–400)
create or replace function public.source_stats(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(1, least(coalesce(p_days, 30), 400)); since timestamptz := now() - make_interval(days => d); out jsonb := '[]'; s record; runs jsonb; j record;
begin
  if public.my_rank() < 4 then raise exception 'Só o perfil Gestor vê as fontes.'; end if;
  for s in select * from public.sources order by sort, id loop
    runs := '[]';
    if s.log_table = 'sync_log' then
      select coalesce(jsonb_agg(jsonb_build_object('at', run_at, 'error', error, 'summary', public.source_brief(jsonb_build_object('added', coalesce(added, '[]'), 'updated', coalesce(updated, '[]'), 'baseline', baseline)))), '[]')
        into runs from (select * from public.sync_log order by run_at desc limit 8) x;
    elsif s.log_table is not null then
      execute format('select coalesce(jsonb_agg(jsonb_build_object(''at'', run_at, ''error'', error, ''summary'', public.source_brief(summary))), ''[]'') from (select * from public.%I order by run_at desc limit 8) x', s.log_table) into runs;
    end if;
    select jobid, schedule, active into j from cron.job where jobname = s.cron_job;
    out := out || jsonb_build_object(
      'id', s.id, 'label', s.label, 'kind', s.kind, 'visible', s.visible, 'suspended', s.suspended, 'url', s.url, 'notes', s.notes,
      'config', s.config, 'updated_by', s.updated_by, 'updated_at', s.updated_at,
      'songs', (select count(distinct song_slug) from public.song_sources where source = s.id),
      -- cânticos que só vêm desta fonte (são os que desaparecem ao escondê-la)
      'only', (select count(*) from (select song_slug from public.song_sources group by song_slug having bool_and(source = s.id)) o),
      'views', (select count(*) from public.usage_events e where e.ev = 'song.view' and e.at >= since and exists (select 1 from public.song_sources x where x.song_slug = e.key and x.source = s.id)),
      'viewers', (select count(distinct user_id) from public.usage_events e where e.ev = 'song.view' and e.at >= since and exists (select 1 from public.song_sources x where x.song_slug = e.key and x.source = s.id)),
      'viewed', (select count(distinct key) from public.usage_events e where e.ev = 'song.view' and e.at >= since and exists (select 1 from public.song_sources x where x.song_slug = e.key and x.source = s.id)),
      'cron', case when j.jobid is null then null else jsonb_build_object('schedule', j.schedule, 'active', j.active) end,
      'pending', (select max(requested_at) from public.job_requests r where r.job = s.job and r.requested_at > now() - interval '10 minutes'),
      'runs', runs);
  end loop;
  return jsonb_build_object('days', d, 'sources', out);
end $$;
revoke execute on function public.source_stats(int) from public, anon;
grant execute on function public.source_stats(int) to authenticated;

-- Visível / suspensa (só Gestor). Suspender para o agendamento pg_cron; retomar volta a ligá-lo.
create or replace function public.source_set(p_id text, p_visible boolean default null, p_suspended boolean default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.sources; jid bigint;
begin
  if public.my_rank() < 4 then raise exception 'Só o perfil Gestor muda as fontes.'; end if;
  select * into s from public.sources where id = p_id for update;
  if not found then raise exception 'Fonte desconhecida.'; end if;
  if p_visible = false and s.id in ('original', 'novos') then raise exception 'O Cancioneiro e os Novos Cânticos não se escondem.'; end if;
  if p_suspended is not null and s.cron_job is not null then
    select jobid into jid from cron.job where jobname = s.cron_job;
    if jid is not null then perform cron.alter_job(jid, active := not p_suspended); end if;
  end if;
  update public.sources set visible = coalesce(p_visible, visible),
    suspended = case when s.cron_job is null then false else coalesce(p_suspended, suspended) end,
    updated_by = lower(coalesce(auth.jwt() ->> 'email', '')), updated_at = now()
  where id = p_id returning * into s;
  return jsonb_build_object('id', s.id, 'visible', s.visible, 'suspended', s.suspended);
end $$;
revoke execute on function public.source_set(text, boolean, boolean) from public, anon;
grant execute on function public.source_set(text, boolean, boolean) to authenticated;

-- «Correr já» (só Gestor): corre o comando do agendamento (deixa o pedido em job_requests e chama a função).
-- Uma corrida a cada 10 minutos por fonte; a drive-sync ainda recusa se correu há menos de 1 hora.
create or replace function public.source_run(p_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.sources; cmd text;
begin
  if public.my_rank() < 4 then raise exception 'Só o perfil Gestor corre as fontes.'; end if;
  select * into s from public.sources where id = p_id;
  if not found or s.cron_job is null then raise exception 'Esta fonte não tem sincronização.'; end if;
  if exists (select 1 from public.job_requests where job = s.job and requested_at > now() - interval '10 minutes') then
    raise exception 'Já há uma corrida pedida há menos de 10 minutos.';
  end if;
  select command into cmd from cron.job where jobname = s.cron_job;
  if cmd is null then raise exception 'Agendamento não encontrado.'; end if;
  execute cmd;
  return jsonb_build_object('id', s.id, 'requested_at', now());
end $$;
revoke execute on function public.source_run(text) from public, anon;
grant execute on function public.source_run(text) to authenticated;

-- Pastas do Drive do Coro (só Gestor): a lista que a drive-sync percorre. name = prefixo dos caminhos (letras
-- minúsculas, números, - e _); id = id da pasta no Drive (a conta ligada em drive-auth tem de a conseguir ler);
-- songs = cada subpasta é um cântico (as subpastas novas aparecem como «pastas novas» no email semanal).
create or replace function public.source_roots(p_roots jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; names text[] := '{}'; ids text[] := '{}'; clean jsonb := '[]';
begin
  if public.my_rank() < 4 then raise exception 'Só o perfil Gestor muda as pastas do Drive.'; end if;
  if jsonb_typeof(p_roots) <> 'array' or jsonb_array_length(p_roots) = 0 then raise exception 'Tem de haver pelo menos uma pasta.'; end if;
  if jsonb_array_length(p_roots) > 20 then raise exception 'No máximo 20 pastas.'; end if;
  for r in select value from jsonb_array_elements(p_roots) loop
    if coalesce(r->>'name', '') !~ '^[a-z0-9][a-z0-9_-]{0,29}$' or r->>'name' = 'raiz' then raise exception 'Nome de pasta inválido: %', r->>'name'; end if;
    if coalesce(r->>'id', '') !~ '^[A-Za-z0-9_-]{10,80}$' then raise exception 'Id de pasta do Drive inválido: %', r->>'id'; end if;
    if r->>'name' = any(names) or r->>'id' = any(ids) then raise exception 'Pasta repetida: %', r->>'name'; end if;
    names := names || (r->>'name'); ids := ids || (r->>'id');
    clean := clean || jsonb_build_object('name', r->>'name', 'id', r->>'id', 'songs', coalesce((r->>'songs')::boolean, true));
  end loop;
  update public.sources set config = jsonb_set(config, '{roots}', clean), updated_by = lower(coalesce(auth.jwt() ->> 'email', '')), updated_at = now()
  where id = 'coro_clu';
  return clean;
end $$;
revoke execute on function public.source_roots(jsonb) from public, anon;
grant execute on function public.source_roots(jsonb) to authenticated;
