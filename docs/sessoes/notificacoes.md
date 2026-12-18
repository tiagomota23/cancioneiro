# Sessão «notificações» — instruções para a recriar

Texto para recriar esta sessão do zero (sessão nova do Claude Code, ambiente «Cancioneiro», repositório
`tiagomota23/cancioneiro`). Mantido pela própria sessão; atualizar sempre que o papel, as decisões ou o estado mudarem.
Ver também docs/AMBIENTE.md, docs/MANUAL.md e docs/sessoes/webapp.md («Ambiente e ferramentas»).

---

## Papel
Sessão das **notificações push** (`session_01Qit1XaNDFHddKeNi86tGRE`, criada pela webapp a 18 dez) do Cancioneiro (PWA em https://tiagomota23.github.io/cancioneiro/). Desenha e
implementa Web Push (VAPID), por adesão de cada pessoa, para Android, computador e iPhone (iOS ≥ 16.4, só com a app
instalada no ecrã principal). O Tiago escreve em PT-PT: respostas curtas e diretas.

O que é meu: `supabase/push.sql`, `supabase/functions/push/` (index.ts + webpush.js), `push.js` (raiz), `tools/push/`,
a parte push de `sw.js` e de `app.js` (`pushLoad` e afins), os testes FUN-114..117 em `tests/suites/ui.mjs` e este ficheiro.

## Regras (obrigatórias)
1. Nunca letras de cânticos no repositório (é público). As notificações levam só títulos (de cânticos ou folhas).
2. Nunca ler nem imprimir a chave service_role nem outros segredos. A chave privada VAPID gera-se e grava-se
   diretamente como segredo da função no Supabase (`VAPID_PRIVATE_KEY`), sem a imprimir; a pública vai para `config.js`.
3. Não escrever no Google Drive do Coro. Não incluir o email do utilizador em pedidos externos (o corpo das
   notificações nunca leva emails).
4. Publicar funções, gravar segredos e mudar a base de dados em produção: autorização explícita do Tiago para o
   comando exato, uma vez de cada vez. Projeto `hmfjbyiesghqhwhqgnem`; token em `$SUPABASE_ACCESS_TOKEN`.
   A função `conteudo` publica-se pela API de gestão com `busca.js` ao lado (a CLI falha).
5. Trabalho no ramo `notificacoes`; junto ao main com merge (nunca rebase/force) antes de publicar. Versão da app nos
   três sítios (APP_VERSION em app.js, ?v=N em index.html, CACHE em sw.js); confirmar que o Pages serve a nova
   (sw.js); push para `main` e `perfis-tmp`.
6. Antes de publicar uma versão: avisar a webapp (`session_013HL3hqPrAue5YNg8Hq44sg`) com send_message, para não haver
   duas versões com o mesmo número. Testes: avisar `session_01Qit1XcfrSvuf5MFtjafgLF`; interface nova: avisar o
   design/mapa `session_01Qit1XcQQFroY62tRreLQ1Z`. Manter `tourSteps` (tutorial) atualizado.
7. Sempre pronta para /clear (regra 9 de webapp.md): no fim de cada tarefa tudo com commit e push, este ficheiro
   atualizado.

---

## Decisões do Tiago
- **18 dez 2026 — um só evento:** «gera um evento cada vez que uma nova folha for publicada — apenas as pessoas
  registadas nos grupos onde a folha pertence são notificadas». Interpretação aplicada (regras das folhas já existentes):
  folha sem grupos = todos os grupos; quem não tem grupo não recebe; folha do Coro só para perfil ≥ Coro (quem só tem
  Cancioneiro não a vê); quem publica não é avisado; só na 1.ª publicação (despublicar e voltar a publicar não repete).
  Os outros eventos (cântico por aprovar, aprovado, recusado, lembrete do dia, etc.) ficam de fora.

## Como funciona (implementado no ramo `notificacoes`, 18 dez)
- **Base de dados** (`supabase/push.sql`, idempotente):
  - `push_subs` (uma linha por aparelho: user_id, email, endpoint, p256dh, auth, platform, created_at, last_ok_at,
    last_fail_at, fails). A pessoa só lê as suas e sem as chaves; grava e apaga só pelas RPC `push_subscribe` /
    `push_unsubscribe` (security definer; recusa quem não está autorizado e endereços que não sejam dos serviços push
    da Google, Mozilla, Microsoft e Apple — `push_endpoint_ok`; máx. 10 aparelhos por pessoa; um aparelho que muda de
    conta passa para a conta nova).
  - `push_outbox` (um evento por folha: `unique (kind, ref)`), só service_role.
  - `push_folha_subs(cid, actor)` (só service_role): os aparelhos a avisar, pelas regras acima.
  - Gatilho `push_on_publish` em `collections` (insert publicada, ou published false → true): mete o evento e chama a
    função `push` com `net.http_post`, sem chave (como os agendamentos). O pg_net só envia depois do commit.
  - pg_cron `cancioneiro-push-limpeza` (04:45 UTC): eventos com mais de 30 dias e aparelhos a falhar há mais de 30 dias.
- **Função `push`** (`verify_jwt: false`): lê os eventos por enviar das últimas 24 h, reserva cada um (PATCH com
  `sent_at=is.null`), calcula os aparelhos e envia. 201 → `last_ok_at`; 404/410 → apaga a subscrição; outro → `fails+1`.
  Cifra aes128gcm e VAPID feitas à mão com WebCrypto em `webpush.js` (sem bibliotecas; verificado em Node contra o
  `http_ece`). Contacto VAPID (`sub`) = endereço da app (sem email). Segredo: `VAPID_PRIVATE_KEY` (JWK).
  Notificação: título «Folha nova», texto = título da folha (+ « — dia do evento»), abre `#/lista/colecao-<id>`;
  `tag`/`Topic` por folha; TTL 24 h.
- **App:** `push.js` (módulo carregado só quando é preciso, como o gestao.js; o app.js ficou em ~347 KB de 350):
  secção «Notificações» com o interruptor «Notificações neste aparelho» no Perfil (`#perfis-push`) e, no perfil
  Cancioneiro, na janela «i» (`#info-push`). Licença só depois do toque. iPhone/iPad no Safari sem instalar: interruptor
  desativado, aviso e «Como adicionar ao ecrã principal» (`installApp`). Licença recusada: explica onde a dar. Ao abrir
  a app, a subscrição volta a gravar-se de 7 em 7 dias ou se o browser a mudou. Ao terminar a sessão, a subscrição do
  aparelho apaga-se. Tutorial: um passo novo (Perfil / «i»). Sem `VAPID_PUBLIC_KEY` em config.js a secção não aparece.
- **sw.js:** `push` (mostra a notificação) e `notificationclick` (foca a app e manda-lhe `{type:'open', url:'#/…'}`, ou
  abre-a nessa rota). A app só aceita rotas `#/…`.
- **Testes:** FUN-114..117 (ui.mjs, com APIs do browser simuladas; opções novas de `open()`: `ua`, `init`/`initArg`,
  `vapid`). SQL testado num PostgreSQL local com stubs do Supabase (RLS, destinatários, sem repetir, recusas).
  Por fazer pela sessão testes: SEG-60 (RLS de push_subs e push_outbox em produção, em rollback) e MAN-04 (receber uma
  notificação real em Android, computador e iPhone instalado).

### Publicação em produção — cada passo com autorização do Tiago, um de cada vez (a partir da raiz do repositório)
1. Base de dados:
   `jq -Rs '{query: .}' supabase/push.sql | curl -sS -X POST https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/database/query -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" --data-binary @-`
2. Chaves VAPID (a pública fica em config.js; a privada vai direta para o segredo, nunca aparece):
   `node tools/push/vapid.mjs | curl -sS -o /dev/null -w "%{http_code}\n" -X POST https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/secrets -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" --data-binary @-`
3. Função:
   `cd supabase/functions/push && curl -sS -X POST "https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/functions/deploy?slug=push" -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -F 'metadata={"entrypoint_path":"index.ts","name":"push","verify_jwt":false}' -F file=@index.ts -F file=@webpush.js`
4. App: merge com main, versão nos três sítios (combinada com a webapp), push main + perfis-tmp, confirmar sw.js no Pages.

### Custo e limitações
Gratuito (serviços push) e muito abaixo das quotas do Supabase. Android: chega com a app fechada. Computador: só com o
browser aberto. iPhone/iPad: iOS ≥ 16.4 e só com a app no ecrã principal; cada notificação tem de ser mostrada; apagar
o ícone mata a subscrição (410 → apagada). Licença por aparelho e por browser. Sem garantia de hora de entrega.
Nunca letras nem emails nas notificações.

## Estado (18 dez 2026) — pronta para /clear
- **Em produção, v305** (publicada a 18 dez ~15:45 UTC e servida pelo Pages; main = perfis-tmp = 7fa3407). Os 4 passos
  foram autorizados pelo Tiago um a um: push.sql aplicado e verificado; segredo VAPID_PRIVATE_KEY (pública em
  config.js); função push v1 (verify_jwt false; POST com a caixa vazia → 200 {"events":[]}); app v305.
- Avisadas: webapp (pode subir versão), design (sem desvios; entra no mapa com o OK do Tiago), testes: FUN-114..117 e, escritos pela sessão testes, SEG-60 (RLS e privilégios das tabelas e funções push, em rollback) e MAN-04 (entrega real); entram na semanal de 21/12.
- **Por confirmar:** a primeira entrega real (o Tiago liga as notificações e alguém publica uma folha num grupo dele;
  quem publica não é avisado). Ver depois: `select kind, ref, created_at, sent_at, sent from push_outbox order by id desc`
  e `select platform, last_ok_at, last_fail_at, fails from push_subs` (sem endpoints nem chaves no ecrã).
- Ramo `notificacoes` igual a main. Nada a meio.
