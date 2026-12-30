-- Livro «Verbum Dei» (v323): cancioneiro da Família Missionária Verbum Dei, https://lisboa.verbumdei.org/cancioneiro/
-- (lista pública com letra e acordes em /apps/cancioneiro/?api=all). Fonte verbumdei em song_sources (ref = slug da
-- página no site: https://lisboa.verbumdei.org/cancioneiro/<ref>/), secções em song_tags (grp «Verbum Dei» = as 3
-- coleções do site: Principal, Antigo, Internacional). Letras: 1.ª linha «(letra do cancioneiro Verbum Dei —
-- lisboa.verbumdei.org · tom original X)»; conversão em supabase/functions/sync-verbumdei/cifra.js. Gravações: ligações
-- do YouTube em song_files (kind other, rótulo «YouTube · Verbum Dei»). A importação (cânticos, letras) não está aqui:
-- foi feita da sessão webapp a 30/12 (as letras nunca entram no repositório).
alter table public.song_sources drop constraint if exists song_sources_source_check;
alter table public.song_sources add constraint song_sources_source_check check (source = any (array['original','coro_clu','canti2024','songbook','novos','coros_companhia','librone','ejns','vivifica','verbumdei']));
alter table public.job_requests drop constraint if exists job_requests_job_check;
alter table public.job_requests add constraint job_requests_job_check check (job in ('drive-sync', 'sync-songs', 'health', 'sync-cc', 'cc-transcribe', 'sync-librone', 'sync-verbumdei'));
create table if not exists public.verbumdei_sync_log (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  summary jsonb,
  error text
);
alter table public.verbumdei_sync_log enable row level security;
revoke all on public.verbumdei_sync_log from public, anon, authenticated;
grant select, insert, update, delete on public.verbumdei_sync_log to service_role;
alter table public.sources drop constraint if exists sources_log_table_check;
alter table public.sources add constraint sources_log_table_check check (log_table in ('sync_log', 'drive_sync_log', 'cc_sync_log', 'librone_sync_log', 'verbumdei_sync_log'));
insert into public.sources (id, label, kind, visible, suspended, cron_job, job, log_table, url, sort)
values ('verbumdei', 'Verbum Dei', 'site', true, false, 'cancioneiro-verbumdei-semanal', 'sync-verbumdei', 'verbumdei_sync_log', 'https://lisboa.verbumdei.org/cancioneiro/', 9)
on conflict (id) do nothing;
-- todas as segundas-feiras às 07:00 UTC (depois do Librone)
select cron.schedule('cancioneiro-verbumdei-semanal', '0 7 * * 1', $$
  insert into public.job_requests (job) values ('sync-verbumdei');
  select net.http_post(url := 'https://hmfjbyiesghqhwhqgnem.supabase.co/functions/v1/sync-verbumdei', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
$$);
