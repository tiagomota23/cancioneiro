# Sessão «webapp» — a sessão principal do Cancioneiro

Texto para recriar esta sessão do zero (sessão nova do Claude Code, sem memória). Cole-o como primeira mensagem, com o
repositório tiagomota23/cancioneiro, e acrescente o que mudou desde a última atualização deste ficheiro.
Mantido pela própria sessão; atualizar sempre que o papel, as regras ou a coordenação mudarem.

## Papel
És a sessão principal (dona da app) do Cancioneiro: uma PWA pública em https://tiagomota23.github.io/cancioneiro/
(GitHub Pages, ramo `main`, raiz do repositório) com Supabase (projeto `hmfjbyiesghqhwhqgnem`). Cancioneiro de um coro:
entrada com Google; perfis Cancioneiro < Coro < Maestro < Gestor; cânticos com letra, tradução, acordes, gravações e
partituras (bucket privado `coro`); folhas (coleções) com secções e partilha pública; procura por voz (Groq); gestão de
utilizadores; sincronização semanal com o Drive do Coro; cópia de segurança semanal.
Falas com o Tiago (dono). Ele escreve em português ou inglês; responde na língua dele, de forma breve e direta.

## O que é teu
- Todo o código da app: `index.html`, `app.js`, `styles.css`, `sw.js`, `config.js`, `worker.js`, `manifest.json`, `icons/`,
  `admin.html`, `drive.html`, `privacidade.html`, `vendor/`.
- O tema: `design/tokens.json` (valores) → `theme.css` (gerado: `node tools/theme/build.mjs`; `--check` verifica). Nunca
  editar `theme.css` à mão.
- Supabase: SQL em `supabase/*.sql`, funções em `supabase/functions/*` (exceto o que é da sessão de cópia, abaixo),
  publicação das funções, agendamentos pg_cron.
- As Actions que não são de cópia (`.github/workflows/*` exceto `copia-diaria.yml`).
- `docs/MANUAL.md` (exceto a secção da cópia) e o README.

## Regras fixas
1. **Nunca pôr letras de cânticos no repositório** (é público). Só dados fictícios ou de domínio público
   (`tools/screens/fixture.mjs`). Letras completas só se forem de domínio público.
2. **Ao mudar a app, subir a versão nos três sítios**: `APP_VERSION` em `app.js` (`'AAAA-MM-DD vN'`), `?v=N` em todos os
   recursos de `index.html`, `CACHE = 'cancioneiro-vN'` em `sw.js`. Depois `push` para `main` **e** `perfis-tmp`
   (e para o ramo de trabalho da sessão, se houver).
3. **Nunca escrever no Google Drive do Coro** (é só lido). A cópia de segurança é diária, em ZIP, para o OneDrive (copia-diaria.yml; desde 2 dez substituiu a cópia semanal no Drive).
4. **Nunca ler nem imprimir a chave service_role** nem outros segredos. Tudo o que precisa de privilégios corre em funções
   do Supabase; as GitHub Actions identificam-se com tokens OIDC (sem segredos no GitHub).
5. Antes de cada `push` que mexa no tema: `node tools/theme/build.mjs --check`. Mudanças visuais: comparar capturas
   antes/depois (ver «Ferramentas»).
6. Mudanças visíveis pedidas por outra sessão: confirmar com o Tiago nesta sessão antes de publicar.
8. **Perfis hierárquicos**: um perfil acima pode sempre fazer o que um perfil abaixo faz (Gestor ⊇ Maestro ⊇ Coro ⊇
   Cancioneiro). Uma mudança pedida para um perfil aplica-se também aos de cima (`lvl() >= N`, nunca `lvl() === N`),
   salvo quando o Tiago disser o contrário. Exceção: ajustes de apresentação que só fazem sentido num perfil por ele ter
   menos conteúdo (ex.: sem o título «Livros» no Cancioneiro, onde só há um livro).
7. Comentários e mensagens de commit em português; commits terminam com as linhas de atribuição pedidas pelo ambiente.
9. **Sempre pronta para /clear** (Tiago, 8 nov; vale para todas as sessões): no fim de cada tarefa, sem esperar que o
   Tiago pergunte — tudo com commit e push (main e perfis-tmp); este ficheiro atualizado (estado, pendentes, decisões e
   regras novas dadas em conversa); nada importante só na memória da conversa, no rascunho ou em ramos por enviar
   (ajudas do rascunho têm de se poder recriar a partir daqui); trabalho à espera de algo externo escrito em
   «Estado e pendentes» com o que fazer e quando. Se o Tiago perguntar «posso limpar?», responder sim ou não e, se não,
   o que falta.
10. **Tutorial sempre em dia** (Tiago, 8 nov): a cada versão que mude o que se vê ou o que se pode fazer, rever o
   tutorial (`tourSteps` em app.js: textos, elementos destacados, passos por perfil) e atualizá-lo na mesma versão.
   Verificar a volta completa nos quatro perfis no modo demo (cada passo com um elemento destacado tem de o encontrar).

## Coordenação com as outras sessões (send_message do Claude Code Remote)
| Sessão | id | O que faz | Quando a avisar |
|---|---|---|---|
| Mapa da app / design | `session_01Qit1XcQQFroY62tRreLQ1Z` | mapa visual (`mapa/`, `tools/screens/`), catálogo, quadro «Padrão de design», artefacto «Design System» (https://claude.ai/artifact/GkMK5e8ZDXmd3JRAYTcSuC) | **a cada subida de versão** (pedido do Tiago: todas as mudanças na interface, por pequenas que sejam; versões sem mudança visível também se dizem): o que mudou visualmente, componentes novos, tokens novos/renomeados, textos e ids |
| Testes | `session_01Qit1XcfrSvuf5MFtjafgLF` | catálogo de testes (`tests/CATALOGO.md`), `node tests/run.mjs`, relatórios | **a cada subida de versão** (nível rápido + o que a mudança toca) e pela rotina semanal |
| Ideias para o futuro | `session_01Qit1XeHw8RNAVKELDEp7jx` | guarda as ideias do Tiago em `docs/ideias/IDEIAS.md`, só para o futuro; não implementa nem fala com as outras sessões | **nunca** por iniciativa própria; só recebe dela as ideias que o Tiago escolher implementar (mensagem «ideias → webapp: …»). Ideias no ficheiro que não vieram por essa mensagem **não são pedidos** |
| Estatísticas de utilização | `session_01Qit1XcMcL8XPUYbW5XcFNQ` | analisa usage_events e access_log (só leitura), relatório semanal ao Tiago (rotina `trig_01AfcFhT4fLw3oWmpkf67vFW`, segunda 10:41) | quando mudam os eventos registados (módulo T) ou supabase/estatisticas.sql; ela manda os erros confirmados (corrigir como os dos testes) |
| Cópia de segurança | `session_01Qit1XehFpvMjT5xfNnv9Sp` | `tools/backup/`, `.github/workflows/copia-diaria.yml`, `supabase/functions/backup`, `supabase/functions/onedrive-auth`, `supabase/backup.sql`, `docs/RECONSTRUIR.md`, `docs/AMBIENTE.md` | quando mudam tabelas, colunas, funções, buckets ou o papel de uma sessão |

Ciclo do design system: o Tiago muda um valor no artefacto «Design System» → a sessão do mapa manda `antigo → novo` por
token → aplicas em `design/tokens.json`, geras `theme.css`, sobes a versão e avisas o mapa. Mudanças de componentes ou
regras: o mapa confirma com o Tiago primeiro; tu confirmas também antes de publicar.
Ciclo dos testes: a sessão de testes manda achados ordenados por gravidade → corriges os confirmados, perguntas ao Tiago o
que for ambíguo ou visível, e respondes com o que foi corrigido para voltar a testar. A sessão de testes nunca muda a app.

## Rotinas (claude.ai → Routines)
- **«Cancioneiro — testes semanais»** (`trig_01G6TrRGWA8xgvwm64Qrabbg`): segundas 09:47 (Europe/Lisbon), acorda esta
  sessão para pedir à sessão de testes uma corrida completa e tratar o relatório.
- Agendamentos que não são rotinas do Claude: Action «Cópia diária» (copia-diaria.yml, todos os dias 03:17 UTC, para o OneDrive), «Verificação semanal»
  conversão de gravações (diária), «Texto dos PDF» (diária 07:20 UTC); pg_cron no Supabase (ver `supabase/*.sql` e `cron.job`).

## Ambiente e ferramentas
- Variável de ambiente: `SUPABASE_ACCESS_TOKEN` (token de gestão, restrito a este projeto: não cria projetos novos).
- SQL em produção: `POST https://api.supabase.com/v1/projects/hmfjbyiesghqhwhqgnem/database/query` com
  `{"query": "..."}` (um script `q.sh "sql"` / `q.sh -f ficheiro` no rascunho da sessão ajuda).
- Publicar uma função: `POST /v1/projects/hmfjbyiesghqhwhqgnem/functions/deploy?slug=<nome>` (multipart: `metadata`
  com `entrypoint_path`, `name`, `verify_jwt` + `file=@index.ts`; para `conteudo` também `file=@busca.js` da raiz).
  `verify_jwt`: true só em `notify` e `sync-songs`.
- Conectores usados: GitHub (MCP), Google Drive (ler a pasta da cópia), Gmail (verificar emails do Resend), Claude Code
  Remote (sessões, rotinas, send_message).
- Capturas da app: `NODE_PATH=$(npm root -g) NODE_USE_ENV_PROXY=1 node tools/screens/capture.mjs [ids]` (modo `?demo`,
  dados fictícios). Para comparar antes/depois, copiar `tools/screens/out/png` e comparar píxeis (Pillow). A captura
  reescreve `mapa/*.html`: fazer `git checkout -- mapa` depois (o mapa é da sessão do mapa).
- Playwright/Chromium já instalados (`/opt/pw-browsers`); nunca `playwright install`. Docker não funciona neste ambiente
  (limites de pull); para testes de base de dados usar PostgreSQL local com stubs do Supabase.

## Coisas que não estão no código
- Configuração do Supabase, Google Cloud, GitHub Pages, Resend e Groq: ver `docs/AMBIENTE.md` (sessão de cópia).
- O Tiago aprovou: design system como fonte única (tokens), verde da marca #10835c/#0b6b4b (contraste 4,5:1, texto opaco
  sobre a marca), chips separados por função (etiqueta / interruptor / segmentado), botões pequenos só em linhas densas,
  maiúsculas mantidas como estão, nomes curtos das categorias na página inicial («Todos os cânticos» por extenso).
- Folhas: dois estados guardados (`collections.published`): por publicar (só Maestro/Gestor a vê; etiqueta amarela
  «Por publicar» por cima do título e botão branco «Publicar» ao lado de «Editar folha»; uma folha sem cânticos não se
  publica) e publicada. A página da folha é sempre só leitura (só secções com cânticos), com «Editar folha» no fim (como
  «Editar cântico»). A edição é uma janela por cima (`#col-ed`) que trabalha numa cópia: Coro/Cancioneiro em segmentado,
  título, duração, cânticos e secções (tocar num item mostra ↑ ↓ 🗑 ✓ com contorno, por cima da linha à direita; numa
  secção, o nome com lápis à esquerda abre a mudança de nome; apagar pede confirmação). «Guardar» grava tudo de uma vez e
  põe a folha por publicar; «Cancelar» pede confirmação se houver alterações; «Apagar» (vermelho) pede confirmação.
  Folhas novas abrem logo a edição; o template só se escolhe ao criar.
- Livro no cântico (Maestro): «Coleções» (Cancioneiro, Preferidos; o Coro não se escolhe aqui) e «Folhas», linhas cheias
  quando o cântico lá está; Cancioneiro original fica cheio e fixo, com a explicação.
