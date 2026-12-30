// Ficheiros do Design System «Cancioneiro» (artefacto claude.ai) a partir do repositório:
//   design/tokens.json  → project/tokens.json (cópia, com meta.source)
//   styles.css (secção COMPONENTES) → project/components/bundle.css, para as pré-visualizações usarem o CSS real da app
//   + README (regras e exceções), um cartão por componente e a capa.
// Os valores vivem em design/tokens.json; este script só os espelha. Uso: node tools/screens/design-system.mjs [sha]
//   → design/artefactos/sistema/project/… (o espelho do artefacto no repositório; publicar com root=design/artefactos/sistema)
// O índice project/design-system.json não é gerado aqui (tem o lastChange e o registo do logo): editar à mão e enviar no fim.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(ROOT, 'design', 'artefactos', 'sistema', 'project');
fs.rmSync(path.join(OUT, 'components'), { recursive: true, force: true }); // os cartões são todos gerados; o índice fica
const w = (p, s) => { const f = path.join(OUT, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const sha = process.argv[2] || '';

// ---------- tokens ----------
const tokens = JSON.parse(fs.readFileSync(path.join(ROOT, 'design/tokens.json'), 'utf8'));
const version = (fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/APP_VERSION = '[^']* v(\d{3})'/) || [])[1];
tokens.meta = { ...(tokens.meta || {}), source: 'github', repo: 'tiagomota23/cancioneiro', ref: `main${sha ? '@' + sha : ''}`, paths: { tokens: ['design/tokens.json'], css: ['theme.css (gerado)', 'styles.css'] }, synced: new Date().toISOString().slice(0, 10), app: version ? 'v' + version : undefined };
w('tokens.json', JSON.stringify(tokens, null, 1) + '\n');
const fs_ = Object.fromEntries(tokens.type.groups.flatMap(g => g.styles).map(s => [s.name, s.fontSize]));
const col = Object.fromEntries(tokens.color.tokens.map(t => [t.name, t.value]));
const light = n => typeof col[n] === 'string' ? col[n] : col[n].light;

// ---------- bundle.css: a ponte entre as variáveis do Design System e as da app + a secção COMPONENTES de styles.css ----------
const styles = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
const i = styles.indexOf('COMPONENTES');
if (i < 0) throw new Error('styles.css sem a secção COMPONENTES');
const comp = styles.slice(styles.lastIndexOf('/*', i));
const alpha = tokens.alpha?.tokens || [];
const bridge = `/* Cancioneiro — ponte para as pré-visualizações (gerado por tools/screens/design-system.mjs; não editar aqui).
   As cores, raios, tamanhos e espaçamentos vêm de tokens.css (este Design System) com os mesmos nomes que a app usa.
   Os tamanhos de letra são fixados aqui a partir de tokens.json: uma mudança de tamanho no Design System
   aparece nestas pré-visualizações depois de chegar à app (ver README, «Como uma mudança chega à app»). */
:root {
  --sans: var(--font-sans); --serif: var(--font-serif);
${Object.entries(fs_).map(([k, v]) => `  --${k}: ${v};`).join('\n')}
  --light-accent: ${light('accent')};
${alpha.map(t => `  --a-${t.name}: var(--${t.name});`).join('\n')}
}
.ds { font-family: var(--sans); color: var(--text); }
${alpha.length ? `.ds { ${alpha.map(t => `--${t.name}: color-mix(in srgb, var(--${t.base}) var(--a-${t.name}), transparent);`).join(' ')} }` : ''}
:where(.ds) button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
.ds dialog { position: static; display: block; margin: 0; padding: 18px 20px; border: 0; border-radius: var(--radius-lg); background: var(--surface); color: var(--text); max-width: 100%; box-sizing: border-box; }
.ds .brand-bg { background: linear-gradient(180deg, var(--brand), var(--brand-deep)); color: var(--on-brand); padding: 14px; border-radius: var(--radius); }
.ds .row, .ds.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.ds .col, .ds.col { display: flex; flex-direction: column; gap: 10px; }
.ds .lbl { font: 700 var(--fs-caps)/1 var(--sans); letter-spacing: var(--ls-caps); text-transform: uppercase; color: var(--text-faint); margin: 6px 0 2px; }
`;
// regras de componentes fora da secção COMPONENTES que os cartões também mostram
// (regras de uma ou mais linhas; prefixo = início do seletor)
const EXTRA = ['.list-title .list-kicker', '.google-btn', '.login-inapp', '.inst-'];
const extra = (() => { const out = []; let on = false;
  for (const l of styles.slice(0, styles.lastIndexOf('/*', i)).split('\n')) {
    if (!on && EXTRA.some(x => l.startsWith(x)) && l.includes('{')) on = true;
    if (on) { out.push(l); if (l.includes('}')) on = false; }
  }
  return out.join('\n'); })();
w('components/bundle.css', bridge + '\n' + comp + (extra ? '\n/* Fora da secção COMPONENTES */\n' + extra + '\n' : ''));

// ---------- componentes: guia + pré-visualização com as classes reais da app ----------
const x = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const pen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const share = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 13v7h14v-7"/></svg>';
const C = {
  Botoes: { group: 'Ações', h: 260, title: 'Botões',
    readme: `Botões de ação: pílula, letra Lato, sem maiúsculas, em dois tamanhos e três cores.

- **Normal** — altura \`--h-btn\`, \`--fs-ui\` 400, espaço 0 18 px. Classes: \`dialog form button\`, \`.edit-actions button\`, \`.info-actions button\`, \`.tour-next\`, \`.sn-gen-btn\`.
- **Pequeno** — altura \`--h-btn-sm\`, \`--fs-small\` 700, espaço 0 14 px — **só em linhas densas**: listas da gestão, barra «por aprovar» (\`.pend-bar\`) e o botão «✎ Editar folha» / «Editar cântico» (\`.edit-bar .edit-btn\`; sobre a cor da marca, contorno \`--on-brand\`). No resto, sempre o botão de 40 px (\`.edit-bar\` incluída).
- **Cores** — destaque (cheio, \`--accent\` / \`--on-accent\`); secundário (\`.ghost\`: \`--surface\` com contorno e texto \`--accent\`); perigo (\`.ghost.danger\`, \`.ghost-btn\`, \`.adm-no\`, \`.adm-del\`: contorno \`--danger-border\`, texto \`--danger\`). Confirmar apagar: fundo \`--danger\`.
- **Variantes de contexto** — «Apagar» na janela Editar folha é cheio de perigo (\`.edit-actions button.danger-fill\`: \`--danger\` / \`--on-accent\`), a pedido do Tiago; «Publicar» numa folha por publicar é cheio amarelo (\`.edit-btn.col-pub\`: fundo e contorno \`--pending-bg\`, texto \`--pending-ink\`, 700) — é ele que assinala a folha por publicar, sem etiqueta. Numa folha publicada, esse lugar é do «Partilhar», cheio branco sobre a marca (\`.edit-btn.col-share\`: \`--on-brand\`, texto \`--brand-deep\`, símbolo à esquerda).
- **Confirmações que apagam ou deitam fora** (Apagar, Remover, Retirar, Recusar, Sair sem guardar, Repor…): o botão de confirmar é cheio de perigo (\`.danger-fill\`, borda \`--danger\`). As outras confirmações usam o botão de destaque. Na caixa «por aprovar», Recusar é cheio de perigo (\`.edit-btn.danger-btn\`) e Aprovar usa \`--light-accent\` (a caixa é clara também no modo escuro).
- Nunca em maiúsculas; nunca outro raio que não \`--pill\`. Exceção: o botão «Entrar com Google» segue as regras da Google.`,
    html: `<div class="ds col"><dialog open><form class="row" onsubmit="return false"><button>Guardar</button><button class="ghost">Cancelar</button></form><div class="edit-actions row" style="margin-top:12px"><button class="ghost danger">Apagar</button></div></dialog>
<div class="pend-bar row"><button class="edit-btn">Aprovar</button><button class="ghost-btn">Recusar</button></div><div class="brand-bg" style="padding:0"><ul class="rows" style="list-style:none;margin:0;padding:0"><li class="col-edit-bar"><p class="edit-bar"><button class="edit-btn">Editar folha</button></p></li></ul></div></div>` },
  BotoesSimbolo: { group: 'Ações', h: 150, title: 'Botões de símbolo',
    readme: `Botões só com símbolo: área de toque de \`--hit\` (44 px), pílula, símbolo de \`--icon\` com traço \`--stroke\`.

- Ativos na cor \`--accent\`; inativos (fechar, limpar) em \`--text-faint\`.
- O «×» de fechar é sempre o símbolo desenhado (M6 6l12 12M18 6L6 18), nunca um carácter. Classes: \`.dlg-x\`, \`.search .clear\`. O «×» que apaga o texto dentro das outras caixas é outro elemento (ver Dentro das caixas).
- Na barra de topo da Gestão, o botão do perfil (\`#admin-perfil\`, \`.icon-btn.perfil-btn\`) fica no canto direito: símbolo do perfil atual em \`--accent\` sobre \`--surface\`; abre o menu de perfis.
- O «i» de informação (\`.perfil-i\`) é Marcellus 24 px 700 itálico na cor de destaque — o mesmo na barra de topo e na janela Perfil.
- Sobre a cor da marca o símbolo é \`--on-brand\` (botões do leitor \`.mini-btn\`).
- Estrela na barra do cântico (todos os perfis): contorno, ou cheia de \`--star\` quando o cântico está nos Preferidos; tocar abre «Coleções e folhas».`,
    html: `<div class="ds row"><dialog open style="position:relative;width:220px;height:60px;padding:0"><button class="dlg-x" aria-label="Fechar">${x}</button><form onsubmit="return false" style="padding:8px"><button class="perfil-i" aria-label="Informação">i</button></form></dialog>
<span class="pick-star" aria-label="Preferido">★</span>
<div class="brand-bg row"><span class="mini-btn" aria-label="Pausa">❚❚</span></div></div>` },
  BotoesTexto: { group: 'Ações', h: 120, title: 'Botões de texto',
    readme: `Ações secundárias em texto, na cor de destaque.

- \`.install-line\` — \`--fs-ui\` 400, altura mínima \`--hit\`, com símbolo de \`--icon-sm\` à esquerda.
- \`.revert-link\` — \`--fs-small\`, sublinhado, sem maiúsculas (ex.: «Entrar no Cancioneiro» no rodapé da partilha).
- \`.tour-skip\` — \`--fs-ui\` em \`--text-faint\`.
- Todas as ligações \`<a>\` dentro de janelas são \`--accent\`.`,
    html: `<div class="ds row"><button class="install-line">Adicionar a app ao ecrã principal</button><button class="revert-link">Entrar no Cancioneiro</button><button class="tour-skip">Saltar</button></div>` },
  Etiquetas: { group: 'Etiquetas', h: 110, title: 'Etiquetas',
    readme: `Etiquetas: só informação, nunca se tocam — sem contorno e sem estado de toque.

- Pílula de \`--h-chip\`, \`--fs-caps\` 700 em maiúsculas com \`--ls-chip\`, fundo da própria cor a 12% (color-mix com currentColor).
- Neutra (\`.src-chip\`, \`.moments\`): \`--ink-soft\`. Destaque (\`.src-coro_clu\`, \`.lang-chip\` — idioma atual): \`--accent\`, também com fundo suave, nunca cheio.
- Estado (\`.pend\` «por aprovar»): cheio, \`--pending-bg\` / \`--pending-ink\`. Nas listas fica na coluna da direita (\`.rows .n .pend\`), por cima de «pág. N»; na página do cântico, por cima do título (\`.pend-top\`). A folha por publicar não tem etiqueta: o botão Publicar amarelo chega.
- Tudo o que se toca é Botão, Ligação, Interruptor ou Segmentado — nunca uma etiqueta.`,
    html: `<div class="ds row"><span class="src-chip">Cancioneiro</span><span class="src-chip">Songbook</span><span class="src-chip src-coro_clu">Coro</span><span class="lang-chip">Inglês</span><span class="moments">Nossa Senhora</span><span class="pend">por aprovar</span></div>` },
  Interruptor: { group: 'Formulários', h: 170, title: 'Interruptor',
    readme: `Interruptor: uma opção que se liga ou desliga (ex.: «Cancioneiro» e «Coro» na janela Folhas).

- Linha \`.switch-row\` (role="switch", aria-checked) com altura mínima \`--hit\`; o texto à esquerda, o interruptor à direita.
- Trilho 36 × 22 em pílula: \`--border\` desligado, \`--accent\` ligado; botão de 16 px em \`--surface\`.
- Fixo (ex.: cântico do Cancioneiro original): mostra-se ligado, sem esbater.
- Desligar algo com consequências pede confirmação: a linha passa a pílula vermelha «Confirmar: retirar» (\`.switch-row.armed\`).
- Meio ligado (\`.switch-row.part\`, aria-checked="mixed"): numa linha que agrupa outras (ex.: uma origem na janela «Partituras»), quando só parte das linhas de baixo está ligada. Trilho \`--accent\` a 45% sobre \`--border\`, botão a meio. Tocar liga tudo; tocar de novo desliga tudo (decisão do Tiago, 1 dez 2026).`,
    html: `<div class="ds"><dialog open><div class="col"><button class="switch-row on" role="switch" aria-checked="true"><span>Cancioneiro</span><span class="switch" aria-hidden="true"></span></button><button class="switch-row on part" role="switch" aria-checked="mixed"><span>Livros</span><span class="switch" aria-hidden="true"></span></button><button class="switch-row" role="switch" aria-checked="false"><span>Coro</span><span class="switch" aria-hidden="true"></span></button></div></dialog></div>` },
  Segmentado: { group: 'Formulários', h: 120, title: 'Segmentado',
    readme: `Segmentado: escolher uma de várias opções que se excluem (ex.: original / tradução, idioma no ecrã de ouvir, Coro / Cancioneiro na folha).

- Altura \`--h-btn-sm\`, anel interior de 1 px \`--accent\`, pontas em pílula, \`--fs-small\` 700 sem maiúsculas; toque ≥ 44 px.
- Escolhido: cheio de \`--accent\` (texto \`--paper\` nas páginas dos cânticos, \`--on-accent\` no ecrã de ouvir).
- No cântico, o seletor de língua tem um botão por versão do mesmo cântico noutra língua (ex.: Francês | Inglês | Latim; tocar abre essa versão); se não couber, desliza na horizontal, sem barra. A tradução para português não está no seletor: é a Secção recolhida no fim da letra (v289).
- Classes: \`.lang-switch\`, \`.listen-langs\`, \`.aud-switch\`.

**Partitura** (\`.scores .pdf\`): não é etiqueta nem segmentado — é uma ligação com o símbolo de página (\`--icon-sm\`), \`--fs-ui\`, \`--accent\`, altura mínima \`--hit\`. O mesmo elemento serve as ligações para o libronedeicanti.it e para o lisboa.verbumdei.org («Verbum Dei», v323), ambas com o símbolo de ligação externa, e «Folha Vivifica» (v316). Moldura do Vivifica (\`.viv-frame\`, v316; v320: um bloco com o iframe a 601 px encolhido à largura, cortado em baixo): a folha do vivifica.pt (modo Foco) dentro da app, fundo \`--surface\`, sem contorno; na página do cântico sem letra, 78vh; no ecrã da partitura, a altura disponível; cantos \`--radius\`; por baixo, «Abrir no vivifica.pt» com o mesmo elemento e o símbolo de ligação externa (v317).`,
    html: `<div class="ds row"><span class="lang-switch"><button class="on">Latim</button><button>Inglês</button></span><div class="scores"><a class="pdf" href="#"><svg viewBox="0 0 24 24" aria-hidden="true" style="width:var(--icon-sm);height:var(--icon-sm);fill:none;stroke:currentColor;stroke-width:var(--stroke)"><path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6"/></svg>Songbook, pág. 12</a></div></div>` },
  Campos: { group: 'Formulários', h: 250, title: 'Campos',
    readme: `Campos de texto e de escolha: altura \`--h-field\`, raio \`--radius\`, contorno \`--border\`, \`--fs-field\` 400 (16 px evita o zoom do iPhone).

- Rótulo (\`.col-field\`, \`.sn-f\`, \`.sa-sec\`): \`--fs-caps\` 700 maiúsculas \`--ls-caps\` em \`--text-soft\` — sempre cinzento.
- Obrigatórios: «*» na cor de perigo a seguir ao rótulo (\`.req\`, \`--danger\`, 700); guardar desativado até estarem preenchidos.
- Marcador (placeholder) em \`--text-faint\`, maiúsculas.
- Em foco: contorno de 2 px \`--accent\` (desvio −1) e borda \`--accent\`.
- Nas janelas os campos são sempre brancos (\`--surface\`); na página de gestão usam \`--paper\` / \`--ink\` para seguir o modo escuro.
- Sobre a cor da marca (\`.novos-filtro\`): contorno \`--on-brand-outline\`, altura \`--h-btn\`.`,
    html: `<div class="ds"><dialog open><label class="col-field">Título<span class="req" style="color:var(--danger);margin-left:3px;font-weight:700">*</span><input value="Missa de domingo"></label><label class="col-field">Público<select><option>Coro</option></select></label><label class="col-field">Autor<input placeholder="Por exemplo: John Newton"></label></dialog></div>` },
  LinhasOpcao: { group: 'Formulários', h: 330, title: 'Linhas de opção',
    readme: `Escolhas dentro das janelas: cartão com raio \`--radius\`, contorno \`--border\`, fundo \`--surface\`, espaço 12 × 14 px.

- Título \`--fs-ui\` 700 em maiúsculas com \`--ls-row\`; subtítulo \`--fs-small\` em \`--text-soft\`.
- Escolhida (\`.perfil-opt.on\`): cheia de \`--accent\`, texto \`--on-accent\`.
- Classes: \`.perfil-opt\`, \`.tpl-apply\`, \`.col-pick\`, \`.perfil-admin\`, \`.tpl-edit\`, \`.admin .bo-row\` (linhas do início da Gestão: nome à esquerda, número \`.bo-n\` e seta à direita em \`--accent\`; brancas também em modo escuro, com o \`--accent\` claro).
- «Coleções e folhas» (\`#col-pick\`): rótulos \`.pick-head\` e linhas \`.col-pick\` que ligam e desligam — com o cântico: cheias de \`--accent\` com ✓ (\`.pick-ok\`, \`--icon\`); Cancioneiro original: cheia e inativa. Cada linha tem à esquerda o símbolo do menu (\`.pick-ic\`, \`--icon\`, \`--accent\`; \`--on-accent\` quando cheia): estrela cheia (Preferidos), livro (Cancioneiro), folha (folha com lápis se por publicar).
- «+ novo» (\`.col-pick-new\`): tracejado \`--border-dash\`, \`--fs-small\` 700 maiúsculas \`--ls-chip\` em \`--accent\` — o mesmo texto nas listas verdes («+ Nova folha», «+ Novo cântico»).`,
    html: `<div class="ds"><dialog open><div class="col"><button class="tpl-apply"><b>Copiar letra</b><small>Título e letra, sem acordes</small></button><button class="perfil-opt"><svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:var(--stroke)"><circle cx="12" cy="12" r="9"/></svg><span><b>Coro</b><small>Todos os cânticos e livros, com acordes</small></span></button><button class="perfil-opt on"><svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:var(--stroke)"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/></svg><span><b>Gestor</b><small>Gerir os utilizadores e os seus perfis</small></span></button><button class="col-pick-new">+ Nova folha</button></div></dialog></div>` },
  Titulos: { group: 'Letra', h: 200, title: 'Títulos',
    readme: `Títulos de janelas e de páginas: \`--serif\` (Marcellus) 400, \`--fs-title\`, maiúsculas, espaçamento .06em.

- Nas janelas e na gestão: \`--accent\` (a cor dos botões do perfil). Sobre a cor da marca (lista, menu): \`--on-brand\`.
- O nome da app usa \`--fs-display\` só na capa e na entrada; na barra de topo usa \`--fs-title\`.
- Marcellus só em títulos e no nome da app — nunca em botões, campos ou linhas das listas.
- Títulos de secção nas listas verdes (CORO, ENTRADA, «Livros» no menu): \`--serif\` 400 \`--fs-section\` maiúsculas \`--ls-chip\`, traço \`--on-brand\` por baixo (ver Linhas das listas).
- Rótulos dos campos: \`--fs-caps\` 700 maiúsculas \`--ls-caps\`.
- Antetítulo (\`.list-title .list-kicker\`): o nome da secção por cima do título de uma categoria (ex.: «CANCIONEIRO» / «EM LATIM») — rótulo \`--fs-caps\` 700, \`--ls-caps\`, \`--on-brand\` opaco, 4 px acima do título; fica pequeno por estar por cima de um título serif.`,
    html: `<div class="ds col"><dialog open><h2>Nova folha</h2><p class="small">Um mês depois de expirar, a folha é apagada.</p></dialog><div class="brand-bg"><h2 class="list-title" style="margin:0"><small class="list-kicker">Cancioneiro</small>Em latim</h2></div></div>` },
  DentroCaixas: { group: 'Formulários', h: 190, title: 'Dentro das caixas',
    readme: `Botões dentro de uma caixa de texto, encostados à direita (recuo de 6 px; nas caixas de várias linhas, 6 px do topo). Cinzentos e calmos: \`--chip-bg\` com texto \`--text\` (cerca de 10:1), raio \`--pill\`, altura \`--h-btn-sm\`, área de toque alargada pelo \`::after\` (≈ 44 px). Iguais no modo escuro: as janelas são sempre claras.

- **Apagar o texto** (\`.clr-btn\`, v286–v294, pedido do Tiago) — círculo de \`--h-btn-sm\` com o «×» desenhado em \`--icon-sm\`, traço \`--stroke\`. Aparece só na caixa em uso e com texto; um só botão para toda a app, posto pelo JavaScript ao lado da caixa em uso; a caixa ganha \`.clr-on\` (espaço de 44 px à direita para o texto não passar por baixo). Não aparece na pesquisa, que tem o seu \`.search .clear\` (Botões de símbolo).
- **Colar** (\`.paste-pill\`, v292) — pílula com a palavra, espaço 0 12 px, \`--fs-small\` 600, sem maiúsculas; só com a caixa vazia (hoje na janela «Gerar de URL») e no lugar do «×»; some ao tocar ou ao escrever. A caixa ganha \`.paste-on\` (espaço de 84 px).
- Nunca os dois ao mesmo tempo: vazia → Colar; com texto → «×».`,
    html: `<div class="ds"><dialog open style="width:440px"><div class="col"><label class="col-field" style="position:relative;display:block"><input class="clr-on" value="https://exemplo.pt/cantico"><button class="clr-btn" aria-label="Apagar o texto" style="right:6px;top:6px">${x}</button></label><label class="col-field" style="position:relative;display:block"><input class="paste-on" placeholder="Endereço"><button class="paste-pill" style="right:6px;top:6px">Colar</button></label></div></dialog></div>` },
  SeccaoRecolhida: { group: 'Listas', h: 200, title: 'Secção recolhida',
    readme: `Uma parte secundária que fica fechada até se tocar (\`<details>\`). Uma só regra para todas (v290, pedido do Tiago).

- Linha de abrir (\`summary\`): seta \`.chev\` à esquerda (\`--icon-sm\`, traço \`--stroke\`; roda 90° quando aberta), texto \`--fs-small\` 600 em \`--accent\`, sem maiúsculas, altura mínima \`--hit\`, 6 px entre seta e texto.
- **Tradução** (\`.tr-sec\`, v289): no fim da letra, depois das estrofes, «Tradução em português»; traço de 1 px \`--line\` por cima e 28 px de espaço; fechada por omissão (fica como o utilizador a deixou enquanto a página está aberta). Não aparece quando já há uma versão cantada nessa língua.
- **Registo das corridas** (\`.bo-log\`, Gestão › Fontes).
- Para listas de itens que abrem, ver Listas da gestão (\`.bo-item\`): aí a seta fica à direita.`,
    html: `<div class="ds"><dialog open style="width:440px"><p style="margin:0 0 4px;font-size:var(--fs-ui)">… última estrofe do cântico.</p><details class="tr-sec"><summary><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>Tradução em português</summary><p style="font-size:var(--fs-ui)">Texto da tradução.</p></details><details class="bo-log"><summary><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>Registo das últimas corridas</summary></details></dialog></div>` },
  ListasGestao: { group: 'Listas', h: 330, title: 'Listas da gestão',
    readme: `Listas dos ecrãs da Gestão (perfil Gestor): Utilizadores, Grupos, Folhas, Templates, Fontes.

- **Pesquisa** (\`.bo-search\`, v282) — um campo (ver Campos) a toda a largura por cima da lista; filtra pelo nome, estado e chave (ex.: email). Sem resultados: «Nada encontrado.» em \`--fs-small\`.
- **Item fechado** (\`.bo-item\`, v281) — uma linha por item, separador \`--line\`, altura mínima \`--hit\`: nome \`--fs-ui\` 700 em \`--text\` (desativado: \`--text-soft\`), por baixo o estado em \`--fs-small\` \`--text-soft\`; à direita a atividade e a seta \`.chev\` em \`--accent\` (roda 90° aberta). Tocar abre as opções por baixo (\`.bo-body\`); o que está aberto fica aberto ao voltar.
- **Medidor de atividade** (\`.bo-meter\`) — 4 barras retas de 4 px (5, 8, 11, 14 px de altura), relativas ao item mais ativo da lista: ligadas \`--accent\`, desligadas \`--border\`; por baixo o número em \`--fs-small\` \`--text-soft\`.
- As linhas do início da Gestão (\`.bo-row\`) são Linhas de opção.`,
    html: `<div class="ds"><dialog open style="width:440px"><div class="admin"><label class="bo-search"><input type="search" placeholder="Procurar utilizador"></label><ul class="adm-list bo-fold" style="list-style:none;margin:0;padding:0">${[['Ana Exemplo', 'Coro · ativo', 4, '42 aberturas', 1], ['Pessoa Nova', 'Cancioneiro · desativado', 1, '3 aberturas', 0]].map(([n, s, m, a, o]) => `<li><details class="bo-item${o ? '' : ' bo-off'}"><summary><span class="bo-sum-t"><b>${n}</b><small>${s}</small></span><span class="bo-act"><span class="bo-meter" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i${i <= m ? ' class="on"' : ''}></i>`).join('')}</span><small>${a}</small></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></summary></details></li>`).join('')}</ul></div></dialog></div>` },
  Instalar: { group: 'Janelas', h: 660, title: 'Instalar a app',
    readme: `Instalar a app (v305): janelas abertas em Perfil › «Adicionar a app ao ecrã principal» e o cartão no fundo do ecrã. O texto muda com o browser; a forma é sempre a da janela normal (título, texto, rodapé com o botão principal).

- **Cabeçalho** (\`.inst-head\`, nos passos do iPhone) — ícone da app 44 px com raio \`--radius\`, 12 px de espaço, «Três toques, uma vez só.» em \`--fs-small\` \`--text-faint\`.
- **Passos** (\`.inst-steps\`, iPhone e iPad) — lista numerada, 10 px entre passos, alinhada à esquerda; o nome do botão a tocar em negrito, seguido do seu símbolo em linha (\`.ic\`: 1,15 em, traço \`--stroke\`, cor do texto; partes cheias com \`.fill\`). Safari 18: Partilhar na barra de baixo, ao centro. Safari 26 (barra compacta): 1.º passo é o ícone da página, à esquerda do endereço (ou ⋯), e a nota explica o caminho se a barra mostrar o Partilhar. Chrome: Partilhar na barra do endereço.
- **Seta** (\`.inst-arrow\`, só Safari no iPhone) — ↓ de 2,4 rem em \`--on-accent\`, fixa no fundo, por cima da barra do Safari, a saltar 8 px (parada com «reduzir movimento»); ao centro no Safari 18, a 34% da largura no Safari 26 (\`.left\`).
- **Abertura e nota** (\`.inst-lead\` no texto da janela; \`.inst-note\` em \`--fs-small\` \`--text-faint\`, quebra endereços longos) — a nota diz o que acontece depois («fica no ecrã principal com o seu ícone»).
- **Código QR** (\`.inst-qr\`, no computador) — 200 px (no máximo 70% da largura), centrado, fundo \`--surface\` com 8 px de margem e raio \`--radius\`, por cima do texto e do endereço; no computador o botão principal é «Fechar» (ou «Instalar neste computador», se o browser o permitir).
- **Dentro de outra app** (Instagram, WhatsApp, Gmail…: não se pode instalar nem entrar com o Google) — iPhone: janela «Abrir no Safari», botão principal «Abrir no Safari» (abre o Safari diretamente), «Copiar endereço» como segundo botão e «Fechar». Android: «Abrir no browser» com «Abrir no Chrome». Na página de entrada, a mesma mensagem numa caixa sobre a cor da marca (\`.login-inapp\`): \`--surface\` a 14% sobre \`brand\`, raio \`--radius-lg\`, 14 × 16 px, máximo 340 px, \`--fs-small\`, texto \`--on-brand\` (a nota também); o botão é o do Google, branco e a toda a largura, e por baixo «Copiar endereço» como ligação sublinhada (\`.login-inapp-copy\`, \`--fs-small\`, 44 px de toque; só no iPhone).
- **Cartão no fundo** (\`.inst-card\`, da 2.ª abertura em diante, se a app não estiver instalada) — fixo a 10 px do fundo e dos lados, no máximo 520 px; \`--surface\`, contorno \`--border\`, raio \`--radius-lg\`, sombra suave, \`--fs-small\`. Ícone 36 px (\`--radius-sm\`), título a negrito em \`--accent\` e uma linha de texto, botão «Instalar» (pílula \`--accent\`, altura \`--h-btn-sm\`) e × (\`.clr-btn\`). Fechar esconde-o 14 dias; a página ganha espaço em baixo (\`body.inst-card-on\`) para não tapar o fim das listas.
- No Android com Chrome não há janela: abre a instalação do próprio browser.`,
    html: `<div class="ds col"><dialog open style="width:400px"><h2>Adicionar ao ecrã principal</h2><div class="inst-head"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'%3E%3Crect width='44' height='44' fill='%230b6b4b'/%3E%3Ctext x='22' y='29' font-family='Georgia' font-size='20' fill='%23fff' text-anchor='middle'%3EC%3C/text%3E%3C/svg%3E" alt="" width="44" height="44"><span>Três toques, uma vez só.</span></div><ol class="inst-steps"><li>Na barra do Safari, em baixo, toque no ícone <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h6M4 12h16M4 17h11"/><rect class="fill" x="13" y="4" width="7" height="5" rx="1.5"/></svg> <b>à esquerda do endereço</b>.</li><li>No menu, toque em <b>Partilhar</b> <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>; depois escolha <b>Adicionar ao ecrã principal</b> <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>.</li><li>Toque em <b>Adicionar</b>.</li></ol><p class="inst-note">O Cancioneiro fica no ecrã principal com o seu ícone e abre em ecrã inteiro.</p></dialog>
<div class="brand-bg"><div class="login-inapp" style="margin:0"><p class="inst-lead">Está a ver o Cancioneiro dentro de outra app, onde não se pode instalar nem entrar com o Google.</p><p class="inst-note">Toque em «Abrir no Safari».</p><button class="google-btn">Abrir no Safari</button><button class="login-inapp-copy">Copiar endereço</button></div></div>
<div class="inst-card" style="position:static;margin:0"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Crect width='36' height='36' fill='%230b6b4b'/%3E%3Ctext x='18' y='24' font-family='Georgia' font-size='17' fill='%23fff' text-anchor='middle'%3EC%3C/text%3E%3C/svg%3E" alt="" width="36" height="36"><p><b>Instale o Cancioneiro no telemóvel</b>Abre com um toque, como uma app, e em ecrã inteiro.</p><button class="inst-card-ok">Instalar</button><button class="clr-btn" aria-label="Fechar">×</button></div></div>` },
  Listas: { group: 'Listas', h: 220, title: 'Linhas das listas',
    readme: `Linhas das listas.

- Listas verdes (início, menu, folhas): título \`--fs-small\` 400 maiúsculas \`--ls-chip\`; autor (itálico), página do livro e notas \`--fs-small\` sem espaçamento; as linhas de cânticos (listas, pesquisa, endereço partilhado) não mostram o número do cântico (v319): fica só na página do cântico; nas linhas de categorias, secções e folhas \`.n\` é a contagem; separador \`--on-brand-line\`.
- Página do livro (\`.rows .bp\`, v313): «pág. N» do Cancioneiro Azul em \`--fs-small\` à direita (\`.rows .n\`), na cor do texto da linha; dentro de um livro (Livros › Canc. Azul / Canc. Verde / EJNS), a página desse livro.
- Livro (v314): abre pelo índice de secções (linhas \`.t\` / \`.n\` / seta, como as categorias; secções vazias não aparecem); a secção mostra o nome do livro por extenso em \`.list-kicker\` (\`--fs-caps\` 700 maiúsculas \`--ls-caps\`, 4 px abaixo) por cima do título.
- Título de secção (\`.rows .cat-head\`, \`.col-sec .sec-line\`, \`.az .cat-head\` no menu): \`--serif\` 400 \`--fs-section\` maiúsculas \`--ls-chip\`, espaço 28 px acima e 8 px abaixo, traço de 1 px \`--on-brand\` por baixo. As linhas por baixo ficam em Lato: a diferença de letra separa a secção dos itens. Igual na página inicial, nas folhas e no menu (secções «Os meus cânticos», «Livros», «Folhas»; secções vazias não aparecem).
- Editar folha (\`#col-ed\`, janela por cima como «Editar cântico»): lista \`#ce-rows\` em fundo claro — títulos de secção \`--accent\` com traço \`--accent\`, linhas \`--text\`, separador \`--line\`. «+ Adicionar cântico» (\`li.col-add\`) no fim de cada secção: \`--accent\`, \`--fs-small\` 700 maiúsculas \`--ls-chip\`, 44 px. «+ Adicionar secção» no fim: tracejado \`--border-dash\`, \`--radius\`. Tocar num item: realce \`--tint-soft\` e botões ✎ ↑ ↓ 🗑 ✓ (\`.ce-acts\`): quadrados de 38 px com \`--radius-sm\`, contorno \`--accent\` (caixote \`--danger-border\`; ✓ cheio, fecha), área de toque de 44 px, numa linha própria por baixo do item escolhido, à direita (cânticos e secções; na secção, o lápis \`.ce-name\` fica à esquerda do nome). ✎ abre «Editar nesta folha» (\`#cl-ed\`): estrofes com «Incluir» e ↑ ↓ para mudar a ordem (\`.cl-mv\`, como as ações de item), ou texto livre; a versão fica só na folha e o item mostra «editado nesta folha». Ações: Apagar / Cancelar / Guardar; a janela trabalha numa cópia. A página da folha é só de leitura, e um cântico aberto a partir dela (\`#/cantico/<slug>/folha/<id>\`) não tem edições do original.
- Listas claras (\`.adm-list\`, \`#sn-flist\`, \`#sa-list\`): separador só em baixo, \`--line\`, espaço 12 px.
- Gravações (\`.recs li\`): espaço 6 px (o botão de 40 px já dá ≥ 52 px) e separador \`--divider\`, que serve em claro e escuro. «Ouvir» (\`.recs.rec-out\`, depois de «Gravações»): ligações que abrem fora da app (\`a.rec-link\`), linha inteira tocável com altura mínima \`--hit\`, símbolo de ligação externa \`--icon\` com traço \`--stroke\`, texto \`--accent\` sem sublinhado («YouTube · Coros & Companhia»).`,
    html: `<div class="ds col"><div class="brand-bg" style="padding:0"><ul class="rows" style="list-style:none;margin:0;padding:0"><li class="cat-head">Coro</li>${[['Amazing Grace', 'John Newton (1779)', 'pág. 133'], ['Salve Regina', 'Antífona mariana', 'pág. 130']].map(([t, a, n]) => `<li style="display:flex;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--on-brand-line)"><span><span style="display:block;font-size:var(--fs-small);text-transform:uppercase;letter-spacing:var(--ls-chip)">${t}</span><span style="display:block;font-size:var(--fs-small);font-style:italic">${a}</span></span><span style="font-size:var(--fs-small)">${n}</span></li>`).join('')}</ul></div>
<ul class="adm-list" style="list-style:none;margin:0;padding:0 4px;background:var(--surface);border-radius:var(--radius)"><li><span><b>Pessoa Nova</b><br><small style="color:var(--text-soft)">novo@exemplo.pt</small></span><span class="admin"><button>Autorizar</button></span></li></ul></div>` },
};
for (const [name, c] of Object.entries(C)) {
  w(`components/${name}/README.md`, `# ${c.title}\n\n${c.readme}\n\nA pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).\n`);
  w(`components/${name}/preview.html`, `<!-- @dsCard group="${c.group}" height=${c.h} subtitle="${c.title}" -->\n<!doctype html>\n<html lang="pt"><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;background:var(--paper)">\n${c.html}\n</body></html>\n`);
}

// ---------- README (o livro da marca) ----------
const t = (fam) => (tokens[fam]?.tokens || []).map(x => `\`${x.name}\` ${x.value}`).join(' · ');
w('README.md', `# Cancioneiro

O sistema de design da app Cancioneiro (PWA de cânticos de coro). Verde da marca em grandes superfícies, texto calmo em Lato, títulos em Marcellus, tudo o que se toca na cor de destaque. É a fonte das regras de estilo da app: os valores aqui são os que a app usa.

## Como uma mudança chega à app

1. Os valores vivem em \`design/tokens.json\` no repositório tiagomota23/cancioneiro; este Design System é o seu espelho e \`theme.css\` é gerado a partir dele (\`tools/theme/build.mjs\`, com \`--check\`).
2. Mudar um valor aqui (cor, tamanho, raio, espaçamento das maiúsculas, opacidade) é um pedido de mudança: a sessão do mapa compara com o repositório e envia a alteração exata (antes → depois, nome da variável) à sessão da app, que reconstrói \`theme.css\`, sobe a versão e publica. O mapa, o catálogo e este Design System são atualizados a seguir.
3. Mudanças de componente (forma, comportamento, um componente novo) descrevem-se aqui por palavras (comentário ou README): são confirmadas com o Tiago antes de chegarem à app.
4. Mudanças feitas no código chegam aqui pelo mesmo caminho, no sentido contrário.

Nomes: cada token tem o nome da variável CSS sem «--». Um par claro/escuro gera \`--light-X\` e \`--dark-X\`; as opacidades geram cores derivadas de \`base\` (color-mix).

## Princípios

- **Um estilo por tipo de elemento.** Botões, chips, campos, linhas de opção e listas têm uma só forma cada; uma variante nova no catálogo do mapa é um erro, não uma exceção.
- **A marca é superfície, o destaque é ação.** \`brand\` / \`brand-deep\` só em grandes fundos da marca (página inicial, menu, capa), na cor do perfil; tudo o que se toca usa \`accent\`.
- **Legível ao ensaiar.** Texto secundário nunca abaixo de \`fs-small\` (13 px); cinzentos com contraste ≥ 4,5:1 em branco (\`text-faint\` #767676).
- **A letra dos cânticos é sagrada.** Estrofes, acordes e o tamanho A−/A+ ficam fora da escala.

## Letra

Duas famílias: \`serif\` (Marcellus) só em títulos e no nome da app; \`sans\` (Lato) em tudo o resto. Sete tamanhos — ${Object.entries(fs_).map(([k, v]) => `\`${k}\` ${v}`).join(', ')} — e pesos 400 e 700.

