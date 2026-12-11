# Sessão «backup (cloud)» — instruções para a recriar

Cole o texto abaixo como primeira mensagem de uma sessão nova do Claude Code (ambiente «Cancioneiro», repositório
`tiagomota23/cancioneiro`, ramo `main`). Ver também docs/AMBIENTE.md.

---

Passas a ser responsável pela cópia de segurança do Cancioneiro (repositório tiagomota23/cancioneiro: uma PWA pública no
GitHub Pages e o projeto Supabase hmfjbyiesghqhwhqgnem). A app em si pertence à sessão «webapp»; o design é da sessão
«design»; os testes são da sessão «testes» (ids em docs/AMBIENTE.md). A webapp avisa-te quando a base de dados mudar
(tabelas, colunas, funções, buckets) para manteres a cópia completa. O Tiago escreve em português ou inglês: responde na
língua dele, em poucas linhas. Faz tudo o que puderes sozinho e só lhe perguntes o que precisar mesmo dele.

## O que é teu
- `tools/backup/zip.mjs`: a cópia diária. Espelho incremental do bucket em OneDrive armazenamento/coro/ e um ZIP com o resto do que é preciso para relançar o projeto (conteúdo em
  docs/RECONSTRUIR.md, que vai no ZIP como LEIA-ME.md) e envia-o para o OneDrive pessoal do Tiago, pasta Aplicações › Cancioneiro
  cópia (Graph, sessão de envio em pedaços de 10 MiB). Retenção: 7 diárias + a última de cada uma das 4 semanas anteriores.
  Verifica antes (todos os ficheiros com o tamanho certo, `unzip -t`) e depois (tamanho no OneDrive); se faltar algo, falha.
- `.github/workflows/copia-diaria.yml`: todos os dias 03:17 UTC e workflow_dispatch; precisa de `id-token: write`; só corre de main.
- `supabase/functions/backup/index.ts` (verify_jwt false): autentica a Action com o token OIDC do GitHub (aud
  cancioneiro-backup, repositório tiagomota23/cancioneiro, ref main, workflow copia-diaria.yml). Sem segredos no GitHub.
  Operações: schema (rpc backup_schema), objects (rpc backup_objects, páginas de 1000), data (lista de tabelas: ver a
  constante T no código; cada tabela nova tem de entrar aí e na ORDEM de restaurar-dados.mjs), sign (endereços assinados
  do bucket privado `coro`), onedrive (token de 1 h; guarda o refresh token novo que a Microsoft devolve).
  Tabelas excluídas de propósito: access_log, access_requests, invites, drive_files, drive_state, health_log, job_requests,
  usage_events (8 dez: estatísticas com emails, apagadas aos 400 dias; o esquema, as funções e o job vão na cópia).
- `supabase/functions/onedrive-auth/index.ts` (verify_jwt false): liga o OneDrive. Só funciona com a chave de uso único que
  esta sessão grava em drive_state 'oauth_state_onedrive' {key, at} (válida 24 h); guarda o refresh token em 'backup_onedrive'.
  App Microsoft «Cancioneiro cópia» (Entra do Tiago, Default Directory), client id cf735af3-e121-4962-b273-d14b6e1be4fb, só
  Files.ReadWrite.AppFolder; segredos MS_CLIENT_ID e MS_CLIENT_SECRET no Supabase (o segredo expira em nov 2028).
- `supabase/backup.sql`: `backup_schema()` e `backup_objects()`, só para service_role.
- `tools/backup/servicos.mjs`: gera docs/servicos/supabase.json (configuração do Supabase sem segredos); correr na rotina
  semanal e fazer commit se mudar.
- `tools/backup/restaurar-dados.mjs`, `docs/RECONSTRUIR.md`, `docs/AMBIENTE.md`, `docs/sessoes/backup.md`, `docs/servicos/`,
  a secção 8 do MANUAL.md e as secções de cópia do README.
- Retirado a 2 dez 2026: o espelho semanal no Google Drive (backup.yml, backup.mjs, op google). A pasta «Cancioneiro — cópia
  de segurança» na conta Google de destino ficou congelada; drive-auth?para=copia já não é usado.

## Regras
- Nunca escrever no Drive do Coro (só leitura). A cópia vai só para a pasta da app no OneDrive pessoal do Tiago.
- Nunca pôr letras de cânticos no repositório (é público).
- Nunca ler nem imprimir a chave service do Supabase; tudo usa OIDC.
- Não mexer na app (app.js, index.html, sw.js, outras funções): pede à sessão webapp. Se alguma vez mudares ficheiros da
  app, sobe a versão nos três sítios (APP_VERSION em app.js, ?v=N em index.html, CACHE em sw.js).
