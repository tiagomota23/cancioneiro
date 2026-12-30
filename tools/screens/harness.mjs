// Base comum do mapa visual e do catálogo: servidor local do modo ?demo, dados de exemplo e lista de ecrãs.
// openScreen(browser, s) abre o ecrã s (de SCREENS) já com a ação feita e devolve { ctx, page, errs }.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixture.mjs';
// playwright pode estar instalado só globalmente (NODE_PATH=$(npm root -g))
export const { chromium } = createRequire(import.meta.url)('playwright');

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
export const W = 390, H = 844;

// ---------- ficheiros de exemplo: partitura (PDF de 1 página) e gravação (WAV em silêncio) ----------
function demoPdf(title) {
  const lines = [0, 1, 2, 3, 4].flatMap(st => [0, 1, 2, 3, 4].map(l => { const y = 700 - st * 120 - l * 8; return `60 ${y} m 535 ${y} l S`; })).join('\n');
  const content = `BT /F1 22 Tf 60 770 Td (${title}) Tj ET\nBT /F1 11 Tf 60 750 Td (Partitura de exemplo) Tj ET\n0.6 w\n${lines}`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  let pdf = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
function silentWav(seconds = 95, rate = 8000) {
  const n = seconds * rate, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}
const WAV = silentWav();

// ---------- servidor local (o modo ?demo só funciona em localhost) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.wasm': 'application/wasm' };
export const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/songs.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(fixture)); }
  if (p.startsWith('/drive-coro-clu/out/')) {
    if (p.endsWith('.pdf')) { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end(demoPdf(path.basename(p, '.pdf').replace(/[-_]/g, ' '))); }
    res.writeHead(200, { 'Content-Type': 'audio/wav' }); return res.end(WAV);
  }
  if (p === '/' || p === '/index.html') {
    // sem a política de segurança (CSP) e com o substituto do supabase-js (o CDN não é preciso no modo ?demo)
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
      .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^>]*><\/script>/, '<script src="tools/screens/supabase-stub.js"></script>');
    res.writeHead(200, { 'Content-Type': MIME['.html'] }); return res.end(html);
  }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${server.address().port}/`;

// ---------- ecrãs ----------
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const click = (page, sel) => page.locator(sel).first().click();
const demoCols = () => {
  const exp = new Date(Date.now() + 7 * 864e5).toISOString();
  return [{ id: 'demo1', title: 'Missa de domingo', audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost',
    sections: [{ id: 's1', title: 'Entrada', position: 0 }, { id: 's2', title: 'Comunhão', position: 2 }, { id: 's3', title: 'Nossa Senhora', position: 5 }],
    songs: [{ song_slug: 'veni_creator_spiritus', position: 1 }, { song_slug: 'adoro_te_devote', position: 3 }, { song_slug: 'ave_verum_corpus', position: 4 }, { song_slug: 'salve_regina', position: 6 }] },
  { id: 'demo2', title: 'Encontro de jovens', audience: 'cancioneiro', duration: '48h', expires_at: exp, created_by: 'demo@localhost', sections: [],
    songs: [{ song_slug: 'amazing_grace', position: 0 }, { song_slug: 'de_colores', position: 1 }] },
  { id: 'demo3', title: 'Missa do Natal', audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost', published: false, sections: [],
    songs: [{ song_slug: 'salve_regina', position: 0 }] }];
};

// grupo, título, endereço, perfil, tema, ação antes da imagem, página inteira?
const UA_IPHONE18 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const UA_IPHONE26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const UA_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0 (iPhone15,2; iOS 18_5; pt_PT; pt; scale=3.00; 1179x2556)';
const installAct = async p => { await sleep(500); await p.evaluate(() => document.getElementById('btn-perfil').click()); await sleep(600); await p.evaluate(() => document.getElementById('perfis-install').click()); await sleep(900); };
export const SCREENS = [
  { id: 'login', group: 'Entrada', title: 'Entrar com Google', q: 'semconta', wait: '#view-login:not([hidden])', act: () => sleep(1500) },
  { id: 'indice', group: 'Listas', title: 'Índice (Maestro)', perfil: 'maestro', full: true },
  { id: 'indice-cancioneiro', group: 'Listas', title: 'Índice (perfil Cancioneiro)', perfil: 'cancioneiro', full: true },
  { id: 'pesquisa', group: 'Listas', title: 'Pesquisa', perfil: 'maestro', act: async p => { await p.fill('#search', 'grace'); await sleep(900); } },
  { id: 'categoria', group: 'Listas', title: 'Categoria — latim', hash: '#/lista/la' },
  { id: 'preferidos', group: 'Listas', title: 'Preferidos', hash: '#/lista/favoritos' },
  { id: 'novos', group: 'Listas', title: 'Novos Cânticos', hash: '#/lista/livro-novos' },
  { id: 'livro', group: 'Listas', title: 'Livro — Songbook', hash: '#/lista/livro-songbook' },
  { id: 'gaveta', group: 'Navegação', title: 'Menu ☰ — livros e folhas', perfil: 'maestro', act: async p => { await click(p, '#btn-menu'); await sleep(600); } },
  { id: 'perfis', group: 'Navegação', title: 'Perfil (Gestor)', act: async p => { await sleep(500); await p.evaluate(() => document.getElementById('btn-perfil').click()); await sleep(600); } },
  { id: 'info', group: 'Navegação', title: 'ⓘ Informação', perfil: 'cancioneiro', act: async p => { await click(p, '#btn-perfil'); await sleep(500); } },
  { id: 'tutorial', group: 'Navegação', title: 'Tutorial (1.º passo)', tour: true, act: async () => { await sleep(1200); } },
  { id: 'folha', group: 'Folhas', title: 'Folha com secções', hash: '#/lista/colecao-demo1', full: true },
  { id: 'folha-edicao', group: 'Folhas', title: 'Folha em edição', hash: '#/lista/colecao-demo1', act: async p => { await p.locator('#col-mode').first().click(); await sleep(700); } },
  { id: 'folha-nova', group: 'Folhas', title: 'Nova folha', perfil: 'maestro', act: async p => { await click(p, '#btn-menu'); await sleep(500); await click(p, '.col-new'); await sleep(500); } },
  { id: 'folha-adicionar', group: 'Folhas', title: 'Adicionar a uma folha', hash: '#/cantico/amazing_grace', act: async p => { await click(p, '#btn-fav'); await sleep(600); } },
  { id: 'cantico-acordes', group: 'Cântico', title: 'Cântico com acordes', hash: '#/cantico/amazing_grace', full: true },
  { id: 'cantico-traducao', group: 'Cântico', title: 'Cântico com tradução, gravações e partitura', hash: '#/cantico/salve_regina', full: true },
  { id: 'cantico-cancioneiro', group: 'Cântico', title: 'Cântico (perfil Cancioneiro)', perfil: 'cancioneiro', hash: '#/cantico/salve_regina', full: true },
  { id: 'cantico-escuro', group: 'Cântico', title: 'Cântico — modo escuro', scheme: 'dark', hash: '#/cantico/salve_regina' },
  { id: 'cantico-novo', group: 'Cântico', title: 'Cântico novo por aprovar', hash: '#/cantico/novo_por_aprovar', full: true },
  { id: 'gravacao', group: 'Cântico', title: 'A ouvir uma gravação', hash: '#/cantico/salve_regina', act: async p => { await p.evaluate(() => document.querySelector('#song .rec button, #song [data-rec], #song .recs button')?.click()); await sleep(900); } },
  { id: 'partitura', group: 'Cântico', title: 'Partitura', hash: '#/cantico/adoro_te_devote/partitura', act: async () => { await sleep(1800); } },
  { id: 'editor', group: 'Edição', title: 'Editar a letra', hash: '#/cantico/amazing_grace', act: async p => { await click(p, '#btn-edit'); await sleep(700); } },
  { id: 'novo-cantico', group: 'Edição', title: 'Acrescentar um cântico', hash: '#/lista/livro-novos', act: async p => { await click(p, '#novo-cantico'); await sleep(600); } },
  { id: 'gestao', group: 'Gestão', title: 'Gestão de utilizadores', hash: '#/gestao', full: true },
  { id: 'partilhado', group: 'Partilha', title: 'Cântico partilhado (sem conta)', q: 'semconta', hash: '#/p/demo_salve_regina', wait: '#song h1', full: true },
  { id: 'indice-escuro', group: 'Listas', title: 'Índice — modo escuro', perfil: 'maestro', scheme: 'dark' },
  // sempre no fim da lista (o catálogo numera as peças pela ordem dos ecrãs)
  { id: 'cantico-librone', group: 'Cântico', title: 'Cântico do Librone dei canti (chip e ligação externa)', hash: '#/cantico/dell_aurora', full: true },
  { id: 'estatisticas', group: 'Gestão', title: 'Estatísticas de utilização', hash: '#/estatisticas', full: true },
  { id: 'bo-inicio', group: 'Gestão', title: 'Gestão — início do Gestor', hash: '#/', full: true },
  { id: 'bo-pendentes', group: 'Gestão', title: 'Pendentes', hash: '#/bo/pendentes', full: true },
  { id: 'bo-folhas', group: 'Gestão', title: 'Folhas (gestão)', hash: '#/bo/folhas', full: true },
  { id: 'bo-templates', group: 'Gestão', title: 'Templates de folha', hash: '#/bo/templates', full: true },
  { id: 'bo-fontes', group: 'Gestão', title: 'Fontes', hash: '#/bo/fontes', full: true },
  { id: 'bo-grupos', group: 'Gestão', title: 'Grupos', hash: '#/bo/grupos', full: true },
  // v303: instalar adaptado ao browser (userAgent de iPhone, de outra app e de computador)
  { id: 'instalar-iphone', group: 'Instalar', title: 'Adicionar ao ecrã principal — iPhone (Safari 18)', ua: UA_IPHONE18, act: installAct },
  { id: 'instalar-iphone26', group: 'Instalar', title: 'Adicionar ao ecrã principal — iPhone (Safari 26)', ua: UA_IPHONE26, act: installAct },
  { id: 'instalar-pc', group: 'Instalar', title: 'Instalar no telemóvel — no computador (código QR)', desktop: true, act: installAct },
  { id: 'abrir-browser', group: 'Instalar', title: 'Abrir no browser — dentro de outra app (Instagram)', ua: UA_INSTAGRAM, act: installAct },
  { id: 'login-outra-app', group: 'Entrada', title: 'Entrar — dentro de outra app (Instagram)', q: 'semconta', ua: UA_INSTAGRAM, wait: '#view-login:not([hidden])', act: () => sleep(1500) },
  // v305: proposta de instalar no fundo do ecrã (2.ª abertura no browser do telemóvel) e notificações no Perfil
  { id: 'instalar-cartao', group: 'Instalar', title: 'Proposta de instalar — cartão no fundo do ecrã', perfil: 'maestro', ua: UA_IPHONE26, ls: { 'cancioneiro.instalada': 0, 'cancioneiro.instalar.v2': 1, 'cancioneiro.aberturas': 1 }, act: async () => { await sleep(2500); } },
  { id: 'notificacoes', group: 'Navegação', title: 'Perfil — Notificações (iPhone sem a app instalada)', ua: UA_IPHONE18, act: async p => { await sleep(500); await p.evaluate(() => document.getElementById('btn-perfil').click()); await sleep(800); await p.evaluate(() => { const h = document.querySelector('#perfis-push h3'); if (h) h.scrollIntoView({ block: 'start' }); }); await sleep(400); } },
  { id: 'livro-seccao', group: 'Listas', title: 'Livro — uma secção (v314)', hash: '#/lista/livro-songbook', act: async p => { await p.evaluate(() => document.querySelector('a[href^="#/lista/livro-songbook."]').click()); await sleep(800); } },
  // v316: fonte Vivifica
  { id: 'livro-vivifica', group: 'Listas', title: 'Livro Vivifica — secções (v316)', hash: '#/lista/livro-vivifica' },
  { id: 'cantico-vivifica', group: 'Cântico', title: 'Cântico do Vivifica sem letra — folha numa moldura (v316)', hash: '#/cantico/viv_moldura', act: () => sleep(800) },
  { id: 'cantico-viv-letra', group: 'Cântico', title: 'Cântico com letra e «Folha Vivifica»; Maestro importa a letra (v316)', perfil: 'maestro', hash: '#/cantico/viv_com_letra', full: true },
  { id: 'vivifica-folha', group: 'Cântico', title: 'Folha Vivifica no ecrã da partitura (v316)', hash: '#/cantico/viv_com_letra/vivifica', act: () => sleep(800) },
  // v323: fonte Verbum Dei
  { id: 'livro-verbumdei', group: 'Listas', title: 'Livro Verbum Dei — secções (v323)', hash: '#/lista/livro-verbumdei' },
  { id: 'cantico-verbumdei', group: 'Cântico', title: 'Cântico do Verbum Dei (chip e ligação externa, v323)', hash: '#/cantico/vd_exemplo', full: true },
];

// o browser fica sem proxy (o servidor local é localhost); os pedidos externos (supabase-js, fontes) passam pelo Node, com cache
const ext = new Map();
const VIV_DEMO = '<!doctype html><meta charset="utf-8"><body style="margin:0;font:15px/1.5 Georgia,serif;color:#333;background:#fff;padding:24px"><p style="font:700 11px Arial;letter-spacing:.12em;color:#888">VIVIFICA.PT</p><h2 style="font-weight:400">Folha do cântico (exemplo)</h2><p>Aqui aparece a página do cântico no vivifica.pt, tal como no site.</p></body>';
async function external(route) {
  const url = route.request().url();
  if (url.startsWith('https://vivifica.pt/')) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: VIV_DEMO }); // v316: nunca a folha real
  if (!ext.has(url)) ext.set(url, fetch(url).then(async r => ({ status: r.status, contentType: r.headers.get('content-type') || '', body: Buffer.from(await r.arrayBuffer()) })).catch(() => null));
  const r = await ext.get(url);
  return r ? route.fulfill({ status: r.status, contentType: r.contentType, body: r.body, headers: { 'access-control-allow-origin': '*' } }) : route.abort();
}
export async function openScreen(browser, s) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: !s.desktop, hasTouch: !s.desktop, ...(s.ua ? { userAgent: s.ua } : {}),
    colorScheme: s.scheme || 'light', locale: 'pt-PT', timezoneId: 'Europe/Lisbon' });
  await ctx.addInitScript(({ cols, tour, ls }) => {
    if (sessionStorage.getItem('mapa.init')) return; sessionStorage.setItem('mapa.init', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    if (!tour) set('cancioneiro.tutorial', 1);
    set('cancioneiro.instalada', 1);
    set('cancioneiro.favs.demo', ['salve_regina', 'amazing_grace', 'santa_lucia']);
    set('cancioneiro.demo.cols', cols);
    for (const k in ls) set(k, ls[k]);
  }, { cols: demoCols(), tour: !!s.tour, ls: s.ls || {} });
  await ctx.route(/^https:\/\//, external);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  const url = `${BASE}?demo&perfil=${s.perfil || 'gestor'}${s.q ? '&' + s.q : ''}${s.hash || '#/'}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector(s.wait || '#splash.gone', { state: 'attached', timeout: 15000 }).catch(() => {});
  await sleep(700);
  if (s.act) await s.act(page);
  await sleep(300);
  return { ctx, page, errs };
}