- Títulos: serif 400, \`fs-title\`, maiúsculas, .06em. Nome da app na capa: \`fs-display\`, .14em.
- Maiúsculas, um espaçamento por função: ${t('tracking')}. Títulos de linhas de opção \`ls-row\`; títulos de secção (serif, \`fs-section\`), chips, etiquetas e linhas das listas verdes \`ls-chip\`; rótulos dos campos e antetítulos \`ls-caps\`.
- Botões nunca em maiúsculas.

## Cor

- Marca e destaque: \`brand\`, \`brand-deep\`, \`on-brand\`, \`accent\` (claro ${light('accent')} / escuro ${col.accent.dark}), \`on-accent\`, \`tint\`.
- Texto em superfícies claras: \`text\` (principal), \`text-soft\` (secundário), \`text-faint\` (dicas, marcadores, símbolos inativos).
- Contornos: \`border\` (campos, cartões, linhas de opção), \`border-dash\` («+ novo»), \`line\` (separadores em superfícies sempre claras), \`divider\` (separadores nas páginas dos cânticos, servem em claro e escuro).
- Páginas dos cânticos (pares claro/escuro): \`paper\`, \`ink\`, \`ink-soft\`, \`chord\`, \`title\`, \`pdf-bg\`, \`pdf-title\`.
- Estados: \`star\`, \`danger\` âmbar ${light('danger')} (+ \`danger-deep\`, \`danger-border\`; não vermelho, para não se confundir com o Maestro), \`pending-*\`, \`warn-*\`.
- Por perfil (família \`perfis\`; classe \`perfil-<id>\` no \`<html>\`): o Cancioneiro usa as cores acima; ${(tokens.perfis?.tokens || []).map(p => `**${p.id}** — brand ${p.values.brand}, on-brand ${p.values['on-brand']}, accent ${p.values.accent.light}`).join('; ')}. Mudam também chord, pdf-title, tint, tint-soft, border, border-dash, line e meter-idle. Capa, ícone, theme-color e manifest ficam com as cores da app (\`app-brand\`, \`app-brand-deep\`, \`app-on-brand\`).
- PDF das folhas (papel branco): \`folha-cancioneiro\` e \`folha-coro\`, derivadas em \`tools/theme/build.mjs\` do \`accent\` claro da família color e do perfil Coro. O PDF de uma folha usa a cor do público da folha, nunca a do perfil de quem o gera.
- Opacidades derivadas: ${(tokens.alpha?.tokens || []).map(a => `\`${a.name}\` = \`${a.base}\` a ${a.value}`).join(', ')}.

