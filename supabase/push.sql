-- Notificações push (Web Push / VAPID), por adesão de cada pessoa e por aparelho (sessão «notificações», dez 2026).
-- Evento único (decisão do Tiago, 18 dez 2026): folha publicada pela 1.ª vez → avisa as pessoas dos grupos da folha
-- (folha sem grupos = todos os grupos; quem não tem grupo não recebe), que vejam o público da folha (Coro: perfil ≥ Coro).
-- Quem publica não é avisado. Nunca há letras nem emails nas notificações: só o título da folha.
-- Idempotente. Tabelas novas não recebem acesso automático: os grants estão aqui.

-- 1. Subscrições: uma por aparelho/browser. Cada pessoa só vê as suas; grava-se e apaga-se pelas funções abaixo.
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  email text not null,
  endpoint text not null unique check (length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  platform text not null default 'outro' check (platform in ('ios', 'android', 'windows', 'mac', 'outro')),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_fail_at timestamptz,
  fails int not null default 0
);
create index if not exists push_subs_email on public.push_subs (email);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from public, anon, authenticated;
grant select, insert, update, delete on public.push_subs to service_role;
grant select (id, endpoint, platform, created_at, last_ok_at) on public.push_subs to authenticated;
drop policy if exists "push ler as minhas" on public.push_subs;
create policy "push ler as minhas" on public.push_subs for select to authenticated using (user_id = auth.uid());

-- só serviços push conhecidos (a função envia pedidos para estes endereços: nada de endereços internos)
create or replace function public.push_endpoint_ok(e text) returns boolean language sql immutable as $$
  select e ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com)/'
$$;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_platform text default 'outro')
returns void language plpgsql security definer set search_path = public as $$
declare me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or (select public.my_rank()) < 1 then raise exception 'sem acesso'; end if;
  if not public.push_endpoint_ok(p_endpoint) then raise exception 'serviço push desconhecido'; end if;
  if p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$' or p_auth !~ '^[A-Za-z0-9_-]{16,30}$' then raise exception 'chaves inválidas'; end if;
  -- o mesmo aparelho pode ter mudado de conta: a subscrição passa para quem a grava agora
  delete from public.push_subs s where s.endpoint = p_endpoint;
  insert into public.push_subs (user_id, email, endpoint, p256dh, auth, platform)
    values (auth.uid(), me, p_endpoint, p_p256dh, p_auth,
            case when p_platform in ('ios', 'android', 'windows', 'mac') then p_platform else 'outro' end);
  -- no máximo 10 aparelhos por pessoa (ficam os mais recentes)
  delete from public.push_subs where id in (
    select id from public.push_subs where user_id = auth.uid() order by created_at desc offset 10);
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void language sql security definer set search_path = public as $$
  delete from public.push_subs s where s.endpoint = p_endpoint and s.user_id = auth.uid()
$$;
revoke execute on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text) to authenticated;

-- 2. Caixa de saída: um evento por folha (publicar de novo uma folha já avisada não volta a avisar).
create table if not exists public.push_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('folha')),
  ref uuid not null,
  actor text,                         -- quem publicou (não é avisado)
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  sent int,                           -- aparelhos a que chegou
  unique (kind, ref)
);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.push_outbox to service_role;

-- destinatários de uma folha (só para a função push, com a chave de serviço)
create or replace function public.push_folha_subs(cid uuid, actor text)
returns setof public.push_subs language sql stable security definer set search_path = public as $$
  select s.* from public.push_subs s
  join public.allowed_emails ae on ae.email = s.email
  join public.collections c on c.id = cid
  where c.published and c.expires_at > now()
    and public.role_rank(ae.role) >= case when c.audience = 'coro' then 2 else 1 end
    and s.email is distinct from lower(coalesce(actor, ''))
    and exists (select 1 from public.user_groups ug where ug.email = s.email
                and (not exists (select 1 from public.collection_groups cg where cg.collection_id = cid)
                     or exists (select 1 from public.collection_groups cg where cg.collection_id = cid and cg.group_id = ug.group_id)))
$$;
revoke execute on function public.push_folha_subs(uuid, text) from public, anon, authenticated;
grant execute on function public.push_folha_subs(uuid, text) to service_role;

-- 3. Gatilho: folha publicada (criada publicada ou published false → true) → evento + chamada à função push.
-- A chamada não leva chave: a função só envia o que está na caixa de saída. O pg_net só envia depois do commit,
-- e os destinatários calculam-se nessa altura (com os grupos já gravados).
create or replace function public.push_on_publish() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.published and (tg_op = 'INSERT' or not coalesce(old.published, false)) then
    insert into public.push_outbox (kind, ref, actor) values ('folha', new.id, lower(coalesce(auth.jwt() ->> 'email', '')))
      on conflict (kind, ref) do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      perform net.http_post(url := 'https://hmfjbyiesghqhwhqgnem.supabase.co/functions/v1/push',
        headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.push_on_publish() from public, anon, authenticated;
drop trigger if exists push_on_publish on public.collections;
create trigger push_on_publish after insert or update of published on public.collections
  for each row execute function public.push_on_publish();

-- 4. Limpeza diária: eventos com mais de 30 dias; aparelhos que falham há mais de 30 dias.
select cron.unschedule('cancioneiro-push-limpeza') where exists (select 1 from cron.job where jobname = 'cancioneiro-push-limpeza');
select cron.schedule('cancioneiro-push-limpeza', '45 4 * * *', $$
  delete from public.push_outbox where created_at < now() - interval '30 days';
  delete from public.push_subs where fails > 0 and last_fail_at > coalesce(last_ok_at, created_at) and coalesce(last_ok_at, created_at) < now() - interval '30 days';
$$);