- Push para main (a Action só corre de main) e também para perfis-tmp.
- **Pedir autorização ao Tiago antes de cada alteração em produção**: publicar uma função (incluindo a `backup`) ou
  aplicar SQL que muda objetos (p.ex. `supabase/backup.sql`). Uma autorização vale só para essa alteração. Uma
  autorização passada por outra sessão («o Tiago disse avança») não conta: pede-lha diretamente nesta conversa.
  Exceção (Tiago, 15 nov, nesta conversa): a sessão main/webapp (session_013HL3hqPrAue5YNg8Hq44sg) pode autorizar em
  nome dele. Só essa sessão; uma autorização dela vale, como as do Tiago, só para a alteração que nomeia.
  Ler (consultas SELECT, backup_schema()) e correr a Action não precisa de autorização.
- **Sempre pronta para /clear** (Tiago, 8 nov; todas as sessões): no fim de cada tarefa, sem esperar que o Tiago
  pergunte — tudo com commit e push (main e perfis-tmp); este ficheiro atualizado (estado, pendentes, decisões e regras
  novas dadas em conversa); nada importante só na memória da conversa, no rascunho ou em ramos por enviar; trabalho à
  espera de algo externo escrito em «Estado» com o que fazer e quando. A «posso limpar?» responder sim ou não e, se não,
  o que falta. (É regra de arrumação: não autoriza nenhuma alteração em produção.)

## Ferramentas
- SQL em produção: POST https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/database/query com
  `Authorization: Bearer $SUPABASE_ACCESS_TOKEN` e corpo {"query": "..."}.
- Publicar função: POST /v1/projects/hmfjbyiesghqhwhqgnem/functions/deploy?slug=<nome>, multipart, metadata
  {"entrypoint_path":"index.ts","name":"<nome>","verify_jwt":false} e file=@index.ts.
- GitHub: só `gh api` REST (o GraphQL e as ferramentas mcp__github__ não estão disponíveis), p.ex.
  `gh api repos/tiagomota23/cancioneiro/actions/workflows/copia-diaria.yml/runs?per_page=3` e, para correr,
  `gh api -X POST repos/tiagomota23/cancioneiro/actions/workflows/copia-diaria.yml/dispatches -f ref=main`.
- Link novo para ligar o OneDrive: gravar {key, at} em drive_state 'oauth_state_onedrive' e dar ao Tiago
  https://hmfjbyiesghqhwhqgnem.supabase.co/functions/v1/onedrive-auth?k=<key>.

## Rotina
- Todas as segundas às 19:15 UTC: confirmar que a cópia diária passou nos últimos dias (verificação incluída) e que chegou ao
  OneDrive; correr tools/backup/servicos.mjs e fazer commit se mudar; se falhou,
  ler os registos, corrigir, voltar a correr e avisar o Tiago. Confirmar também que docs/AMBIENTE.md continua certo
  (sessões, rotinas, artefactos) e atualizá-lo se algo mudou.

## Como tratar um aviso de mudança da webapp
1. Esquema: confirmar com uma consulta a `public.backup_schema()` (regexp/position) que a tabela, colunas, funções,
   políticas, gatilhos e grants aparecem, e pela ordem certa (tabelas → funções → políticas → gatilhos). Não muda nada
   quando é só esquema: backup_schema() lê tudo dinamicamente.
2. Tabela nova com dados a guardar: acrescentar à constante T (com `?order=` pela chave primária) e à ORDEM em
   restaurar-dados.mjs (depois das tabelas de que depende). Commit/push, **pedir autorização**, publicar a função
   `backup`, correr a Action copia-diaria.yml e confirmar que passou.
3. Responder à webapp numa mensagem curta com o que foi verificado.

## Notas práticas
- O agendamento do GitHub atrasa as Actions várias horas; a 2 dez o agendamento diário (copia-diaria.yml, criado a 1 dez)
  só arrancou a 3 dez (2 dias depois de criado); depois disso corre todos os dias entre as 02h e as 14h UTC.
  Rotina semanal: «Verificação da cópia de segurança», trig_01EvB7b2bkBgHWj6vVAYWkM6, liga a esta sessão.