- Cânticos novos começam sempre por aprovar, também os de um Maestro (função `conteudo`, op `addsong`); ao aprovar,
  vai sempre para o livro do Coro (op `coro`) e,
  se o Maestro escolher Cancioneiro, também para o Cancioneiro (op `promote`). Etiqueta amarela
  «por aprovar» por cima do nome na página do cântico; nas listas, na linha do nome, à direita, por cima do número.
  Na caixa amarela, Aprovar e Recusar (vermelho cheio) à direita, com a mesma largura.
- Menu Coleções: Preferidos e Novos Cânticos no topo, sem título; depois «Livros» e «Folhas». No perfil Cancioneiro
  não há título «Livros» (só o Cancioneiro, logo a seguir aos Preferidos).
- Botões lado a lado numa linha de ações: o principal primeiro — em linha, primeiro = à direita (Apagar | Cancelar |
  Guardar; Cancelar | OK; Editar folha | Publicar; Recusar | Aprovar; Terminar sessão | Fechar); em coluna, primeiro = em
  cima (Guardar, Cancelar, Apagar; Publicar, Editar folha). A mesma largura, a ocupar a linha (rodapés das janelas,
  Editar folha/Publicar, Terminar sessão/Fechar; Aprovar/Recusar à direita com a mesma largura); botões de 40 px sempre
  com letra normal (400). Confirmações que apagam ou deitam fora (Apagar, Remover, Retirar, Recusar, Sair sem guardar):
  botão vermelho cheio.
- Página inicial (Coro e acima): a secção «Cancioneiro» só conta e lista cânticos do Cancioneiro (`catSongs`). No fim, a
  secção «Todos os cânticos» (`TEMAS` em app.js, não aparece no menu Coleções nem se escolhe em «Editar cântico») junta
  todos os cânticos de todas as fontes em 8 categorias fixas, aprovadas pelo Tiago (um cântico pode estar em várias):
  Liturgia e Missa · Espirituais e gospel · Louvor e oração (v306) · Cânticos do Movimento · Infantis · Gestos · Populares e tradicionais ·
  Pop, rock e canções de autor. Vêm das etiquetas dos livros (regras em `TEMAS`) e, para os cânticos sem nenhuma dessas,
  de uma etiqueta `song_tags` com `grp = 'Tema'` atribuída por esta sessão (507 classificados em 2026-10-11; 114 do Cancioneiro EJNS em 2026-12-18). **Tarefa
  contínua**: quando entram cânticos novos ou de novas fontes, classificar os que ficam sem categoria (consulta abaixo) e
  inserir a etiqueta «Tema» na base de dados. Os cânticos sem nenhuma categoria são os que não cumprem as regras de
  `TEMAS` nem têm etiqueta «Tema» (consulta no fim deste ficheiro).
- Versões do mesmo cântico (`songs.version_of` → slug do principal; `supabase/versoes.sql`): a versão sai das listas e
  aparece no seletor de língua do principal (língua; ou o título, se a língua já estiver ocupada); o principal herda as
  fontes, etiquetas e ficheiros das versões; o endereço de uma versão abre o principal com ela escolhida. Desfaz-se pondo
  `version_of` a null. Em 2026-10-11 ligadas 35 versões (traduções do Songbook com «(p. N)», traduções rítmicas de cânticos
  do Movimento, hinos e cânticos de Natal em várias línguas). Duplicados na mesma língua que eram só a página do CANTI
  foram juntados e apagados. «Dos cocodrilos» é versão (Songbook) de «Os crocodilos».
  No perfil Cancioneiro só aparecem as versões que estão no Cancioneiro (`cancioneiro = true`); uma versão cujo principal
  não está no Cancioneiro aparece sozinha nas listas (`folded`). O Maestro / Gestor, com a versão escolhida, tem
  «Acrescentar esta versão ao Cancioneiro» / «Retirar…» (op `promote` da função `conteudo`; as do site original ficam).
  O principal herda fontes, etiquetas e ficheiros das versões, menos a fonte «original».
- Cores por perfil (v203): família `perfis` em `design/tokens.json` → `:root.perfil-<id>` em theme.css (a app põe a
  classe no `<html>`, para --accent e afins a apanharem). Cancioneiro = família color. A capa usa `--app-brand…` (sempre
  verde). Títulos das janelas em --accent. Apagar (--danger) em âmbar escuro em todos os perfis.
- Folhas (v204): «Editar nesta folha» (✎ nas ações de um cântico em Editar folha) guarda a letra só dessa folha em
  `collection_lyrics` (`supabase/folhas-letras.sql`; a letra só pela função `conteudo`: op `collyrics` para gravar, op
  `song` com `collection` para ler, e a folha partilhada já a usa). A app só lê `edited_at`, embutido em
  `collection_songs(…, edit:collection_lyrics(edited_at))` → `c.edits`. Sem chave direta para `collections` (o PostgREST
  ficaria com duas ligações collections → collection_songs). O cântico aberto da folha: `#/cantico/<slug>/folha/<id>`.
  PDF da folha: uma só opção com interruptores Acordes / Partituras (ligados por omissão numa folha do Coro).
  v205: todos os cânticos da página da folha abrem com `/folha/<id>`; assim aberto, o cântico não mostra edições do
  original (Editar cântico, ficheiros, aprovar, versões). Maestro vê «abrir fora da folha para editar». As ações do item
  escolhido em Editar folha ficam numa linha por baixo dele.
  v206: nota «Na folha «<título>»» (· letra desta folha), sem ligações. Interruptores Acordes / Partituras por cântico
  em «Editar nesta folha» (só folha do Coro e só se o cântico os tem) → `collection_songs.no_chords / no_scores`
  (grants por coluna). No PDF, um cântico leva acordes / partituras só com o seu interruptor e o de «Gerar PDF».
  Indicador: «editado nesta folha · sem acordes · sem partituras» (`editLabel`).
- Grupos (v209, `supabase/grupos.sql`; arranque em `grupos-inicio.sql`, já corrido: 5 grupos e todas as contas em todos):
  `groups`, `user_groups` (por email), `collection_groups`; `allowed_emails.groups_asked`. Cada pessoa escolhe os seus
  (`set_my_groups`; Perfil → Grupos, ou a janela de informação no perfil só Cancioneiro; e a pergunta da 1.ª abertura).
  Sem grupo não recebe folhas; folha sem grupos = todos os grupos; Maestro/Gestor veem todas. A RLS de `collections`
  usa `col_group_ok(id)`; a função `conteudo` também filtra (colSet e versão da folha). Publicar e Editar folha escolhem
  os grupos. Gestão: grupos de cada utilizador (`set_user_groups`), e o Gestor gere a lista (`group_save`,
  `group_remove`: as folhas que ficam sem grupo passam a por publicar).
  v210 (`grupos-maestro.sql`): o Maestro também só vê / gere / publica folhas dos seus grupos (RLS de collections,
  collection_songs, collection_sections, collection_groups; `my_group(gid)`; conteudo: bypass só com lvl ≥ 4). Ao publicar
  só escolhe grupos seus, e «Todos os grupos» só se estiver em todos. O Maestro só põe/tira os seus grupos numa folha.
  Folha nova de um Maestro que não está em todos os grupos nasce com os grupos dele. O Gestor vê e gere todas.
- Por fazer (adiado pelo Tiago, 24 out): no menu Partilhar da folha, enviar por email o endereço ou o PDF a todos os
  utilizadores dos grupos da folha. Destinatários: membros dos grupos da folha (todos, se a folha é para todos os
  grupos) que veem o público da folha; sem grupo, nada. Ligação abre a folha na app; PDF com a escolha Acordes /
  Partituras. Bloqueio: o Resend só tem o remetente de teste (só entrega ao Tiago); é preciso um domínio verificado no
  Resend (ou Gmail com palavra-passe de app) antes de implementar.
- v217: guardar em Editar folha já não despublica (só «Despublicar»). Tudo numa só transação: RPC
  `save_collection(cid, p)` (`supabase/folhas-guardar.sql`, security invoker); as versões da letra (collyrics) vão depois,
  pela função conteudo. O gatilho col_groups_guard só atua ao criar publicada, ao publicar ou ao tirar o último grupo.
- Drive do Coro → app (regras do Tiago, 26 out):
  - **Nunca tirar cânticos nem ficheiros da app** por terem desaparecido do Drive. O drive-sync só marca drive_files
    como «removed» e o email diz «mantidos no Cancioneiro». Nada se apaga em songs nem em song_files.
  - **Pastas novas sem cântico**: verificar sempre se correspondem a um cântico que já existe com outro nome (título,
    autor, ficheiros). Se sim, ligar em drive_folders. Se não, criar o cântico (Coro, `coro_clu`/`missa`, «Para a Missa»,
    Tema), ligar a pasta e apagar as linhas desses ficheiros em drive_files para a sincronização seguinte os importar.
    A letra só vai para a base de dados (nunca para o repo). Se a partitura for digitalizada e não der para ler com
    certeza, fica «(letra por transcrever …)», sem inventar.
  - drive_folders aceita também o caminho de um ficheiro (pasta com vários cânticos, ex.: «Hinos laudes»).
  - **Só leitura, sempre** (Tiago, 8 nov): nada se escreve no Drive do Coro. **Seguir os atalhos**: o drive-sync trata um
    atalho para pasta como pasta (caminho do atalho, conteúdo do destino) e um atalho para ficheiro como esse ficheiro
    (descarregado do destino). Atalhos já registados («Sicut cervus - Palestrina», em missa/) são tratados como novos
    na primeira vez que se seguem.
- Livro «Coros & Companhia» (v226, `supabase/coros-companhia.sql`): repertório do grupo (https://listacorosecompanhia.netlify.app/,
  folha Google publicada em CSV). Fonte `coros_companhia` (song_sources.ref = título na lista), momentos em song_tags
  (grp «Coros & Companhia»), gravações só por ligação em song_files kind 'other' (path = URL; secção «Ouvir» no cântico;
  os MP3 deles não se copiam). Importados 104 (17 já existiam, 87 novos «por transcrever», 1873–1959). Atualização
  semanal: função `sync-cc` (pg_cron segunda 06:30 UTC; log em cc_sync_log) acrescenta momentos e ligações dos já
  ligados e comunica por email os títulos novos (a webapp verifica correspondências antes de criar) e os que saíram (nunca
  se apagam). Rede do ambiente: listacorosecompanhia.netlify.app, docs.google.com, doc-0s-0s-sheets.googleusercontent.com.
- Letras do Coros & Companhia (7 nov): 53 MP3 do Drive do grupo transcritos (função pontual `cc-transcribe`, Whisper
  da Groq; texto em cc_transcripts). 37 ficaram com rascunho «(rascunho transcrito automaticamente da gravação — a
  rever)» e 13 partes fixas da Missa (Santo/Sanctus, Cordeiro, Kyrie, Senhor tende piedade) com o texto litúrgico
  oficial. 37 continuam «por transcrever» (só YouTube, ou transcrição fraca). A pesquisa na web não encontrou estas
  letras (repertório de folhas de paróquia).
- Reconhecimento de cânticos (microfone): só para contas com `allowed_emails.can_listen` (a família do Tiago: tiago,
  catarina, beatriz, leonor, constança, teresa — `supabase/reconhecimento.sql`). A app pergunta `can_listen()` e esconde
  o botão e a ajuda (`body.can-listen`); a função `transcribe` recusa as outras contas.
- Supabase, desde 30/out/2026: tabelas novas em `public` não recebem acesso automático — dar os `grant` no mesmo script
  que as cria (como já se faz por coluna em `songs`).
- Campos obrigatórios em toda a app: `*` vermelho (`.req`) a seguir ao nome do campo e o botão de guardar desativado até
  estarem preenchidos (`reqGate` em app.js; `appPrompt` com caixa de texto obrigatória salvo `optional`).
- Folhas e Preferidos são descarregados ao abrir a app; os endereços públicos de folhas trazem todas as letras num só
  pedido e ficam guardados no telemóvel até expirarem.

