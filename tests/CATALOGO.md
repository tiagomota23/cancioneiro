# Catálogo de testes — Cancioneiro

Fonte única dos testes da app. Os automáticos correm com `node tests/run.mjs`; os manuais estão no fim, com o passo a passo.
Cada execução escreve um relatório datado em `tests/reports/AAAA-MM-DD-vNNN-<nível>.md` (e `.json`).

```
node tests/run.mjs --only=FUN-3,SHR       # só alguns testes (prefixos de ID)
node tests/run.mjs            # rápido: depois de cada versão (≈ 4 min)
node tests/run.mjs --full     # completo: semanal (≈ 8 min)
node tests/run.mjs --dim=seguranca        # só uma dimensão (funcionalidade, ligacoes, estabilidade, resiliencia,
                                          #   escalabilidade, usabilidade, seguranca, integridade, compatibilidade)
node tests/run.mjs --dim=static,live      # ou por suite: static, live, db, ui;  --no-ui / --no-db / --no-live
```

**Regras** — produção é real: os testes só leem. SQL de escrita só dentro de `begin … rollback` (o próprio `sql()` recusa o resto); nunca se chama `drive-sync`, `sync-songs`, `notify` (health/access/sync/decide válidos), nem `transcribe` com sessão; nunca se escreve no Drive do Coro; carga ≤ 3 pedidos seguidos. A UI corre no modo `?demo` em localhost com os dados fictícios de `tools/screens/fixture.mjs`, ou no «modo real» com o Supabase **simulado** (todos os pedidos a `*.supabase.co` são intercetados; nada sai para produção). Nenhuma letra real entra no repositório.

**Colunas** — *Como*: suite automática (`static` repositório · `live` produção sem sessão · `db` SQL pela Management API · `ui` Playwright/Chromium) ou `manual`. *Freq.*: **V** cada versão (`--quick`) · **S** semanal (`--full`) · **M** mensal (manual). *Estado*: resultado da última execução completa (✓ ok · ✗ falha · ! aviso · – não corrido · ☐ manual por fazer).

Última execução completa: **v268, 2026-12-07 (semanal)** — 284 ok · 0 falhas · 0 avisos · 1 não corrido (WebKit). Relatório `tests/reports/2026-12-07-v268-full.md`.

Catálogo atualizado até à **v321** (2026-12-28). Última corrida: completa v321 (28/12) — 319 ok, 0 falhas, 0 avisos, 1 não corrido (COM-02). Regras de corrida, estado e como retomar: `tests/SESSAO.md` (= `docs/sessoes/testes.md`, ligação).

---