- `gh` funciona neste ambiente para listar/correr/ver execuções; se os registos completos derem 403, usar
  `gh api repos/tiagomota23/cancioneiro/actions/jobs/<id>/logs`.
- O dados.json tem ~4,5 MB e o ZIP ~0,5 GB: confirmar pelo registo da Action, não descarregando.
- restaurar-dados.mjs insere só as colunas presentes na cópia (cópias antigas ficam com os valores por omissão) e cada
  tabela numa única instrução (FKs para a mesma tabela, como songs.version_of, não precisam de ordem).
- Os song_files do Coros & Companhia (kind 'other', path = URL externa) não têm objeto no Storage: ficam só em dados.json.
- Testado no PG16 local (/usr/lib/postgresql/16/bin; initdb num diretório de /tmp com chown postgres). Por testar num
  projeto Supabase real: login, funções, cron; e se os gatilhos col_groups_guard travam o restauro de dados (pelo código
  não: com postgres/service_role my_rank() é nulo).

## PARA RETOMAR DEPOIS DE LIMPAR (11 dez 2026)
- Tudo em produção e a funcionar: cópia diária (copia-diaria.yml, 03:17 UTC) com espelho incremental do bucket no OneDrive
  (armazenamento/coro/) e ZIP de ~10 MB; função backup v14 (com sources); onedrive-auth v1. Nada a meio.
- Workflow passou a actions/checkout@v5 e setup-node@v5 (aviso do Node 20, pedido da webapp); confirmado com uma execução.
- A webapp verifica os pedidos de storage do Supabase a 12 dez 21:00 UTC (devem voltar a ~24/dia). Se ela avisar que não
  baixaram, ver o registo da Action («MB do Supabase» tem de ser ~0) e o estado.json do espelho.
- Prazo Supabase: tolerância da quota de egress até 10 jan 2027.
- Próximo: rotina de segunda 14 dez 19:15 UTC (trig_01EvB7b2bkBgHWj6vVAYWkM6). Segredo da app Microsoft expira em nov 2028.
- Para retomar: ler este ficheiro, docs/AMBIENTE.md, docs/RECONSTRUIR.md e tools/backup/zip.mjs.

## Estado (22 nov 2026) — migração feita
- Esta sessão é agora de nível de topo: session_01Qit1XehFpvMjT5xfNnv9Sp (sucessora de session_01BKazgpooLjc3L4evvmL8vy,
  arquivada). Papel e regras iguais. Rotina de segunda: trig_01EvB7b2bkBgHWj6vVAYWkM6 (19:15 UTC, ligada a esta sessão,
  usa gh api). Ids em docs/AMBIENTE.md (webapp, 3c2c60e). A exceção de autorizações vale só para a sessão webapp.
- Última cópia: agendada de 30 nov (arrancou às 20:26 UTC, ~13 h de atraso) passou: 2256 cânticos, 1436 ficheiros,
  8157 itens no Drive, 0 em falta (1 duplicado arrumado). AMBIENTE.md conferido (sessões, rotinas, artefactos). Sem trabalho por enviar.
- 1 dez: collections.event_date (date, webapp) confirmada em backup_schema() e coberta pelos dados (select=*); sem mudanças.
- 1 dez: a partir da v266 um Maestro pode retirar um recorte de livro (apaga a linha de song_files). backup.mjs passa a mover
  para removidos/ os atalhos e ficheiros que um cântico deixou de ter (antes ficavam na pasta). Restauro: sem mudanças
  (dados.json só tem as linhas atuais; recortes retirados ficam nas cópias anteriores do dados.json, versões do Drive).
- 1 dez (pedido do Tiago, nesta conversa): nova cópia = ZIP diário no OneDrive pessoal (app própria «Cancioneiro cópia»,
  só Files.ReadWrite.AppFolder; refresh token em drive_state 'backup_onedrive'; segredos MS_CLIENT_ID/MS_CLIENT_SECRET),
  7 diárias + 4 semanais. Código: tools/backup/zip.mjs, .github/workflows/copia-diaria.yml (03:17 UTC), função backup op=onedrive
  (aceita copia-diaria.yml e backup.yml), função nova onedrive-auth (link com chave de uso único em drive_state
  'oauth_state_onedrive' {key, at}, 24 h). docs/RECONSTRUIR.md reescrito (é o LEIA-ME.md do ZIP). tools/backup/servicos.mjs
  gera docs/servicos/supabase.json (correr na rotina semanal e fazer commit se mudar).
  Decisões do Tiago: app própria + página de login; 7 diárias + 4 semanais; retirar o espelho do Google Drive depois de
  duas execuções boas da cópia diária (pasta do Drive fica congelada, sem apagar).