## Forma e tamanho

- Raios: ${t('radius')}. Pílula em todos os botões e chips; \`radius\` em cartões, campos e linhas de opção; \`radius-lg\` nas janelas.
- Tamanhos: ${t('size')}.
- Símbolos: \`icon-sm\` no texto, botões pequenos, setas e pesquisa; \`icon\` em botões de símbolo e linhas de opção; \`icon-lg\` só no microfone a ouvir. Traço \`stroke\` em todos (exceção: a estrela cheia da pesquisa, 1.2).
- Folhas no menu: folha publicada = página simples (\`ICON_PAGE\`); por publicar = página com lápis no canto (\`ICON_PAGE_DRAFT\`), mesma classe \`.book-ic.outline\` (\`--icon-sm\`, traço \`--stroke\`), \`role="img"\` e nome «Não publicada». Só Maestro e Gestor veem folhas por publicar.

## Regras

1. **Toque mínimo** — todo o botão de símbolo tem pelo menos \`hit\` × \`hit\` de área de toque.
2. **Foco** — \`:focus-visible\` com contorno de 2 px \`accent\`, afastado 2 px; sobre a cor da marca, \`on-brand\`. Campos: contorno 2 px \`accent\` com desvio −1 e borda \`accent\`.
3. **Botões sem maiúsculas**; as maiúsculas ficam para chips, etiquetas, cabeçalhos e títulos de linhas.
4. **Serif só em títulos.** O «i» de informação é sempre Marcellus 24 px 700 itálico, cor de destaque, num botão de 44 px.
5. **Nome da app** na barra de topo em \`fs-title\` (o \`fs-display\` não cabe entre os dois botões de 44 px).
6. **Ligações** sempre \`accent\`, também nas janelas.
7. **Texto sobre a cor da marca** sempre \`on-brand\` sem transparência (autores, números, cabeçalhos incluídos): branco no Cancioneiro e no Maestro, escuro no Coro e no Gestor (fundos claros); sempre ≥ 4,5:1 em \`brand\` e \`brand-deep\`.
8. **Cores calculadas pelo JavaScript** (medidor do microfone: \`brand\`, \`meter-idle\`; PDF: \`accent\` claro) leem o tema ao abrir. Fora dos tokens só mudam à mão: icons/*.png, manifest.json e a meta theme-color.
9. **Contorno dos botões cheios** — quando a cor do botão é diferente do fundo da página ou da janela, o contorno de 1 px é da própria cor do botão (\`accent\`, \`danger\`, \`on-brand\`), para que todos os botões, cheios e de contorno, tenham a mesma altura (\`box-sizing: border-box\`).
10. **Campos obrigatórios** — «*» a seguir ao rótulo (\`span.req\`: \`danger\`, 700, 3 px de margem); o botão de guardar fica desativado (opacidade .5) até estarem preenchidos. Sem rótulo (Acrescentar utilizador), o «*» fica dentro do campo, à direita. Nas janelas de texto, OK desativado com a caixa vazia (exceto quando o valor pode ficar vazio).
11. **Botões lado a lado** — numa linha de ações (rodapés das janelas \`.edit-actions\`, \`.info-actions\` com dois botões, \`.edit-bar\` com dois botões, \`.file-btns\`, \`.listen-actions\`, \`.sn-gen\`) os botões têm a mesma largura e ocupam a linha (\`flex: 1 1 0\`). Exceção: na caixa «por aprovar» (\`.pend-bar\`) Aprovar e Recusar ficam à direita, com a mesma largura (largura do texto). Ficam de fora os botões sozinhos e os da Gestão ao lado de um seletor. Todos os botões de 40 px em letra 400.
12. **Rodapé das janelas** — o botão principal fica à direita numa linha e em cima numa coluna. Linha, larguras iguais: Apagar | Cancelar | Guardar (confirmações: Cancelar | OK, também quando o OK é vermelho). Se não couberem numa linha, coluna encostada à direita, todos com a mesma largura, de cima para baixo: Guardar, Cancelar, Apagar. O mesmo nos outros pares: Recusar | Aprovar, Editar folha | Publicar (Publicar em cima se não couberem), Terminar sessão | Fechar. Os botões estão sempre na mesma linha ou na mesma coluna.
13. **Cores por perfil** — o livro toma a cor do perfil escolhido: Cancioneiro verde, Coro azul claro, Maestro tijolo, Gestor cinzento claro. Só mudam os tokens da família \`perfis\`; perigo, estrela, avisos e «por aprovar» são iguais em todos. Títulos das janelas e de secção em Editar folha usam \`accent\`, nunca \`brand-deep\` (ilegível nos fundos claros).
14. **Zoom** — zoom livre com dois dedos em toda a app (acessibilidade): viewport sem \`maximum-scale\`, \`html\`/\`body\` sem \`touch-action\` que o bloqueie; o \`body\` fica com \`manipulation\` (sem zoom por duplo toque). No visor de partituras o gesto é o zoom da própria app.
15. **Caixas amarelas** (\`.pend-bar\`: «por aprovar», «recorte a rever», «rascunho de letra») — a primeira linha é um rótulo curto em maiúsculas (até 4 palavras, \`ls-row\`; contagem entre parênteses, se houver); a explicação, se houver, vai na linha seguinte em texto normal (sem maiúsculas); os botões ficam à direita, na última linha. Os contornos desenhados sobre páginas de livros (letra do cântico no visor, recortes na janela de revisão) usam a cor do perfil (\`accent\`), distinguidos pelo traço, nunca o verde fixo da app.

## Exceções documentadas

- Etiqueta «VERSÃO TESTE»: 9,5 px 700 maiúsculas (11 px não cabe no espaço de 44 px).
- Ações de item na janela Editar folha (\`.ce-acts\`): quadrados de 38 px com \`radius-sm\`, não pílula (área de toque de 44 px mantida).
- Botão «Entrar com Google»: regras da Google (branco, pílula, 16 px, sombra, «G» de 20 px).
- Letra dos cânticos: fora da escala, por desenho.
- Símbolos de texto (A−/A+ 19 e 24 px, setas 18–20 px) só dentro de botões de símbolo.

## Não sincronizado (ainda)

- Escala de espaçamento: os espaços interiores ainda são valores escritos em styles.css (0 18, 12 14, 10 14, 6 0 px). Próxima ronda.
- Sombras (elevação) e movimento: sem tokens.
- Componentes: pré-visualizações estáticas com o CSS real da app (bundle.css = secção COMPONENTES de styles.css). Os tamanhos de letra nas pré-visualizações acompanham a app, não as edições aqui, até a mudança chegar à app.
- Ícones: os símbolos são desenhados no código (SVG inline), não são ficheiros; só o ícone da app está em Logos.
`);