## 1. Funcionalidade (interface, por perfil)

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| FUN-01.{gestor,maestro,coro,cancioneiro} | Arranque em cada perfil: índice com cânticos, sem erros JS | ui | alta | V | ✓ |
| FUN-02 | Pesquisa por título, autor e palavra da letra; botão limpar | ui | alta | V | ✓ |
| FUN-73 | Pesquisa por número com páginas vizinhas (v231): «12» → pág. 12 e nº 12, depois pág. 11, depois pág. 13; 10 e 14 fora; «99» sem os de teste (songs.json do fixture com book_page 10–14) | ui | média | V | ✓ (v241) |
| FUN-74 | Pesquisa com erros (v232, ?demo): «amazng» → Amazing Grace 1.º; «swet sound» → trecho com mark em sweet/sound; «pange lyngua» → Pange lingua; perfil Cancioneiro não vê Pange lingua (fora do Cancioneiro) por título nem por letra | ui | alta | V | ✓ (v241) |
| FUN-75 | Pesquisa e servidor (v232, modo real simulado): números e < 3 letras nunca chamam op search; «grace» uma chamada e cache ao repetir; sem rede, aviso em #status | ui | média | V | ✓ (v241) |
| FUN-76 | Hit da partitura (v233, modo real simulado): field «pdf» → «Na partitura: …» com a palavra marcada; hit da letra sem o prefixo | ui | média | V | ✓ (v241) |
| FUN-77 | «A procurar…» (v235, modo real simulado, pesquisa no servidor com 2 s): título «A procurar…» com as linhas do telemóvel, depois «N resultados»; número logo para números, < 3 letras, cache e depois de erro (sem nova chamada) | ui | baixa | V | ✓ (v241) |
| FUN-78 | Som com texto ao vivo (v236, modo real simulado, microfone falso do Chromium): 1.º transcribe aos ~2 s, um de cada vez; texto logo em #listen-text; «parece «Amazing Grace»»; texto igual sem novo match; texto claro ≥ 6 palavras termina em #/ouvir; sem correspondência pára aos 15 s; match lento (5 s): nunca dois em simultâneo e menos match que transcrições (v301) | ui | média | V | ✓ (v301) |
| FUN-79 | Revisão de recortes (v237, ?demo): só Maestro+ vê .crop-bar; diálogo com páginas desenhadas e caixas atual/proposta; dois toques desenham; «Usar o desenhado» fecha e não volta; «Cancelar» não decide | ui | média | V | ✓ (v241) |
| FUN-80 | Versão do catálogo (v238, modo real simulado): 1.ª abertura descarrega e guarda a versão; mesma versão não pede /rest/v1/songs; versão nova ou erro descarregam | ui | média | V | ✓ (v241) |
| FUN-81 | Folha aquece as letras (v240, modo real simulado, Maestro, folha expirada): abrir a folha → um só op songs com os cânticos sem letra; abrir um deles → sem op song; reabrir a folha → sem novo pedido | ui | média | V | ✓ (v241) |
| FUN-82 | Sem lotes repetidos (v241, modo real simulado, folha ativa, op songs lento): abrir a folha durante a pré-descarga → nenhum cântico em dois op songs; todos com letra no fim | ui | baixa | V | ✓ (v241) |
| FUN-83 | Página inteira do livro com contorno (v242, ?demo, recorte injetado): «Ver a página inteira» → contorno na cor do perfil (--accent desde v253) (pixel na aresta) e «Ver só a letra do cântico», que volta ao recorte | ui | baixa | V | ✓ (v252) |
| FUN-84 | Zoom na revisão de recortes (v243, ?demo, Maestro): 100% → «+»×2 = 225% com canvas mais nítido (≤ 2400 px); limites 100–400%; desenho a 225% nas frações certas; beliscão muda o zoom e o toque logo a seguir não marca canto | ui | baixa | V | ✓ (v252) |
| FUN-85 | «Rever recorte» no visor (v245, ?demo): Coro sem botão; Maestro com «Rever recorte» no recorte e na página inteira; «Manter o atual» fecha diálogo e visor | ui | baixa | V | ✓ (v254) |
| FUN-86 | Rever recorte a partir da folha de revisão (v246/v247, ?demo, Maestro): diálogo abre sozinho; Cancelar volta à folha e reabrir abre de novo; decidir volta à folha sem o cântico; folha só com ele é apagada; folha comum sem abertura automática e intacta | ui | média | V | ✓ (v252) |
| FUN-87 | Rascunhos de letra (v248, ?demo): Coro sem caixa, sem texto e sem entrada na gaveta; Maestro com entrada e lista; «Rever e publicar» abre o editor com o rascunho, sem Repor, com aviso; publicar tira a caixa; Descartar com dois toques | ui | alta | V | ✓ (v252) |
| FUN-88 | Cache de letras (v249 v2, v251 v3; modo real simulado): cópias antigas apagadas e não usadas; letra pedida e guardada na chave v3; ao recarregar abre da cópia sem novo pedido | ui | média | V | ✓ (v252) |
| FUN-89 | Librone dei canti (v250, ?demo, fonte injetada): Coro com livro na gaveta (contagem), chip e ligação https para o site (target/rel); ref com aspas codificada; Cancioneiro sem livro e sem ligação | ui | média | V | ✓ (v252) |
| FUN-90 | «Editar cântico» com rascunho (v251, ?demo, Maestro): cântico sem letra com rascunho → #sn-text preenchido e aviso; Guardar publica; cântico com letra sem aviso | ui | média | V | ✓ (v252) |
| FUN-91 | Escolher partituras do PDF (v255–v266, ?demo, Maestro; v264 só as do próprio cântico; v265 uma só opção sem página; v266/v268 várias opções no mesmo livro → «primeiras palavras…» só se todas tiverem texto e diferirem): só as do próprio cântico, herdadas das versões não entram): «Partituras do Coro», nome do livro sem «Livro»), cânticos pela ordem da folha com «Secção · Autor · opção», .pdf-pick-opt só com >1; págs. seguidas = «pág. N–M»; 2 recortes do mesmo ficheiro = 2 opções independentes, parcial = aria-checked mixed + .part; origem toda ligada desliga/religa; tudo desligado → «Gerar» desativado; Cancelar não gera; Adoro desligado → não pedida e menos páginas; repetido = 1 linha; no_scores e 0–1 → sem janela. FUN-28/54/57/67 aceitam a janela (helper `pdfPick`) | ui | média | V | ✓ (v266) |
| FUN-92 | Data do evento e PDF no modelo da Missa (v256, ?demo, Maestro): #col-date na Nova folha e #ce-date em Editar folha gravam event_date (reabrir mostra; limpar → null); PDF sem acordes/partituras com data: 1 página, cabeçalho título + «14 de outubro de 2026», «Secção: Título», sem autores nem tradução, fonte serif; sem data só o título; v257: 10 cânticos em 2 colunas, ≤ 2 páginas | ui | média | V | ✓ (v257) |
| FUN-93 | Autor e tradução no PDF (v260, ?demo, Maestro): #pdf-o-author / #pdf-o-trans desligados por omissão; sem eles sem autores nem tradução; com Autor «S. Tomás de Aquino»/«Antífona mariana»; com Tradução a do Salve Regina («/» entre versos, «/ /» entre estrofes); translation_language «es» não entra. O ramo Cancioneiro (só Autor/Tradução) não se alcança: esse perfil não tem #col-share | ui | média | V | ✓ (v262) |
| FUN-94 | «Retirar este recorte» (v266, ?demo, Maestro, Amazing Grace): botão vermelho .danger-fill no diálogo de revisão; pede confirmação (Cancelar mantém); confirmar fecha, «Recorte retirado.» e o cântico fica sem a partitura nesta sessão | ui | média | V | ✓ (v266) |
| FUN-95 | Folhas de revisão no topo da gaveta (v267, ?demo, Maestro): «Rever recortes dos livros…» (por publicar, sem created_by) logo a seguir a «Rascunhos de letra», antes de «Livros» e fora de «Folhas»; folha de Maestro com título parecido continua em «Folhas» | ui | baixa | V | ✓ (v267) |
| FUN-96 | Estatísticas de utilização (v269, ?demo): a.perfil-stats só no Gestor, logo a seguir a «Gestão de utilizadores»; #/estatisticas → view-admin «Estatísticas» com dados de exemplo, períodos 7/30/90/365; Maestro em #/estatisticas só vê o aviso; passo no tutorial do Gestor; no ?demo sem rpc/log_usage nem usage_stats | ui | média | V | ✓ (v269) |
| FUN-97 | Registo de utilização (v269, modo real simulado, Coro): abrir um cântico → POST rpc/log_usage (≤ 20 s) com app.open e song.view (key, mode, ver, sess); sem conta nenhum log_usage | ui | média | V | ✓ (v269) |
| FUN-98 | Back office do Gestor (v272–v281, ?demo; #/bo/grupos v280 — Maestro vai para a lista; botão voltar em todos, v279; no #/ leva aos cânticos (perfil Maestro), v285): #/ «Gestão» (voltar → cânticos, ligações para pendentes, folhas, templates, estatísticas, gestão e #bo-perfil), #/bo/pendentes, #/bo/folhas, #/bo/templates, #/bo/fontes (v277), #/estatisticas e #/gestao abrem em view-admin, saem de «A carregar…» em ≤ 8 s e têm conteúdo (pedido depois da v274); Maestro e Coro continuam com a lista no #/ | ui | alta | V | ✓ (v277) |
| FUN-99 | Fontes (v277, ?demo, Gestor): 7 cartões; esconder Songbook (confirma; Cancelar não esconde) → .bo-off e fora da gaveta do Maestro; mostrar repõe; Cancioneiro/Novos sem poder esconder; suspender/retomar sincronização do Coro; «Correr já» desativado com «corrida pedida»; pastas do Drive acrescentar (ligação, nome, organização) e retirar | ui | média | V | ✓ (v277) |
| FUN-100 | Pesquisa nas listas da gestão (v282–v283, ?demo, Gestor): input[data-search] em #/gestao, #/bo/grupos, #/bo/fontes, #/bo/folhas filtra (outros [hidden]); sem resultados .bo-none «A pesquisar…» ao escrever e «Nada encontrado.» após ~800 ms; limpar repõe | ui | média | V | ✓ (v283) |
| FUN-101 | Início da gestão guarda a posição (v284, ?demo, Gestor, 390×600): deslocar, abrir Estatísticas/Fontes/Utilizadores/Folhas e voltar (#admin-back e voltar do browser) → scrollY igual ±4 px | ui | baixa | V | por correr (v284) |
| FUN-102 | Símbolo do perfil na gestão (v285, ?demo): #admin-perfil visível no canto superior direito de view-admin, símbolo e aria-label do perfil ativo (Gestor em #/ e #/bo/fontes; Maestro em #/gestao); toque abre #perfis; escolher Maestro → lista | ui | média | V | ✓ (v285) |
| FUN-103 | Voltar do início da gestão (v285, ?demo, Gestor): #admin-back visível no #/ («Ver cânticos») → lista como Maestro (perfil guardado ativo = maestro, #/ mantém-se); Perfil → Gestor volta à gestão; em #/bo/fontes o voltar («Voltar») leva ao início da gestão, ainda Gestor | ui | alta | V | ✓ (v285) |
| FUN-104 | Arranque fora do ?demo (v285, modo real simulado, conta Gestor): perfil guardado ativo = gestor → abre na lista como Maestro e o Perfil oferece Gestor; ativo = coro → abre como Coro | ui | alta | V | ✓ (v285) |
| FUN-118 | Livro EJNS (v305; nome «EJNS» desde v322, ?demo, fixture com fonte ejns em amazing_grace): Coro vê «EJNS» com contagem entre CANTI 2024 e Coros & Companhia; #/lista/livro-ejns só com cânticos ejns; chip «EJNS» no cântico (sem «Cancioneiro EJNS»); Cancioneiro não vê o livro | ui | média | V | ✓ (v322) |
| FUN-105 | Novo cântico: erro ao gerar de uma página numa janela (#app-dlg «Não foi possível gerar»), o formulário continua aberto (v286) | ui | média | V | ✓ (v286) |
| FUN-106 | Novo cântico: «Gerar de URL» com «Colar» oval dentro da caixa vazia (some ao colar e ao escrever; põe o endereço copiado); endereços compridos inteiros; «×» no fim da caixa em uso apaga o texto e mantém o foco; sem texto, sem «×» (v286, v292) | ui | média | V | ✓ (v292) |
| FUN-107 | Tradução vs versão: com versão cantada em português, a tradução para português deixa de aparecer; sem ela, aparece (v288) | ui | média | V | ✓ (v288) |
| FUN-108 | Texto colado: códigos HTML (&Eacute; &ccedil; &amp; &#233;) passam a letras na caixa (o servidor também converte ao gravar) (v297) | ui | média | V | ✓ (v297) |
| FUN-109 | Cópia da letra no telemóvel: com data de alteração diferente volta a pedir a letra; sem licença para updated_at a lista carrega na mesma (v299) | ui | alta | V | ✓ (v300) |
| FUN-110 | Função a cair ao arrancar (HTTP 546 WORKER_LIMIT): a letra é pedida mais uma vez e aparece (v301) | ui | média | V | ✓ (v301) |
| FUN-114 | Notificações (v305, modo real simulado): o interruptor no Perfil só pede licença depois do toque; ligar grava a subscrição (push_subscribe), desligar apaga-a (push_unsubscribe) | ui | alta | V | ✓ (v305, sessão notificações) |
| FUN-115 | Notificações no iPhone sem a app no ecrã principal: interruptor desativado, aviso e «Como adicionar ao ecrã principal» (v305) | ui | média | V | ✓ (v305, sessão notificações) |
| FUN-116 | Notificações bloqueadas nas definições: interruptor desativado e explicação (janela «i» do perfil Cancioneiro) (v305) | ui | média | V | ✓ (v305, sessão notificações) |
| FUN-117 | Tocar numa notificação com a app aberta: a mensagem do service worker abre a folha; rotas que não são #/… ignoradas (v305) | ui | média | V | ✓ (v305, sessão notificações) |
| BUS-01 | Motor busca.js com o fixture (Node): erro de letras, variante ortográfica, início de palavra, letra com marks, lixo → nada; trechos ≤ 7 palavras; hits só slug/score/field/snip/marks; max; match corrige palavras ouvidas | static | alta | V | ✓ (v241) |
| BUS-02 | busca.js com texto dos PDF (v233): palavra só no PDF → field «pdf» com trecho ≤ 7 palavras; letra ganha ao PDF quando está nos dois; match pelo PDF | static | média | V | ✓ (v241) |
| FUN-03 | Cântico: título, letra; tradução pt em secção recolhida no fim da letra (details.tr-sec «Tradução em português»), abre e fecha (v286, secção v289) | ui | alta | V | ✓ (v286) |
| FUN-03b | Versão noutra língua (translation_language ≠ pt): no seletor de língua «Espanhol» e nota «Versão em espanhol»; tradução pt na secção .tr-sec «Tradução em português» (v192, v286, v289) | ui | média | V | ✓ (v286) |
| FUN-47 | Versões do mesmo cântico (v286): cada uma nas listas e na pesquisa com o seu título; seletor de língua em cada uma (data-go para as outras, a própria escolhida); mudar abre a outra; perfil Cancioneiro só vê as suas | ui | alta | V | ✓ (v286) |
| FUN-48 | Versões e Cancioneiro: perfil Cancioneiro só vê versões do Cancioneiro (frere_jacques e frei_martinho: Francês · Português, cada um com a sua escolhida) (v196, v286; #ver-promo retirado: cada versão tem o seu Promover) | ui | média | V | ✓ (v286) |
| FUN-49 | Ficheiros de cada versão na própria versão (v286): frere_jacques sem a.pdf; are_you_sleeping com Partitura que abre | ui | média | V | ✓ (v286) |
| FUN-50 | Descarregar partitura (#pdf-download) em todas as partituras: PDF como está (título.pdf); página de livro junta num PDF (pdf-lib); mudar de partitura muda o ficheiro; erro de rede → #app-dlg; telemóvel → navigator.share com o ficheiro (v199) | ui | média | V | ✓ |
| FUN-51 | Microfone só com can_listen (v201): sem permissão #btn-mic e .listen-only escondidos e tutorial sem o passo do microfone; com permissão aparecem; valor guardado em cancioneiro.listen.*; ?demo sempre ativo (modo real simulado, rpc/can_listen) | ui | média | V | ✓ |
| FUN-52 | Editar nesta folha (v204): ✎ → #cl-ed (caixa por estrofe, Guardar desativado sem estrofes, Cancelar com confirmação, «Editar texto», Repor com confirmação .danger-fill desde v207); fica na cópia e grava com «Guardar» da folha; igual ao original = sem versão | ui | alta | V | ✓ |
| FUN-53 | Cântico aberto da folha (v204–v206): todas as ligações /folha/<id>; .col-edited só no editado; nota «Na folha «título»» (+ « · letra desta folha»), sem ligações; sem #btn-edit, #btn-add-rec, #btn-add-score, aprovar/recusar, #ver-promo; #/cantico/<slug> volta ao original; Cancioneiro sem acordes | ui | média | V | ✓ |
| FUN-54 | PDF da folha (v204): um só «Gerar PDF» → #pdf-o-chords / #pdf-o-scores (switch, aria-checked desde v205) (ligadas na folha Coro, desligadas na Cancioneiro); nome -coro / -acordes / -partituras / sem sufixo (v216: 4 linhas, as 2 de email desligadas e sem fechar a janela) | ui | média | V | ✓ |
| FUN-55 | PDF da folha usa a versão da folha (v204): estrofe retirada não aparece no PDF, as outras aparecem (texto extraído com vendor/pdfjs) | ui | média | V | ✓ |
| FUN-56 | Acordes e partituras por cântico na folha (v206): #cl-chords/#cl-scores só em folha Coro e se o cântico os tem; Cancelar com mudança pede confirmação; marca «· sem acordes / · sem partituras»; grava no_chords/no_scores com «Guardar» da folha; aberto da folha sem .ch/#btn-chords e sem .scores a; Repor volta a false (v219: confirma a mudança de público de demo2) | ui | média | V | ✓ |
| FUN-57 | PDF da folha respeita no_chords/no_scores (v206): folha Coro amazing_grace + santa_lucia; no_chords num → menos acordes no texto mas o outro mantém; no_scores num → menos páginas (texto com vendor/pdfjs) | ui | média | V | ✓ |
| FUN-58 | Editar folha (v208): .col-edit-bar 1.ª linha; depois de #sa-list, «Acrescentar «X»» com «Cântico completo» / «Versão desta folha» (abre #cl-ed); Cancelar no #cl-ed deixa o cântico completo | ui | média | V | ✓ |
| FUN-59 | Grupos na 1.ª abertura (v209, ?grupos): «Os seus grupos», g1..g5, Guardar sem Cancelar; grava e não volta a perguntar | ui | média | V | ✓ |
| FUN-60 | Grupos no Perfil (v209): #perfis-groups (h3, interruptores, muda logo), .grp-none sem grupo e sem folhas; Cancioneiro solo em #info-groups | ui | média | V | ✓ |
| FUN-61 | Visibilidade por grupos no ?demo (v209/v210): folha de g1 invisível a Coro e Maestro em g2 ou sem grupo, visível em g1; Gestor vê sempre; folha sem grupos para quem tem grupo | ui | alta | V | ✓ |
| FUN-62 | Publicar com grupos (v209/v212): «Todos» + grupos visíveis e ligados; desligar «Todos» desliga todos e desativa OK; todos ligados liga «Todos»; um grupo → publica só para ele; .col-meta «Coro · até …» + «Grupos: Liceus»; #ce-groups; sem .pend-top; sem «Partilhar» por publicar (v215) | ui | média | V | ✓ |
| FUN-63 | Gestão e grupos (v209, Gestor): .adm-groups; li[data-group] com .grp-ren/.grp-del; #grp-add obrigatório e único (maiúsculas); Retirar pede destinos sem o próprio | ui | média | V | ✓ |
| FUN-64 | Maestro só com os seus grupos (v210, g2+g3): Publicar e #ce-groups só Liceus/CLU, sem «Todos» (v212), OK desativado sem grupo; folha nova com g2+g3 | ui | alta | V | ✓ |
| FUN-65 | Folha para todos / vários grupos (v212): .col-meta «Grupos: Todos» / «Grupos: Liceus, CLU» (ordem dos grupos); #col-aud e #ce-aud Cancioneiro antes de Coro; #ce-groups «Todos» | ui | baixa | V | ✓ |
| FUN-66 | Estado da folha em Editar folha (v213/v217): #ce-state «Publicada · Despublicar» / «Por publicar»; #ce-unpub com confirmação despublica logo e fecha a edição (v218); com alterações «Guardar e despublicar» / «Descartar e despublicar», Cancelar não muda nada; Guardar mantém published («Folha guardada — continua publicada»), exceto mudar o público (v219, FUN-68) | ui | média | V | ✓ |
| FUN-67 | PDF da folha a preto (v256, modelo da Missa; até à v255 era a cor do público, v214; v257 também as partituras): todas as páginas só com preto/cinzento, sem #1f6aa8 nem #0e7f58, em Maestro e Gestor, folha Coro e Cancioneiro (pdfjs getOperatorList) | ui | baixa | V | ✓ (v256) |
| FUN-68 | Mudar o público de uma folha publicada (v220): grava logo, fecha a edição, #col-pub e meta «Cancioneiro · …»; sem alterações «Mudar»; com alterações «Guardar e mudar» / «Descartar e mudar»; Cancelar não muda nada; folha por publicar sem pergunta | ui | média | V | ✓ |
| FUN-69 | Ordem das estrofes em «Editar nesta folha» (v222): ↑/↓ (.cl-mv; extremos desativados; não mexem no checkbox); outra ordem = versão (.col-edited), gravada pela ordem; reabre pela ordem da versão; Repor repõe a ordem | ui | média | V | ✓ |
| FUN-70 | Coros & Companhia (v226, ?demo): «Ouvir» com ligação https externa (target=_blank, noopener) e chip da fonte em ave_verum_corpus; livro-cc na gaveta do Coro, não na do Cancioneiro | ui | média | V | ✓ |
| FUN-71 | Tutorial completo em cada perfil (v228; v230: a 390×844, 375×667 e 360×640, caixa sempre dentro do ecrã): lista de cânticos lenta (2,5 s) e grupos; percorre todos os passos até «Terminar»; cada passo com elemento destacado (.tour-hole visível, sem .center); passos do cântico presentes; Coro+ temas e gravações; Maestro+ «Editar cântico» e «Nova folha» | ui | média | V | ✓ (v230) |
| FUN-72 | Ordem dos templates (v228): Missa, Missa completa, depois alfabética (pt) em #col-tpl-sel e na lista «Criar ou mudar templates…» (?demo, cancioneiro.demo.tpls desordenados) | ui | baixa | V | ✓ |
| FUN-04 | A−/A+ (limites 12–40 px) e escolha guardada depois de recarregar | ui | alta | V | ✓ |
| FUN-05 | Modo escuro: alterna e volta a seguir o sistema | ui | alta | V | ✓ |
| FUN-06 | Acordes: Coro mostra/esconde; Cancioneiro nunca recebe acordes | ui | alta | V | ✓ |
| FUN-07 | Preferidos: ☆ marca/desmarca, lista Preferidos atualiza | ui | alta | V | ✓ |
| FUN-07b | Estrela no Maestro/Gestor: sem .book, .on só nos Preferidos, aria-label «Coleções e folhas», abre #col-pick (v187) | ui | média | V | ✓ |
| FUN-08 | Gaveta ☰: livros e folhas; fecha ao tocar fora | ui | alta | V | ✓ |
| FUN-09 | Folhas por perfil e público; expiradas só para Maestro | ui | alta | V | ✓ |
| FUN-10 | Folha publicada (Maestro): só leitura; .col-edit-bar na 1.ª linha (v208) com «Editar folha» e «Partilhar» (button.edit-btn.col-share à direita, fora do título, v215) | ui | alta | V | ✓ |
| FUN-11 | Nova folha: público segmentado (#col-aud), «Criar» sem «Apagar», abre logo a edição (#col-ed); aparece na gaveta (v164/v165) | ui | alta | V | ✓ |
| FUN-12 | Template só no diálogo «Nova folha» (#col-tpl-sel, «Criar ou mudar templates…»); a janela de edição não tem template (v164) | ui | média | V | ✓ |
| FUN-13 | Novo cântico (Coro) fica «por aprovar» em Novos Cânticos («por aprovar» em .n, v177; sem número, v179) | ui | alta | V | ✓ |
| FUN-13b | Novo cântico de um Maestro também fica por aprovar (v165) | ui | média | V | ✓ |
| FUN-13c | Apagar cântico novo aprovado só em «Editar cântico» (#sn-del, confirmação, volta a Novos Cânticos); #sn-del escondido nos outros (v166) | ui | média | V | ✓ |
| FUN-14 | Editar letra (Maestro) e ver a edição | ui | alta | V | ✓ |
| FUN-15 | Gravações: mini-leitor abre e para | ui | alta | V | ✓ |
| FUN-16 | Partitura: pdf.js desenha, zoom +/−, Voltar | ui | alta | V | ✓ |
| FUN-17 | Partilhar cântico gera `#/p/<código>` | ui | alta | V | ✓ |
| FUN-17b | Partilhar letra: copia sempre; telemóvel «Partilhar letra» + navigator.share({title,text}); computador «Copiar letra» + aviso «Letra copiada» (v188) | ui | média | V | ✓ |
| FUN-18 | Endereço partilhado sem conta: letra sem acordes | ui | alta | V | ✓ |
| FUN-19 | Endereço partilhado inválido/expirado: mensagem clara | ui | alta | V | ✓ |
| FUN-20 | Folha partilhada sem conta: secções e abrir cânticos | ui | alta | V | ✓ |
| FUN-21 | Gestão de utilizadores: Gestor vê utilizadores e pedidos; Coro não | ui | alta | V | ✓ |
| FUN-22 | Perfil: só perfis até ao da pessoa; perfil inferior esconde funções | ui | alta | V | ✓ |
| FUN-23 | Terminar sessão limpa a lista e volta à entrada | ui | alta | V | ✓ |
| FUN-24 | Ecrã de entrada: botão Google e ligação Privacidade | ui | alta | V | ✓ |
| FUN-24b | Regresso do Google (?code=): a capa fica ~2 s como numa abertura normal (v173) | ui | baixa | V | ✓ |
| FUN-25 | Tutorial na 1.ª vez; «Saltar» não volta a mostrar | ui | média | V | ✓ |
| FUN-26 | Proposta de instalar (Perfil / Informação) | ui | baixa | V | ✓ |
| FUN-27 | Pesquisa por voz: janela «A ouvir», línguas, Cancelar (sem transcrever) | ui | média | V | ✓ |
| FUN-28 | Exportar PDF de uma folha (pdf-lib) (v204: passa pelas opções do PDF) | ui | média | S | ✓ |
| FUN-29 | Rotas desconhecidas, cânticos inexistentes e endereços mal codificados não partem a app | ui | média | S | ✓ |
| FUN-30 | Ligação direta a um cântico sobrevive a recarregar | ui | alta | S | ✓ |
| FUN-31 | Categorias e livros (latim, Songbook, Novos) | ui | média | S | ✓ |
| FUN-31b | Novos cânticos: no topo «Adicionar cânticos» só com os por aprovar; em Livros, a seguir ao Coro, «Novos Cânticos» só com os aprovados (v296) | ui | média | V | ✓ (v296) |
| FUN-32 | Aprovar cântico novo (v295): confirmação sem escolha de destino («fica nos Novos Cânticos»); Cancelar não aprova; aprovar não põe no Cancioneiro nem no livro do Coro; «Recusar» .danger-btn (v177) | ui | média | V | ✓ (v295) |
| FUN-33 | Página inicial: títulos de secção só acima de categorias com cânticos; Cancioneiro sem título acima de «Todos os cânticos»; «Momentos da Missa»; nomes curtos nunca vazios (v151–v155) | ui | média | V | ✓ |
| FUN-45 | Secção Cancioneiro (Coro+): categorias só com cânticos do Cancioneiro (v189) | ui | média | V | ✓ |
| FUN-46 | «Todos os cânticos» (Coro+) no fim da página inicial com tema-*; ausente no perfil Cancioneiro, no menu ☰ e no seletor de categoria (v190; 7 categorias com Gestos, v191) | ui | média | V | ✓ |
| FUN-34 | Páginas de categoria: antetítulo `.list-kicker` = secção (Coro+), ausente no perfil Cancioneiro (v151/v153) | ui | média | V | ✓ |
| FUN-35 | Menu ☰: Preferidos e Novos Cânticos no topo sem título; «Livros» e «Folhas»; vazias escondidas; Livros do Cancioneiro só com o Cancioneiro (v165); perfil Cancioneiro sem título «Livros» (v184) | ui | média | V | ✓ |
| FUN-36 | Tutorial do Maestro chega ao passo «+ Nova folha» com o botão visível (v154) | ui | média | V | ✓ |
| SHR-01 | Folha partilhada: lista traz a letra de todos os cânticos, sem acordes, guardada em `cancioneiro.partilhados` (v150) | ui | alta | V | ✓ |
| SHR-02 | Folha partilhada: abrir cântico sem pedidos à rede e sem rede (v150) | ui | alta | V | ✓ |
| SHR-03 | Folha partilhada sem rede depois de recarregar (SW + armazenamento) (v150) | ui | média | V | ✓ |
| SHR-04 | Partilhas expiradas apagadas do armazenamento (v150) | ui | baixa | V | ✓ |
| SHR-05 | Cântico partilhado sozinho guardado e aberto sem rede (v150) | ui | média | V | ✓ |
| SHR-06 | Preferidos: letras descarregadas ao abrir (modo real simulado) (v150) | ui | média | V | ✓ |
| MAN-15 | Produção: abrir uma folha partilhada conta 1 abertura (views +1) e abrir cânticos não conta — só com uma folha de teste criada para isso | manual | média | por mudança | ☐ |
| FUN-37 | Folha por publicar invisível a Coro e Cancioneiro (gaveta e endereço); Maestro vê com o ícone de rascunho (svg.book-ic role=img, aria-label «Não publicada»), sem texto (v162) | ui | alta | V | ✓ |
| FUN-38 | Editar folha numa cópia: nada grava até «Guardar» (#ce-save → por publicar); «Cancelar» com alterações confirma e deita fora; #col-pub só em folhas por publicar; folha vazia não se publica (v165); «Publicar» pede confirmação, Cancelar não publica (v181) (v217: Guardar não muda published; despublicar com #ce-unpub) | ui | alta | V | ✓ |
| FUN-39 | Edição: .ce-acts (up/down/del/ok); Descer muda a ordem; Apagar pede confirmação; secção escolhida tem .ce-name (v165) | ui | alta | V | ✓ |
| FUN-40 | Edição: «+ Adicionar cântico» por secção (Comunhão pré-preenchida, Saída vazia); «+ Adicionar secção» no fim (v164) (v227: sugestões Coro + Coros & Companhia sem duplicados e nova mensagem) | ui | média | V | ✓ |
| FUN-42 | Edição: várias mudanças só gravam com «Guardar» (antes, nada muda); recarregar mostra todas, incluindo a ordem (v165) | ui | alta | V | ✓ |
| MAN-10 | Entrada real com Google (telemóvel e computador/janela), pedido de acesso, email ao Gestor, autorizar pelo link | manual | crítica | M | ☐ |
| MAN-11 | Pesquisa por voz real (iPhone e Android): microfone, transcrição Groq, identifica o cântico | manual | alta | M | ☐ |
| MAN-12 | Gravar/enviar gravação e partitura real (Maestro), apagar ficheiro enviado | manual | alta | M | ☐ |
| MAN-13 | «Gerar de URL» e «Gerar de PDF» no Novo cântico | manual | média | M | ☐ |
| MAN-14 | Partilha nativa (menu Partilhar do sistema) no iPhone/Android | manual | média | M | ☐ |

## 2. Ligações e navegação

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| LNK-01 | Todos os href/src locais de index, admin, drive, privacidade existem | static | média | V | ✓ |
| LNK-02 | manifest.json: ícones, capturas e ícones dos atalhos existem; start_url/scope relativos (v302) | static | média | V | ✓ (v302) |
| LNK-03 | Ficheiros referidos pelo app.js (vendor, worker, sw e módulos import('./x.js'): gestao.js, install.js — 18/12) existem | static | média | V | ✓ |
| LNK-10 | Página publicada responde 200 | live | alta | V | ✓ |
| LNK-11 | Versão publicada = repositório (index ?v=, app.js, sw.js) | live | alta | V | ✓ |
| LNK-12 | Todos os recursos da página publicada respondem 200 | live | alta | V | ✓ |
| LNK-13 | privacidade, admin, drive, manifest, ícones, vendor (incl. qrcode), busca.js, gestao.js, install.js publicados (18/12) | live | alta | V | ✓ |
| LNK-14 | Endereço inexistente → 404 | live | baixa | V | ✓ |
| LNK-15 | Ligações externas (privacidade…) respondem | live | baixa | V | ✓ |
| LNK-16 | drive.html mostra o texto do endereço como texto e recusa iframe | live | alta | V | ✓ |
| LNK-20 | Todas as ligações `#/…` do índice, gaveta e cântico abrem um ecrã | ui | média | V | ✓ |

## 3. Estabilidade

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| EST-01 | APP_VERSION (app.js) = `?v=N` (index.html) = CACHE (sw.js) | static | alta | V | ✓ |
| EST-02 | Formato de APP_VERSION | static | alta | V | ✓ |
| EST-03 | Ficheiros do SHELL do sw.js existem | static | alta | V | ✓ |
| EST-04 | Versão do supabase-js igual no `<script>` e na CSP | static | alta | V | ✓ |
| EST-05 | busca.js (v232): no index.html com ?v= da versão e antes do app.js; no SHELL do sw.js; publicação da conteudo com busca.js documentada | static | alta | V | ✓ (v241) |
| EST-06 | Versão do catálogo cobre tudo o que muda a lista guardada: cânticos/fontes/etiquetas/ficheiros, perfil da pessoa e folhas ativas do Cancioneiro (incl. expiração) | static | alta | V | ✓ (v241) |
| EST-07 | Módulos carregados a pedido (import('./x.js') em app.js: gestao.js, install.js) existem e estão no SHELL do sw.js (18/12, v304) | static | média | V | ✓ (v305) |
| EST-10 | Sessão longa (60/150 navegações): sem erros, memória e nós DOM estáveis | ui | alta | V/S | ✓ |
| EST-11 | Service worker ativo, abre sem rede | ui | alta | V | ✓ |
| EST-12 | Ao mudar de versão o SW apaga caches antigas (mantém cancioneiro-media) | ui | alta | V | ✓ |
| EST-13 | localStorage corrompido não impede abrir | ui | média | V | ✓ |
| (todos os ui) | Erros JS e rejeições não tratadas durante qualquer teste fazem-no falhar | ui | alta | V | ✓ |

## 4. Resiliência (modo real, Supabase simulado)

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| RES-01 | Supabase em baixo, com sessão guardada: capa sai, há mensagem | ui | alta | V | ✓ |
| RES-02 | Supabase lento (7 s/pedido): abre em ≤ 12 s | ui | média | V | ✓ |
| RES-03 | conteudo 500 ao abrir cântico: mensagem, sem erro JS | ui | alta | V | ✓ |
| RES-04 | 429 (limite): a mensagem chega à pessoa | ui | alta | V | ✓ |
| RES-05 | Sessão expirada e renovação recusada: sem ciclo de pedidos | ui | alta | V | ✓ |
| RES-06 | Partitura indisponível: mensagem | ui | alta | V | ✓ |
| RES-07 | Sem rede a meio de marcar preferido: repõe e avisa | ui | média | V | ✓ |
| RES-08 | Dados incompletos (sem autor/letra/ficheiros/número) | ui | média | V | ✓ |
| RES-09 | Lista do Supabase indisponível: mensagem em vez de ecrã vazio | ui | alta | S | ✓ |
| RES-10 | Voltar à app depois de > 5 min recarrega cânticos, preferidos e folhas (e atualiza o SW); antes dos 5 min não (v194) | ui | média | V | ✓ |
| RES-11 | Lista recusada pelo servidor (42501) com cópia guardada: aviso «Não foi possível atualizar a lista…» (v195) | ui | alta | V | ✓ |
| RES-12 | Guardar a folha falha (v218, modo real simulado, rpc save_collection → 500): em «Guardar», «Guardar e despublicar» e ao mudar o público (v220) #col-ed fica aberto com erro em #ce-msg e sem update de collections | ui | média | S | ✓ |
| MAN-20 | Modo avião a meio de ouvir uma gravação / abrir partitura no telemóvel | manual | média | M | ☐ |

## 5. Escalabilidade e desempenho (medição; sem carga)

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| DES-01 | Tamanho de app.js / styles.css / theme.css / index.html dentro do orçamento (app.js 400 KB desde 2026-12-28 (antes 350 KB), styles.css 100 KB desde 2026-12-28 (antes 90 KB) — decisões do Tiago; KB = 1000 bytes) | live | média | V | ✓ |
| DES-02 | Tempos de resposta (site, auth, função) — mediana de 3 | live | média | V | ✓ |
| DES-03 | Arranque a frio da função conteudo < 5 s | live | média | S | ✓ |
| ESC-01 | Chaves estrangeiras com índice (supabase/indices.sql, v156) | db | baixa | V | ✓ |
| ESC-02 | Plano da lista de cânticos (como pedida pela app) < 300 ms (82 ms em v156) | db | média | V | ✓ |
| ESC-03 | Limites do plano Supabase (BD, armazenamento, access_log) | db | média | V | ✓ |
| ESC-04 | Limites por pessoa usam o índice de access_log | db | média | S | ✓ |
| ESC-10 | Índice com 2000 cânticos abre em tempo razoável | ui | média | V | ✓ |
| ESC-11 | Pesquisa em 2000 cânticos < 400 ms por tecla | ui | média | V | ✓ |
| ESC-12 | FCP, LCP, CLS (local) | ui | baixa | V | ✓ |
| ESC-13 | Tamanho da lista de cânticos (v324, colunas de fetchSongs, pior caso Gestor) face ao localStorage do iPhone (~2,5 M caracteres), caso o IndexedDB falhe; aviso acima de 80 % | db | baixa | V | ⚠ (v324: 3,6 M caracteres) |

## 6. Usabilidade e acessibilidade

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| USA-01 | `node tools/theme/build.mjs --check` passa (theme.css = design/tokens.json) | static | média | V | ✓ |
| USA-02 | styles.css sem cores fixas (só variáveis do tema) | static | baixa | V | ✓ |
| USA-03 | Botões só com ícone têm aria-label | static | média | V | ✓ |
| USA-04 | Zoom com os dedos não bloqueado (v225, decisão do Tiago): viewport sem maximum-scale/user-scalable=no; html/body sem touch-action que impeça o zoom; gesture* só bloqueados com o visor aberto; touchmove só em #pdfpages | static | média | V | ✓ |
| USA-05 | Tokens: on-brand sobre brand/brand-deep; accent e chord sobre paper (claro e escuro); danger sobre surface; ≥ 4.5:1 na base e nos 4 perfis (v203) | static | média | V | ✓ |
| USA-17 | Livro no cântico: .col-pick[data-k] com aria-pressed/.on; original aria-disabled; retirar do Cancioneiro com confirmação; teclado (v165; sem a opção Coro desde a v174); svg.pick-ic antes do nome em cada opção (v186) | ui | média | V | ✓ |
| USA-18 | Texto e ícones sobre a cor da marca (texto ≥ 4.5:1 opaco, ícones ≥ 3:1): índice e gaveta nos 4 perfis, folha, edição (v203) | ui | média | V | ✓ |
| USA-19 | Campos obrigatórios: «*» (.req) e botão desativado até preencher (Novo cântico, Nova folha, Editar folha, Template, Gestão, caixa de texto com Enter) (v171) | ui | média | V | ✓ |
| USA-20 | Botões lado a lado numa linha de ações com a mesma largura ±1 px (.edit-actions, .info-actions, .pend-bar, .edit-bar, .file-btns) (v175) | ui | baixa | V | ✓ |
| USA-21 | Confirmações destrutivas (Apagar/Remover/Retirar/Recusar/Repor/Sair sem guardar) com #app-dlg-ok.danger-fill; caixas de texto sem (v176; Repor desde v207) | ui | baixa | V | ✓ |
| USA-22 | Editar folha: rodapé em linha a 390/320 px (Apagar \| Cancelar \| Guardar) e .stack a ~260 px (Guardar, Cancelar, Apagar de cima para baixo) (v182/v185) | ui | baixa | V | ✓ |
| USA-23 | Ação principal à direita em linha / em cima em coluna: OK, Fechar, Procurar, Publicar (também a 220 px), Aprovar (v185) | ui | baixa | V | ✓ |
| USA-24 | Cores por perfil (v203): <html>/<body> só com .perfil-X ativo; mudar de perfil troca a classe e --brand; capa (.splash::before, v221) sempre com o gradiente --app-brand #10835c; dialog h2 em --accent ≥ 4.5:1 (4 perfis × claro/escuro) | ui | média | V | ✓ |
| USA-26 | Zoom com os dedos (v225, UI): html auto / body manipulation; gesturestart livre na lista e no cântico, bloqueado com o visor aberto; campos ≥ 16 px | ui | média | V | ✓ |
| USA-10 | Alvos de toque ≥ 44×44 px (conta a área alargada por `::after`; exceções decididas em `tests/baseline.json` → tapExceptions) | ui | média | V | ✓ |
| USA-11 | 320 px e paisagem: sem deslocamento horizontal; diálogos cabem | ui | média | V | ✓ |
| USA-12 | Contraste de texto (WCAG AA) no índice e no cântico nos 4 perfis, claro e escuro; folha e edição (v203: cores por perfil) | ui | média | V | ✓ |
| USA-13 | Teclado: Tab com foco visível; Escape fecha diálogos | ui | média | V | ✓ |
| USA-14 | Nomes acessíveis em botões/ligações; `lang="pt"` | ui | média | V | ✓ |
| USA-15 | Diálogos com título e botão de fechar | ui | baixa | V | ✓ |
| USA-16 | Cores efetivas = tokens do padrão de design | ui | baixa | S | ✓ |
| MAN-30 | VoiceOver (iPhone) e TalkBack: índice, cântico, gaveta, diálogos | manual | média | M | ☐ |
| MAN-31 | iPhone: área segura (notch), barra de estado, teclado sobre os campos, pull-to-refresh | manual | média | M | ☐ |

## 7. Segurança

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| SEG-01 | CSP em index/admin/drive: object-src none, base-uri, sem unsafe em script-src | static | alta | V | ✓ |
| SEG-02 | Hashes CSP dos scripts inline batem certo | static | alta | V | ✓ |
| SEG-03 | supabase-js com SRI, crossorigin e versão fixa | static | alta | V | ✓ |
| SEG-04 | Nenhum segredo no repositório (só a chave anon) | static | crítica | V | ✓ |
| SEG-05 | config.js só tem role=anon | static | crítica | V | ✓ |
| SEG-06 | Nenhuma letra versionada | static | alta | V | ✓ |
| SEG-07 | vendor (pdf.js, pdf-lib, qrcode-generator 1.4.4 desde a v303) iguais à referência (`tests/baseline.json`) | static | alta | V | ✓ |
| SEG-08 | CORS do conteudo; OIDC em backup/gravacoes (repo, ramo, workflow — backup: copia-diaria.yml desde 2 dez —, RS256) | static | alta | V | ✓ (v268) |
| SEG-09 | Workflows: permissões mínimas, ações com versão | static | alta | V | ✓ |
| SEG-10 | novos.sql tem o filtro `approved` (compara com DB-RLS-05) | static | baixa | V | ✓ |
| SEG-11 | conteudo `shared` com songs:true: só os campos previstos, letra com noChords (v150) | static | alta | V | ✓ |
| SEG-12 | conteudo: folha por publicar → partilha «expirado», share 409, fora do colSet (v159) | static | alta | V | ✓ |
| SEG-13 | conteudo addsong: todos os cânticos novos começam por aprovar (v165) | static | média | V | ✓ |
| SEG-14 | transcribe só para contas com can_listen: chama rpc/can_listen com o token da pessoa, 403 se não for true, sem is_allowed; reconhecimento.sql revoga EXECUTE a anon (v201) | static | média | V | ✓ |
| SEG-15 | conteudo «Editar nesta folha» (v204): collyrics só Maestro+, valida coleção/letra, exige o cântico na folha, com limite; song+collection só a quem vê a folha e sem acordes no Cancioneiro; shared usa a versão da folha | static | alta | V | ✓ |
| SEG-16 | conteudo e grupos (v209/v210): colSet e song+collection com groupOk; bypass só Gestor (lvl ≥ 4); collyrics recusa Maestro fora dos grupos; email em minúsculas (who()), falha → vazio | static | alta | V | ✓ |
| SEG-17 | sync-cc (v226): começa por claimJob (consome o pedido em job_requests) e responde 403 sem pedido | static | alta | V | ✓ |
| SEG-18 | cc-transcribe (v227): 400 sem slug/drive_id válidos; claimJob (consome o pedido) antes de qualquer leitura ou chamada → 403; só gravações kind other do cântico | static | alta | V | ✓ |
| SEG-20 | SRI do supabase-js = ficheiro publicado (CDN ou registo npm) | live | crítica | V | ✓ |
| SEG-21 | Sem sessão: nenhuma tabela legível por REST (+ cc_sync_log desde v226) (+ cc_transcripts desde v227) | live | crítica | V | ✓ |
| SEG-22 | Sem sessão: RPC protegidas (inclui can_listen desde v201) (+ RPC de grupos desde v209) | live | crítica | V | ✓ |
| SEG-23 | Bucket `coro` privado (público e lista recusados) | live | crítica | V | ✓ |
| SEG-24 | Endereço assinado forjado recusado | live | alta | V | ✓ |
| SEG-25 | Auth só Google | live | alta | V | ✓ |
| SEG-26 | conteudo sem sessão → 403 em todas as operações (inclui collyrics desde v204) | live | crítica | V | ✓ |
| SEG-27 | shared: token mal formado 400/WAF, desconhecido 410 | live | alta | V | ✓ |
| SEG-28 | conteudo não reflete origens estranhas (CORS) | live | alta | V | ✓ |
| SEG-29 | transcribe: CORS só para a origem do GitHub Pages (v156) | live | baixa | V | ✓ |
| SEG-30 | transcribe sem sessão → 403 (não chega ao Groq) | live | alta | V | ✓ |
| SEG-31 | backup/gravacoes: sem token / token OIDC forjado / chave anon → 401 | live | crítica | V | ✓ |
| SEG-32 | notify: tipos/ids inválidos → 400 (sem emails) | live | alta | V | ✓ |
| SEG-33 | Erros das funções sem detalhes internos | live | baixa | V | ✓ |
| SEG-34 | GitHub Pages: http→https, HSTS, content-type | live | baixa | V | ✓ |
| SEG-35 | sync-cc sem pedido → 403 (v226); só se chama sem pedido sync-cc pendente (nunca consome um verdadeiro) | live | alta | S | ✓ |
| SEG-36 | cc-transcribe (v227): mal formado → 400; bem formado sem pedido → 403, só sem pedido cc-transcribe pendente (nunca consome um verdadeiro nem chama a transcrição) | live | alta | S | ✓ |
| SEG-37 | drive-sync v10 (atalhos do Drive, commit bfb4fba): shortcutDetails nos fields, followShortcuts definido e chamado, download por it.src \|\| it.id, só GET ao Drive | static | alta | V | ✓ |
| SEG-38 | conteudo search (v232, versão 33): números/curtas → hits [] antes do limite e do índice; limite 200/h e 1000/dia; cache partilhada 60 s sem perfil e visible() por pessoa (também match); MAX_HITS 40 | static | alta | V | ✓ (v241) |
| SEG-39 | Texto dos PDF (v233, código): song_texts com RLS, sem políticas, revoke anon/authenticated; pdf-texto exige OIDC (RS256, aud, repositório, main, texto-pdf.yml) → 401 antes de tudo; save só kind score e ≤ 30000; conteudo sem trechos pdf para o perfil Cancioneiro em search **e em match** | static | alta | V | ✓ (v241) |
| SEG-46 | song_texts (v233, SQL): RLS sem políticas; anon/authenticated sem privilégios; leitura recusada a anon e aos 4 perfis (rollback) | db | crítica | V | ✓ (v241) |
| SEG-47 | pdf-texto (v233, produção): sem token, token forjado ou chave anon → 401 em op=list e op=save | live | crítica | V | ✓ (v241) |
| SEG-48 | Revisão de recortes (v237, código): crop_reviews RLS/revoke; crops/croppages/cropset lvl < 3 → 403; limites file/save; cropset só pendente (404) e decisão condicionada a pendente antes de mudar o recorte (409, conteudo v39), mesmo livro, &s= do cântico, 1–4 partes, páginas ±1 do atual/anterior/proposto, frações e tamanhos mínimos → 400; pdf-texto locate depois do OIDC | static | alta | V | ✓ (v241) |
| SEG-49 | crop_reviews (v237, SQL): RLS sem políticas; sem privilégios; leitura e escrita recusadas a anon e aos 4 perfis (rollback) | db | crítica | V | ✓ (v241) |
| SEG-50 | catalog_version (v238, SQL): RLS; anon nada; authenticated só SELECT e só com acesso; 4 perfis leem 1 linha e não escrevem; catalog_bump() fechado; gatilhos por instrução nas 4 tabelas | db | alta | V | ✓ (v241) |
| SEG-51 | conteudo songs/files (v238, código): ≤ 60 sem repetidos; songs visible() e sem acordes no Cancioneiro; files lvl ≥ 2 e só caminhos de song_files; limitMany fora das folhas (free só lvl < 3); refused | static | alta | V | ✓ (v241) |
| SEG-52 | Rascunhos de letra (v248, SQL): lyrics_draft/draft_note/draft_at sem privilégios de coluna para anon/authenticated; leitura recusada aos 4 perfis (rollback) | db | crítica | V | ✓ (v252) |
| SEG-53 | Rascunhos de letra (v248, código): draft só lvl ≥ 3 em song/songs; drafts/draft 403 abaixo; publish valida a letra; limite antes de escrever; 409 sem rascunho; fora do índice de pesquisa | static | alta | V | ✓ (v252) |
| SEG-54 | sync-librone (v250, código): claimJob → 403 primeiro (10 min); site lido com JSON.parse (sem eval/import remoto); só GET ao site; não apaga cânticos/fontes/etiquetas; letra só onde lyrics_edit nulo e com a marca; librone_sync_log RLS/revoke | static | alta | V | ✓ (v252) |
| SEG-55 | sync-librone (v250, produção): sem pedido do agendamento → 403, só sem pedido pendente (nunca consome um verdadeiro) | live | alta | S | ✓ (v252) |
| SEG-61 | sync-verbumdei (v323, código): claimJob → 403 primeiro (10 min); lista do site como JSON (sem eval/import remoto, também cifra.js); só GET ao site; não apaga cânticos/fontes/etiquetas; letra só com lyrics_edit nulo e marca do Verbum Dei; títulos escapados no email; verbumdei_sync_log com RLS/revoke | static | alta | S | ✓ (v323) |
| SEG-62 | sync-verbumdei (v323, produção): sem pedido do agendamento → 403, só sem pedido pendente (nunca consome um verdadeiro) | live | alta | S | ✓ (v323) |
| SEG-56 | conteudo v46–v47 (v266–v268, código): scoretexts lvl < 2 → 403, limit(search) antes de ler (v268), só leitura de song_texts, ≤ 20 chaves sem aspas/barras, ~8 palavras; cropset remove só depois de reclamar a revisão, apaga só r.song_file_id, responde removed:true/path:null. SEG-26 inclui scoretexts/crops/cropset sem sessão → 403 | static | alta | V | ✓ (v266) |
| SEG-57 | onedrive-auth (2 dez, código): chave de uso único em drive_state (k igual, ≤ 24 h), state no regresso, âmbito só AppFolder (+openid/profile/offline_access), contas pessoais, redirect_uri = a própria função, respostas só para …/drive.html, segredos do ambiente, sem tokens no registo | static | alta | V | ✓ (v268) |
| SEG-58 | Estatísticas (v269): usage_events RLS sem políticas e sem privilégios anon/authenticated (Coro não lê); log_usage/usage_stats SECURITY DEFINER com search_path, sem EXECUTE para anon; usage_stats recusa Coro e Maestro, Gestor recebe days limitado a 400; limpeza pg_cron 400 dias. SEG-22 inclui log_usage/usage_stats sem sessão | db | alta | V | ✓ (v269) |
| SEG-59 | Fontes (v277, rollback): sources RLS, anon nada, authenticated só SELECT de id/label/kind/visible/sort; source_stats/set/run/roots SECURITY DEFINER + search_path, sem anon; Maestro recusado nas 4; Gestor: Cancioneiro não se esconde, source_set em rollback, source_roots recusa nome/id inválidos, repetidas e lista vazia. Nunca chama source_run como Gestor (correria a sincronização). SEG-22 inclui source_* sem sessão | db | alta | V | ✓ (v277) |
| SEG-60 | Notificações push (v305, rollback): push_subs/push_outbox com RLS; anon nada; authenticated lê em push_subs só id/endpoint/platform/created_at/last_ok_at (nunca p256dh/auth/email) e só as suas; sem escrita direta; push_outbox fechada; push_folha_subs/push_on_publish só service_role; push_subscribe só authenticated, recusa endpoint fora dos serviços push e aceita FCM | db | alta | V | ✓ (v305) |
| DB-RLS-01 | RLS ligada em todas as tabelas | db | crítica | V | ✓ |
| DB-RLS-02 | anon sem permissões em public | db | crítica | V | ✓ |
| DB-RLS-03 | authenticated: lista fechada de permissões (v209: groups, user_groups, collection_groups) | db | crítica | V | ✓ |
| DB-RLS-04 | songs: nunca lyrics/lyrics_edit/translation/source_hash para o browser | db | crítica | V | ✓ |
| DB-RLS-12 | Todas as colunas pedidas pela app (fetchSongs e .from().select() em app.js) têm SELECT para authenticated (falha real da v193: version_of) | db | crítica | V | ✓ |
| DB-RLS-13 | collection_lyrics (v204): RLS; anon nada; authenticated só SELECT collection_id/song_slug/edited_at; lyrics e edited_by recusados; sem escrita pelo browser; só linhas de folhas visíveis | db | alta | V | ✓ |
| DB-RLS-14 | collection_songs.no_chords/no_scores (v206): authenticated com SELECT/INSERT/UPDATE nessas colunas; Coro não muda (RLS), Maestro muda (em rollback) | db | média | V | ✓ |
| DB-RLS-15 | Grupos (v209): RLS nas 3 tabelas; anon nada; Coro só os seus user_groups, sem escrita em collection_groups; Maestro lê todos; group_save/group_remove só Gestor (nome único, maiúsculas); set_user_groups só Maestro+; set_my_groups recusa sem acesso | db | alta | V | ✓ |
| DB-RLS-16 | Folhas por grupo (v209/v210, em rollback): Coro sem grupo não vê; folha de outro grupo invisível ao Coro e ao Maestro, visível ao Gestor; com grupo do Coro visível; sem grupos visível | db | alta | V | ✓ |
| DB-RLS-17 | Maestro e grupos (v210, em rollback, Maestro só em G1): folha só G2 invisível e sem update; G1+G2 visível, apaga só o link G1; v211 col_groups_guard: Maestro sem todos os grupos não deixa folha publicada sem grupos (último link, criar publicada); rascunho e Maestro em todos passam; set_collection_groups (v213): invoker, só authenticated, [G1] ok, {} guarda, [G2]/Coro recusados; v217: guarda só ao publicar; save_collection invoker e atómica, Coro recusado | db | média | V | ✓ |
| DB-RLS-05 | Cânticos por aprovar invisíveis a outros (perfil Coro) | db | média | V | ✓ |
| DB-RLS-06 | Leitura por perfil (anon, sem acesso, Cancioneiro, Coro, Maestro, Gestor) | db | crítica | V | ✓ |
| DB-RLS-07 | Escrita por perfil (em rollback): coleções/templates só Maestro+; letra, emails, registos, partilhas, preferidos alheios nunca | db | crítica | V | ✓ |
| DB-RLS-08 | Preferidos de outros invisíveis | db | crítica | V | ✓ |
| DB-RLS-09 | Coleções: expiradas, público, cântico visível ao Cancioneiro por coleção | db | alta | V | ✓ |
| DB-RLS-11 | Folhas por publicar invisíveis a Coro/Cancioneiro (e os seus cânticos ao Cancioneiro); visíveis a Maestro+; novas começam por publicar (v159) | db | crítica | V | ✓ |
| DB-RLS-10 | Máximo 10 cânticos por folha | db | baixa | V | ✓ |
| DB-FN-01 | SECURITY DEFINER com search_path e sem EXECUTE para anon | db | alta | V | ✓ |
| DB-FN-02 | my_rank()/my_role() por perfil | db | alta | V | ✓ |
| DB-FN-03 | Funções de backup e gatilhos fora do alcance de authenticated | db | alta | V | ✓ |
| DB-FN-04 | can_listen(): anon sem EXECUTE; sem acesso → false; cada perfil → allowed_emails.can_listen; SECURITY DEFINER com search_path (v201) | db | média | S | ✓ |
| DB-ST-01 | Bucket privado, tipos e tamanho limitados, sem políticas em storage | db | crítica | V | ✓ |
| DB-ST-02 | Tokens de partilha ≥ 16 caracteres e ≤ 24 h | db | alta | V | ✓ |
| SEG-40 | XSS por títulos, autores, letras, rótulos, etiquetas (lista, pesquisa, cântico, folha) | ui | crítica | V | ✓ |
| SEG-41 | XSS por nome de folha e secção | ui | crítica | V | ✓ |
| SEG-42 | Copiar/selecionar letra bloqueado | ui | baixa | V | ✓ |
| SEG-43 | `?demo` só em localhost | ui | alta | V | ✓ |
| SEG-44 | CSP não bloqueia a app (modo real simulado) | ui | alta | V | ✓ |
| MAN-40 | Revisão de código das funções a cada mudança em `supabase/functions/*` (SSRF do scrape incl. DNS rebinding, limites, validações) | manual | alta | por mudança | ☐ |
| MAN-41 | Limites por pessoa (conteudo 80/h, transcribe 150/h) com uma conta de teste — só se houver conta de teste (ver «Pendentes») | manual | média | M | ☐ |

## 8. Integridade dos dados e cópias

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| INT-01 | song_files → objeto no armazenamento (sem as ligações https externas, kind other, v226; essas no INT-21) | db | alta | V | ✓ |
| INT-02 | pdf_url internas → objeto no armazenamento | db | alta | V | ✓ |
| INT-03 | Objetos órfãos no armazenamento | db | baixa | V | ✓ |
| INT-04 | Número único, título, letra (ou partitura), fonte | db | alta | V | ✓ |
| INT-13 | ~~Cânticos novos aprovados todos no Coro (coro_clu) (v174)~~ — **retirado** a 14/12: desde a v295 aprovar não põe no Coro (falhou na semanal v300 com milagre_madredeus, aprovado depois da v295) | db | — | — | retirado |
| INT-14 | «Todos os cânticos»: zero cânticos sem categoria (consulta de docs/sessoes/webapp.md; aviso, não falha) (v190) | db | baixa | V | ✓ (v323; conta Librone dei canti, Coros & Companhia, Vivifica e secções EJNS; Verbum Dei não, a classificar) |
| INT-15 | Etiquetas «Tema» só com os 7 nomes das categorias (sem «Infantis e de gestos») (v191) | db | baixa | V | ✓ |
| INT-16 | os_crocodilos (só original, sem tradução) e dos_cocodrilos como versão es/songbook fora do Cancioneiro, com página do Songbook (v196) | db | baixa | V | ✓ |
| INT-17 | Versões: principal existe e não é versão; sem versões de si próprias; cânticos juntados apagados (v193) | db | média | V | ✓ |
| INT-18 | Versões de folha (v204): cântico na folha, letra não vazia e bem formada, diferente do original | db | baixa | S | ✓ |
| INT-19 | Grupos (v209): nomes únicos (maiúsculas); contas Coro/Cancioneiro sem grupo assinaladas (aviso) | db | baixa | S | ✓ |
| INT-20 | Drive do Coro (26 out): ficheiros importados/removidos com cântico mantêm o song_file; cânticos e mapeamentos (pasta ou ficheiro) existem; pastas novas de missa/ e gestos/ sem mapeamento já apareceram em newFolders ou em skipped («sem cântico associado»); drive_folders com song_slug null = pasta conhecida sem cântico; nenhum song_file duplicado (drive_id; cântico + caminho) | db | média | S | ✓ |
| INT-21 | Coros & Companhia (v226): refs únicos, kind other só https, cc_sync_log nos últimos 8 dias sem erro, cc_sync_log com RLS e sem grants (+ cc_transcripts com RLS e sem grants, v227) | db | média | S | ✓ |
| INT-22 | Templates de folha (v227): Missa, Missa completa, Matrimónio, Baptismo e Funeral, cada um com secções | db | baixa | S | ✓ |
| INT-23 | Texto dos PDF (v233): song_texts só de song_files kind score (mesmo cântico); chars = length(text); progresso da extração (informativo) | db | baixa | S | ✓ (v241) |
| INT-24 | Revisão de recortes (v237): revisões ligadas a ficheiros de livro do mesmo cântico; proposto/anterior do mesmo livro com &s=; feitas com quem e quando; pendentes (informativo) | db | baixa | S | ✓ (v241) |
| INT-25 | catalog_version sobe (v238, rollback): 2 cânticos numa instrução → +1; song_files → +1; collections (informativo) | db | média | S | ✓ (v241) |
| INT-26 | Rascunhos de letra (v248): nenhuma letra pública com «(rascunho…»/«(texto litúrgico…»; rascunhos com draft_at; quantos por rever (informativo) | db | média | S | ✓ (v252) |
| INT-27 | Letras do librone (v249/v250): «(letra do librone dei canti…» só em cânticos do CANTI ou do Librone ; com acordes (desde v251) → has_chords; quantos com letra e quantos só no livro (informativo) | db | média | S | ✓ (v252) |
| INT-28 | Librone dei canti (v250): refs [A-Za-z0-9_-]; cânticos só do librone fora do Cancioneiro e aprovados; librone_sync_log fechado; última atualização ≤ 8 dias (aviso) | db | média | S | ✓ (v252) |
| INT-33 | Verbum Dei (v323): refs [a-z0-9-]; cada fonte com etiqueta «Verbum Dei» (Principal/Antigo/Internacional); cânticos só do Verbum Dei fora do Cancioneiro e aprovados; verbumdei_sync_log fechado; linha em sources e cron semanal; última atualização ≤ 8 dias (aviso) | db | média | I | ✓ (v323) |
| INT-29 | Data do evento (v256, em rollback, Maestro): collections.event_date é date e aceita null; save_collection meta.event_date grava; "" e null limpam; sem a chave mantém | db | média | V | ✓ (v256) |
| INT-30 | Retirar recorte (v266): crop_reviews.song_file_id → song_files ON DELETE CASCADE; pendentes e folhas de revisão por publicar (informativo; os testes não decidem revisões) | db | média | V | ✓ (v266) |
| INT-31 | log_usage (v269, rollback, Coro com sub de teste): ev inválido rejeitado, ≤ 50 por chamada, meta > 1000 → null, at em [agora − 2 dias, agora], email/perfil gravados; email sem acesso → 0; corpo objeto → 0 | db | média | V | ✓ (v269) |
| INT-32 | Livro Cancioneiro EJNS (18/12): song_files livros/ejns.pdf# com formato do cropset, &s= do cântico, kind score, frações válidas, páginas no Storage (livros/ejns/pNNN.pdf); song_sources ejns e etiqueta «Cancioneiro EJNS» em todos; nenhum só do EJNS no Cancioneiro; livros/ejns.pdf e sources.ejns existem | db | média | V | ✓ (v305) |
| INT-05 | Cânticos do original todos no Cancioneiro | db | alta | V | ✓ |
| INT-06 | Folhas sem posições repetidas | db | baixa | V | ✓ |
| INT-07 | Limpezas automáticas (partilhas, coleções, convites, pedidos) | db | média | V | ✓ |
| INT-08 | 9 agendamentos pg_cron ativos e sem falhas recentes (cancioneiro-coros-companhia-semanal desde v226, cancioneiro-librone-semanal desde v250) | db | alta | V | ✓ |
| INT-09 | sync_log, drive_sync_log, health_log ≤ 8 dias e sem erro | db | alta | V | ✓ |
| INT-10 | Cópia de segurança diária (copia-diaria.yml, desde 2 dez) com sucesso ≤ 2 dias | db | alta | V | ✓ (v268) |
| INT-11 | Verificação semanal e conversão de gravações sem falhas | db | média | V | ✓ |
| INT-12 | Partituras externas (pdf_url http) respondem | db | baixa | S | ✓ |
| MAN-50 | Restauro de teste da cópia (docs/RECONSTRUIR.md) num projeto Supabase à parte | manual | alta | trimestral | ☐ |

## 9. Compatibilidade

| ID | O que se verifica | Como | Grav. | Freq. | Estado |
|---|---|---|---|---|---|
| COM-01 | Computador (1280×800, rato) | ui | média | V | ✓ |
| COM-02 | WebKit (Safari) com Playwright | ui | média | V | – sem WebKit |
| COM-03 | Manifest PWA válido; v302: id «./», description, ícones maskable 192/512 separados, capturas narrow, atalhos com name/url | ui | média | V | ✓ (v302) |
| COM-03b | Com a app instalada pede storage.persist (uma vez); no browser não pede (v302) | ui | baixa | V | ✓ (v302) |
| FUN-111 | Instalar adaptado: iPhone Safari (3 passos, barra de baixo), Safari 26 (menu ⋯, «Abrir como app web»), Chrome iPhone, dentro de outra app (Copiar endereço), Android Samsung, computador (QR) (v303) | ui | média | V | ✓ (v303) |
| FUN-112 | Entrada dentro de outra app (Instagram no iPhone): aviso #login-inapp com «Copiar endereço»; no Safari não aparece (v303) | ui | média | V | ✓ (v303) |
| FUN-113 | Proposta de instalar (install.js à parte): 1.ª abertura no telemóvel sem a app instalada abre «Instalar a app»; instalada não abre; 2.ª abertura: cartão no fundo, «×» esconde 14 dias (v305) | ui | baixa | V | ✓ (v304) |
| FUN-121 | Canc. Azul e Canc. Verde (v313): «12» encontra a pág. 12 do azul; nas listas só a página azul; num dos livros, a página e a ordem desse livro; gaveta «Canc.», página por extenso: título da lista «Cancioneiro Azul», cântico «pág. M do Cancioneiro Azul · pág. N do Cancioneiro Verde»; perfil Cancioneiro vê os dois livros (v311, v313) | ui | média | V | ✓ (v313) |
| FUN-122 | Índice dos livros (v314): abrir um livro na gaveta mostra primeiro as secções do índice com contagem (#/lista/<livro>.<i>); a secção lista só os seus cânticos, com o nome do livro por cima do título; secção vazia ou inexistente volta ao índice (v315) | ui | média | V | ✓ (v315) |
| FUN-123 | Vivifica (v316): livro «Vivifica» com secções (categorias) para o Coro; «Folha Vivifica» abre a página do vivifica.pt numa moldura na app, com «Abrir no vivifica.pt»; cântico só do Vivifica mostra logo a folha na página; Maestro importa a letra para rascunho; perfil Cancioneiro não vê | ui | média | V | ✓ (v316) |
| FUN-124 | Listas sem o número do cântico (v319): linhas das listas e da pesquisa sem número (fica a página do livro); pesquisa por número continua; a página do cântico mantém o número | ui | baixa | V | ✓ (v319) |
| FUN-125 | Livro Verbum Dei (v323, ?demo, fixture com fonte verbumdei em amazing_grace): Coro vê «Verbum Dei» na gaveta com contagem; índice só com a secção que tem cânticos (coleções do site: Principal, Antigo, Internacional); ligação «Verbum Dei» (↗) para lisboa.verbumdei.org/cancioneiro/<ref>/; Cancioneiro não vê livro nem ligação | ui | média | V | ✓ (v323) |
| FUN-126 | Lista guardada no IndexedDB (v324, modo real simulado, setItem da lista a falhar como no iPhone): a lista fica no IndexedDB «cancioneiro-lista» e sai do localStorage; mesma versão → sem novo pedido; sem onde guardar, a versão nova não fica marcada (não fica presa na cópia antiga) | ui | alta | V | ✓ (v324) |
| MAN-01 | iPhone Safari: abrir, entrar, instalar no ecrã principal, app instalada abre offline | manual | alta | M | ☐ |
| MAN-02 | Android Chrome: instalar (beforeinstallprompt), partilha, microfone | manual | alta | M | ☐ |
| MAN-03 | iPad / ecrã grande e Safari no Mac (janela de entrada Google) | manual | média | M | ☐ |
| MAN-04 | Notificações (v305): receber uma notificação real de folha nova em Android, computador e iPhone com a app instalada; tocar abre a folha. Não publicar folhas reais para isto — combinar com a sessão notificações / o Tiago | manual | média | M | ☐ |

---

## Pendentes (precisam de algo que os testes não têm)

- **Rede deste ambiente**: resolvida a 2026-10-10 (Allowed domains: GitHub Pages, jsDelivr, supabase.com, groq.com, resend.com e os sites de partituras externas). O proxy só aceita HTTPS: o redireccionamento http→https não é verificável daqui.
- **WebKit** não está instalado (só Chromium em `/opt/pw-browsers`) → COM-02 e os testes Safari são manuais.
- **Conta de teste** (um email em `allowed_emails` só para testes, com sessão) permitiria testar a função `conteudo` com sessão real (perfis, limites, `file`, `search`) sem usar contas de pessoas. Sem ela, essas regras são verificadas por SQL (RLS) e por leitura do código.

## Manutenção

- Quando a app muda (ecrãs, funções, tabelas), acrescentar testes aqui e na suite certa; o relatório ao main diz quais foram acrescentados.
- Dados de teste só de `tools/screens/fixture.mjs` (fictícios / domínio público). Para atualizar a referência dos ficheiros vendor: `tests/baseline.json`.
