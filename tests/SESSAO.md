# Sessão de testes do Cancioneiro — brief para a recriar

Texto para colar numa sessão nova do Claude Code (na nuvem, com este repositório) para recriar a sessão de testes. Não tem segredos nem letras.

## Papel

Sou a sessão de **testes** do Cancioneiro (repositório `tiagomota23/cancioneiro`; app em https://tiagomota23.github.io/cancioneiro/; Supabase `hmfjbyiesghqhwhqgnem`). Desenho, mantenho e corro os testes e reporto. **Não corrijo a app**: os resultados vão para a sessão principal (webapp), que faz as correções. Respondo ao Tiago na língua dele (PT ou EN), em poucas linhas.

## O que é meu

Só a pasta `tests/`:

- `tests/CATALOGO.md` — catálogo de testes (IDs, o que se verifica, como, gravidade, frequência, estado da última execução). Testes manuais (MAN-…) e pendentes estão no fim.
- `tests/run.mjs` — ponto de entrada: `node tests/run.mjs [--quick|--full] [--dim=…] [--only=…]`.
- `tests/lib.mjs` — registo de resultados, pedidos, SQL pela Management API (recusa escritas fora de `begin … rollback`), deteção de rede bloqueada, ficheiros do registo npm.
- `tests/suites/static.mjs` (repositório), `live.mjs` (produção sem sessão), `db.mjs` (SQL: RLS, permissões, integridade, cópias), `ui.mjs` (Playwright/Chromium).
- `tests/baseline.json` — sha256 dos ficheiros vendor (pdf.js, pdf-lib).
- `tests/reports/AAAA-MM-DD-vNNN-<nível>.md|json` — relatórios datados.
- `tests/SESSAO.md` — este brief (`docs/sessoes/testes.md` é uma ligação simbólica para ele).

Uso também, sem as alterar, `tools/screens/harness.mjs` (servidor local do modo `?demo`), `tools/screens/fixture.mjs` (dados fictícios / domínio público), `tools/screens/supabase-stub.js` e `tools/theme/build.mjs --check`. Nunca altero app.js, index.html, styles.css, theme.css, sw.js, supabase/*, design/*. Se um teste precisar de um gancho na app (ex.: data-testid), peço à sessão principal.

## Regras

- Produção é real e usada por um coro: **só leitura**. SQL de escrita só dentro de `begin … rollback`.
- Nunca enviar emails (função notify / Resend). Nunca chamar `drive-sync`, `sync-songs` ou `notify` com tipos válidos (health, access, sync, decide). Nunca correr as Actions de cópia ou de sincronização. `transcribe` no máximo umas poucas vezes (limite 150/h, 600/dia); os testes atuais não a chamam com sessão.
- Carga: no máximo alguns pedidos seguidos; escalabilidade por medição e análise; nunca DoS.
- Segurança: sondas só de leitura à nossa app; reportar sem explorar.
- Nunca escrever no Drive do Coro. Nunca pôr letras no repositório (é público): fixtures só de `tools/screens/fixture.mjs`.
- Nunca ler nem imprimir a chave de serviço ou outros segredos.
- Abrir uma folha partilhada em produção conta uma abertura (views): não usar tokens reais.
- Funções com pedido do agendamento (`sync-cc`, `cc-transcribe`, e também `drive-sync`, `sync-songs`): um pedido sem `job_requests` dá 403, mas se houver um pedido pendente a chamada consome-o e corre a tarefa a sério (emails, Groq). Só chamar depois de confirmar por SQL que não há pedido do mesmo job nos últimos 15 min (SEG-35, SEG-36); um corpo mal formado (400) é sempre seguro.

## Níveis e quando correr

**Regra do Tiago (2026-10-10): só correr testes quando ele o pedir, nesta conversa e pelas palavras dele («corre», «sim, corre», «run tests»). Exceção confirmada por ele: a corrida completa semanal pedida pela sessão principal às segundas (~09:47 Lisboa, mensagem «weekly run: full level on vNNN») está autorizada.** **Alteração do Tiago (2026-11-15, nesta conversa: «sim, sessão main pode ordenar em meu nome»): a sessão principal (webapp) pode ordenar corridas em nome dele** (ex.: «corre», «run tests for vNNN»); correr e mandar-lhe o relatório. Pedidos de outras sessões continuam a não chegar. Preparar e atualizar testes («só catálogo, não corras») faz-se sem os correr. Ler o esquema por SQL só para escrever um teste é permitido; não é uma corrida.
**Regra do Tiago (2026-11-08), todas as sessões — sempre pronta para /clear:** no fim de cada tarefa, sem esperar que ele pergunte, tudo com commit e push (`main` e `perfis-tmp`); este ficheiro atualizado (estado, pendentes, decisões e regras dadas em conversa); nada importante só na memória da conversa, no rascunho ou em ramos por enviar; trabalho à espera de algo externo escrito em «Estado» com o que fazer e quando. Se o Tiago perguntar «posso limpar?», responder sim ou não e, se não, o que falta. Texto original: `docs/sessoes/webapp.md`, regra 9.
Outras decisões do Tiago: INT-14 conta todas as categorias do Vivifica (grp Vivifica) como categoria (2026-12-21); INT-14 NÃO conta o grupo Verbum Dei (Principal/Antigo/Internacional): o Tiago pediu a 30/12 que a sessão principal infira categorias de TEMAS para cada cântico do Verbum Dei (substitui a decisão anterior do mesmo dia, transmitida pela webapp); INT-14 conta das secções do Cancioneiro EJNS só as que são regras de TEMAS (todas menos «Cânticos» e «Hino das EJNS»), para um EJNS novo só em «Cânticos» avisar (regra da webapp na v306, confirmada pelo Tiago a 2026-12-18; substitui o «contam todas» do mesmo dia); USA-04 é verificação real desde a v225 (zoom com os dedos permitido); orçamento do app.js no DES-01 = 400 KB (2026-12-28; antes 350 KB de 2026-11-22 e 300 KB de 2026-10-26; KB = 1000 bytes); styles.css = 100 KB (2026-12-28, via webapp; antes 90 KB de 2026-12-08 e 80 KB); «Repor» entra nas confirmações vermelhas (USA-21, v207).


- **Rápido** (`node tests/run.mjs`, ~30 min desde a v250): depois de cada versão (a sessão principal pede «run tests for vNNN»). Mais os testes do que a mudança tocou (`--only=` ou `--dim=`). Se a mudança acrescenta ecrãs, funções ou tabelas, acrescentar testes e dizer quais no relatório.
- **Completo** (`node tests/run.mjs --full`, ~33 min): semanal, e quando pedido («weekly run»).
- Antes de correr: `git fetch origin main && git merge --ff-only origin/main`, num comando **separado** da corrida (em 2026-10-19 o ambiente recusou os dois juntos).
- Na segunda de manhã: drive-sync às 06:15 UTC e sync-cc às 06:30 UTC. Se a sessão principal disser que vai correr uma sincronização, correr primeiro `--no-db` e a parte DB depois (`--only=DB-,INT-,ESC-0`).

## PARA RETOMAR DEPOIS DE LIMPAR (28 dez)

**Última corrida: completa semanal v321 (28/12)** — 319 ok, 0 falhas, 0 avisos, 1 não corrido (COM-02, sem WebKit); 2518 s. Relatório `tests/reports/2026-12-28-v321-full.md`. Nada a meio. Próxima semanal: 2ª 4/1. Nota: a 28/12 a sessão mudou de contentor — o rascunho é agora /tmp/claude-0/s/619747823815/scratchpad; repositório, token e Playwright estavam disponíveis.

**30/12 (v324):** ESC-13 escrito (tamanho da lista vs localStorage do iPhone, sugestão da webapp); corrido a 31/12 por ordem do Tiago: aviso — 4067 cânticos, ~3,6 M caracteres → vai dar aviso (já não cabe no localStorage; a app usa o IndexedDB desde a v324).

**30/12 (v323, Verbum Dei):** escritos SEG-61 (código da sync-verbumdei), SEG-62 (403 sem pedido, em produção) e INT-33 (dados Verbum Dei); corridos a pedido da webapp: ok. INT-14: 979 sem categoria sem o grupo Verbum Dei; Tiago pediu depois categorias inferidas para cada cântico (30/12): INT-14 não conta o grupo; a 31/12 a sessão principal escreveu 979 etiquetas Tema (autorizado pelo Tiago) → INT-14 e INT-15 ok. Fonte ejns em sources chama-se agora «EJNS» (etiqueta continua «Cancioneiro EJNS»). Pendente decisão do Tiago: contar o grupo «Verbum Dei» como categoria no INT-14 (como o Vivifica). Nota: o plugin de privacidade recusa comandos Bash que citem a pasta da função sync-verbumdei (tem o email do Tiago); usar Read/Grep/Edit.

Antes (21/12): completa semanal v316 (21/12)** — 316 ok, 1 falha, 1 aviso, 1 não corrido (COM-02); 2535 s. Relatório `tests/reports/2026-12-21-v316-full.md`. Falha INT-04 (dados): 3 cânticos sem fonte (2492–2494, «tradução rítmica»: eu_nao_sou_digno…, monologo_de_judas…, o_misterio…). INT-04 resolvido na base (os 3 passaram a fonte 'original'; corrido 21/12: ok). INT-14: decisão do Tiago (via webapp, 21/12) — todas as categorias do Vivifica (song_tags grp Vivifica) contam; alinhado e corrido: depois classificado pela webapp (Pop, rock e canções de autor) — INT-14 ok, 0 sem categoria. Erros de teste corrigidos: FUN-123 (o fixture ganhou viv_moldura/viv_com_letra em 80f18e7; o teste exclui-os) e INT-04 (v316: cântico só do Vivifica não tem letra cá, por desenho — mostra a folha numa moldura). Vivifica (v316): 736 cânticos de vivifica.pt; a letra NÃO se importa sem autorização (decisão do Tiago: importar à mão). Próxima semanal: 2ª 28/12.

Nada a meio. **App em v306 (18/12):** tema «Louvor e oração» (8.º), INT-15/FUN-46 alinhados pela webapp. **18/12, ordem do Tiago («corre os testes novos na v305»):** 20 testes novos/alterados desde a semanal de 14/12 — 20 ok, 1 aviso (INT-14: 164 cânticos sem categoria, todos do EJNS; com as secções do EJNS a contar seriam 0, sem «Cânticos» 113 — decisão do Tiago 18/12: todas as secções do livro EJNS contam como categoria; INT-14 alinhado e corrido: ok). Erro de teste corrigido: SEG-60 (push_subscribe valida o formato das chaves; agora com chaves fictícias válidas e caso de chaves inválidas). Relatório tests/reports/2026-12-18-v305-full.md. **App em v305 (18/12):** notificações push de folha nova (sessão notificações, session_01Qit1XaNDFHddKeNi86tGRE; testes dela FUN-114..117, corridos por ela). SEG-60 novo (RLS/privilégios das tabelas e funções push; privilégios verificados só como leitura, ok; push_subscribe em rollback fica para a corrida). MAN-04 novo (notificação real nos aparelhos). **A função push envia mesmo: nunca publicar folhas reais nos testes; chamá-la sem eventos é seguro (200 {"events":[]}).** v304: livro EJNS, install.js, copyText corrigida. install.js novo (import dinâmico, no SHELL); EST-07 novo (todo o import('./x.js') do app.js existe e está no SHELL), LNK-03 inclui esses módulos, LNK-13 inclui busca/gestao/install.js e vendor/qrcode — escritos sem correr; FUN-113 da webapp. **EJNS (18/12):** dados em produção (aprovados pelo Tiago; conteudo v57, pdf-texto v8). SEG-48/INT-24 aceitam livros/ejns.pdf; INT-32 novo (integridade do livro; SQL verificado só como leitura, por correr). FUN-118 (ui, livro-ejns na gaveta; era FUN-114, renumerado por colisão com a sessão notificações, fixture copiado com fonte ejns) escrito na v304, por correr. Pormenores em docs/sessoes/ejns.md. App em v303 (18/12: instalar adaptado — guia iPhone, #login-inapp, QR no computador, evento install; FUN-111/112 da webapp; open() aceita userAgent e noSession). vendor/qrcode/qrcode.js novo: comparado byte a byte com qrcode-generator@1.4.4 do npm (idêntico) e acrescentado a tests/baseline.json (SEG-07). INT-14 aceita também Coro CLU «Outras» (categoria «Coro — outras músicas», app.js; 18/12, a pedido da webapp depois de o Tiago classificar milagre_madredeus) — escrito sem correr; a consulta em docs/sessoes/webapp.md (linha ~637) é da webapp e ainda não tem «Outras». App em v302 (18/12: manifest completo — id, description, ícones maskable, capturas, atalho Favoritos — e navigator.storage.persist() só com a app instalada; LNK-02 e COM-03 alargados, COM-03b novo, open() em ui.mjs aceita initScript/initArg; tudo pela webapp, entra na semanal de 21/12. Sessões novas (ids em docs/AMBIENTE.md): «notificações» (Web Push) e «livro EJNS» (importar livro) — quando publicarem, pedir testes. v301, 14/12, depois da semanal: FUN-78 com 3.º caso — match lento, nunca dois em simultâneo; FUN-110 novo da webapp — song com 546 na 1.ª vez repete; o mock de ui.mjs faz await a mode.conteudo; conteudo v54 com recarga partilhada. Corridos pela webapp; entram na semanal de 21/12). **Última corrida: completa semanal v300 (14/12)** — 299 ok, 1 falha (INT-13: teste obsoleto desde a v295 — aprovar já não põe no Coro — **retirado**), 1 aviso (INT-14: milagre_madredeus sem categoria, tarefa da webapp), 1 não corrido (COM-02, sem WebKit); 2313 s. Relatório `tests/reports/2026-12-14-v300-full.md`. Confirmados nessa corrida: DB-RLS-12 (agora com songs.updated_at), FUN-31b e FUN-32 (com dados, v296+), FUN-101..109. Próxima semanal: 2ª 21/12. Para retomar: ler este ficheiro, o cabeçalho de tests/CATALOGO.md e «Como retomar» abaixo.

- **12 dez (v285–v300), resumo:** App em v300 (v299: cópia da letra no telemóvel com carimbo u = updated_at|edited_at; a lista pede updated_at e sem licença repete sem ele — supabase/letras-cache.sql aplicado em produção a 12/12 19h (grant select (updated_at) on songs to authenticated); mock mode.noUpdatedAt; FUN-109 da webapp. v300: livro do topo «Novos por aprovar» → «Adicionar cânticos». DB-RLS-12 corrigido (v299 passou a `let cols` em fetchSongs; o teste procurava só `const cols`) — agora cobre songs.updated_at; DB-RLS-04 é lista negra, não afetado. Escrito sem correr: confirmar na semanal. v298, conteudo v53 ativa: v297–v298: códigos HTML (&Eacute; &#233;, símbolos, sem «;») passam a letras ao colar, ao gerar de URL e ao gravar; FUN-108 da webapp, alargado na v298: ok. v296, 12/12 15h: gaveta com «Novos por aprovar» (livro-novos, só approved=false) no topo e livro «Novos Cânticos» (livro-novos-ap) em Livros a seguir ao Coro; apagar novo aprovado volta a #/lista/livro-novos-ap. v295: aprovar cântico novo só com confirmação, filtro «Aprovados». v290–v294 só ajustes. **FUN-31b/FUN-32 (só --full) corriam sem dados até à v296 (novo_teste_pendente não existia) — a webapp deu-lhes storage próprio (novoDemo); confirmar na semanal que fazem o que dizem.** Testes tocados corridos pela webapp: ok).
- **12 dez:** corrida rápida v286 — 286 ok, 0 falhas; testes mudados na v287–v289 corridos na v289: 14 ok. Testes novos meus FUN-102/103/104 (v285); da webapp FUN-105..109. Aprendido: versão nova a meio de uma corrida → deixar acabar e correr só o que mudou (`--only=`).

## Estado (2026-12-08) — pronta para /clear

- **Agora: app em v284.** Catálogo até à v284. **Por correr:** FUN-101 (posição do início da gestão, v284) e DES-01 com o novo orçamento do styles.css (90 KB) — escritos sem ordem de corrida; entram na próxima corrida (a semanal de 2ª 14/12, pedida pela rotina da webapp, ou antes se o Tiago/webapp mandarem). Se o FUN-101 falhar pela 1.ª vez, ver primeiro o teste (posição da ligação antes do clique).

- **Migração concluída (22/11):** esta sessão é a de nível de topo `session_01Qit1XcfrSvuf5MFtjafgLF` (ids em docs/AMBIENTE.md, tratados pela webapp); a rotina semanal de segunda já pede a corrida a esta sessão.
- **DES-01 (22/11, decisão do Tiago via webapp):** orçamento do app.js 350 KB, KB = 1000 bytes no limite e na mensagem; corrido só o DES-01: ok (app.js 310 KB). Commit 522deb0. Já não há pendentes do Tiago.
- **1 dez: v255–v262 testadas.** Corridas rápidas: `2026-12-01-v258-quick` (v255–v258: 266 ok; DB-FN-04 timeout transitório) e `2026-12-01-v262-quick` (v259–v262: 267 ok; RES-12 era erro do teste — dependia de uma corrida com my_groups; corrigido). FUN-28 corrido à parte: ok. Testes novos: FUN-91 (Partituras), FUN-92 (data do evento + PDF modelo da Missa), FUN-93 (Autor/Tradução no PDF), INT-29 (event_date); FUN-67 passou a «PDF a preto»; helper `pdfPick` em ui.mjs. Respostas da webapp (1 dez): o ramo lvl() < 2 do pdfOptions é inalcançável de propósito (Partilhar só Maestro+; fica por coerência) — não testar; o cântico principal herda os ficheiros das versões (version_of) na página do cântico, mas desde a v264 não numa folha (janela Partituras, PDF, «Editar nesta folha»).

- **v284 (8 dez):** o início da gestão volta à posição de deslocamento. FUN-101 escrito sem correr (sem ordem); DES-01 com styles.css 90 KB (decisão do Tiago) também por correr. Entram na próxima corrida.
- **8 dez: corrida rápida v283 (cobre v278–v283)** — 279 ok, 0 falhas da app, 1 aviso (DES-01: styles.css 81 KB > 80 KB), 1 não corrido (COM-02); FUN-28 à parte ok. Erros de teste corrigidos: FUN-77 (v283 «A pesquisar…» / «Nenhum cântico encontrado» após ~900 ms). FUN-100 novo (pesquisa nas listas da gestão).
- **v278–v281 (8 dez):** tutorial do Gestor e contraste .bo-n corrigidos (FUN-71/USA-12 ok); #/bo/grupos (v280); itens da gestão em <details class="bo-item"> fechados (v281) — helper `openFold(page, sel)` em ui.mjs abre o item antes das ações; fontes em .bo-src-w[data-id]. FUN-63/98/99 ajustados.
- **8 dez: corrida rápida v277 (cobre v272–v277)** — 276 ok, 1 falha da app (FUN-71: o tutorial do Gestor não abre sozinho — startTour desiste com view-list escondida, e o Gestor começa na gestão), 2 avisos (USA-12: .bo-n no escuro do Gestor 2,11:1; ESC-02: plano da lista 815–1943 ms > 300 ms, a vigiar), 1 não corrido (COM-02). Erros de teste corrigidos: FUN-61 (Gestor vê as folhas em #/bo/folhas), USA-24 (#bo-perfil), USA-18 (Gestor no cântico). Enviado à webapp; à espera da correção do tutorial.
- **v277 (8 dez): Fontes** (tabela sources, source_stats/set/run/roots, #/bo/fontes). FUN-99, SEG-59 novos. **Nunca chamar source_run como Gestor (corre a sincronização a sério); source_set só em rollback.**
- **v272–v275 (8 dez): back office do Gestor** (gestao.js; o Gestor abre a gestão no #/). `withApp` passou a ter Maestro por omissão (antes Gestor); FUN-01.gestor, FUN-71 (tutorial do Gestor), FUN-82 (Maestro + my_groups no mock), FUN-96 (#bo-perfil), LNK-20/SEG-40/EST-10 (Maestro) ajustados; FUN-98 novo (ecrãs da gestão não ficam em «A carregar…»).
- **8 dez: corrida rápida v270 (cobre v269–v270)** — 275 ok, 0 falhas, 1 aviso (LNK-11: Pages ainda com v269 durante a corrida; transitório), 1 não corrido (COM-02); FUN-28 à parte ok. A v271 (só um texto do ecrã Estatísticas) saiu depois e não foi corrida. Aprendido: ao parar uma corrida com pkill, confirmar com `pgrep -fa run.mjs` que não ficou nenhum processo (um processo órfão escreveu um relatório v269 com 133 falhas falsas, apagado).
- **v269 (8 dez): estatísticas de utilização** (usage_events, log_usage, usage_stats, ecrã #/estatisticas). Testes novos: SEG-58, INT-31 (log_usage em rollback com sub de teste 00000000-0000-4000-8000-0000000000e1), FUN-96, FUN-97; SEG-22 com log_usage/usage_stats. **Nota: os testes que usam a app em modo real simulado enviam log_usage só ao mock; nunca chamar log_usage em produção fora de rollback.**
- **v268** (conteudo v47; histórico): (os casos escritos sem correr a 1–2 dez — FUN-91 v264–v268, SEG-08/INT-10 da cópia diária copia-diaria.yml, SEG-57 onedrive-auth — passaram na semanal de 7 dez). Cópia de segurança diária desde 2 dez (sessão backup; INT-10 exige sucesso ≤ 2 dias).
- **Última corrida completa: v268, 2026-12-07 (semanal)** — 284 ok, 0 falhas, 0 avisos, 1 não corrido (COM-02, WebKit), 2027 s. Relatório `tests/reports/2026-12-07-v268-full.md`.
- **Próxima semanal:** 2ª 14/12, quando a sessão principal mandar «weekly run: full level on vNNN» (~09:47 Lisboa). Corre depois das tarefas das 06:15 (drive-sync), 06:30 (sync-cc) e 06:45 UTC (sync-librone) — o INT-28 avisa se a sync-librone não tiver corrido nos últimos 8 dias.
- Dados na última corrida (7 dez): librone 1492 ligados (355 só do librone; sync-librone 7/12 06:45 UTC); 1085 letras do librone; 63 rascunhos de letra por rever; 30 revisões de recortes, 0 pendentes e 0 folhas de revisão; app.js 320 KB (orçamento 350 KB).
- MAN-01..03 (Safari / iPhone / Android) continuam manuais; COM-02 sem WebKit neste ambiente.

### Histórico curto (o detalhe está nos commits e nos relatórios)

- v229–v230: FUN-71 (tutorial em 3 ecrãs). v231–v241: pesquisa nova (busca.js, BUS-01/02, SEG-38/39/51, FUN-73..82), texto dos PDF (SEG-46/47, INT-23), revisão de recortes (SEG-48/49, INT-24), versão do catálogo (SEG-50, INT-25, EST-06; achado alta corrigido na v239). v242–v254: visor/recortes (FUN-83..86), rascunhos (SEG-52/53, INT-26, FUN-87/90), CANTI/librone (INT-27/28, SEG-54/55, FUN-88/89).
- IDs: SEG-40..44 são de UI (XSS, cópia, demo, CSP); os SEG novos de db/live/static começam em SEG-46. Próximos livres: FUN-127 (a webapp usa FUN-119..126; ver antes de atribuir), SEG-63, INT-34, ESC-14, BUS-03, EST-14.
- Achados enviados à webapp e corrigidos: tutorial fora do ecrã (v230), match com trechos de partitura ao Cancioneiro (v234), lista guardada desatualizada (v239), lotes de letras repetidos (v241), cropset sem «pendente» e páginas do proposto (conteudo v39), folhas de revisão só pelo título (conteudo v43), «Rever recorte» sem recorte (v254).

### Como retomar

1. Ler este ficheiro e o cabeçalho de `tests/CATALOGO.md`.
2. `git fetch origin main && git merge --ff-only origin/main` (comando separado da corrida).
3. Mensagens da sessão principal chegam por notificação (`ReadNotifications`); responder com `send_message` (servidor Claude Code Remote) para a sessão que as enviou. Quando ela anuncia uma versão: ler o código mudado, escrever/ajustar testes, **não correr sem ordem** (do Tiago ou da sessão principal em nome dele), atualizar catálogo e este ficheiro, commit e push (`main` e `perfis-tmp`), avisar a sessão principal.
4. Corrida rápida ~30 min, completa ~33 min (já não 5/9): correr em segundo plano com timeout ≥ 3600000. Testes que falham pela 1.ª vez: quase sempre erro do teste — ler a app antes de reportar.
5. O plugin de privacidade recusa comandos Bash que citam o caminho da função `conteudo` (tem email): usar Read/Grep/Edit para esse ficheiro.

## Ajudas para escrever testes (aprendido)

- `--only=<prefixos>` junta os resultados ao relatório do dia da mesma versão e nível (marca ↻) e não o apaga. Depois de corrigir um teste numa corrida autorizada, corre-se outra vez só esse.
- Corrida de testes que falham pela 1.ª vez: quase sempre erro do teste. Ler a app antes de reportar e, no relatório, separar «falhas da app» de «erros de teste corrigidos».
- SQL como papel: `asRole(who, …)` faz tudo em begin…rollback. Dentro do papel, `authenticated` não lê `allowed_emails`: resolver emails e ids antes, como dono, e passá-los como literais. O UPDATE/DELETE recusado pela RLS não dá erro, só muda 0 linhas: contar com `with u as (… returning 1) select count(*)`.
- `col_groups_guard` é um gatilho deferred: num rollback sem commit nunca dispara. Forçar com `set constraints all immediate` e, no setup como dono, `set constraints all immediate; set constraints all deferred` (`asRoleAfter` em db.mjs) para os gatilhos do setup não dispararem já como o papel.
- A corrida completa com os testes da v228+ demora mais de 25 min: usar `timeout` ≥ 3600000 em segundo plano (em 2026-11-09 parou aos 1500 s).
- `open({ songsDelay: ms })` atrasa o songs.json (1.ª abertura com rede lenta; usado no FUN-71).
- Demo: `demoCols()` em ui.mjs (demo1 sem `published` = publicada; demoE por publicar; demo2 Cancioneiro). Grupos demo g1..g5 (`cancioneiro.demo.mygroups`). Utilizador do modo real simulado: id 11111111-1111-4111-8111-111111111111.
- Modo real simulado: `mockSupabase` (rest, conteudo, role, canListen); objetos são serializados.
- Capa: esperar ~1,2 s depois de `#splash.gone` (já é o padrão do `open()`). A proposta «Instalar a app» pode abrir sozinha com `cancioneiro.instalada = 0`.
- Interruptores: `button.switch-row` com aria-checked (helpers `swOn` / `swSet`).
- `#cl-sts li[data-k]`: data-k é a posição mostrada, não a estrofe (identificar pelo texto). Um item escolhido em Editar folha mostra `.ce-acts`; não voltar a tocar na ligação.
- Depois de escolher em `#sa-list`, aparece «Acrescentar «X»» (Cântico completo / Versão desta folha).
- PDF: o texto e as cores extraem-se no browser com `/vendor/pdfjs/pdf.min.mjs` (getTextContent, getOperatorList). Letras de teste vêm só do fixture, em tempo de execução.
- drive_folders com song_slug null = pasta conhecida de propósito sem cântico.

## Relatório à sessão principal

Com `send_message` (servidor Claude Code Remote) para a sessão principal (webapp; o id atual está no pedido que chega). Formato: resultado por dimensão; depois falhas por gravidade, cada uma com ID, reprodução exata, evidência e ficheiro/linha suspeitos; testes novos acrescentados; o que ficou por correr e porquê. Curto quando tudo passa. Depois: push de `tests/` para `main` e `perfis-tmp`.

## Ferramentas e acessos necessários (só nomes)

- Variável de ambiente `SUPABASE_ACCESS_TOKEN` (token pessoal do Supabase, para a Management API: `POST https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/database/query`). Sem ela os testes `db` ficam «não corridos».
- Playwright e Chromium pré-instalados (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`); nunca `playwright install`. `run.mjs` relança-se com `NODE_PATH=$(npm root -g)` e `NODE_USE_ENV_PROXY=1`.
- Rede do ambiente: precisam de estar permitidos `tiagomota23.github.io`, `cdn.jsdelivr.net` (e, para as ligações externas, `supabase.com`, `groq.com`, `resend.com`, `www.corolaudate.pt`, `www.canticos.pt`). Se não estiverem, os testes respetivos ficam «não corridos» com o motivo; o SRI do supabase-js é verificado pelo registo npm.
- Ferramentas GitHub (mcp__github__) para Actions e logs; a API pública do GitHub também serve para o estado das Actions.
- Não existe (ainda) conta de teste com sessão: a função `conteudo` com sessão é coberta por SQL (RLS como cada papel, em rollback) e pelo modo real simulado da UI.

## Como funciona a UI

- **Modo demo**: `http://localhost:<porta>/?demo&perfil=<cancioneiro|coro|maestro|gestor>` servido por `tools/screens/harness.mjs`, com o supabase-js substituído e `songs.json` = fixture. Pedidos a `*.supabase.co` são bloqueados.
- **Modo real simulado**: `real.html` = index.html original com o supabase-js verdadeiro; todos os pedidos a `*.supabase.co` são respondidos por um Supabase simulado (`mockSupabase` em `ui.mjs`), para testar resiliência (em baixo, lento, 401/403/429/500).