// ---------- capa ----------
w('components/Cover/preview.html', `<!-- @dsCard height=300 -->
<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><style>
body{margin:0;background:var(--surface)}
.wrap{position:relative;width:960px;height:300px;overflow:hidden}
svg{position:absolute;left:0;top:0}
.brand{fill:var(--brand)}.deep{fill:var(--brand-deep)}.acc{fill:var(--accent)}.tint{fill:var(--tint)}.star{fill:var(--star)}
.rule{stroke:var(--on-brand);stroke-opacity:.22;stroke-width:1}
.chip{fill:none;stroke:var(--on-brand);stroke-opacity:.7;stroke-width:1.5}
.name{position:absolute;left:40px;bottom:40px;width:440px;font-family:var(--font-serif);font-size:56px;line-height:.95;letter-spacing:.06em;text-transform:uppercase;color:var(--text);margin:0}
.tag{position:absolute;left:42px;bottom:16px;width:440px;font-family:var(--font-sans);font-size:13px;color:var(--text-soft);margin:0}
</style></head><body><div class="wrap">
<svg width="960" height="300" viewBox="0 0 960 300" aria-hidden="true">
<!-- blocos: brand (slab alto) + brand-deep + accent (pílula) + tint + star (pequeno); radius-lg 14, pill = metade do lado curto
     arranjo: um slab alto que sangra no topo e à direita, com satélites à esquerda
     padrão: «editorial, listas» → poucas linhas finas on-brand a 22% (o separador das listas verdes) e três chips em contorno on-brand 70%
     escalas: alturas de chip 24, linha de lista 48, raio 14 -->
<rect class="brand" x="640" y="-20" width="340" height="340" rx="14"/>
<rect class="deep" x="520" y="150" width="140" height="170" rx="14"/>
<rect class="tint" x="500" y="40" width="120" height="90" rx="14"/>
<rect class="acc" x="520" y="96" width="96" height="40" rx="20"/>
<rect class="star" x="900" y="250" width="40" height="24" rx="12"/>
<line class="rule" x1="660" y1="96" x2="960" y2="96"/><line class="rule" x1="660" y1="144" x2="960" y2="144"/><line class="rule" x1="660" y1="192" x2="960" y2="192"/><line class="rule" x1="660" y1="240" x2="960" y2="240"/>
<rect class="chip" x="668" y="40" width="72" height="24" rx="12"/><rect class="chip" x="750" y="40" width="88" height="24" rx="12"/><rect class="chip" x="848" y="40" width="64" height="24" rx="12"/>
</svg>
<h1 class="name">Cancioneiro</h1>
<p class="tag">Verde da marca, texto calmo, um estilo por elemento.</p>
</div></body></html>
`);
w('assets/Logos/README.md', `# Logos

O ícone da app (512 × 512 px, PNG), tal como está em \`icons/icon-512.png\` no repositório, no degradê da marca (\`brand\` → \`brand-deep\`). Também existem as versões de 180 e 192 px para o iPhone e o Android. Mudar a cor da marca em tokens.json não muda este ficheiro: recolorir os ícones à mão, com \`manifest.json\` e a meta theme-color.
`);
console.log('ok', OUT);