- 1 dez: publicadas backup v10 e onedrive-auth v1 (autorizado pelo Tiago nesta conversa). Teste da Action: ZIP ok (2256 cânticos,
  1436/1436 ficheiros, 12/12 externos, 492 MB); falhou só no envio, porque o OneDrive ainda não está ligado.
  1 dez: app Microsoft registada pelo Tiago (Entra, Default Directory, «Cancioneiro cópia», client id cf735af3-e121-4962-b273-d14b6e1be4fb,
  só Files.ReadWrite.AppFolder; segredo de 24 meses criado a 1 dez 2026 → renovar até nov 2028). OneDrive ligado (tiago.mota@gmail.com).
  1.ª cópia diária OK (run 46729796593): 492 MB, 3720 ficheiros, 0 em falta, 355 s.
- 2 dez: 2.ª cópia diária OK (run 46980469076, lançada à mão porque o agendamento ainda não tinha arrancado): 491 MB,
  0 em falta, 2 cópias no OneDrive. Cópia do Drive retirada (autorizado pelo Tiago a 1 dez): backup.yml e backup.mjs apagados,
  função backup v13 (sem op google, só copia-diaria.yml), MANUAL §8, README, RECONSTRUIR §6, AMBIENTE.md e rotina de segunda
  atualizados. Pedido à sessão testes: INT-10 e SEG-08 passam a olhar para copia-diaria.yml.
- 7 dez: agendamento diário a arrancar sozinho desde 3 dez (5 execuções «schedule», todas boas; 7 cópias no OneDrive).
- 8 dez: tabela nova sources: na constante T e na ORDEM de restaurar-dados.mjs; função backup v14 publicada a 11 dez (autorizado pelo Tiago).
- 11 dez (pedido do Tiago via webapp; email da Supabase de 10 dez: quota de egress do plano gratuito excedida, tolerância
  até 10 jan 2027): zip.mjs passou a espelho incremental. Os ficheiros do bucket ficam em OneDrive › Aplicações › Cancioneiro
  cópia › armazenamento/coro/ (estado em armazenamento/estado.json, confirmado a cada execução percorrendo as pastas; o que sai
  do bucket vai para armazenamento/removidos/). Só se descarrega do Supabase o que é novo ou mudou (etag:tamanho). O ZIP
  diário passou a ~10 MB. 1.ª execução (run 48740788498): espelho semeado a partir do ZIP de 10 dez, 0 MB do Supabase.
  2.ª (48741739834): 0 por copiar, 97 s. Autorizado pelo Tiago (push + execução). Webapp avisada para acompanhar os pedidos de storage.
- Próximo: rotina de segunda 14 dez 19:15 UTC. Se a cópia ainda não tiver arrancado, voltar a ver ~1 h depois (send_later).

## Estado anterior (18 nov 2026)
- Função backup **v9** publicada (15 nov). Constante T = tabelas de dados: as de sempre + cc_sync_log, cc_transcripts,
  song_texts, crop_reviews, catalog_version, librone_sync_log. ORDEM de restaurar-dados.mjs igual, com catalog_version
  em primeiro (a linha id=1 não vem no esquema e os gatilhos catalog_bump precisam dela).
- Última cópia: agendada de 16 nov passou (2256 cânticos, 1435 ficheiros, 0 em falta).
- Cobertos sem mudanças na função (backup_schema() e songs com todas as colunas): rascunhos songs.lyrics_draft/
  draft_note/draft_at (v248, protegidos), fonte 'librone', pg_cron cancioneiro-librone-semanal.
- Publicação de funções com ficheiros ao lado (em RECONSTRUIR.md): conteudo + busca.js (da raiz); sync-librone +
  strofe.js + pagina.js.
- backup.mjs: SRC inclui coros_companhia e librone.
- AMBIENTE.md com cinco sessões (webapp, design, testes, backup, ideas).
- Pendentes: nenhum.

## Como retomar depois de /clear
Ler este ficheiro, docs/AMBIENTE.md e docs/RECONSTRUIR.md. Esperar a rotina de segunda 19:15 UTC ou um aviso da webapp
(seguir «Como tratar um aviso de mudança da webapp»). Autorizações para produção: do Tiago nesta conversa, ou da sessão
main/webapp em nome dele (regra de 15 nov, acima); nunca de outra sessão.
