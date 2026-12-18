# Sessão «notificações» — instruções para a recriar

Texto para recriar esta sessão do zero (sessão nova do Claude Code, ambiente «Cancioneiro», repositório
`tiagomota23/cancioneiro`). Mantido pela própria sessão; atualizar sempre que o papel, as decisões ou o estado mudarem.
Ver também docs/AMBIENTE.md, docs/MANUAL.md e docs/sessoes/webapp.md («Ambiente e ferramentas»).

---

## Papel
Sessão das **notificações push** (`session_01Qit1XaNDFHddKeNi86tGRE`, criada pela webapp a 18 dez) do Cancioneiro (PWA em https://tiagomota23.github.io/cancioneiro/). Desenha e
implementa Web Push (VAPID), por adesão de cada pessoa, para Android, computador e iPhone (iOS ≥ 16.4, só com a app
instalada no ecrã principal). O Tiago escreve em PT-PT: respostas curtas e diretas.

O que é meu: `supabase/push.sql`, `supabase/functions/push/`, a parte push de `sw.js` e de `app.js` (interruptor,
licença, aviso do iPhone), os testes de push em `tests/suites/ui.mjs` (com a sessão testes) e este ficheiro.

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

## Desenho proposto (18 dez 2026, v302) — por aprovar

### O que já existe no código e se aproveita
- `sw.js` só trata de cache (fetch); não tem `push` nem `notificationclick`. Regista-se em `app.js` (fim do ficheiro).
- Rotas por hash: `#/cantico/<slug>`, `#/cantico/<slug>/folha/<id>`, `#/lista/colecao-<id>`, `#/lista/livro-novos`
  (por aprovar). A notificação leva a rota e o service worker abre/foca a app nela.
- Perfil (`#perfis`) já tem «Adicionar a app ao ecrã principal» (`installApp`, com instruções do iPhone e do Android)
  e a deteção de app instalada (`standalone()`). O interruptor das notificações fica aqui, ao lado.
- Publicar uma folha é um `update` direto à tabela `collections` (`published = true`) feito pela app (RLS), não passa
  pela função `conteudo`. Cântico novo (`addsong`), aprovar (`approvesong`) e recusar (`delsong`) passam pela `conteudo`.
- Padrão dos agendamentos sem segredos: a base de dados deixa um pedido numa tabela que só ela escreve e chama a função
  com `net.http_post` (pg_net) sem chave (`job_requests`, `supabase/agendamentos.sql`).
- Destinatários: perfis em `allowed_emails.role` (por email), grupos em `user_groups` (por email) e
  `collection_groups`; folha sem grupos = todos; público `coro` (perfil ≥ Coro) ou `cancioneiro` (todos).

### Peças
1. **Base de dados** (`supabase/push.sql`, idempotente, com os `grant` no mesmo script):
   - `push_subs`: `id`, `user_id` (auth.uid()), `email` (do token, para cruzar com perfis e grupos), `endpoint` (único),
     `p256dh`, `auth`, `platform` (ios / android / windows / mac / outro), `created_at`, `last_ok_at`, `last_fail_at`,
     `fails`. RLS: cada pessoa vê, cria e apaga só as suas (`user_id = auth.uid()`). Sem acesso de `anon`.
   - `push_prefs` (por pessoa, opcional — depende da escolha dos eventos): um interruptor por tipo de evento.
   - `push_outbox`: eventos por enviar (`kind`, `ref`, `created_at`, `sent_at`). Só a base de dados e a função escrevem.
   - Gatilho em `collections` (published false → true, ou criada já publicada): mete um evento em `push_outbox` e
     chama a função `push` com `net.http_post` (sem chave). A função só envia o que está na caixa de saída: chamá-la
     sem razão não faz nada.
   - Limpeza: subscrições com 404/410 apagam-se logo; com falhas seguidas (ex.: 5 em 30 dias) também. Eventos
     enviados há mais de 30 dias apagam-se no pg_cron diário (04:30–04:55, junto das outras limpezas).
2. **Função Edge `push`** (Deno, `verify_jwt: false`, como as chamadas pelo pg_net):
   - Lê `push_outbox` por enviar, calcula os destinatários (perfil, grupos, público da folha, preferências), monta a
     mensagem (título curto + texto + rota) e envia com VAPID e cifra `aes128gcm`.
   - Biblioteca: `jsr:@negrel/webpush` (Deno nativo, WebCrypto). Alternativa `npm:web-push` se a primeira falhar no
     edge runtime. A confirmar num teste antes de escolher.
   - Segredos: `VAPID_PRIVATE_KEY` (JWK, gerada e gravada sem a imprimir) e `VAPID_SUBJECT` (`mailto:` do dono,
     só no segredo — não vai para o repositório nem para o corpo das mensagens).
   - TTL 12–24 h, `urgency: normal`, `topic`/`tag` por evento (uma notificação nova da mesma folha substitui a antiga).
   - Os eventos da `conteudo` (cântico novo, aprovado, recusado) entram por uma linha em `push_outbox` escrita pela
     própria `conteudo` (já tem a chave de serviço) e um `fetch` à função `push` sem esperar pela resposta.
3. **Cliente**:
   - `sw.js`: `push` (mostra a notificação: título, corpo, ícone 192, `tag`, `data.url`) e `notificationclick`
     (foca uma janela da app aberta e muda-lhe o hash; senão abre `./#/…`). `pushsubscriptionchange`: volta a subscrever
     e atualiza a linha.
   - `app.js`, no Perfil: interruptor «Notificações neste aparelho». Só ao tocar é que se pede a licença
     (`Notification.requestPermission`), depois `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`
     e grava em `push_subs`. Desligar: `unsubscribe()` + apagar a linha. Se a licença foi recusada: explica como a
     voltar a dar nas definições do sistema.
   - iPhone/iPad no Safari sem instalar (`!standalone()`): o interruptor fica desativado com «No iPhone, as notificações
     só funcionam com a app no ecrã principal» e o botão que já existe para ensinar a instalar. iOS < 16.4: «Este iPhone
     não recebe notificações (precisa do iOS 16.4 ou mais recente)».
   - `config.js`: `VAPID_PUBLIC_KEY` (pública).
   - Sem mudança na CSP: o pedido de subscrição vai do browser para o serviço push do sistema, fora do `connect-src`.
   - Modo `?demo`: interruptor visível mas sem subscrever (mostra uma notificação local de exemplo).
   - Tutorial: um passo novo em `tourSteps` a apontar o interruptor no Perfil.
4. **Testes** (`tests/suites/ui.mjs`, modo real simulado com `mockSupabase`): interruptor só pede licença depois do toque;
   grava/apaga a subscrição; aviso do iPhone sem instalar; `notificationclick` abre a rota certa. Base de dados (SQL em
   rollback): RLS de `push_subs` (só o próprio). Entradas em `tests/CATALOGO.md`.

### Custo
- Web Push é gratuito (os serviços push da Google, Mozilla, Microsoft e Apple não cobram).
- Supabase (plano gratuito): uma chamada da função por evento (algumas por semana) e uma linha por aparelho. Muito abaixo
  das quotas (500 mil chamadas/mês). Tráfego de saída: ~1 KB por notificação.
- App: ~3–4 KB a mais em app.js (orçamento 350 KB; agora ~343 KB — está apertado) e ~1 KB em sw.js.

### Limitações por plataforma
- **Android** (Chrome, Edge, Samsung, Firefox): funciona com o browser ou a app instalada, mesmo com a app fechada.
- **Computador** (Chrome, Edge, Firefox, Safari ≥ 16 no Mac): só chega com o browser aberto (no Mac, o Chrome tem de
  estar a correr); o sistema pode silenciar (modo Foco / Não incomodar).
- **iPhone/iPad**: iOS ≥ 16.4 e **só com a app no ecrã principal**; no Safari normal não há. A licença pede-se dentro da
  app instalada e depois de um toque. Cada notificação tem de ser mostrada (nada de push silencioso, senão o iOS corta).
  Se a pessoa apagar o ícone, a subscrição morre (o servidor recebe 410 e apaga-a).
- Licença por aparelho e por browser: quem usa telemóvel e computador liga as duas vezes.
- Sem garantia de entrega nem de hora: o serviço push pode atrasar (telemóvel em poupança de bateria).
- Notificações nunca levam letras nem emails (passam por servidores da Google/Apple/Mozilla) — só títulos.

---

## Eventos possíveis (para o Tiago escolher)
| # | Evento | Quem recebe | Abre | Gatilho |
|---|---|---|---|---|
| 1 | Folha publicada | membros dos grupos da folha que veem o público (Coro/Cancioneiro) | a folha | gatilho em `collections` |
| 2 | Folha já publicada mudou (cânticos acrescentados/tirados) | os mesmos de 1 | a folha | `save_collection` (no máx. 1 por folha a cada 2 h) |
| 3 | Lembrete no dia da folha (`event_date`), de manhã | os mesmos de 1 | a folha | pg_cron diário |
| 4 | Cântico novo por aprovar | Maestros e Gestores | lista «Novos por aprovar» | `conteudo` addsong |
| 5 | O meu cântico foi aprovado | quem o propôs | o cântico | `conteudo` approvesong |
| 6 | O meu cântico foi recusado | quem o propôs | «Novos Cânticos» | `conteudo` delsong (pendente) |
| 7 | Pedido de acesso novo | Gestores (além do email) | gestão de utilizadores | gatilho já existente do pedido |
| 8 | Gravação ou partitura nova num cântico de uma folha ativa | membros dos grupos dessa folha | o cântico na folha | drive-sync / upload |

Proposta de partida: 1, 4, 5 (e 6 se quiser simetria). Preferências: um interruptor geral por aparelho e, se forem mais
de 3 eventos, uma lista de interruptores por tipo no Perfil (`push_prefs`).

## Decisões do Tiago
(por decidir — ver «Eventos possíveis»)

## Estado
- 18 dez: código estudado; desenho escrito (acima). À espera da escolha dos eventos. Nada implementado, nada em produção.