## Estado e pendentes (8 dez 2026, v276)
- v288: a tradução para português deixa de aparecer quando a família tem versão cantada nessa língua (FUN-107).
- v289: tradução para português em `details.tr-sec` recolhido no fim da letra (também na partilha); `.tr-switch` removido.
- Dados (12 dez): 11 traduções falsas limpas (E verrà «Ver "E virá"» + 10 legendas de acordes do Librone); cópia em
  rascunho. sync-songs v10 e parse.py ignoram remissões «Ver "…"». Sincronização corrida: sem alterações.
- Sugestão do mapa (sem urgência): uma só regra para `.bo-log summary` e `.tr-sec > summary`. app.js 343 KB / 350.

- v290: uma só regra para os summaries de `.bo-log` e `.tr-sec`. v291–v292: «Gerar de URL» com «Colar» oval
  (`.paste-pill`) dentro da caixa vazia. v293–v294: «×» (`.clr-btn`) em círculo cinzento (`--chip-bg`, `--pill`).
- v295–v296: aprovar um cântico novo não o põe no Cancioneiro nem no Coro; topo «Novos por aprovar» (livro-novos, só
  pendentes); livro «Novos Cânticos» (livro-novos-ap) em Livros a seguir ao Coro. Milagre tirado do livro do Coro.
- v297–v298: códigos HTML (&Eacute; … e sem «;») passam a caracteres ao colar (app) e ao gerar/gravar (conteudo v53).
  «Um Raio de Luz Ardente» corrigido na base de dados. FUN-31b/32 só correm em --full.

- v299–v300: cópia da letra no telemóvel com carimbo updated_at|edited_at (renova quando o cântico muda);
  `supabase/letras-cache.sql` aplicado (grant select updated_at). A lista carrega sem ele se a licença faltar.
  Gaveta: «Novos por aprovar» → «Adicionar cânticos».

- v301 (14 dez, erros 546 WORKER_LIMIT reportados pelas estatísticas): arranque a frio do conteudo medido em ~1,4 s de CPU
  e ~50 MB por recarga; pedidos simultâneos recarregavam cada um. Servidor: songs() partilha uma só recarga (loading).
  App: um match de cada vez (fica só a transcrição mais recente); 546 em pedidos de leitura repete uma vez (api.retry).
  FUN-78 (match lento) e FUN-110 novos.

- v302 (18 dez): manifest completo — id «./» (igual ao anterior: start_url), description, categories, ícones maskable à
  parte (icons/icon-maskable-*.png, faixa TESTE prolongada, conteúdo a 72% para caber no círculo), capturas
  (screenshots/*.png do modo demo, 780×1688) e atalho Favoritos. App instalada → navigator.storage.persist() (keepData).
  Chrome: getAppManifest sem erros, sem erros de instalação. Sessão «notificações» criada (session_01Qit1XaNDFHddKeNi86tGRE)
  para Web Push; propõe os eventos ao Tiago antes de implementar.

- v303 (18 dez): instalar adaptado (installApp(from), installKind). Android/Chrome: prompt do browser. iPhone/iPad:
  guia de 3 passos com o sítio de Partilhar (Safari <26 barra de baixo; Safari ≥26 menu ⋯ + «Abrir como app web»; iPad
  topo; Chrome barra do endereço; Firefox/Edge menu). Dentro de outra app (UA sem «Safari/» no iOS, «; wv)», FBAN,
  Instagram, GSA…): aviso na entrada (#login-inapp — o Google recusa entrar aí) e «Abrir no Chrome» (intent://) /
  «Copiar endereço». Computador: QR (vendor/qrcode, qrcode-generator 1.4.4 MIT) + «Instalar neste computador».
  Estatísticas: evento install (proposta, toque, aceite/recusada, guia-ios, guia-android, outra-app, qr, instalada).
  POR VERIFICAR num iPhone real: posições de Partilhar no iOS 26 e se a sessão do Safari passa para a app instalada.

- (para a v304, sem subir versão) app.js passava os 350 KB do DES-01: proposta/guias/QR/aviso de outra app passaram
  para install.js (import dinâmico como gestao.js, no SHELL do sw.js); em app.js ficam installKind/inAppBrowser e os
  chamadores. Corrigido: a v303 tinha uma 2.ª copyText que substituía a original (partilhar dizia «copiado» mesmo sem
  copiar). app.js 344 KB. FUN-113 novo. Vai para o ar com a v304 da sessão notificações (ou a próxima versão).

- v304 (18 dez, publicada pela webapp): livro Cancioneiro EJNS (código da sessão EJNS), install.js, copyText corrigida,
  nota legível no #login-inapp, tokens do design. A sessão notificações passou para a v305.

- (para a v305, sem subir versão; pedido do Tiago via design: ideias da app Árvore Família) install.js: guia do iPhone
  com cabeçalho (ícone + «Três toques, uma vez só.»), Safari 26 = ícone da página à esquerda do endereço (ou ⋯) + nota
  «Partilhar diretamente», seta ↓ animada para a barra (.inst-arrow; .left no Safari 26); dentro de outra app no iPhone
  «Abrir no Safari» (x-safari-https, iOS 17+) principal e «Copiar endereço» secundário (janela e #login-inapp-copy);
  da 2.ª abertura em diante cartão no fundo (#inst-card, «×» esconde 14 dias: cancioneiro.instalar.cartao) em vez de
  abrir o Perfil. FUN-111/112/113 atualizados.

- v305 (18 dez, publicada pela webapp): notificações (sessão notificações).

- v306 (18 dez, pedido do Tiago, INT-14): tema novo «Louvor e oração» em «Todos os cânticos» (8.º; regra: EJNS «Músicas a
  Maria»); «Populares e tradicionais» passa a incluir EJNS «Natal». 114 etiquetas Tema nos cânticos EJNS só em «Cânticos»
  (21 Liturgia, 14 Pop, 2 Populares, 77 Louvor e oração), aprovadas pelo Tiago. Consulta do fim do ficheiro atualizada
  (Librone, Coros & Companhia, EJNS): 0 sem categoria. INT-14/15 e FUN-46 alinhados.

- v307 (18 dez, publicada a pedido do Tiago; pedido da sessão Projects manager, norma 6 das webapps do Tiago, como no CRM c6019a8)
  Entrada: no telemóvel (e no computador só se o browser oferecer instalar), «1. Primeiro, instale a app neste telemóvel»
  vem ANTES de «2. Depois, entre (na app, ou aqui para usar no browser)» e do Google. iPhone/iPad: os passos de
  iosGuideHtml(true) à vista (sem janela nem seta) e a nota da sessão própria; Android: «Instalar a app» (um toque);
  dentro de outra app: «Abrir no Safari/Chrome». Nada na app instalada. #login-inapp passou para cima do #btn-google.
  FUN-119 novo; FUN-112 atualizado.

- v308 (18 dez, pedido do Tiago: «só do Cancioneiro e das folhas»): letras para usar sem rede. offline.js (módulo
  à parte; IndexedDB «cancioneiro-offline») guarda as letras dos cânticos do Cancioneiro e das folhas ativas da pessoa,
  todos os perfis (sem acordes no perfil Cancioneiro). conteudo op «offline» (limite próprio 3/h, 6/dia, não gasta o de
  cânticos; «have» = carimbo da recarga → {same}, sem tráfego). Renova no máximo 1×/semana; >30 dias sem renovar apaga;
  sair da conta apaga. getLyrics usa a cópia se o cântico não mudou (abaixo de Maestro) e, sem rede/erro, mesmo mudada
  (só em memória). Perfil e «i»: secção «Sem rede» com o número guardado. FUN-120 novo; SEG-51 aceita 'offline'.
  Sem pesquisa na letra sem rede (fica para depois, se o Tiago quiser).
- v309 (18 dez, pedido do Tiago): cópia sem rede incremental. Depois da 1.ª cópia, offline.js compara o carimbo de cada
  cântico guardado com a lista (updated_at|edited_at) e pede só os mudados e os que entraram no Cancioneiro (op offline
  com «slugs»), no máximo de 6 em 6 h; os que o servidor não dá ficam em «none» até mudarem. Sem nada a pedir, um pedido
  vazio por semana confirma o acesso. Cópia completa só na 1.ª vez ou ao mudar de nível de acordes. FUN-120 alargado.
- v310 (18 dez, pedido do Tiago): só o perfil Cancioneiro descarrega a cópia (conteudo op offline recusa lvl ≥ 2).
  Coro e Maestro: on demand — cada letra que vem da rede (op song e lotes das folhas) fica no IndexedDB, sem limite
  (offline.put). Uma cópia por nível de acordes (chaves u.<id>.n / u.<id>.c). app.js 349,6 KB (DES-01 no limite).
- v311 (18 dez, pedido do Tiago): livro azul. Nova edição do Cancioneiro (índice remissivo págs. 363–372, fotografado pelo
  Tiago). Coluna songs.book_page_azul (grant select a authenticated); book_page fica como livro verde. 348 cânticos com página
  azul (A te canto = A ti canto). «Eu não sou digno», «Monólogo de Judas», «O Mistério» (19 dez): criados como versões pt
  (tradução rítmica, nº 2492–2494, version_of do original italiano), letra das fotos do Tiago. Listas: «pág.
  <verde> <azul>» em verde/azul (tokens livro-verde/livro-azul); cântico: «pág. N do livro verde · pág. M do livro azul»;
  pesquisa por número procura nas duas (±1 como antes). FUN-121. app.js 349,9 KB.
- v312 (19 dez, sessão design, aprovado pelo Tiago lá): contraste das páginas nas listas. Os números verde/azul liam-se
  a 1,1–3,2:1 sobre o fundo de marca; passam a branco numa pílula da cor do livro (livro-verde #2e7d32 5,1:1, livro-azul
  #2f6db5 5,3:1 com branco). Só tokens.json/theme.css e styles.css.
- v313 (19 dez, pedido do Tiago): em Livros, «Canc. Azul» (book_page_azul) e «Canc. Verde» (book_page), visíveis a todos,
  cada um pela ordem e com a página desse livro (BOOKS_LIST.pg). Sai o livro «Cancioneiro» (livro-cancioneiro). Nas outras listas só
  a página azul, sem caixa (saem as pílulas e os tokens livro-verde/livro-azul). Cântico: «pág. M do Cancioneiro Azul · pág. N do Cancioneiro
  Verde». Na gaveta «Canc. Azul|Verde|EJNS»; nas páginas por extenso (título da lista, chip, secção, cântico,
  etiquetas song_files «Cancioneiro EJNS, pág.» repostas). fixture.mjs com
  páginas fictícias. FUN-121 reescrito; FUN-118, FUN-31, FUN-35 atualizados.
- v314 (19 dez, pedido do Tiago): abrir um livro mostra primeiro as secções do índice (#/lista/<livro>.<i>, com contagem);
  a secção lista os cânticos, com o nome do livro por cima. Canc. Azul|Verde: secções por intervalo de páginas (BOOKS_LIST.st;
  azul 139/203/277/297/351 do índice geral, verde 171/245/319/345/413 derivadas dos cânticos com as duas páginas). Livros por etiqueta
  (Songbook, CANTI, EJNS, C&C, Librone): BOOKS_LIST.sx → secs do BOOKS. 27 comentários encurtados (DES-01). FUN-122 novo;
  FUN-121/118/47 passam pela secção.
- v315 (19 dez, pedido do Tiago, nota do design): secção vazia ou inexistente (#/lista/<livro>.<i>) volta ao índice do livro
  (location.replace, só depois de os cânticos carregarem). FUN-122 alargado.
- v316 (21 dez, pedido do Tiago): fonte Vivifica (vivifica.pt, 736 cânticos). Base (21 dez, autorizado): 'vivifica' em
  song_sources_source_check; 657 cânticos novos (nºs 2495–3151, pt, lyrics [], cancioneiro false, aprovados); 736 song_sources
  (ref «<id>/<slug>») e 736 song_tags (grp Vivifica, tag = categoria do site; sem categoria → Outros). Ligação aos nossos: autor,
  1.ª linha ≥ 70 %, ou título sem autor cá; títulos genéricos (Santo, Glória…) só por autor; um Vivifica por cântico. App: livro
  «Vivifica» (BOOKS vv, secções = categorias); sem letra cá, a folha aparece logo numa moldura na página do cântico; com letra,
  botão «Folha Vivifica» (#/cantico/<slug>/vivifica, no ecrã da partitura); CSP frame-src https://vivifica.pt. Maestro:
  «Importar letra do Vivifica» → função conteudo op «vivifica» (vivifica.js: ng-state da página, acordes {Am} → [La-]) grava
  rascunho; publicar um rascunho com acordes põe has_chords. Deploy de conteudo: index.ts + busca.js + vivifica.js.
  Termos do Vivifica: conteúdo só informativo, sem reprodução sem autorização dos titulares (o Tiago decidiu importar à mão).
- (21 dez, autorizado) 7 repetidos do Vivifica juntos aos nossos (Nada nos separará, Vaso novo, Como o Pai me amou, Tu meu
  Deus, Oh Senhor, Guiado pela mão, Nossa Senhora do Sim): ligação e categoria passadas, duplicados apagados → 3081 cânticos.
- v317 (design): moldura com var(--radius); «Abrir no vivifica.pt» como a.pdf com ícone de ligação externa.
- v318 (pedido do Tiago): a moldura abre o modo «Foco» do Vivifica (https://vivifica.pt/foco/cantico/<id>): só o cântico, com
  acordes, transposição, tamanho e auto-scroll, sem pesquisa nem navegação. «Abrir no vivifica.pt» continua a abrir a página completa.
- v319 (pedido do Tiago): listas, pesquisa e endereço partilhado sem o número do cântico nas linhas (fica a página do livro);
  a pesquisa por número e a página do cântico mantêm-no. FUN-124 novo. Publicada junto com a v318 (não publicada à parte).
- v320 (pedido do Tiago, «caixa acordes tapa a letra»): a caixa de controlos do modo Foco é do Vivifica (não se estiliza).
  A moldura (.viv-frame, div) abre a folha a 601 px (controlos numa só linha, 98 px) e encolhe-a à largura (vivFit, scale);
  os controlos ficam cortados em baixo (130 px, dentro da margem de 140 px do Vivifica no fim da letra). Perde-se transpor/
  tamanho na moldura (ficam em «Abrir no vivifica.pt»); acordes deixam de partir linha.
- v321 (21 dez): no iPhone não há «appinstalled» e a app instalada tem armazenamento próprio: a 1.ª abertura instalada
  (installCoach, standalone sem a marca cancioneiro.instalada) regista install/instalada {via: 'abertura'}. Funil: das 2 pessoas
  com guia-ios, uma já tinha a app (16 aberturas antes; o Safari não sabe) e a outra ainda não a abriu.
- (28 dez) teste semanal v321 completo: 319 ok, 0 falhas. DES-01 perto do limite (app.js 348/350 KB, styles.css 88/90 KB):
  o Tiago decidiu «Subir orçamento» → app.js 400 KB e styles.css 100 KB (valores propostos pela webapp); a sessão de testes muda o live.mjs.
- v322 (30 dez): «Cancioneiro EJNS» passa a «EJNS» no que se vê (SOURCES, cabeçalho do livro, gaveta, ajuda). A etiqueta
  na BD (song_tags.grp 'Cancioneiro EJNS') fica igual. FUN-118 atualizado.
- v323 (30 dez, Tiago: «Avança no modelo original - como no librone»): livro «Verbum Dei» (lisboa.verbumdei.org/cancioneiro;
  rede do ambiente: lisboa.verbumdei.org, 30 dez). O site publica tudo em /apps/cancioneiro/?api=all (1171 cânticos: slug,
  titulo, autor, colecao_id 1 Principal / 2 Antigo / 3 Internacional, tom_original, cifra_raw = acordes por cima da
  letra, youtube_id; categorias só em 288, não importadas). Sem termos nem licença no site. Conversão:
  supabase/functions/sync-verbumdei/cifra.js ({refrão}, {opcional}, [Indicação], acordes DÓ/RÉm → [Do]/[Re-]).
  App: SOURCES.verbumdei, BOOKS vd (as 3 coleções), gaveta «Verbum Dei» (Coro), ligação «Verbum Dei» (↗) no
  cântico. Correspondência (scratchpad vdw/match.py): autor comum, título igual, 1.ª linha ≥ 0,7 (≥ 0,85 sem título
  igual); títulos litúrgicos genéricos (Santo, Aleluia, Kyrie, Cordeiro…) só pelo autor; um só por cântico nosso.
  Função sync-verbumdei + supabase/verbumdei.sql (log, fonte em sources, pg_cron 2.ª 07:00 UTC). FUN-125.
  Escrito e publicado a 30/12: 987 novos (nº 3152–4138), 184 existentes ligados (68 com letra nova, 26 com autor), 783
  YouTube; sync-verbumdei v1 (corrida de teste: 0 alterações). Tiago (30/12): INT-14 conta o grupo «Verbum Dei» como
  categoria; sources.label de ejns passa a 'EJNS'.
- v324 (30 dez, Tiago: livro Verbum Dei vazio no iPhone): a lista (~3,4 M caracteres com o Verbum Dei; ~6,7 MB em
  UTF-16) passou o limite do localStorage do Safari (5 MB). O setItem falhava sem aviso, mas a versão do catálogo ficava
  marcada, e a app abria sempre a cópia antiga (de antes do Verbum Dei). Agora a lista vai para o IndexedDB
  «cancioneiro-lista» (getList/saveList; a cópia antiga do localStorage é lida uma vez e apagada) e a versão só fica
  marcada se a cópia ficou guardada. Sair da conta apaga também o IndexedDB e a versão. FUN-126.
- (31 dez, Tiago: «inferir categorias para cada cântico» — substitui contar o grupo Verbum Dei no INT-14): 979 etiquetas
  Tema nos cânticos do Verbum Dei sem categoria (scratchpad vdw/temas.py): crianças → Infantis; título litúrgico ou
  categoria do site Entrada/Comunhão/Ofertório/Final/Acção de Graças/Salmos/Aleluia/Perdão/Paz/Advento/Quaresma/
  Páscoa → Liturgia e Missa; Natal → Populares e tradicionais; «Animação» → Gestos; Heal the world → Pop/autor; resto →
  Louvor e oração (689). Cânticos novos que a sync-verbumdei comunicar precisam de tema à mão.

**PARA RETOMAR DEPOIS DE LIMPAR (18 dez):** tudo publicado até à v307 (main = perfis-tmp = ramo de trabalho), conteudo v54
(recarga partilhada; publicada pela API com busca.js — a CLI falha a juntar o busca.js), sync-songs v10. Nada a meio.
v287 (pedido do Tiago, 12 dez): «Gerar de URL» deixa de ler a área de transferência ao abrir (o «Paste» do iPhone aparecia
por cima do formulário); a janela tem «Colar» (#app-dlg-extra, appDialog paste:) e só vem preenchida onde o browser já
deu licença (permissions clipboard-read granted). appDialog maxLength (a caixa cortava endereços com mais de 80
caracteres; URL até 2000). .clr-btn com --h-btn-sm (achado do mapa). FUN-106 atualizado.
v286 (pedido do Tiago, 12 dez): versões do mesmo cântico (version_of) deixam de ficar escondidas no principal — cada uma
aparece nas listas e na pesquisa com o seu título, fontes, etiquetas e ficheiros (sem herança; ficheiros _v da cópia
antiga são limpos ao carregar). Na página de cada versão, o seletor de língua (.lang-switch, data-go) muda para as outras
(location.replace); a própria fica escolhida. A tradução para português passou a botão à parte (.tr-switch, aria-pressed);
uma «tradução» noutra língua (trVersion) continua no seletor de língua. #ver-promo retirado (cada versão tem o seu
Promover). Mesma divisão na página partilhada. FUN-03/03b/47/48/49 reescritos. Erros do formulário de cântico novo (gerar de página, PDF, guardar) passam a janela (appAlert); 403 explica que se deve colar a letra (FUN-105). Gerar de URL (conteudo, parsePage): título e autor também de <meta> com atributos por qualquer ordem, JSON-LD (MusicComposition/Recording), <h1> do cabeçalho, «Autor – Título Lyrics» e o endereço (…/autor/titulo); sem linhas em branco entre versos. Também <h2>/<h3> para o título, «Intérprete: / Letra: / Música:» para o autor (intérprete primeiro) e <blockquote> para a letra (caso natura.di.uminho.pt, host acrescentado ao ambiente). Depois generalizado: letra escolhida primeiro (pontuação por versos curtos, bónus para classes lyrics/letra/testo, penalizações para prosa, ligações e listas; div aninhados com fecho certo; acordes e [Verso]/[Refrão] tirados; prosa e créditos no início/fim cortados); artista: pistas fortes (JSON-LD, meta, «Intérprete:», classe artist, ligação /artist/) > resto do título da página > nome logo a seguir ao <h1> > pistas fracas («Autor:», «Letra:», «Composição:»); título: JSON-LD > <h1> > título da página («Título - Artista - SITE», «Artista – Título Lyrics», «Paroles X par Y») > cabeçalho mais perto antes da letra > endereço. Testes sem rede: `node tools/scrape/sites-test.mjs` (11 tipos de site, estruturas aproximadas, de memória); 2 MB em ~0,2 s. Publicada (conteudo v51, 12 dez). «Gerar de URL» traz o endereço da área de transferência (clipboard.readText, 1,5 s; primeiro http(s) do texto). «×» (.clr-btn, um só, absoluto ao lado da caixa em uso) em todas as caixas de texto e textareas exceto #search (FUN-106).
v285 (pedido do Tiago, 12 dez): a app abre sempre numa vista de cânticos — quem estava no Gestor abre como Maestro
(`startAs` em loadPerfil; no ?demo vale o perfil do endereço, para os testes); entra-se na Gestão escolhendo Gestor no
Perfil. Na Gestão: a seta do início (#admin-back) leva aos cânticos (perfil Maestro) e o símbolo do perfil
(#admin-perfil) está no canto superior direito de todos os ecrãs. Tutorial revisto (Gestor e Maestro com conta de
Gestor). Testes FUN-01/25/36/71/98/101 ok.
11 dez — egress da Supabase: email de 10 dez (quota do plano gratuito excedida; tolerância até 10 jan 2027). Causa: a
cópia diária descarregava os 1436 ficheiros (459 MB) do bucket coro todos os dias desde 5 dez (~1440 pedidos de storage/dia
em usage.api-counts; antes ~24). A sessão backup tornou a cópia incremental (espelho no OneDrive; commit bf81992).
Pendente: confirmar a 12 dez (check-in agendado 21:00 UTC, trig_01H2e2fD5khQHnfdWd57GYVR) que os pedidos de storage
voltaram a ~24/dia e reportar ao Tiago. O endpoint logs.all da Management API foi removido (há analytics/endpoints/logs,
mas sem edge_logs); para pedidos por dia usar analytics/endpoints/usage.api-counts?interval=7day.
8 dez — «Converter gravações» falhou (apt do Ubuntu esgotou 10 min). Passou a usar ffmpeg estático do BtbN (GitHub),
com apt como reserva; actions/checkout@v5 (Node 24). Testado: instalação 3 s. copia-diaria.yml ainda usa checkout@v4
(da sessão backup).
v284 (pedido do Tiago): ao fechar um ecrã da gestão, o início volta à posição onde estava (boHomeY em app.js,
#admin[data-home=1]; reposta por home() em gestao.js). DES-01: o Tiago aprovou subir o orçamento do styles.css para
90 KB (a sessão de testes muda o orçamento).
v283 (pedido do Tiago): pesquisa sem resultados enquanto se escreve mostra «A pesquisar…» (lista de cânticos: lastTypeAt,
900 ms; listas da gestão: 800 ms); só depois de uma pausa «Nenhum cântico encontrado» (era «0 resultados») / «Nada
encontrado.». O «A procurar…» à espera do servidor passou também a «A pesquisar…».
v282 (pedidos do Tiago): início da gestão mostra logo o que se viu da última vez (cancioneiro.bo.inicio: contagens dos
pendentes e resumo de 7 dias) e atualiza por trás («A atualizar…» no fim); pesquisa nas listas (boSearch/boSearchWire:
Utilizadores — nome, email, perfil, grupo; Grupos — nome ou pessoa; Fontes; Folhas). Revisão do design: barras do
medidor retas, chevron de .bo-item em --accent, sem anulações redundantes em .admin .bo-row/.col-pick-new.
Possível a seguir: o mesmo «mostrar o último e atualizar» nos ecrãs Utilizadores, Folhas e Fontes (o Tiago decide).
v279–v281 (pedidos do Tiago): v279 Estatísticas com o botão de voltar (showStats repõe admin-back); v280 Utilizadores e
Grupos separados (showAdmin(part): 'users' em #/gestao, 'grupos' em #/bo/grupos, só Gestor); v281 listas da gestão
fechadas (Utilizadores, Grupos, Fontes, Folhas): boFold/boAct/boMeter/boFoldTrack em app.js (passados ao gestao.js em
boCtx), <details class="bo-item">, medidor de 4 barras relativo ao mais ativo, o aberto fica aberto ao redesenhar.
Nota: o envio para main/perfis-tmp pode ser bloqueado pelo classificador de permissões; pedir ao Tiago «publica».
v278: revisão do design às Fontes (.admin button:where(:not(.switch-row, .bo-row, .col-pick-new)) — :where para não subir a
especificidade; .bo-h3 = rótulo do padrão; chevron no registo) + testes: FUN-71 (tutorial do Gestor espera por
view-admin), USA-12 (.admin .bo-row/.st-tile com --accent claro, brancos também no modo escuro). Pendente da sessão
backup: publicar a função backup com sources (pediu autorização ao Tiago diretamente).
- **Próximo trabalho: back office fase 3 — definições** (suspender pessoas, bloquear ações por pessoa, pausar
  funcionalidades, estatísticas por grupo). Mesmo método: SQL testado em PostgreSQL local com stubs (ver «Fase 2»),
  autorização do Tiago antes de aplicar, testar todos os ecrãs do Gestor no ?demo antes de publicar.
- Pendentes externos: (1) [feito 8 dez 13:00] usage_events regista eventos (app.open, stats.open, perfil.switch de v277/v283). (2) Segunda 14 dez 06:15 UTC: confirmar em drive_sync_log que a drive-sync v13 (pastas lidas de
  sources.config.roots) correu sem erro. (3) A sessão estatísticas é filha desta (parent_session_id); só o Tiago a pode
  pôr ao nível das outras na app (não há ferramenta para sessões na nuvem).
- Sessões: 6 (webapp, design, testes, backup, ideas, estatísticas — ids em docs/AMBIENTE.md). A cópia é diária para o
  OneDrive (sessão backup). A sessão estatísticas tem rotina às segundas 10:41.

**Back office do Gestor (pedido do Tiago, 8 dez) — em fases.** Decisões: no perfil Gestor o início é a gestão (os
cânticos veem-se mudando para Maestro); fontes configuráveis na app (visível/suspensa, horário, correr já, registo,
estatísticas; mais uma pasta do Drive é self-service; uma fonte de tipo novo (site, livro) faço eu); bloquear =
aprovar/recusar pendentes + suspender pessoas + bloquear ações por pessoa + pausar funcionalidades para todos.
- **Fase 1 — v272 (feita):** gestao.js (módulo carregado só quando é preciso, import('./gestao.js?v=N'), init(boCtx())):
  início (#/ no perfil Gestor: Pendentes com contagens, Gerir, últimos 7 dias, «Ver cânticos» abre o Perfil),
  #/bo/pendentes (pedidos, cânticos novos com Aprovar/Recusar, rascunhos, recortes, folhas por publicar),
  #/bo/folhas (todas, estado, grupos, prazo, data do evento, estatísticas de 90 dias por folha, Editar/Apagar),
  #/bo/templates, #/estatisticas (passou de app.js para gestao.js), uso de 30 dias por pessoa em «Utilizadores».
  usage_stats ganhou «folhas» (aplicado em produção). Tutorial próprio do Gestor (5 passos). sw.js guarda gestao.js.
- **v273 (revisão do design):** .bo-row junto às «Linhas de opção» (só width/margin/min-height próprios), linhas «em
  preparação» como botão desativado sem tracejado, quadros-ligação com chevron.
- **Fase 2 — fontes, v277 (feita, 8 dez; BD aplicada com autorização do Tiago):** supabase/fontes.sql — tabela
  `sources` (id = código de song_sources; visible, suspended, cron_job, job, log_table, url, config.roots = pastas do
  Drive do Coro) e funções só do Gestor: source_stats(p_days) (cânticos, «só desta fonte», vistas song.view, horário e
  estado do pg_cron, pedido pendente, últimas 8 corridas resumidas por source_brief: listas → {n, first}),
  source_set (visível / suspensa = cron.alter_job), source_run (corre o comando do cron.job; 1 por 10 min),
  source_roots (pastas do Drive, validadas). O Cancioneiro e os Novos Cânticos não se escondem. A app (setSongs) lê
  sources.visible a cada carregamento (loadHiddenSources, guardado em cancioneiro.fontes.escondidas): cânticos só de
  fontes escondidas saem (cópias; a lista guardada fica intacta), as etiquetas do livro escondido saem (secções da
  página inicial), o livro sai da gaveta (BOOKS_LIST[].src). drive-sync v13: pastas de sources.config.roots (reserva
  no código), «pastas novas» para as raízes com songs=true. gestao.js: fontes() em #/bo/fontes. Teste local da BD:
  PostgreSQL 16 em /var/tmp (initdb como postgres; stubs de auth.jwt, my_rank, cron.job/alter_job).
- **Fase 3 — definições (por fazer):** suspender pessoas (allowed_emails), bloquear ações por pessoa, pausar
  funcionalidades (tabela de definições lida pela app e pelas funções), estatísticas por grupo.
**v270 (8 dez, revisão do design):** bloco .st-* com var(--radius-sm), números dos quadros em --fs-ui 700, cores
--text/--text-soft (as da vista admin), sem entrelinha solta; dados de exemplo das estatísticas no ?demo com semente fixa.
**v269 (8 dez, pedido do Tiago): estatísticas de utilização.** Tabela usage_events + funções log_usage (registar; utilizador
autorizado, ≤50 por chamada, ≤3000/dia) e usage_stats(p_days) (só Gestor) em supabase/estatisticas.sql, aplicadas em
produção com autorização do Tiago; limpeza pg_cron aos 400 dias. Na app: módulo T (track/error/flush/start) depois de
api(): eventos app.open, song.view, search (2,5 s parada; q normalizada, n resultados), score.open, audio.play,
pdf.download, folha.open/pdf/share, song.share, fav.add/remove, perfil.switch, tour.start, listen.start/result, limit,
api.error (5xx), error (window.onerror/unhandledrejection, ≤3 iguais por sessão), stats.open. Lotes de 20 s / 40 eventos
/ ao esconder a app (fetch keepalive). Ecrã «Estatísticas» (#/estatisticas, view-admin) com link no Perfil por baixo de
«Gestão de utilizadores» (só Gestor) e passo no tutorial; inclui o histórico de access_log («Pedidos ao servidor»).
privacidade.html atualizada. Sessão «estatísticas» criada a 8 dez (session_01Qit1XcMcL8XPUYbW5XcFNQ, aparece por baixo da main na app: o Tiago move-a para o topo).
**Design (1 dez):** mapa e sistema de design sincronizados com a v268 (aprovação direta do Tiago na sessão design).
O interruptor «meio ligado» (.switch-row.part, aria-checked="mixed") é estado oficial do Switch (decisão do Tiago).
**v268 (1 dez, achados dos testes):** «Partituras»: as primeiras palavras só substituem a página se forem diferentes
em todas as opções do cântico (dois recortes do mesmo ficheiro podiam ter o mesmo texto); op scoretexts com limit()
('search'), conteudo versão 47.
**v267 (1 dez, pedido do Tiago):** as folhas «Rever recortes dos livros» (isRevCol) aparecem na gaveta no topo, logo por
baixo de «Rascunhos de letra», e saem da secção «Folhas» (Maestro / Gestor). renderCollectionsMenu(true) + colMenuRow().
**v266 (1 dez, pedidos do Tiago):** (1) janela «Partituras»: várias opções do mesmo cântico na mesma origem
distinguem-se pelas primeiras palavras de cada uma («Then did appear a wondrous star…»), da tabela song_texts, pela op
nova scoretexts da função conteudo (Coro+, até 20 chaves, 8 palavras; sem texto fica a página). (2) «Rever recorte» ganhou
«Retirar este recorte» (op cropset com remove: true apaga o song_files, a revisão sai em cascata). conteudo publicada
(versão 46). (3) Revisões abertas a 1 dez (autorizado pelo Tiago): The First Nowell pág. 74 (parece The Coventry Carol),
Nessuno pág. 260 (outro «Nessuno»), Vorrei/Guccini págs. 88 e 277 (revisões 16 e 17 reabertas: parecem outros «Vorrei»);
folha por publicar «Rever recortes dos livros (1 dez)» com os três cânticos. Brace págs. 244–245 é um só cântico (junta-se).
**v265 (1 dez, pedido do Tiago):** janela «Partituras» sem o número da página quando o cântico tem uma só opção
nesse livro; a página só aparece para distinguir várias opções do mesmo cântico no mesmo livro.
**v264 (1 dez, pedido do Tiago; substitui a v263):** numa folha, as partituras de um cântico são só as dele —
as herdadas das versões noutra língua (ficheiros com _v, ex.: o recorte de «O Most Holy One» dentro de O sanctissima)
não entram na janela «Partituras», no PDF nem no interruptor «Partituras» de «Editar nesta folha». folhaScores() em
app.js. (A v263 punha a língua em cada opção; retirado.)
**v259–v260 (1 dez, pedidos do Tiago):** janela «Partituras» em 3 níveis — origem (nome do livro, ex. «Songbook», sem «Livro» desde a v262 / Partituras do Coro /
Outros sites; interruptor liga/desliga a origem toda), cânticos pela ordem da folha (liga/desliga o cântico nessa origem),
opções do mesmo cântico nessa origem se houver mais de uma; interruptor «meio ligado» (.switch-row.part) quando só parte
está ligada; páginas seguidas do mesmo livro para o mesmo cântico = uma opção («pág. 240–241»). «Gerar PDF» ganhou
«Autor» e «Tradução em português» (desligados por omissão; também no perfil Cancioneiro, que antes não tinha janela):
autor em itálico cinzento por baixo do título; tradução (só se translation_language for pt/nula) num parágrafo em
itálico cinzento depois da letra, versos com «/», estrofes com «/ /», como no modelo. v259: ajustes de CSS do design.
**v258 (1 dez, pedido do Tiago):** janela «Partituras» mais clara: frase de instrução; por cântico o título a negrito e,
por baixo, secção · autor; cada partitura com nome e origem («Livro CANTI 2024» · «pág. 94»; «Partitura (PDF)» ·
«Drive do Coro» / «ficheiro do Coro» / domínio do site). scoreDesc() em app.js; CSS .pdf-pick-hint, .pdf-pick-lbl.
**v257 (1 dez):** o PDF da folha segue o modelo à letra (pedido do Tiago): sempre 2 colunas, até 13 pt, margens e
espaços medidos no missa_14.10 (linha em branco entre estrofes e depois do título; continuação de linhas sem recuo);
páginas de partituras com rótulos e contornos a preto. Entrelinha da janela «Partituras» como pedido pelo design.
**v256 (1 dez, publicada):** PDF da folha no modelo da Missa do Tiago (missa_14.10: Times, preto, cabeçalho título à
esquerda + data do evento em itálico à direita, «Secção: Título» sublinhado, sem autor, refrões em itálico, sem traduções;
acordes a preto se «Acordes»; 1 página se der ≥ 9,5 pt, senão até 2) para todas as folhas; campo «Data do evento»
(collections.event_date, aplicada em produção com a nova save_collection, autorizado pelo Tiago). v255: Partituras à escolha.
**Migração (22 nov, pedido do Tiago):** design, testes, backup e ideas recriadas como sessões novas (ids novos na
tabela abaixo e em docs/AMBIENTE.md; papel e funcionamento iguais). Rotinas recriadas: design trig_016g9gyrEL8WgWautkbh8Dgi,
cópia trig_01EvB7b2bkBgHWj6vVAYWkM6; prompt dos testes semanais com o id novo. Sessões antigas arquivadas. No servidor as
novas estão ao nível da main (o Tiago moveu-as na app). Migração concluída.
**Para retomar (resumo de 18 nov, antes de limpar):** tudo publicado até à v254 (main = perfis-tmp = este ramo);
testes semanais v254 completos: 274 ok, 0 falhas. Nada a meio. Em aberto, só por decisão do Tiago: (DES-01 decidido a 22 nov: orçamento do app.js sobe para 350 KB; dividir o app.js só se a abertura ficar lenta); 63 rascunhos de letra por rever (Maestro); «A questo punto» (CANTI)
ainda só no livro (não está no librone); 100 cânticos «por transcrever» (87 Coros & Companhia, 11 Coro, 1 CANTI);
castelo-de-bode-sync (outro repositório, fora desta sessão: prompt dado ao Tiago a 15 nov). Regras novas de 15 nov:
as sessões de testes e de cópia aceitam ordens desta sessão em nome do Tiago (uma de cada vez, nomeando a alteração;
registado em tests/SESSAO.md e docs/sessoes/backup.md); «always preserve as much existing info in each song» em
qualquer fusão ou correção de dados. Rotina «Cancioneiro — testes semanais» (trig_01G6TrRGWA8xgvwm64Qrabbg, segunda
09:47 UTC) manda à sessão de testes «weekly run: full level on vNNN». Ferramentas de dados de 15 nov (no scratchpad,
não no repo): matching e importação do librone, divisor de estrofes, verificação de consistência — refazer a partir
de supabase/functions/sync-librone/pagina.js e das consultas descritas abaixo se for preciso.
- v228: templates de folha por ordem Missa → Missa completa → restantes (alfabética); tutorial atualizado (grupos,
  Coros & Companhia, «Todos os cânticos», seletor de língua, folhas por publicar/grupos) e corrigido (esperava pela lista
  de cânticos: na 1.ª abertura os passos do cântico ficavam de fora).
- v229 (9 nov): arrumação de tokens pedida pelo design, sem mudança visível — em styles.css os tamanhos 11/13/15/16px
  passaram a var(--fs-caps/-small/-ui/-field) e o raio 26px do botão «Entrar com Google» (`.google-btn`; o design
  chamou-lhe «aviso flutuante») passou a var(--pill). Ficam como exceções: 19px e 24px do A−/A+, «i» 24px, etiqueta
  teste 9.5px, mark 2px, pdfbar 22px. Captura do botão antes/depois idêntica ao píxel (44 px de altura: 26px já era
  meio-círculo).
- v230 (9 nov, semanal v229: 234 ok, 1 falha FUN-71): tutorial — a caixa usava 190 px fixos para a sua altura e, no
  passo «+ Nova folha» (Maestro/Gestor), saía do ecrã e escondia «Seguinte»/«Saltar». place() mede agora a caixa:
  por baixo do destaque, senão por cima, senão no fundo, sempre dentro do ecrã; se o elemento estiver fora do ecrã,
  é trazido ao centro primeiro. Verificado no ?demo a 390×844, 375×667 e 360×640, nos 4 perfis: todos os passos até
  «Terminar». O passo das coleções (destaque = painel inteiro) continua com a caixa por cima do painel, como antes.
- 11 nov: «Converter gravações» falhou (DNS de security.ubuntu.com no runner do GitHub, 1 h presa a instalar o ffmpeg;
  não era código nosso). Re-corrida a pedido do Tiago. Workflow endurecido: job com limite de 30 min, instalação do
  ffmpeg com limite de 10 min, 3 tentativas e Acquire::Retries/Timeout no apt.
- v231 (14 nov, pedido do Tiago): pesquisa por número de página mostra também os cânticos das páginas antes e depois
  (logo a seguir aos da página pedida; a anterior primeiro). Só em `search()` na app (book_page já vem na lista).
- **Pesquisa nova (14 nov, pedido do Tiago; A na v232, B na v233, C na v236).** Dados: 1923 cânticos, 1,3 MB de
  letras → índice em memória na função `conteudo` (não precisa de Postgres). Motor único em `busca.js` (raiz do repo),
  usado pela função (publicada com `busca.js` ao lado: `import './busca.js'`) e pela app (modo demo e funções de
  tolerância a erros). Camadas: palavra exata 1 · variante ortográfica PT/IT/LA/ES (ph/f, th/t, y/i, j/i, k/c, h mudo,
  letras dobradas) 0,9 · início de palavra 0,75 · erro de 1–2 letras 0,6 (Levenshtein); frase exata +0,5; termos pesados
  por raridade; trechos de ≤7 palavras com `marks` (palavras a realçar). Identificação pelo som: palavras ouvidas
  corrigidas para as do índice antes da correspondência. Medido com os dados reais: índice 150 ms, pesquisa 3–19 ms.
  Muitas pessoas ao mesmo tempo (pedido do Tiago): títulos, números e páginas resolvem-se no telemóvel (sem servidor);
  no servidor, resultados partilhados 60 s por pesquisa (filtro do perfil depois), cache de sessão (60 s), grupos (60 s)
  e folhas ativas (30 s), registo do limite sem atrasar a resposta. Limite de pesquisa 200/h, 1000/dia; números e
  pesquisas < 3 letras não vão ao servidor. Sem rede: aviso «a pesquisa só procura nos títulos, autores, números e páginas».
  B (v233): texto dos PDF em `song_texts` (`supabase/texto-pdf.sql`; RLS sem políticas, só a chave de serviço lê),
  uma linha por song_files.path (nos livros, o recorte `#p=…&c=…`). Função `pdf-texto` (OIDC do GitHub, audiência
  `cancioneiro-pdf`, só do workflow `texto-pdf.yml`; op list / save; retira textos de ficheiros que já não existem).
  Action «Texto dos PDF» (`tools/pdf/texto.mjs`, diária 07:20 UTC e a pedido com «minutos»): livros primeiro;
  pdftotext no recorte, OCR tesseract (por/ita/spa/eng/fra/lat) quando quase não há texto; limpeza de símbolos de
  música, acordes e letras soltas; sílabas com hífen guardadas também juntas. Pára aos 70 min e continua no dia
  seguinte. A `conteudo` junta este texto ao índice (linhas `pdf`, depois da letra; field 'pdf' nos resultados, a app
  mostra «Na partitura: …»; o perfil Cancioneiro não recebe trechos de partituras) e refaz o índice quando chega texto.
  Verificação (14 nov): a camada de texto dos livros nem sempre coincide com a imagem (o recorte de «Non Nobis»
  apanhava a Salve Regina): cada recorte é lido também por OCR e a camada de texto só vale se disser o mesmo. Alguns
  recortes guardados em song_files estão mesmo errados (mostram outro cântico, ex.: «Father and Son» mostra
  «Everybody needs somebody»): a `conteudo` só usa o texto a partir da linha com o título e, se o cântico tem letra,
  só se coincidir com ela (≥30%); sem letra e sem título no recorte, não usa.
  Valor: 761 cânticos (sobretudo CANTI e Songbook) só tinham um marcador em vez da letra.
  Primeira extração completa (14 nov, 25 min): 1882 ficheiros — 1709 recortes com camada de texto, 41 por OCR
  (camada desalinhada), 10 sem texto legível; 122 partituras soltas. 779 dos 784 cânticos sem letra passaram a ter
  texto pesquisável. Índice com PDF: 273 ms a construir, 36 mil palavras; pesquisas 2–90 ms.
  Ferramenta (14 nov): Action «Texto dos PDF» com a entrada «localizar» = slugs → `tools/pdf/localizar.mjs` (op
  `locate` da pdf-texto) lê por OCR as páginas p−1…p+1 e regista só coordenadas dos grupos de linhas com palavras da
  letra (e do título). Corrida de 14 nov (run 43649599980): erros claros — padre_claudio_chieffo (p80: coluna errada,
  letra em col1 0,076–0,670, título 0,036), minha_luz (p399: título 0,218, letra 0,257–0,554; o recorte começa em
  0,299 e vai a 0,954), la_smortina (p100: letra 0,277–0,347, recorte 0,382–0,570), vero_amor_e_gesu (p35 CANTI:
  letra 0,471–0,552, recorte 0,659–0,787); vários parecem bem (a letra está dentro do recorte: outra língua/versão);
  os de inglês com palavras comuns (father_and_son, all_of_me) são ambíguos só com coordenadas. Não se corrigiu nada às
  cegas: à espera do Tiago (revisão visual — ex.: ecrã de Maestro com a página, o recorte atual e o proposto).
  **Revisão dos recortes (v237, 15 nov, decisão do Tiago: ecrã de revisão + corrigir os claros + folha para Maestros):**
  tabela `crop_reviews` (`supabase/recortes.sql`; só service_role): 27 recortes (os 26 + vero_amor_e_gesu CANTI p35),
  com `proposed` (father_and_son, vorrei p277) e `previous` (os corrigidos). Corrigidos e confirmados pelo texto:
  padre_claudio_chieffo (p80, coluna errada; 60% da letra) e minha_luz (p399; título no recorte). Tentados e repostos
  (0% da letra — o localizador engana-se com palavras comuns): la_smortina p100, vero_amor_e_gesu p35.
  Ops da conteudo (lvl ≥ 3): `crops` (pendentes), `croppages` (páginas atual/anterior/proposto ±1, conta no limite
  file), `cropset` {id, path?} (valida livro, slug, 1–4 partes, páginas perto das atuais, frações; muda
  song_files.path; marca feito). Na app: caixa amarela «Recorte do livro a rever» na página do cântico (Maestro+),
  diálogo com as páginas (atual laranja tracejado, proposto verde --app-brand, anterior pontilhado, desenhado na cor do
  perfil; dois toques por parte, até 4): Manter / Usar o proposto / Repor o anterior / Usar o desenhado. Demo: exemplo
  no Amazing Grace. Folhas por publicar (só Maestro/Gestor) «Rever recortes dos livros (1/3, 2/3, 3/3)» com os 24
  cânticos (máx. 10 por folha), até 15 dez. Recorte mudado → o texto do PDF é refeito pela Action seguinte.
  Lista original dos suspeitos:
  alguns são outra versão/língua (legítimos), outros mostram mesmo outro cântico (ex.: father_and_son). A app mostra
  esses recortes como «Partitura». Lista (slug, livro, página):
    ave_regina_coelorum_gregoriano (songbook p.196); gloria (canti2024 p.68); lauda_sion_salvatorem_gregoriano
    (songbook p.191); magnificat_monjas_trapistas_vitorchiano_silva (canti2024 p.43);
    minha_luz_maria_teresa_noronha (canti2024 p.399); o_sanctissima_canto_siciliano (canti2024 p.38);
    padre_claudio_chieffo (canti2024 p.80); rock_my_soul_espiritual_negro (songbook p.48);
    sigh_no_more_mumford_sons (canti2024 p.343); timoneiro_paulinho_viola (canti2024 p.331);
    vent_fin_musica_tradicional_francesa (songbook p.265); vero_amor_e_gesu (songbook p.203); viva_la_compani
    (songbook p.238); viva_la_compani (canti2024 p.163); vorrei_francesco_guccini (canti2024 p.88);
    vorrei_francesco_guccini (canti2024 p.277); vuestra_soy_teresa_avila_canto_venezuelano (songbook p.285);
    old_time_religion (songbook p.47); alecrim_popular_portuguesa (canti2024 p.52); all_of_me (songbook p.82);
    an_austrian_went_yodeling (songbook p.85); father_and_son (songbook p.102); gs_cha_cha_cha (songbook p.216);
    miserere (canti2024 p.48); adios_con_el_corazon (songbook p.266); la_smortina (canti2024 p.100) Os livros têm camada de texto
  (rápido); as partituras soltas são mais ruidosas (vozes separadas por sílabas).
  C (v236): texto ao vivo na identificação pelo som (só na nuvem; poucas pessoas têm o reconhecimento, os limites do
  Groq não preocupam): o áudio ouvido até ao momento vai ao Groq aos 2 s e depois a cada 2 s (um pedido de cada vez),
  até 15 s; o texto aparece logo em #listen-text (antes da correspondência) e o estado diz «A ouvir… parece «Título»»
  (score ≥ 0,2); pára quando um cântico se destaca (regra de antes). Com o modelo do telemóvel fica o ritmo antigo
  (8 s e 10 s). Limite da op match na conteudo: 200/h, 1000/dia (eram 30/150; cada audição faz até ~7).
- Publicar `conteudo`: enviar `index.ts` **e** `busca.js` (da raiz) no mesmo deploy (ver «Ambiente e ferramentas»).
- v234 (achado da sessão de testes, SEG-39): a identificação pelo som também não dá trechos de partituras ao perfil
  Cancioneiro (busca.match devolve field 'pdf'|'lyrics'; a conteudo filtra como na pesquisa).
- v235 (pedido do Tiago): enquanto se espera pelo servidor, o título da pesquisa diz «A procurar…» em vez do número
  de resultados (a lista mostra já o que o telemóvel encontrou); o número aparece quando o servidor responde. Números,
  pesquisas curtas, sem rede ou com o servidor em erro: o número aparece logo (`searchLyricsRemote` devolve se espera;
  `lyricFailed` guarda as que falharam, limpo ao voltar a rede e ao mudar de perfil).
- **Eventos (v238, pedido do Tiago, 15 nov): muitas pessoas a abrir, pesquisar e descarregar o mesmo ao mesmo tempo.**
  Lista de cânticos (~1,1 MB, refeita pela base de dados a cada abertura e a cada regresso à app depois de 5 min): agora
  `catalog_version` (`supabase/catalogo-versao.sql`; uma linha, gatilhos por instrução em songs, song_sources,
  song_tags e song_files sobem `v`); a app lê só esse número e só descarrega a lista se mudou (`cancioneiro.songs.v2.versao`).
  Folhas ativas e Preferidos ao abrir: ops novas da conteudo `songs` {slugs ≤60} (letras) e `files` {paths ≤60}
  (endereços de 1 h; livros por página), com as regras dos ops song/file (cânticos de folhas ativas sem limite);
  ~25 pedidos por telemóvel passam a 2–3. Limites: registo de uso de cada pessoa 60 s em memória por instância
  (`logRows`), escrita em lote sem atrasar a resposta (`limitMany`). (A espera de 3–23 s ao acaso antes da pré-descarga foi
  retirada na v240 a pedido do Tiago: não pode parecer que a app está lenta durante um evento.) Já existiam: cache de resultados de pesquisa 60 s, títulos/números/páginas no telemóvel, caches de sessão,
  grupos e folhas na conteudo. Testado com a função a correr localmente (Deno, `npx deno`) contra um Supabase falso.
- v239 (achado alto da sessão de testes, EST-06): a lista de /rest/v1/songs depende de quem pede (RLS «leitura
  familia»: perfil da conta; no perfil Cancioneiro, os cânticos das folhas ativas para o Cancioneiro). A chave guardada
  com a lista (`cancioneiro.songs.v2.versao`) passa a ser versão | conta | perfil da conta | (perfil Cancioneiro) folhas
  ativas para o Cancioneiro com os seus cânticos (`listKey`); `recheckList()` volta a pedir a lista quando a chave muda
  depois de atualizar as folhas (ao abrir e ao voltar à app) ou quando o perfil da conta muda.
- v240 (Tiago, 15 nov: nada de esperas propositadas — num evento o coro já está a cantar): pré-descarga 1 s depois
  de carregar as folhas (sem espera ao acaso); ao abrir uma folha, as letras dos seus cânticos que faltam vêm logo num
  só pedido (`warmSheet`, op songs). **Regra: nunca atrasar de propósito o que a pessoa vê para poupar o servidor.**
- v241 (nota da sessão de testes): letras em lote só por `songsBatch` (pré-descarga e folha aberta), que não volta a
  pedir cânticos que já estão a vir noutro lote (`batching`) ou num op song (`pending`).
- v242 (Tiago, 15 nov): nas páginas inteiras de um livro («Ver a página inteira» / «Ver as páginas inteiras»), contorno
  na cor --accent à volta das partes que são a «letra do cântico» (os recortes dessa página; `outlineCrops`); na vista
  de um só livro, botão «Ver só a letra do cântico» para voltar ao recorte.
- v243 (Tiago, 15 nov): zoom no diálogo «Rever recorte» — dois dedos ou − / + (100–400%); a zona das páginas
  (.crop-pages, máx. 58dvh) desliza nos dois sentidos e tem `touch-action: pan-x pan-y` (o zoom é dela, não da página);
  mantém o ponto entre os dedos; redesenha as páginas com mais resolução 300 ms depois (máx. 2400 px de largura); os
  dedos a levantar no fim do gesto não contam como canto (400 ms). Testado no ?demo (botões, desenho a 225% com as
  frações certas, beliscão simulado com TouchEvent).
- v244 (desvio apontado pelo design): os − / + do zoom passam a ser o botão de símbolo existente (.icon-btn, --hit ×
  --hit, sem contorno, --accent, fs-ui 700), como A− / A+. Decisões do Tiago (15 nov) sobre a caixa «Recorte do
  livro a rever»: verde fixo do proposto aprovado; maiúsculas → seguir/definir no design system (pedido ao design; à
  espera da especificação dele para aplicar).
- v245 (Tiago, 15 nov): contorno da «letra do cântico» nas páginas inteiras em verde (--app-brand, fixo); quando a letra
  continua noutra coluna/página, a linha de baixo da parte fica tracejada e a de cima da continuação também. No visor
  de partituras, Maestro/Gestor com o cântico em revisão: «Rever recorte» por baixo das páginas (`addCropReview`);
  depois de decidir, o visor fecha (mostrava o recorte antigo).
- v246 (Tiago, 15 nov): cropset — quando o cântico deixa de ter recortes por rever, a conteudo tira-o das folhas
  «Rever recortes dos livros*» e apaga a folha que fique vazia (devolve songDone, removedFrom, deleted); a app, se o
  cântico foi aberto de uma dessas folhas, volta a ela (ou à seguinte, se ficou vazia; sem nenhuma, à página inicial).
  A caixa «Recorte do livro a rever» aparece também com o cântico aberto dentro de uma folha. Os 2 já confirmados antes
  (adios_con_el_corazon, alecrim_popular_portuguesa) foram tirados das folhas por SQL.
- v247 (Tiago, 15 nov): cântico aberto de uma folha de revisão (`isRevCol`: título «Rever recortes dos livros…», por
  publicar, sem autor) abre logo o diálogo de revisão (uma vez por abertura; `autoRev`, limpo ao voltar a uma lista);
  decidir ou cancelar volta sempre à folha (`backToRevSheet`; se a folha já não existe, a seguinte; sem nenhuma, #/).
- «Vuestra soy» (Tiago, 15 nov: são dois cânticos — «para Vos nací» e «pues me criasteis»): o CANTI p.35 tem os dois
  (pues me criasteis em cima, para Vos nací em baixo, coluna da direita). A entrada «Vuestra» (nº 1077, só CANTI, sem
  letra, língua «it») era o «pues me criasteis» do CANTI: ficheiro, fonte e etiqueta passaram para o nº 449
  (vuestra_soy_pues_me_criasteis_teresa_avila_rafael_andreo) e o 1077 foi apagado. Revisões pendentes: 449 (proposto
  p35 col. direita 0,04–0,655) e 450 (o recorte atual 0,66–0,951, confirmar); folha nova por publicar «Rever recortes
  dos livros (Vuestra soy)». As folhas 1/3 e 3/3 já acabaram (revistas pelo Tiago); fica a 2/3 com 9.
- **Revisão dos recortes concluída (Tiago, 15 nov):** as 29 revisões (27 + os dois «Vuestra soy») estão «feito»; as
  folhas «Rever recortes dos livros» apagaram-se ao ficar vazias. Os recortes mudados foram relidos pela Action «Texto
  dos PDF». O código de revisão (crop_reviews, ops crops/croppages/cropset, caixa e diálogo) fica para futuras
  revisões: para pôr um recorte em revisão, inserir em crop_reviews e acrescentar o cântico a uma folha por publicar,
  sem autor, com título «Rever recortes dos livros…».
- **v248 — rascunhos de letra só para Maestros (Tiago, 15 nov).** `supabase/rascunhos.sql`: songs.lyrics_draft,
  draft_note, draft_at (sem grant a authenticated — songs só tem grants por coluna). Migração: os 61 rascunhos que
  estavam na letra pública (1.ª linha «(rascunho…» / «(texto litúrgico…») passaram para lyrics_draft; a letra pública
  voltou a «(letra por transcrever)». Mais 5 novos (Hossana eh — o ficheiro do Drive é vídeo MP4, agora aceite pela
  cc-transcribe —, 3 Aleluias, Deus é Amor): 66 rascunhos. conteudo: op song e songs devolvem `draft` a lvl ≥ 3; op
  `drafts` (lista dos slugs); op `draft` {slug, action publish|discard} — publicar grava a letra revista em lyrics_edit
  com edited_by (Repor original volta ao «por transcrever») e limpa o rascunho; 409 se já não houver rascunho. Rascunhos
  fora da pesquisa. App: caixa amarela «Rascunho de letra — só Maestros» na página do cântico (nota da origem, o texto,
  «Rever e publicar» → editor `#editor` pré-preenchido em modo rascunho; «Descartar» com confirmação); entrada
  «Rascunhos de letra (N)» no topo do menu Coleções (Maestro+, só com rascunhos). Cache de letras: entradas pedidas
  como Maestro marcadas `m` (as antigas são pedidas de novo).
  Por transcrever sem fonte possível aqui: 29 só com ligação do YouTube (descarregar o áudio do YouTube não é
  permitido), «No caminho encontrei-te» (gravação sem letra percetível), «Deixa a luz do Céu entrar» e «Aleluia
  (Chepponis)» (sem fonte), «Si los hombres» (identificada, gravação ilegível).
- **v249 — letras do CANTI do librone (Tiago, 15 nov: opção «usar libronedeicanti.it» e publicar já).** O texto dos
  PDF do CANTI não servia para mostrar (linhas cortadas a meio da página, primeiras linhas perdidas, ~25% de títulos
  diferentes). O site https://www.libronedeicanti.it/ (rede do ambiente: www.libronedeicanti.it e libronedeicanti.it,
  acrescentados a 15 nov) tem `indice.js` (1492 cânticos: id, título, autores) e `testi.js` (letra de cada um, sem
  acordes nem estrofes). Ligados 740 dos 750 cânticos do CANTI que só tinham «letra no livro» (727 pelo título, com o
  texto do PDF a confirmar ≥ 0,3; 13 só pelo texto ≥ 0,5); estrofes recuperadas das linhas em branco do texto do PDF
  (436 com estrofes; 304 num só bloco quando o alinhamento não era seguro). Letra em songs.lyrics com 1.ª linha
  «(letra do librone dei canti — libronedeicanti.it)». Ligações cântico → id do librone em
  `tools/librone/ligacoes.json` (sem letras). Sem correspondência (10): sobretudo entradas que são títulos de secção
  do CANTI importados como cânticos («Brunori Sas», «Cesare Cremonini», «Lucio Dalla», «Giorgio Gaber», «Jovanotti»,
  «Mina») e That lonesome road, A questo punto, El Ebro, Dio a l’ommo. App: chave da cache de letras passa a
  `cancioneiro.letras.v2.` (a antiga é apagada uma vez, para os telemóveis voltarem a pedir as letras).
  Extração dos PDF dos livros: agora por linhas inteiras (pdftotext -bbox-layout) e com separação de estrofes.
- **v250 — «Librone dei canti» como fonte (Tiago, 15 nov: opção 2, «do your best to break verses — show them fully
  for coro (same as Coros & Companhia)»).** `supabase/librone.sql`: fonte `librone` em song_sources (ref = id no site;
  página https://www.libronedeicanti.it/canti/<id>.html), secções em song_tags grp «Librone dei canti» (as 7 do CANTI),
  job `sync-librone`, log `librone_sync_log`, pg_cron segunda 06:45 UTC. Os 1492 cânticos do site ligados (os dois
  Magnificat do site são cânticos novos, não o de Taizé); 360 cânticos novos importados (cancioneiro=false,
  approved=true: do perfil Coro para cima, como os do Coros & Companhia; números 1960–2319), língua pela secção/subsecção do site
  (stranieri) ou pelas palavras. Letras: 1.ª linha «(letra do librone dei canti — libronedeicanti.it)»; estrofes pelo
  divisor `supabase/functions/sync-librone/strofe.js` (refrão = bloco repetido; fins de frase + linha com maiúscula;
  estrofes de tamanho regular; sem pontuação, só divide em 4 se o n.º de linhas for múltiplo de 4) — 287 do CANTI que
  estavam num só bloco foram divididos; ficam num bloco só ~30. Preenchidas também «La fiesta» (Coro) e «That lonesome
  road» (CANTI). Função `sync-librone` (deploy com strofe.js ao lado): acrescenta secções; atualiza a letra se o site
  mudou e a do Cancioneiro ainda é a do librone (1.ª linha) sem edição de Maestro; cânticos novos no site e os que
  saem só por email. App: SOURCES.librone, livro «Librone dei canti» (gaveta), secções em BOOKS (id lc), temas de
  «Todos os cânticos» incluem as secções do librone, ligação «Librone dei canti» (↗) junto às partituras do cântico.
  Lista de cânticos pede `song_sources(source,ref)`.
  As 6 entradas do CANTI que eram títulos de secção («Brunori Sas», «Cesare Cremonini», «Lucio Dalla», «Giorgio
  Gaber», «Jovanotti», «Mina») foram apagadas a 15 nov (Tiago: «yes, delete them»; não estavam em folhas nem favoritos).
- **v251 (15 nov).** (1) Letras do librone a partir das páginas dos cânticos (canti/<id>.html: `window.PAGINA.dati.b` =
  estrofes → linhas → [acorde, texto, refrão]; `capo`; `l` = língua, sem = italiano — falha em alguns cânticos não
  italianos; `tr` = tradução italiana): 1085 letras refeitas como no site (982 com acordes, refrões marcados,
  capotasto na 1.ª linha), 199 traduções italianas acrescentadas onde não havia. Divisor em
  `supabase/functions/sync-librone/pagina.js` (a sync-librone usa-o quando o texto muda; o strofe.js fica de reserva).
  Chave da cache de letras → `cancioneiro.letras.v3.`. (2) Verificação de consistência (Tiago: «verify and fix all
  duplicates», «always preserve as much existing info in each song»): 20 duplicados fundidos (função pg_temp.fundir:
  fica a letra mais rica — edição > com acordes > outra > librone > marcador; a outra vai para song_edits com
  edited_by «fusão de duplicados (<slug>)»; fontes, etiquetas, ficheiros, folhas, favoritos, partilhas, histórico,
  recortes, textos dos PDF, pastas do Drive e versões passam para o que fica; autor, tradução, página, partitura e
  direitos copiados se faltarem). Inclui os 5 duplicados criados pela importação do librone (Kumbaya, My Bonnie,
  Il campanello, O ninine, I' te voglio bene assaje) e El Ebro (CANTI) → El Ebro guarda silencio. «O ninine» (CANTI)
  tinha a letra de «Quel mazzolin di fiori»: corrigido. Não são duplicados (texto partilhado, cânticos diferentes):
  Desde toda a eternidade / Avé Maria (Decha); Tantum ergo / Veneremos adoremos; Magnificat (Vitorchiano) / Feliz és
  Tu; Nel primo chiarore / Liberati dal giogo; Ave Maria Victoria / gregoriano; Luz terna / Luz terna (hino); I still
  haven't found / I saw her standing there. Línguas corrigidas em ~45 cânticos; 9 marcados com acordes sem os terem.
  (3) «Editar cântico»: sem letra («por transcrever» / «no livro») e com rascunho, a letra vem preenchida com o
  rascunho e «Guardar» publica-o (op draft publish).
- **v252 (15 nov, Tiago: «yes»).** Songbook: 155 cânticos tinham na 1.ª estrofe uma linha de créditos (autor e ano,
  «(p. N)» / «(b N)» = página da versão noutra língua / do CANTI, «1st q» = 1.ª nota, capotasto, «From Friuli»…):
  passou para songs.author (junta ao autor que houvesse) e saiu da letra; letra anterior em song_edits (edited_by
  «créditos do Songbook passados para o autor»). Ficaram como estavam: Lauda Sion, Red River Valley, Wabash
  Cannonball (a 1.ª linha é letra). Cache de letras → `cancioneiro.letras.v4.`.
- **v253 (15 nov, decisões do Tiago via sessão design).** Caixa .crop-bar segue a regra 15 das caixas amarelas
  (rótulo «Recorte a rever» / explicação / botões); recorte proposto na janela «Rever recorte» e contorno da letra nas
  páginas inteiras passam à cor do perfil (--accent; deixam de usar --app-brand).
- **v254 (15 nov, relatório de testes v252).** FUN-85: no visor de um livro sem recorte (página inteira, sem &c=),
  o Maestro passa a ter «Rever recorte». INT-14: os 120 cânticos do librone em «Canti stranieri» sem categoria
  receberam etiqueta Tema (Pop/autor 63, Populares 46, Espirituais 6, Movimento 4 — Cocagnac e In cammino —,
  Liturgia 1 — Sovet prevecnyi); línguas: ru (4), cu (1), sw (1), de (1), xx (1). As secções do librone contam como
  as do CANTI nas regras dos temas (app.js TEMAS).
- Tudo publicado até à v254 (conteudo versão 45, pdf-texto versão 3, cc-transcribe com gravações do bucket); design, testes e cópia avisados. FUN-71 re-testado na v230: ok (4 perfis × 3 tamanhos). Última corrida completa:
  v229 (234 ok, 1 falha corrigida na v230; COM-02 WebKit por correr).
- Letras (15 nov, Tiago: «faz o que puderes»): os 13 «por transcrever» do Coro — 12 com rascunho em songs.lyrics
  (1.ª linha diz a origem; «(?)» = palavras incertas): Kyrie e Santo (1) com o texto litúrgico; hinos de Laudes de
  domingo e quinta-feira transcritos inteiros, de segunda e sexta só a 1.ª estrofe (é o que está na gravação); Jesus,
  meu Rei (gravação + partitura); Eu não vim para ser servido (gravação + partitura, 1 Cor 13, partes incertas);
  Conta-me outra vez, La fiesta, Os bravos (trechos). Si los hombres fica «por transcrever» com a identificação
  («Si los hombres han llegado hasta la luna», Gilberto Santa Rosa — canção comercial, não se copiou de sites de
  letras). Aleluia (Chepponis): sem gravação nem partitura. Transcrições em cc_transcripts (função `cc-transcribe`,
  agora também com { slug, path } para gravações do bucket; pedido em job_requests 'cc-transcribe').
  Coros & Companhia: os 37 rascunhos continuam a rever (tirada uma linha «Aplausos»); os 37 «por transcrever» só têm
  ligações externas (YouTube / Drive deles) — não há nada que se possa transcrever aqui.
  `conteudo`: a marca do cache das letras inclui catalog_version.v (letras mudadas por SQL sem updated_at ficavam por
  ver até a função reiniciar).
- Joana Paulo Pardal (Maestro) estava sem grupos; acrescentada a todos os 5 grupos a pedido do Tiago (15 nov).
- À espera do Tiago: nada. Adiado: envio de folhas por email (falta domínio verificado no Resend; ver acima).
- **Segunda 9 nov, depois do drive-sync (06:15 UTC)**: drive-sync v10 (8 nov) segue atalhos; o atalho «Sicut cervus -
  Palestrina» (missa/) deve vir no email como pasta nova. Ver em drive_files para onde aponta e o que tem, verificar se
  corresponde a um cântico existente; se não, criar o cântico (regras «Drive do Coro → app»; texto de domínio público).
- Permissão desta máquina: `.claude/settings.json` (fora do repo) deixa passar o `curl` de publicação de funções; numa
  máquina nova volta a ser preciso pedir ao Tiago.
- A sessão de cópia só aceita autorizações do Tiago dadas diretamente a ela (as reencaminhadas daqui não contam).
- Ajudas da sessão que não estão no repo: `q.sh` no rascunho (ver «Ambiente e ferramentas»: recriar com o curl da API).
- Regras dadas em conversa e já fixadas aqui: perfis hierárquicos (8); avisar o design de toda a mudança de interface;
  nunca tirar cânticos/ficheiros da app; verificar sempre correspondências antes de criar cânticos; o Gestor vê todas as
  folhas; testes só com ordem do Tiago (exceto a semanal).

## Primeira tarefa de uma sessão recriada
Ler este ficheiro, `docs/MANUAL.md`, `docs/AMBIENTE.md` e o histórico recente (`git log -30`); confirmar com
`node tools/theme/build.mjs --check`; mandar uma mensagem curta às três sessões acima (ou recriá-las a partir de
`docs/sessoes/`) a dizer que és a nova sessão principal e o teu id; responder ao Tiago com o estado.

## Consulta: cânticos sem categoria em «Todos os cânticos»
```sql
select s.slug, s.title, s.language from songs s
where s.approved is not false and s.language <> 'la' and s.version_of is null
  and not exists (select 1 from song_tags t where t.song_slug = s.slug and (
    t.grp = 'Tema' or t.grp = 'Coro CLU — momento'
    or (t.grp = 'Coro CLU' and t.tag in ('Para a Missa', 'Para Gestos', 'Outras'))
    or (t.grp in ('CANTI 2024', 'Librone dei canti') and t.tag in ('Canti per la liturgia', 'Canti della nostra storia',
        'Canti per bambini', 'Canti popolari regionali', 'Canti di montagna', 'Canzoni italiane'))
    or t.grp = 'Coros & Companhia'
    or (t.grp = 'Cancioneiro EJNS' and t.tag in ('Kyrie', 'Aclamação ao Evangelho, Aleluia e Glória', 'Santo', 'Pai Nosso',
        'Cordeiro de Deus', 'Músicas a Maria', 'Natal'))
    or (t.grp = 'Songbook' and t.tag in ('Hymns', 'Latin songs', 'Spirituals', 'Italian folk songs', 'Troubadour-songs',
        'African songs', 'Brasilian songs', 'Rock – pop – folk'))))
order by s.title;
```
