// Interface (Playwright, Chromium): modo ?demo em localhost (dados fictícios de tools/screens/fixture.mjs) e modo real
// com o Supabase simulado (nenhum pedido sai para produção: tudo o que vai para *.supabase.co é intercetado).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { t, dim, ROOT, TESTS, sleep, npmFile } from '../lib.mjs';

const PROJ = 'hmfjbyiesghqhwhqgnem';
const W = 390, H = 844;
let BASE, browser, fixture, chromium, webkit, server;

// ---------- abrir a app ----------
const ext = new Map();
async function external(route) {
  const url = route.request().url();
  if (url.includes('.supabase.co')) return route.abort('blockedbyclient'); // modo demo: nunca fala com produção
  if (!ext.has(url)) ext.set(url, fetch(url).then(async r => ({ status: r.status, contentType: r.headers.get('content-type') || '', body: Buffer.from(await r.arrayBuffer()) })).catch(async () => {
    // jsDelivr bloqueado neste ambiente: os mesmos bytes vêm do registo npm (o browser confirma o SRI)
    const m = url.match(/cdn\.jsdelivr\.net\/npm\/(@?[^@]+)@([\d.]+)\/(.+)$/);
    if (!m) return null;
    try { return { status: 200, contentType: 'text/javascript', body: await npmFile(m[1], m[2], m[3]) }; } catch (e) { return null; }
  }));
  const r = await ext.get(url);
  return r ? route.fulfill({ status: r.status, contentType: r.contentType, body: r.body, headers: { 'access-control-allow-origin': '*' } }) : route.abort();
}
const demoCols = () => {
  const exp = new Date(Date.now() + 7 * 864e5).toISOString(), old = new Date(Date.now() - 864e5).toISOString();
  return [{ id: 'demo1', title: 'Missa de domingo', audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost',
    sections: [{ id: 's1', title: 'Entrada', position: 0 }, { id: 's2', title: 'Comunhão', position: 2 }],
    songs: [{ song_slug: 'veni_creator_spiritus', position: 1 }, { song_slug: 'adoro_te_devote', position: 3 }, { song_slug: 'salve_regina', position: 4 }] },
  { id: 'demo2', title: 'Encontro de jovens', audience: 'cancioneiro', duration: '48h', expires_at: exp, created_by: 'demo@localhost', sections: [],
    songs: [{ song_slug: 'amazing_grace', position: 0 }, { song_slug: 'de_colores', position: 1 }] },
  { id: 'demoE', title: 'Folha em edição', audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost', published: false,
    sections: [{ id: 'e1', title: 'Entrada', position: 0 }, { id: 'e2', title: 'Comunhão', position: 2 }, { id: 'e3', title: 'Saída', position: 4 }],
    songs: [{ song_slug: 'veni_creator_spiritus', position: 1 }, { song_slug: 'adoro_te_devote', position: 3 }] },
  { id: 'demo3', title: 'Folha expirada', audience: 'coro', duration: '24h', expires_at: old, created_by: 'demo@localhost', sections: [], songs: [{ song_slug: 'salve_regina', position: 0 }] }];
};
const fakeJwt = exp => ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', email: 'teste@example.invalid', role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600 })).toString('base64url'), 'assinatura-falsa'].join('.');
const session = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: fakeJwt(exp), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'refresh-falso',
  user: { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'teste@example.invalid', app_metadata: { provider: 'google' }, user_metadata: {} } }; };

// Supabase simulado para o modo real (sem ?demo): mode = { down, slowMs, role, canListen, conteudo(op, body) → {status, body}|null, rest(path) → …, refreshFail }
function mockSupabase(mode, songs, calls) {
  return async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname;
    calls.push(`${req.method()} ${p}${u.search.slice(0, 60)}`);
    if (mode.down) return route.abort('connectionrefused');
    if (mode.slowMs) await sleep(mode.slowMs);
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return json('', 200, { 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' });
    if (p === '/auth/v1/user') return req.method() === 'GET' ? json(session().user) : json(session().user);
    if (p === '/auth/v1/token') return mode.refreshFail ? json({ error: 'invalid_grant', error_description: 'Refresh Token Not Found' }, 400) : json(session());
    if (p === '/auth/v1/logout') return json('', 204);
    if (p === '/rest/v1/rpc/my_role') return json(JSON.stringify(mode.role || 'coro'));
    if (p === '/rest/v1/rpc/can_listen') return json(JSON.stringify(mode.canListen === true)); // v201: por omissão sem reconhecimento, como a maioria das contas
    if (p.startsWith('/rest/v1/')) {
      const tb = p.slice(9);
      const custom = mode.rest && mode.rest(tb, req);
      if (custom) return json(custom.body, custom.status || 200);
      if (tb === 'songs' && mode.noUpdatedAt && /updated_at/.test(decodeURIComponent(u.search))) return json({ code: '42501', message: 'permission denied for table songs' }, 401); // v299: sem licença para updated_at
      if (tb === 'songs') return json(songs.map(({ lyrics, translation, lyrics_edit, ...x }) => ({ ...x, has_translation: !!translation, is_edited: !!lyrics_edit })), 200, { 'content-range': `0-${songs.length - 1}/${songs.length}` });
      if (req.method() === 'GET') return json([]);
      return json('', 201);
    }
    if (p === '/functions/v1/transcribe' && mode.transcribe) { calls.push('transcribe'); return json(await mode.transcribe(req)); } // v236: texto ao vivo simulado
    if (p === '/functions/v1/conteudo') {
      const b = JSON.parse(req.postData() || '{}');
      calls.push(`${b.op}:${b.slug || (Array.isArray(b.slugs) ? b.slugs.join(',') : '')}`); // op songs (v238): os slugs pedidos
      if (b.op === 'songs' && mode.songsDelay) await sleep(mode.songsDelay); // lote lento (v241: outro lote em curso)
      if (b.op === 'songs' && !mode.conteudo?.('songs', b)) { const res = {}; for (const sl of b.slugs || []) { const s = songs.find(x => x.slug === sl); if (s) res[sl] = { lyrics: s.lyrics, translation: s.translation || null, edited: false }; } return json({ songs: res, refused: [] }); }
      if (b.op === 'search' && mode.searchDelay) await sleep(mode.searchDelay); // servidor lento só na pesquisa (v235)
      const custom = await (mode.conteudo && mode.conteudo(b.op, b)); // pode ser assíncrono (v301: match lento)
      if (custom) return json(custom.body, custom.status || 200);
      const s = songs.find(x => x.slug === b.slug);
      if (b.op === 'song') return s ? json({ slug: s.slug, lyrics: s.lyrics, translation: s.translation, edited: false }) : json({ error: 'não encontrado' }, 404);
      if (b.op === 'search') return json({ hits: [] });
      if (b.op === 'file') return json({ url: BASE + 'drive-coro-clu/out/' + String(b.path).split('#')[0] });
      return json({ ok: true });
    }
    if (p.startsWith('/storage/')) return mode.storage403 ? json({ error: 'Unauthorized' }, 403) : json({});
    return json({ error: 'não simulado: ' + p }, 404);
  };
}

async function open(o = {}) {
  const ctx = await (o.engine || browser).newContext({ viewport: o.viewport || { width: W, height: H }, deviceScaleFactor: 1, isMobile: o.isMobile ?? true, hasTouch: o.hasTouch ?? true,
    colorScheme: o.scheme || 'light', locale: 'pt-PT', timezoneId: 'Europe/Lisbon', serviceWorkers: o.sw ? 'allow' : 'block', permissions: o.permissions || [], ...(o.userAgent ? { userAgent: o.userAgent } : {}) });
  const init = { cols: o.cols || demoCols(), tour: !!o.tour, extra: o.storage || {}, sess: o.real && !o.noSession ? session() : null, favs: o.favs || ['salve_regina', 'amazing_grace'] };
  await ctx.addInitScript(i => {
    if (sessionStorage.getItem('teste.init')) return; sessionStorage.setItem('teste.init', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    if (!i.tour) set('cancioneiro.tutorial', 1);
    set('cancioneiro.instalada', 1);
    set('cancioneiro.favs.demo', i.favs);
    set('cancioneiro.demo.cols', i.cols);
    if (i.sess) set('sb-hmfjbyiesghqhwhqgnem-auth-token', i.sess);
    for (const [k, v] of Object.entries(i.extra)) set(k, v);
  }, init);
  if (o.initScript) await ctx.addInitScript(o.initScript, o.initArg); // v302: ex.: simular a app instalada
  const songs = o.songs || fixture;
  const calls = [];
  await ctx.route(/^https:\/\//, external);
  if (o.real) await ctx.route(/\.supabase\.co\//, mockSupabase(o.real, songs, calls));
  const page = await ctx.newPage();
  if (o.songs || o.songsDelay) await page.route(/\/songs\.json$/, async r => { // songsDelay: lista lenta (1.ª abertura com rede fraca)
    if (o.songsDelay) await sleep(o.songsDelay);
    return o.songs ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o.songs) }) : r.continue();
  });
  if (o.vapid) await page.route(u => u.pathname === '/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()) + `\nwindow.CANCIONEIRO_CONFIG.VAPID_PUBLIC_KEY = ${JSON.stringify(o.vapid)};` }); }); // v303: chave pública de teste
  if (o.real) await page.route(u => u.pathname === '/real.html', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, 'index.html')) }));
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|net::ERR_/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  const url = o.real ? `${BASE}real.html${o.q ? '?' + o.q : ''}${o.hash || '#/'}` : `${BASE}?demo&perfil=${o.perfil || 'maestro'}${o.q ? '&' + o.q : ''}${o.hash || '#/'}`;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  if (o.wait !== false) await page.waitForSelector(o.wait || '#splash.gone', { state: 'attached', timeout: o.timeout || 15000 });
  const loadMs = Date.now() - t0;
  // v221: a capa só começa a desvanecer 0,7 s depois de .gone e demora 0,5 s → ~1,2 s quando se espera pela capa
  await sleep(o.settle ?? (o.wait === undefined ? 1200 : 500));
  if (o.open) { await page.click(o.open).catch(() => {}); await sleep(600); } // ex.: '#col-mode' abre a janela de edição da folha
  return { ctx, page, errs, calls, loadMs, close: () => ctx.close() };
}
// corre fn(app) com a app aberta e fecha sempre; erros JS durante o teste fazem-no falhar
async function withApp(o, fn) {
  const app = await open(o);
  try {
    const r = await fn(app);
    if ((r === true || r === undefined || (r && r.pass !== undefined)) && app.errs.length && !o.allowErrors) return { fail: 'erros JS: ' + app.errs.slice(0, 3).join(' | ') };
    return r;
  } finally { await app.close(); }
}
// interruptores (v205: button.switch-row role=switch; estado em aria-checked)
const swOn = (page, sel) => page.evaluate(q => { const e = document.querySelector(q); return e ? e.getAttribute('aria-checked') === 'true' : undefined; }, sel);
const swSet = async (page, sel, v) => { if ((await swOn(page, sel)) !== v) { await page.click(sel); await sleep(150); } };
// v255: com «Partituras» e mais de uma partitura na folha, «Gerar» abre a janela «Partituras» (.pdf-pick); aceita tudo como está
// v281: itens da gestão em <details class="bo-item"> fechados — abrir o item (summary) antes de usar as ações
const openFold = async (page, sel) => { const q = `${sel} details.bo-item`; if (await page.evaluate(x => { const d = document.querySelector(x); return !!d && !d.open; }, q)) { await page.click(`${q} > summary`); await sleep(250); } };
const pdfPick = async page => { await sleep(500); if (!(await page.evaluate(() => !!document.querySelector('#app-dlg[open] .pdf-pick')))) return false; await page.click('#app-dlg-ok'); return true; };
const vis = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
// textContent (o CSS põe títulos em maiúsculas: innerText devolveria «CANCIONEIRO» em vez do texto real)
const txt = (page, sel) => page.locator(sel).first().evaluate(e => e.textContent).catch(() => '');
const count = (page, sel) => page.locator(sel).count();

// ---------- dados fictícios para testes de escala e de XSS ----------
function bigFixture(n) {
  const out = [...fixture];
  for (let i = out.length; i < n; i++) out.push({ ...fixture[i % fixture.length], slug: 'teste_' + i, number: 1000 + i, title: `Cântico de teste ${i}`, author: `Autor ${i % 37}`, lyrics: [{ type: 'verse', lines: [`Linha de exemplo ${i}`, 'la la la'] }], files: [], tags: [] });
  return out;
}
const XSS = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
function xssFixture() {
  return fixture.map((s, i) => i > 2 ? s : { ...s, title: s.title + ' ' + XSS, author: XSS + '"\'><svg onload=window.__xss=1>', lyrics: [{ type: 'verse', lines: ['Ave ' + XSS, '[<b onmouseover=x>]Sol ' + XSS] }], translation: s.translation ? [{ type: 'verse', lines: [XSS] }] : null,
    files: (s.files || []).map(f => ({ ...f, label: f.label + XSS })), tags: [...(s.tags || []), { grp: 'Coro CLU — momento', tag: XSS }] });
}

export default async function (level, opts = {}) {
  const full = level === 'full';
  const H = await import('../../tools/screens/harness.mjs');
  chromium = H.chromium; server = H.server;
  try { webkit = createRequire(import.meta.url)('playwright').webkit; } catch (e) { webkit = null; }
  BASE = `http://localhost:${server.address().port}/`;
  fixture = (await import('../../tools/screens/fixture.mjs')).default;
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  try { await suites(full); }
  finally { await browser.close(); server.close(); }
}

async function suites(full) {
  // ===================== Funcionalidade =====================
  dim('Funcionalidade — interface', 'alta');
  for (const perfil of ['gestor', 'maestro', 'coro', 'cancioneiro']) {
    await t(`FUN-01.${perfil}`, perfil === 'gestor' ? 'Arranque no perfil gestor (v272): abre a gestão (view-admin «Gestão», com botão voltar para os cânticos (v285), com linhas .bo-row) e sem erros JS' : `Arranque no perfil ${perfil}: índice com cânticos e sem erros JS`, () => withApp({ perfil }, async ({ page, loadMs }) => {
      if (perfil === 'gestor') { // v272: o início do Gestor é a gestão da app
        await page.waitForSelector('#admin .bo-row', { timeout: 10000 }).catch(() => {});
        const g = await page.evaluate(() => ({ view: !document.querySelector('#view-admin')?.hidden, title: document.querySelector('#admin-title')?.textContent.trim(), back: (b => !!b && !b.hidden && getComputedStyle(b).visibility !== 'hidden')(document.querySelector('#admin-back')), rows: document.querySelectorAll('#admin .bo-row').length, loading: /A carregar/.test(document.querySelector('#admin')?.textContent || '') }));
        return g.view && g.title === 'Gestão' && g.back && g.rows > 3 && !g.loading ? { pass: `gestão com ${g.rows} linhas, ${loadMs} ms` } : 'início do Gestor: ' + JSON.stringify(g);
      }
      await page.waitForSelector('#rows li a', { timeout: 8000 });
      const n = await count(page, '#rows li');
      return n > 0 ? { pass: `${n} linhas, ${loadMs} ms` } : 'índice vazio';
    }));
  }
  await t('FUN-02', 'Pesquisa por título, autor e letra; limpar repõe o índice', () => withApp({ perfil: 'coro' }, async ({ page }) => {
    await page.fill('#search', 'grace'); await sleep(900);
    const a = await txt(page, '#rows');
    if (!/Amazing Grace/.test(a)) return 'título: «grace» não encontrou Amazing Grace';
    await page.fill('#search', 'newton'); await sleep(900);
    if (!/Amazing Grace/.test(await txt(page, '#rows'))) return 'autor: «newton» não encontrou Amazing Grace';
    await page.fill('#search', 'misericordiae'); await sleep(1500);
    if (!/Salve Regina/.test(await txt(page, '#rows'))) return 'letra: «misericordiae» não encontrou Salve Regina';
    if (!(await vis(page, '#search-clear'))) return 'botão limpar não aparece';
    await page.click('#search-clear'); await sleep(400);
    return (await page.inputValue('#search')) === '' || 'limpar não esvaziou a pesquisa';
  }));
  await t('FUN-73', 'Pesquisa por número com páginas vizinhas (v231): «12» → primeiro os da pág. 12 e o nº 12, depois pág. 11, depois pág. 13; pág. 10 e 14 fora; «99» sem nenhum destes', async () => {
    // songs.json do fixture com book_page 10–14 em 5 cânticos (números altos, títulos sem algarismos) e um nº 12 sem página
    const songs = fixture.map(x => ({ ...x, number: x.number === 12 ? 912 : x.number }));
    // cânticos que aparecem nas listas do Coro: aprovados (sem versões, para o teste não depender delas)
    const pg = songs.filter(x => !x.version_of && x.approved !== false && !songs.some(y => y.version_of === x.slug)).slice(-5), L = ['a', 'b', 'c', 'd', 'e'];
    pg.forEach((x, k) => Object.assign(x, { book_page: 10 + k, number: 2000 + k, title: 'Teste página ' + L[k] }));
    const n12 = songs.find(x => !pg.includes(x)); n12.number = 12; n12.book_page = null;
    const P = Object.fromEntries(pg.map(x => [x.book_page, x.slug]));
    return withApp({ perfil: 'coro', songs }, async ({ page }) => {
      const rows = async q => { await page.fill('#search', q); await sleep(900); return page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => decodeURIComponent((a.getAttribute('href') || '').replace('#/cantico/', '')))); };
      const r = await rows('12'), bad = [];
      const first = r.slice(0, 2).sort().join(','), want = [P[12], n12.slug].sort().join(',');
      if (first !== want) bad.push(`«12»: primeiros ${r.slice(0, 2).join(', ')} (esperado pág. 12 e nº 12)`);
      if (r[2] !== P[11]) bad.push(`«12»: 3.º ${r[2]} (esperado pág. 11)`);
      if (r[3] !== P[13]) bad.push(`«12»: 4.º ${r[3]} (esperado pág. 13)`);
      if (r.includes(P[10]) || r.includes(P[14])) bad.push('«12»: aparecem as págs. 10 ou 14');
      const r99 = await rows('99');
      if (r99.some(x => pg.some(p => p.slug === x) || x === n12.slug)) bad.push('«99»: aparecem cânticos de teste');
      return bad.length ? bad.join('; ') : { pass: `«12»: ${r.slice(0, 4).length} primeiros na ordem; «99»: ${r99.length} resultados` };
    });
  }, { sev: 'média' });
  await t('FUN-121', 'Canc. Azul e Canc. Verde (v313): «12» encontra o da pág. 12 do azul; nas listas só a página azul, sem caixa; o cântico diz «pág. 12 do Cancioneiro Azul · pág. 300 do Cancioneiro Verde»; título da lista por extenso; perfil Cancioneiro vê os dois livros na gaveta; no Canc. Verde, a página verde e a ordem do verde', async () => {
    const songs = fixture.map(x => ({ ...x, number: x.number === 12 ? 912 : x.number }));
    const s = songs.filter(x => x.cancioneiro && !x.version_of && x.approved !== false && !songs.some(y => y.version_of === x.slug)).at(-1);
    Object.assign(s, { book_page: 300, book_page_azul: 12, number: 2100, title: 'Teste azul' });
    const row = (page, sl) => page.evaluate(sl => { const a = [...document.querySelectorAll('#rows li a')]; const i = a.findIndex(x => x.getAttribute('href') === '#/cantico/' + sl); return { i, n: a.length, bp: i < 0 ? '' : (a[i].querySelector('.bp')?.textContent || ''), box: i < 0 ? 0 : a[i].querySelectorAll('.bp b').length, pgs: a.map(x => +((x.querySelector('.bp')?.textContent || '').match(/\d+/) || [0])[0]) }; }, sl);
    return withApp({ perfil: 'cancioneiro', songs }, async ({ page }) => {
      await page.fill('#search', '12'); await sleep(900);
      let r = await row(page, s.slug);
      if (r.i < 0 || r.i > 1) return `«12»: posição ${r.i}`;
      if (r.bp.trim() !== 'pág. 12' || r.box) return `linha da pesquisa: «${r.bp}» (${r.box} caixas)`;
      await page.click(`#rows a[href="#/cantico/${s.slug}"]`); await sleep(900);
      const n = await page.evaluate(() => document.querySelector('#song .num')?.textContent || '');
      if (!/pág\. 12 do Cancioneiro Azul · pág\. 300 do Cancioneiro Verde/.test(n)) return `cântico: «${n}»`;
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(700);
      await page.click('#btn-menu'); await sleep(500);
      const az = await page.evaluate(() => [...document.querySelectorAll('#az .t')].map(x => x.textContent.trim()));
      if (!az.includes('Canc. Azul') || !az.includes('Canc. Verde')) return 'gaveta: ' + az.join(' | ');
      await page.evaluate(() => { location.hash = '#/lista/livro-verde.2'; }); await sleep(900);
      r = await row(page, s.slug);
      if (r.bp.trim() !== 'pág. 300') return `Canc. Verde: «${r.bp}»`;
      if (r.pgs.some((p, k) => k && p < r.pgs[k - 1])) return 'Canc. Verde fora da ordem: ' + r.pgs.join(',');
      await page.evaluate(() => { location.hash = '#/lista/livro-azul.0'; }); await sleep(900);
      r = await row(page, s.slug);
      if (r.i !== 0 || r.bp.trim() !== 'pág. 12') return `Canc. Azul: posição ${r.i}, «${r.bp}»`;
      const lt = await page.evaluate(() => document.querySelector('#list-title')?.textContent || '');
      if (!/Cancioneiro Azul/.test(lt)) return `título da lista: «${lt}»`;
      return { pass: `Canc. Azul ${r.n} cânticos, pág. 12 em 1.º` };
    });
  }, { sev: 'média' });
  await t('FUN-122', 'Índice dos livros (v314, ?demo): abrir um livro mostra primeiro as secções do índice (#/lista/<livro>.<i>, com contagem, sem cânticos); a secção lista só os seus cânticos, com o nome do livro por cima do título da secção; secção vazia ou inexistente volta ao índice (v315)', () => withApp({ perfil: 'cancioneiro', hash: '#/lista/livro-verde' }, async ({ page }) => {
    await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {});
    const ix = await page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => ({ h: a.getAttribute('href'), t: a.querySelector('.t')?.textContent.trim(), n: +(a.querySelector('.n')?.textContent || 0) })));
    const lt = await page.evaluate(() => document.querySelector('#list-title')?.textContent.trim() || '');
    if (lt !== 'Cancioneiro Verde') return `título do índice: «${lt}»`;
    if (!ix.length || ix.some(x => !/^#\/lista\/livro-verde\.\d$/.test(x.h) || !x.t || !(x.n > 0))) return 'índice: ' + JSON.stringify(ix);
    if (await count(page, '#rows a[href^="#/cantico/"]')) return 'o índice mostra cânticos';
    await page.click(`#rows a[href="${ix[0].h}"]`); await sleep(900);
    const sec = await page.evaluate(() => ({ k: document.querySelector('#list-title .list-kicker')?.textContent.trim(), t: document.querySelector('#list-title')?.textContent.trim(), n: document.querySelectorAll('#rows a[href^="#/cantico/"]').length }));
    if (sec.k !== 'Cancioneiro Verde' || !sec.t.endsWith(ix[0].t)) return 'título da secção: ' + JSON.stringify(sec);
    if (sec.n !== ix[0].n) return `secção com ${sec.n} cânticos, índice diz ${ix[0].n}`;
    for (const h of ['#/lista/livro-verde.5', '#/lista/livro-verde.9']) {
      await page.evaluate(h => { location.hash = h; }, h); await sleep(900);
      const u = await page.evaluate(() => location.hash);
      if (u !== '#/lista/livro-verde' || await count(page, '#rows a[href^="#/cantico/"]')) return `${h} não voltou ao índice (${u})`;
    }
    return { pass: ix.map(x => `${x.t} ${x.n}`).join(' · ') + ' · secções vazias → índice' };
  }), { sev: 'média' });
  await t('FUN-124', 'Listas sem o número do cântico (v319, ?demo): nas linhas das listas e da pesquisa não aparece o número (a página do livro fica); a pesquisa por número continua a encontrar o cântico; a página do cântico mantém o número', () => withApp({ perfil: 'coro', hash: '#/lista/todos' }, async ({ page }) => {
    await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {});
    const ns = await page.evaluate(() => [...document.querySelectorAll('#rows .n')].map(x => x.textContent.trim()).filter(t => /^\d+$/.test(t) || /^\d+pág/.test(t)));
    if (ns.length) return 'números nas linhas: ' + ns.slice(0, 5).join(', ');
    const s = fixture.find(x => x.number > 20 && x.cancioneiro && !x.version_of);
    await page.evaluate(() => { location.hash = '#/'; }); await sleep(300);
    await page.fill('#search', String(s.number)); await sleep(900);
    const hit = await page.evaluate(sl => !!document.querySelector(`#rows a[href="#/cantico/${sl}"]`), s.slug);
    if (!hit) return `pesquisa «${s.number}» não encontra ${s.slug}`;
    await page.click(`#rows a[href="#/cantico/${s.slug}"]`); await sleep(900);
    const num = await page.evaluate(() => document.querySelector('#song .num')?.textContent || '');
    return new RegExp('^' + s.number + '\\b').test(num.trim()) || `cântico sem número: «${num}»`;
  }), { sev: 'baixa' });
  await t('FUN-123', 'Vivifica (v316, ?demo): Coro vê o livro «Vivifica» na gaveta, com secções (categorias); o cântico mostra «Folha Vivifica», que abre a página do vivifica.pt numa moldura dentro da app, no modo Foco (só o cântico, v318), com «Abrir no vivifica.pt» para a página completa; cântico só do Vivifica (sem letra cá) mostra logo a folha na página; com letra cá fica a nossa letra e o botão; Maestro: «Importar letra do Vivifica» cria um rascunho (rever e publicar); Cancioneiro não vê nada disto', async () => {
    const vv = { source: 'vivifica', ref: '1250/viva-jesus' }, tg = { grp: 'Vivifica', tag: 'Mariana' };
    // sem os cânticos Vivifica do fixture (viv_moldura, viv_com_letra — acrescentados depois deste teste), para o índice ter só as 2 secções do teste
    const songs = [...fixture.filter(x => !(x.sources || []).some(z => z.source === 'vivifica')).map(x => x.slug === 'amazing_grace' ? { ...x, sources: [...(x.sources || []), { source: 'vivifica', ref: '9/amazing-grace' }], tags: [...(x.tags || []), { grp: 'Vivifica', tag: 'Final' }] } : x),
      { ...fixture[0], slug: 'viva_jesus', number: 9300, title: 'Viva Jesus', author: 'Afonso Sampaio Soares', language: 'pt', cancioneiro: false, lyrics: [], sources: [vv], tags: [tg], files: [], version_of: null }];
    const bad = [], ev = [];
    await withApp({ perfil: 'coro', songs }, async ({ page }) => {
      await page.route(/^https:\/\/vivifica\.pt\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>folha</p>' }));
      await page.click('#btn-menu'); await sleep(600);
      if (!(await count(page, '#az a[href="#/lista/livro-vivifica"]'))) { bad.push('sem «Vivifica» na gaveta'); return; }
      await page.click('#az a[href="#/lista/livro-vivifica"]'); await sleep(900);
      const ix = await page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => a.getAttribute('href') + ' ' + a.querySelector('.t')?.textContent.trim() + ' ' + a.querySelector('.n')?.textContent.trim()));
      ev.push('índice ' + ix.join(' | '));
      if (!ix.some(x => / Mariana \d+$/.test(x)) || !ix.some(x => / Final \d+$/.test(x)) || ix.some(x => !/^#\/lista\/livro-vivifica\.\d+ /.test(x))) bad.push('índice: ' + ix.join(' | '));
      await page.evaluate(() => { location.hash = '#/cantico/viva_jesus'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(900);
      const sg = await page.evaluate(() => ({ btn: !!document.querySelector('#song .scores a[href="#/cantico/viva_jesus/vivifica"]'), fr: document.querySelector('#song .viv-frame iframe')?.getAttribute('src') }));
      if (!sg.btn) bad.push('sem o botão «Folha Vivifica»'); if (sg.fr !== 'https://vivifica.pt/foco/cantico/1250') bad.push('sem letra: a folha não aparece logo na página (' + sg.fr + ')');
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await sleep(900);
      if (await count(page, '#song iframe')) bad.push('com letra cá: moldura na página'); if (!(await count(page, '#song .scores a[href="#/cantico/amazing_grace/vivifica"]'))) bad.push('com letra cá: sem «Folha Vivifica»');
      await page.evaluate(() => { location.hash = '#/cantico/viva_jesus'; }); await sleep(900);
      await page.click('#song .scores a[href="#/cantico/viva_jesus/vivifica"]'); await sleep(900);
      const fr = await page.evaluate(() => ({ open: !document.getElementById('pdfview').hidden, src: document.querySelector('#pdfpages iframe')?.getAttribute('src'), out: document.querySelector('#pdfpages a.viv-out')?.getAttribute('href') }));
      ev.push('moldura ' + fr.src);
      if (!fr.open || fr.src !== 'https://vivifica.pt/foco/cantico/1250' || fr.out !== 'https://vivifica.pt/canticos/1250/viva-jesus') bad.push('moldura: ' + JSON.stringify(fr));
      await page.click('#pdf-back'); await sleep(700);
      if (!(await page.evaluate(() => document.getElementById('pdfview').hidden && location.hash === '#/cantico/viva_jesus'))) bad.push('«Voltar» não fecha a moldura');
    });
    await withApp({ perfil: 'maestro', songs }, async ({ page }) => {
      await page.route(/^https:\/\/vivifica\.pt\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>folha</p>' }));
      await page.evaluate(() => { location.hash = '#/cantico/viva_jesus'; }); await page.waitForSelector('#viv-import', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '#viv-import'))) { bad.push('Maestro: sem «Importar letra do Vivifica»'); return; }
      await page.click('#viv-import'); await sleep(1200);
      const d = await page.evaluate(() => ({ bar: document.querySelector('#song .draft-bar')?.textContent || '', imp: !!document.getElementById('viv-import') }));
      ev.push('Maestro importa → rascunho');
      if (!/Rascunho de letra/.test(d.bar) || !/vivifica\.pt/.test(d.bar) || !/Letra do Vivifica/.test(d.bar) || d.imp) bad.push('importar: ' + JSON.stringify(d).slice(0, 200));
    });
    await withApp({ perfil: 'coro', songs }, async ({ page }) => {
      await page.route(/^https:\/\/vivifica\.pt\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>folha</p>' }));
      await page.evaluate(() => { location.hash = '#/cantico/viva_jesus'; }); await sleep(1200);
      if (await count(page, '#viv-import')) bad.push('Coro vê «Importar»');
    });
    await withApp({ perfil: 'cancioneiro', songs }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      if (await count(page, 'a[href="#/lista/livro-vivifica"]')) bad.push('Cancioneiro vê o livro');
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await sleep(900);
      if (await count(page, 'a[href$="/vivifica"]')) bad.push('Cancioneiro vê «Folha Vivifica»');
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  // ---- v232: pesquisa tolerante a erros (busca.js) ----
  // dentro de uma folha o endereço é #/cantico/<slug>/folha/<id>: fica só o slug
  const slugsOf = page => page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => decodeURIComponent((a.getAttribute('href') || '').replace('#/cantico/', '').split('/')[0])));
  await t('FUN-74', 'Pesquisa com erros (v232, ?demo): «amazng» → Amazing Grace em 1.º; «swet sound» → Amazing Grace com trecho e <mark> em sweet/sound; perfil Cancioneiro não vê Pange lingua (fora do Cancioneiro) por título com erro nem pela letra, mas encontra Amazing Grace', async () => {
    const bad = [];
    const q = async (page, s) => { await page.fill('#search', s); await sleep(1600); return slugsOf(page); };
    await withApp({ perfil: 'coro' }, async ({ page }) => {
      const a = await q(page, 'amazng'); if (a[0] !== 'amazing_grace') bad.push('coro «amazng»: 1.º ' + (a[0] || 'nada'));
      const b = await q(page, 'swet sound'); if (!b.includes('amazing_grace')) bad.push('coro «swet sound»: sem Amazing Grace');
      const mk = await page.evaluate(() => { const a = document.querySelector('#rows li a[href="#/cantico/amazing_grace"]'); return a ? [...a.querySelectorAll('.snip mark')].map(m => m.textContent).join(' ') : null; });
      if (mk === null || !/sweet/i.test(mk) || !/sound/i.test(mk)) bad.push('coro «swet sound»: marcas ' + JSON.stringify(mk));
      const c = await q(page, 'pange lyngua'); if (c[0] !== 'pange_lingua') bad.push('coro «pange lyngua»: 1.º ' + (c[0] || 'nada'));
    });
    await withApp({ perfil: 'cancioneiro' }, async ({ page }) => {
      for (const s of ['pange lyngua', 'sanguinisque pretiosi', 'generosi']) if ((await q(page, s)).includes('pange_lingua')) bad.push(`cancioneiro «${s}»: mostra Pange lingua`);
      if (!(await q(page, 'swet sound')).includes('amazing_grace')) bad.push('cancioneiro «swet sound»: sem Amazing Grace');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-75', 'Pesquisa e servidor (v232, modo real simulado): números («12») e < 3 letras («ab») nunca chamam op search; «grace» chama uma vez e repetir a mesma pesquisa usa a cache; sem rede, #status «Sem ligação: a pesquisa só procura nos títulos, autores, números e páginas.»', () => withApp({ real: { role: 'coro' }, wait: '#rows li a', timeout: 20000 }, async ({ page, calls, ctx }) => {
    const n = () => calls.filter(c => c.startsWith('search:')).length, bad = [];
    const typ = async s => { await page.fill('#search', s); await sleep(1300); };
    await typ('12'); await typ('ab'); await typ('123');
    if (n()) bad.push(`números/curtas chamaram search ${n()}×`);
    await typ('grace'); const n1 = n();
    if (n1 !== 1) bad.push(`«grace»: ${n1} chamadas (esperado 1)`);
    await typ('x'); await typ('grace');
    if (n() !== n1) bad.push('«grace» repetido voltou a chamar o servidor (sem cache)');
    await ctx.setOffline(true); await typ('santa');
    const st = await txt(page, '#status'); await ctx.setOffline(false);
    if (!/Sem ligação: a pesquisa só procura nos títulos, autores, números e páginas\./.test(st)) bad.push('sem rede: #status «' + st.trim().slice(0, 80) + '»');
    return bad.length ? bad.join('; ') : true;
  }), { sev: 'média' });
  await t('FUN-76', 'Hit da partitura (v233, modo real simulado): o servidor devolve field «pdf» → a linha do cântico mostra «Na partitura: …» com a palavra marcada; um hit da letra não leva o prefixo', () => withApp({ real: { role: 'coro', conteudo: (op, b) => op === 'search' ? { body: { hits: /quadrifolium/.test(b.q) ? [{ slug: 'amazing_grace', score: 1, field: 'pdf', snip: 'ramo quadrifolium sobre a mesa', marks: ['quadrifolium'] }] : /zeternalis/.test(b.q) ? [{ slug: 'salve_regina', score: 1, field: 'lyrics', snip: 'linha zeternalis de exemplo', marks: ['zeternalis'] }] : [] } } : null }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
    const row = async (q, slug) => { await page.fill('#search', q); await sleep(1500); return page.evaluate(s => { const a = document.querySelector(`#rows li a[href="#/cantico/${s}"]`); const sn = a && a.querySelector('.snip'); return sn ? { t: sn.textContent, m: [...sn.querySelectorAll('mark')].map(x => x.textContent) } : null; }, slug); };
    const bad = [], p = await row('quadrifolium', 'amazing_grace');
    if (!p) bad.push('hit pdf não aparece na lista');
    else { if (!/^Na partitura: /.test(p.t)) bad.push('sem «Na partitura:» — ' + p.t); if (!p.m.includes('quadrifolium')) bad.push('palavra não marcada'); }
    const l = await row('zeternalis', 'salve_regina');
    if (!l) bad.push('hit da letra não aparece'); else if (/Na partitura/.test(l.t)) bad.push('hit da letra com «Na partitura:»');
    return bad.length ? bad.join('; ') : true;
  }), { sev: 'média' });
  await t('FUN-77', '«A pesquisar…» (v235; v283 «A pesquisar…» e «Nenhum cântico encontrado», que só aparece depois de ~900 ms sem teclas; modo real simulado, servidor da pesquisa com 2 s de atraso): «grace» → #list-title «A procurar…» com as linhas do telemóvel já na lista, depois «N resultados»; número logo para «12», «sw», «grace» repetido (cache) e depois de um erro do servidor na mesma pesquisa (sem nova chamada)', () => withApp({ real: { role: 'coro', searchDelay: 2000, conteudo: (op, b) => op === 'search' && /zzzerro/.test(b.q) ? { body: { error: 'erro simulado' }, status: 500 } : null }, wait: '#rows li a', timeout: 20000, allowErrors: true }, async ({ page, calls }) => {
    const bad = [], NUM = /^(\d+ resultados?|Nenhum cântico encontrado)$/; // v283: «Nenhum cântico encontrado» em vez de «0 resultados»
    const title = () => page.evaluate(() => document.querySelector('#list-title')?.textContent.trim() || '');
    const at = async (q, ms) => { await page.fill('#search', q); await sleep(ms); return title(); };
    const nCalls = () => calls.filter(c => c.startsWith('search:')).length;
    let t1 = await at('grace', 300);
    if (t1 !== 'A pesquisar…') bad.push(`«grace» à espera: «${t1}»`); // v283: «A pesquisar…» (antes «A procurar…»)
    const rows = await slugsOf(page); if (!rows.includes('amazing_grace')) bad.push('«grace» à espera: lista sem o que o telemóvel encontrou');
    await sleep(2800); t1 = await title(); if (!NUM.test(t1)) bad.push(`«grace» depois da resposta: «${t1}»`);
    for (const q of ['12', 'sw']) { const x = await at(q, 1100); /* v283: sem resultados mostra «A pesquisar…» até ~900 ms sem teclas */ if (!NUM.test(x)) bad.push(`«${q}»: «${x}» (esperado o número logo)`); }
    const c0 = nCalls(), tc = await at('grace', 300); if (!NUM.test(tc)) bad.push(`«grace» em cache: «${tc}»`); if (nCalls() !== c0) bad.push('«grace» em cache voltou a chamar o servidor');
    await at('zzzerro', 300); await sleep(2800); const te = await title(); if (!NUM.test(te)) bad.push(`depois do erro: «${te}»`);
    await at('x', 300); const c1 = nCalls(), tr = await at('zzzerro', 1100);
    if (!NUM.test(tr)) bad.push(`«zzzerro» depois do erro: «${tr}» (esperado o número logo)`); await sleep(800); if (nCalls() !== c1) bad.push('«zzzerro» depois do erro voltou a chamar o servidor');
    return bad.length ? bad.join('; ') : true;
  }), { sev: 'baixa' });
  await t('FUN-78', 'Som com texto ao vivo (v236, modo real simulado, microfone falso do Chromium, transcribe e match simulados): 1.º pedido ao transcribe aos ~2 s, um de cada vez; #listen-text mostra logo o texto; «A ouvir… parece «Amazing Grace»» com score ≥ 0,2; texto igual → sem novo match; texto claro com ≥ 6 palavras termina em #/ouvir com Amazing Grace; sem correspondência pára aos 15 s', async () => {
    const fb = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
    const bad = [];
    try {
      const T = ['amazing grace', 'amazing grace', 'amazing grace how sweet the sound that saved a wretch like me'];
      const run = async (texts, matchFor, conteudo) => {
        const st = { t0: 0, times: [], inflight: 0, overlap: 0 };
        const mode = { role: 'coro', canListen: true,
          transcribe: async () => { st.inflight++; if (st.inflight > 1) st.overlap++; st.times.push((Date.now() - st.t0) / 1000); await sleep(400); st.inflight--; return { text: texts[Math.min(st.times.length - 1, texts.length - 1)] }; },
          conteudo: conteudo || ((op, b) => op === 'match' ? { body: { matches: matchFor(b.text) } } : null) };
        const app = await open({ engine: fb, real: mode, permissions: ['microphone'], wait: '#rows li a', timeout: 20000 });
        try {
          await app.page.waitForSelector('#btn-mic', { state: 'visible', timeout: 8000 });
          st.t0 = Date.now(); await app.page.click('#btn-mic');
          return { st, app };
        } catch (e) { await app.close(); throw e; }
      };
      // 1) texto que cresce até ser claro
      {
        const { st, app } = await run(T, text => /wretch/.test(text) ? [{ slug: 'amazing_grace', score: 0.9, snip: 'that saved a wretch like me' }] : [{ slug: 'amazing_grace', score: 0.25, snip: 'amazing grace' }]);
        const { page, calls } = app;
        try {
          for (let i = 0; i < 40 && !st.times.length; i++) await sleep(100);
          await sleep(700);
          const lt = await txt(page, '#listen-text'), ls = await txt(page, '#listen-status');
          if (!/amazing grace/.test(lt)) bad.push('texto ao vivo: #listen-text «' + lt.trim().slice(0, 60) + '»');
          if (!/A ouvir… parece «Amazing Grace»/.test(ls)) bad.push('estado: «' + ls.trim().slice(0, 60) + '»');
          for (let i = 0; i < 120 && !/#\/ouvir/.test(page.url()); i++) await sleep(100);
          await sleep(1500);
          const tr = calls.filter(c => c === 'transcribe').length, mt = calls.filter(c => c.startsWith('match:')).length;
          if (!st.times.length) bad.push('nenhum pedido ao transcribe'); else if (st.times[0] < 1.8 || st.times[0] > 3.6) bad.push(`1.º pedido aos ${st.times[0].toFixed(1)} s (esperado ~2 s)`);
          if (st.overlap) bad.push(`${st.overlap} pedidos ao transcribe em simultâneo`);
          if (tr !== 3) bad.push(`${tr} pedidos ao transcribe (esperado 3: termina no texto claro)`);
          if (mt !== 2) bad.push(`${mt} pedidos de match (esperado 2: o texto repetido não pede de novo)`);
          if (!/#\/ouvir/.test(page.url())) bad.push('não terminou em #/ouvir');
          else if (!(await slugsOf(page)).includes('amazing_grace')) bad.push('resultado sem Amazing Grace');
        } finally { await app.close(); }
      }
      // 2) sem correspondência: pára aos 15 s
      {
        const { st, app } = await run(['texto sem correspondencia nenhuma'], () => []);
        const { page } = app;
        try {
          for (let i = 0; i < 230 && !(await page.evaluate(() => document.querySelector('#listen').hidden)); i++) await sleep(100);
          const end = (Date.now() - st.t0) / 1000, last = st.times[st.times.length - 1] || 0;
          if (!(await page.evaluate(() => document.querySelector('#listen').hidden)) && end >= 22.9) bad.push('sem correspondência: ainda a ouvir aos 23 s');
          if (last > 16) bad.push(`sem correspondência: pedido aos ${last.toFixed(1)} s (máximo 15 s)`);
          if (st.times.length < 4 || st.times.length > 8) bad.push(`sem correspondência: ${st.times.length} pedidos (esperado 4–8 em 15 s)`);
          if (st.overlap) bad.push(`sem correspondência: ${st.overlap} pedidos em simultâneo`);
        } finally { await app.close(); }
      }
      // 3) v301: match lento (5 s) e o texto a mudar a cada transcrição: nunca dois match em simultâneo, e o último texto é o pedido
      {
        const mst = { inflight: 0, overlap: 0, texts: [] };
        const texts = Array.from({ length: 8 }, (_, i) => 'texto sem correspondencia ' + 'mais '.repeat(i));
        const slow = async (op, b) => { if (op !== 'match') return null; mst.inflight++; if (mst.inflight > 1) mst.overlap++; mst.texts.push(b.text); await sleep(5000); mst.inflight--; return { body: { matches: [] } }; };
        const { st, app } = await run(texts, null, slow);
        const { page } = app;
        try {
          for (let i = 0; i < 230 && !(await page.evaluate(() => document.querySelector('#listen').hidden)); i++) await sleep(100);
          await sleep(3000);
          if (mst.overlap) bad.push(`match lento: ${mst.overlap} pedidos de match em simultâneo`);
          if (mst.texts.length < 2) bad.push(`match lento: só ${mst.texts.length} pedidos de match`);
          if (mst.texts.length >= st.times.length) bad.push(`match lento: ${mst.texts.length} match para ${st.times.length} transcrições (esperado menos)`);
        } finally { await app.close(); }
      }
    } finally { await fb.close(); }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-89', 'Librone dei canti (v250, ?demo, fonte librone injetada no amazing_grace e uma ref com aspas no salve_regina): Coro vê «Librone dei canti» na gaveta (com contagem), o chip da fonte e a ligação https://www.libronedeicanti.it/canti/<ref>.html (target=_blank, rel=noopener); a ref com aspas fica codificada no endereço (sem atributos a mais); Cancioneiro sem o livro na gaveta e sem a ligação', async () => {
    const songs = fixture.map(x => x.slug === 'amazing_grace' ? { ...x, sources: [...(x.sources || []), { source: 'librone', ref: '1234' }] }
      : x.slug === 'salve_regina' ? { ...x, sources: [...(x.sources || []), { source: 'librone', ref: 'x" onmouseover="alert(1)' }] } : x);
    const bad = [];
    const link = page => page.evaluate(() => [...document.querySelectorAll('#song a')].filter(a => /libronedeicanti/.test(a.getAttribute('href') || '')).map(a => ({ href: a.getAttribute('href'), t: a.target, rel: a.rel, attrs: a.getAttributeNames() })));
    await withApp({ perfil: 'coro', songs, hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      const l = await link(page);
      if (!l.length) bad.push('Coro: sem ligação para o librone');
      else { if (l[0].href !== 'https://www.libronedeicanti.it/canti/1234.html') bad.push('endereço ' + l[0].href); if (l[0].t !== '_blank' || !/noopener/.test(l[0].rel)) bad.push('ligação sem target=_blank / rel=noopener'); }
      if (!/Librone dei canti/.test(await txt(page, '#song .src-chip, #song'))) bad.push('Coro: sem chip da fonte');
      await page.evaluate(() => { location.hash = '#/cantico/salve_regina'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      const q = await link(page);
      if (q.length && (q[0].attrs.some(a => /^on/i.test(a)) || !/%22/.test(q[0].href))) bad.push('ref com aspas não codificada: ' + JSON.stringify(q[0]));
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(400); await page.click('#btn-menu'); await sleep(500);
      const d = await page.evaluate(() => { const a = document.querySelector('a[href="#/lista/livro-librone"]'); return a ? a.textContent.replace(/\s+/g, ' ').trim() : null; });
      if (!d) bad.push('Coro: sem «Librone dei canti» na gaveta'); else if (!/\d/.test(d)) bad.push('gaveta sem contagem: ' + d);
    });
    await withApp({ perfil: 'cancioneiro', songs, hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      if ((await link(page)).length) bad.push('Cancioneiro vê a ligação para o librone');
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(400); await page.click('#btn-menu'); await sleep(500);
      if (await count(page, 'a[href="#/lista/livro-librone"]')) bad.push('Cancioneiro vê o livro na gaveta');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-118', 'Livro Cancioneiro EJNS (v304, ?demo): Coro vê «EJNS» na gaveta (nome desde v322; antes «Canc. EJNS») com contagem, entre «CANTI 2024» e «Coros & Companhia»; #/lista/livro-ejns lista só os cânticos com fonte ejns; o cântico mostra o chip «EJNS» (v322) e já não «Cancioneiro EJNS»; Cancioneiro não vê o livro', async () => {
    const songs = fixture.map(x => x.slug === 'amazing_grace' ? { ...x, sources: [...(x.sources || []), { source: 'ejns', ref: '012' }], tags: [...(x.tags || []), { grp: 'Cancioneiro EJNS', tag: 'Cânticos' }] } : x);
    const bad = [], ev = [];
    await withApp({ perfil: 'coro', songs }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      const d = await page.evaluate(() => { const hs = [...document.querySelectorAll('a[href^="#/lista/livro-"]')].map(a => a.getAttribute('href').slice(8)); const a = document.querySelector('a[href="#/lista/livro-ejns"]'); return { order: hs, text: a ? a.textContent.replace(/\s+/g, ' ').trim() : null }; });
      ev.push('gaveta ' + d.order.join(','));
      if (!d.text) { bad.push('Coro: sem «EJNS» na gaveta'); return; }
      if (!/^EJNS ?\d/.test(d.text) || /Canc/.test(d.text) || !/\d/.test(d.text)) bad.push('entrada da gaveta: «' + d.text + '»');
      const i = d.order.indexOf('livro-ejns'), c = d.order.indexOf('livro-canti'), k = d.order.indexOf('livro-cc');
      if (c >= 0 && i < c) bad.push('EJNS antes de CANTI 2024'); if (k >= 0 && i > k) bad.push('EJNS depois de Coros & Companhia');
      await page.click('a[href="#/lista/livro-ejns"]'); await sleep(900);
      const ix = await page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => a.getAttribute('href') + ' ' + a.textContent.replace(/\s+/g, ' ').trim()));
      ev.push('índice ' + ix.join(' | '));
      if (ix.length !== 1 || !/^#\/lista\/livro-ejns\.0 Cânticos ?1/.test(ix[0])) bad.push('índice do livro: ' + ix.join(' | '));
      await page.click('a[href="#/lista/livro-ejns.0"]'); await sleep(900);
      const sl = await slugsOf(page); ev.push('lista ' + sl.join(','));
      if (!sl.includes('amazing_grace')) bad.push('lista do livro sem amazing_grace'); if (sl.some(x => x !== 'amazing_grace')) bad.push('lista do livro com cânticos sem ejns: ' + sl.filter(x => x !== 'amazing_grace').join(', '));
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      const st = await txt(page, '#song'); if (!/EJNS/.test(st)) bad.push('cântico sem o chip «EJNS»'); if (/Cancioneiro EJNS/.test(st)) bad.push('cântico ainda com «Cancioneiro EJNS»');
    });
    await withApp({ perfil: 'cancioneiro', songs }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      if (await count(page, 'a[href="#/lista/livro-ejns"]')) bad.push('Cancioneiro vê o livro na gaveta');
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-125', 'Livro Verbum Dei (v323, ?demo, fixture com fonte verbumdei em amazing_grace): Coro vê «Verbum Dei» na gaveta com contagem; o índice tem as secções (coleções do site) e só a que tem cânticos; o cântico mostra a ligação «Verbum Dei» para a página no lisboa.verbumdei.org; Cancioneiro não vê o livro nem a ligação', async () => {
    const songs = fixture.map(x => x.slug === 'amazing_grace' ? { ...x, sources: [...(x.sources || []), { source: 'verbumdei', ref: 'amazing-grace' }], tags: [...(x.tags || []), { grp: 'Verbum Dei', tag: 'Internacional' }] } : x);
    const bad = [], ev = [];
    await withApp({ perfil: 'coro', songs }, async ({ page }) => {
      const home = await page.evaluate(() => [...document.querySelectorAll('#rows li')].map(l => l.className === 'cat-head' ? '#' + l.textContent.trim() : l.textContent.replace(/\s+/g, ' ').trim()));
      ev.push('início ' + home.filter(x => x[0] === '#').join(','));
      const hi = home.indexOf('#Verbum Dei');
      if (hi < 0 || !/^Internacional ?1/.test(home[hi + 1] || '')) bad.push('página inicial sem a secção «Verbum Dei»: ' + home.filter(x => x[0] === '#').join(','));
      await page.click('#btn-menu'); await sleep(600);
      const d = await page.evaluate(() => { const a = document.querySelector('a[href="#/lista/livro-verbumdei"]'); return a ? a.textContent.replace(/\s+/g, ' ').trim() : null; });
      ev.push('gaveta ' + d);
      if (!d) { bad.push('Coro: sem «Verbum Dei» na gaveta'); return; }
      if (!/^Verbum Dei ?\d/.test(d)) bad.push('entrada da gaveta: «' + d + '»');
      await page.click('a[href="#/lista/livro-verbumdei"]'); await sleep(900);
      const ix = await page.evaluate(() => [...document.querySelectorAll('#rows li a')].map(a => a.getAttribute('href') + ' ' + a.textContent.replace(/\s+/g, ' ').trim()));
      ev.push('índice ' + ix.join(' | '));
      if (ix.length !== 1 || !/^#\/lista\/livro-verbumdei\.2 Internacional ?1/.test(ix[0])) bad.push('índice do livro: ' + ix.join(' | '));
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      const h = await page.evaluate(() => { const a = [...document.querySelectorAll('#song a.pdf')].find(x => /Verbum Dei/.test(x.textContent)); return a ? a.href + ' ' + a.target : null; });
      ev.push('ligação ' + h);
      if (h !== 'https://lisboa.verbumdei.org/cancioneiro/amazing-grace/ _blank') bad.push('ligação do cântico: ' + h);
    });
    await withApp({ perfil: 'cancioneiro', songs }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      if (await count(page, 'a[href="#/lista/livro-verbumdei"]')) bad.push('Cancioneiro vê o livro na gaveta');
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(600);
      if (/Verbum Dei/.test(await txt(page, '#song'))) bad.push('Cancioneiro vê «Verbum Dei» no cântico');
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-88', 'Cache de letras (v249 v2, v251 v3, v252 v4…; modo real simulado; a versão atual lê-se do app.js): as cópias antigas (cancioneiro.letras.<id> e a versão anterior) são apagadas ao abrir e a letra antiga não aparece; o cântico pede a letra e fica na chave atual; ao recarregar abre da cópia nova sem novo pedido', async () => {
    const cur = +((fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/'cancioneiro\.letras\.v(\d+)\.'/) || [])[1] || 0);
    if (!cur) return 'não encontrei a chave da cópia de letras no app.js';
    const uid = '11111111-1111-4111-8111-111111111111', OLD = 'cancioneiro.letras.' + uid, OLD2 = `cancioneiro.letras.v${cur - 1}.` + uid, NEW = `cancioneiro.letras.v${cur}.` + uid;
    const old = [['amazing_grace', { lyrics: [{ type: 'verse', lines: ['TEXTO ANTIGO DA CACHE'] }], translation: null, edited: false, nc: false }]];
    return withApp({ real: { role: 'coro' }, storage: { [OLD]: old, [OLD2]: old }, wait: '#rows li a', timeout: 20000 }, async ({ page, calls }) => {
      const bad = [];
      for (const k of [OLD, OLD2]) if (await page.evaluate(k => localStorage.getItem(k) !== null, k)) bad.push('a cópia antiga ' + k.replace(uid, '<id>') + ' não foi apagada');
      const songCalls = () => calls.filter(c => c === 'song:amazing_grace' || (c.startsWith('songs:') && c.split(/[:,]/).includes('amazing_grace'))).length;
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(1500);
      const t1 = await txt(page, '#song');
      if (/TEXTO ANTIGO DA CACHE/.test(t1)) bad.push('mostrou a letra da cópia antiga');
      if (!/grace/i.test(t1)) bad.push('o cântico abriu sem letra');
      if (!songCalls()) bad.push('não pediu a letra ao servidor');
      const has = await page.evaluate(k => { try { return JSON.parse(localStorage.getItem(k) || '[]').some(([s]) => s === 'amazing_grace'); } catch (e) { return false; } }, NEW);
      if (!has) bad.push('letra não guardada em ' + NEW.replace(uid, '<id>'));
      const n = songCalls(); await page.reload(); await page.waitForSelector('#song h1', { timeout: 15000 }).catch(() => {}); await sleep(1500);
      if (!/grace/i.test(await txt(page, '#song'))) bad.push('depois de recarregar, sem letra');
      if (songCalls() > n) bad.push('depois de recarregar, voltou a pedir a letra ao servidor');
      return bad.length ? bad.join('; ') : true;
    });
  }, { sev: 'média' });
  await t('FUN-90', '«Editar cântico» com rascunho (v251, ?demo, Maestro): no cantico_por_transcrever, #btn-edit abre #song-new com #sn-text preenchido com o rascunho e #sn-hint a avisar que fica publicada; «Guardar» publica (a caixa do rascunho desaparece e a letra aparece); num cântico com letra, #sn-text traz a letra e sem aviso de rascunho', async () => {
    const bad = [];
    await withApp({ perfil: 'maestro', hash: '#/cantico/cantico_por_transcrever' }, async ({ page }) => {
      await page.waitForSelector('.draft-bar', { timeout: 8000 }).catch(() => {});
      const be = page.locator('#btn-edit'); await be.scrollIntoViewIfNeeded().catch(() => {});
      if (!(await be.count())) { bad.push('sem «Editar cântico»'); return; }
      await be.click(); await sleep(700);
      const f = await page.evaluate(() => ({ open: document.querySelector('#song-new').open, text: document.querySelector('#sn-text').value, hint: document.querySelector('#sn-hint').textContent }));
      if (!f.open) { bad.push('«Editar cântico» não abriu'); return; }
      if (!/Primeira linha do rascunho/.test(f.text)) bad.push('a letra não vem preenchida com o rascunho: «' + f.text.slice(0, 50) + '»');
      if (!/rascunho/i.test(f.hint) || !/public/i.test(f.hint)) bad.push('sem aviso de rascunho/publicação: «' + f.hint.trim().slice(0, 80) + '»');
      await page.click('#sn-save'); await sleep(1800);
      if (await page.evaluate(() => document.querySelector('#song-new').open)) { const m = await txt(page, '#sn-msg'); bad.push('«Guardar» não fechou: ' + m.slice(0, 60)); return; }
      if (await count(page, '.draft-bar')) bad.push('depois de guardar, a caixa do rascunho continua');
      if (!/Primeira linha do rascunho/.test(await txt(page, '#song'))) bad.push('depois de guardar, a letra não aparece');
    });
    await withApp({ perfil: 'maestro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
      await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {});
      const be = page.locator('#btn-edit'); await be.scrollIntoViewIfNeeded().catch(() => {}); if (!(await be.count())) return;
      await be.click(); await sleep(700);
      const f = await page.evaluate(() => ({ text: document.querySelector('#sn-text').value, hint: document.querySelector('#sn-hint').textContent }));
      if (!/Salve, Regina/.test(f.text)) bad.push('cântico com letra: #sn-text sem a letra');
      if (/rascunho/i.test(f.hint)) bad.push('cântico com letra: aviso de rascunho');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-95', 'Folhas de revisão no topo da gaveta (v267, ?demo, Maestro): «Rever recortes dos livros…» (por publicar, sem created_by) aparece em #az logo a seguir a «Rascunhos de letra» e antes do título «Livros», e não na secção «Folhas»; uma folha de um Maestro com título parecido (com created_by) continua em «Folhas», tal como a Missa de domingo', async () => {
    const exp = new Date(Date.now() + 30 * 864e5).toISOString();
    const rev = { id: 'rev1', title: 'Rever recortes dos livros (1 dez)', audience: 'coro', duration: '1w', expires_at: exp, created_by: null, published: false, sections: [], songs: [{ song_slug: 'amazing_grace', position: 0 }] };
    const fake = { id: 'revM', title: 'Rever recortes dos livros (do Maestro)', audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost', published: false, sections: [], songs: [{ song_slug: 'salve_regina', position: 0 }] };
    return withApp({ perfil: 'maestro', cols: [...demoCols(), rev, fake] }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      const o = await page.evaluate(() => {
        const li = [...document.querySelectorAll('#az > li')], at = f => li.findIndex(f);
        const href = h => at(x => !!x.querySelector(`a[href="${h}"]`)), head = t => at(x => x.classList.contains('cat-head') && x.textContent.trim() === t);
        return { rasc: href('#/lista/livro-rascunhos'), rev: href('#/lista/colecao-rev1'), fake: href('#/lista/colecao-revM'), missa: href('#/lista/colecao-demo1'), livros: head('Livros'), folhas: head('Folhas') };
      });
      const bad = [];
      if (o.rev < 0) return 'a folha de revisão não aparece na gaveta: ' + JSON.stringify(o);
      if (o.rasc < 0) bad.push('sem «Rascunhos de letra» na gaveta');
      else if (o.rev !== o.rasc + 1) bad.push(`folha de revisão na posição ${o.rev}, «Rascunhos de letra» em ${o.rasc} (esperada logo a seguir)`);
      if (o.livros >= 0 && o.rev > o.livros) bad.push('folha de revisão depois de «Livros»');
      if (o.folhas >= 0 && o.rev > o.folhas) bad.push('folha de revisão dentro de «Folhas»');
      if (o.folhas < 0 || o.fake < o.folhas) bad.push('folha do Maestro com título parecido fora de «Folhas»: ' + JSON.stringify(o));
      if (o.folhas < 0 || o.missa < o.folhas) bad.push('Missa de domingo fora de «Folhas»');
      return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(o) } : { pass: JSON.stringify(o) };
    });
  }, { sev: 'baixa' });
  // ---- v269: estatísticas de utilização ----
  await t('FUN-96', 'Estatísticas de utilização (v269, ?demo): no Perfil, a.perfil-stats «Estatísticas de utilização» só no Gestor, logo a seguir a «Gestão de utilizadores» (Maestro tem Gestão sem Estatísticas; Coro e Cancioneiro nenhum); #/estatisticas abre view-admin com o título «Estatísticas» e os dados de exemplo; botões de período 7/30/90/365 (data-days) mudam o período; noutro perfil #/estatisticas só mostra o aviso; no ?demo nenhum pedido rpc/log_usage', async () => {
    const bad = [], ev = [];
    for (const perfil of ['cancioneiro', 'coro', 'maestro', 'gestor']) await withApp({ perfil }, async ({ page }) => {
      if (perfil === 'gestor') await page.waitForSelector('#bo-perfil', { timeout: 10000 }).catch(() => {});
      await page.click(perfil === 'gestor' ? '#bo-perfil' : '#btn-perfil'); await sleep(500); // v272: o Gestor abre a gestão; «Ver cânticos» abre o Perfil
      const l = await page.evaluate(() => [...document.querySelectorAll('#perfis-list .perfil-admin')].map(a => ({ t: a.textContent.trim(), h: a.getAttribute('href'), st: a.classList.contains('perfil-stats') })));
      ev.push(perfil + ': ' + (l.map(x => x.h).join(',') || '—'));
      const want = perfil === 'gestor' ? '#/gestao,#/estatisticas' : perfil === 'maestro' ? '#/gestao' : '';
      if (l.map(x => x.h).join(',') !== want) bad.push(`${perfil}: ligações ${JSON.stringify(l.map(x => x.h))} (esperado ${want || 'nenhuma'})`);
      const s = l.find(x => x.st); if (s && !/^Estatísticas de utilização/.test(s.t)) bad.push('texto da ligação: ' + s.t);
      if (perfil === 'maestro') { await page.keyboard.press('Escape'); await page.evaluate(() => { location.hash = '#/estatisticas'; }); await sleep(800);
        const n = await page.evaluate(() => document.querySelector('#admin')?.textContent || ''); if (!/Só o perfil Gestor/.test(n)) bad.push('Maestro em #/estatisticas: ' + n.slice(0, 80)); }
    });
    await withApp({ perfil: 'gestor' }, async ({ page, calls }) => {
      const reqs = []; page.on('request', r => { if (/rpc\/log_usage|rpc\/usage_stats/.test(r.url())) reqs.push(r.url()); });
      await page.waitForSelector('#bo-perfil', { timeout: 10000 }).catch(() => {}); await page.click('#bo-perfil'); await sleep(500);
      await page.click('#perfis-list a.perfil-stats'); await sleep(1200);
      const st = await page.evaluate(() => ({ h: location.hash, view: !document.querySelector('#view-admin')?.hidden, title: document.querySelector('#admin-title')?.textContent.trim(), days: [...document.querySelectorAll('#admin [data-days]')].map(b => b.dataset.days), h2: [...document.querySelectorAll('#admin h2')].length, txt: document.querySelector('#admin')?.textContent.length || 0 }));
      ev.push(`gestor: ${st.h}, título «${st.title}», períodos ${st.days.join('/')}, ${st.h2} secções`);
      if (st.h !== '#/estatisticas' || !st.view || st.title !== 'Estatísticas') bad.push('ecrã: ' + JSON.stringify(st));
      if (st.days.join(',') !== '7,30,90,365') bad.push('períodos: ' + st.days.join(','));
      if (st.h2 < 3 || st.txt < 200) bad.push('dados de exemplo em falta: ' + JSON.stringify({ h2: st.h2, txt: st.txt }));
      const b = page.locator('#admin [data-days="90"]'); if (await b.count()) { await b.first().click(); await sleep(900);
        const on = await page.evaluate(() => { const x = document.querySelector('#admin [data-days="90"]'); return x && (x.classList.contains('on') || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-current') !== null); });
        if (!on) bad.push('90 dias: o botão não fica marcado'); }
      await sleep(500); if (reqs.length) bad.push('no ?demo houve pedidos: ' + reqs.join(', '));
    });
    // v272: o tutorial do Gestor passou a ser sobre a gestão (sem o passo das Estatísticas) — coberto pelo FUN-71
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-97', 'Registo de utilização (v269, modo real simulado, Coro): abrir um cântico gera, no lote seguinte (≤ 20 s), um POST rpc/log_usage com app.open e song.view (key = slug, mode, ver, sess); sem sessão (sem conta) nenhum log_usage', async () => {
    const bad = [], ev = [];
    await withApp({ real: { role: 'coro' }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
      const sent = []; page.on('request', r => { if (/rpc\/log_usage/.test(r.url())) { try { sent.push(JSON.parse(r.postData() || '{}')); } catch (e) { sent.push({}); } } });
      await page.evaluate(() => { location.hash = '#/cantico/salve_regina'; }); await sleep(1500);
      for (let i = 0; i < 26 && !sent.length; i++) await sleep(1000);
      const evs = sent.flatMap(b => b.evs || []);
      ev.push(`${sent.length} lote(s): ` + evs.map(e => e.ev + (e.key ? ':' + e.key : '')).join(', '));
      if (!sent.length) { bad.push('nenhum POST rpc/log_usage em 26 s'); return; }
      if (!evs.some(e => e.ev === 'app.open')) bad.push('sem app.open');
      const sv = evs.find(e => e.ev === 'song.view' && e.key === 'salve_regina'); if (!sv) bad.push('sem song.view do salve_regina');
      else if (!sv.sess || !sv.ver || sv.mode !== 'coro') bad.push('song.view sem sess/ver/mode coro: ' + JSON.stringify(sv));
    });
    await withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li' }, async ({ page }) => {
      const sent = []; page.on('request', r => { if (/rpc\/log_usage/.test(r.url())) sent.push(r.url()); });
      await sleep(22000); if (sent.length) bad.push('sem conta: houve log_usage'); else ev.push('sem conta: nenhum');
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  // ---- v272–v275: back office do Gestor ----
  await t('FUN-98', 'Back office do Gestor (v272–v281, ?demo): cada ecrã da gestão (#/ «Gestão», #/bo/pendentes, #/bo/folhas, #/bo/templates, #/bo/fontes, #/bo/grupos (v280, Maestro vai para a lista), #/estatisticas, #/gestao) abre em view-admin, sai de «A carregar…» em ≤ 8 s e tem conteúdo (pedido da webapp depois da v274, que ficava presa); #/ sem botão voltar e com ligações para pendentes, folhas, templates, estatísticas e #bo-perfil; nos outros perfis #/ continua a ser a lista', async () => {
    const bad = [], ev = [];
    const screens = [['#/', 'Gestão'], ['#/bo/pendentes', null], ['#/bo/folhas', null], ['#/bo/templates', null], ['#/bo/fontes', 'Fontes'], ['#/bo/grupos', null], ['#/estatisticas', 'Estatísticas'], ['#/gestao', null]];
    for (const [hash, title] of screens) await withApp({ perfil: 'gestor', hash }, async ({ page }) => {
      let st = null;
      for (let i = 0; i < 40; i++) {
        st = await page.evaluate(() => { const a = document.querySelector('#admin'), t = (a?.textContent || '').replace(/\s+/g, ' ').trim();
          return { view: !document.querySelector('#view-admin')?.hidden, title: document.querySelector('#admin-title')?.textContent.trim(), loading: /A carregar/.test(t) && t.length < 40, len: t.length, kids: a ? a.querySelectorAll('li, .bo-row, h2, table, .st-tile').length : 0, back: (b => !!b && !b.hidden && getComputedStyle(b).visibility !== 'hidden')(document.querySelector('#admin-back')) }; });
        if (st.view && !st.loading && st.len > 40 && st.kids) break; await sleep(200);
      }
      ev.push(`${hash}: «${st.title}» ${st.kids} itens`);
      if (!st.view) bad.push(`${hash}: não abre view-admin`);
      else if (st.loading) bad.push(`${hash}: ficou em «A carregar…»`);
      else if (st.len <= 40 || !st.kids) bad.push(`${hash}: sem conteúdo (${st.len} caracteres, ${st.kids} itens)`);
      if (title && st.title !== title) bad.push(`${hash}: título «${st.title}» (esperado «${title}»)`);
      if (!st.back) bad.push(`${hash}: sem botão voltar (v279/v285)`);
      if (hash === '#/') {
        const links = await page.evaluate(() => [...document.querySelectorAll('#admin a.bo-row')].map(a => a.getAttribute('href')));
        for (const h of ['#/bo/pendentes', '#/bo/folhas', '#/bo/templates', '#/bo/fontes', '#/estatisticas', '#/gestao']) if (!links.includes(h)) bad.push('#/ sem ligação ' + h);
        if (!(await count(page, '#bo-perfil'))) bad.push('#/ sem #bo-perfil «Ver cânticos»');
      }
    });
    // v280: #/bo/grupos só no Gestor; o Maestro vai para a lista
    await withApp({ perfil: 'maestro', hash: '#/bo/grupos' }, async ({ page }) => { await sleep(1200); const h = await page.evaluate(() => ({ h: location.hash, list: !document.querySelector('#view-list')?.hidden })); if (!h.list) bad.push('Maestro em #/bo/grupos: ' + JSON.stringify(h)); });
    for (const perfil of ['maestro', 'coro']) await withApp({ perfil }, async ({ page }) => {
      const ok = await page.waitForSelector('#rows li a', { timeout: 8000 }).then(() => true).catch(() => false);
      if (!ok) bad.push(`${perfil}: #/ sem a lista de cânticos`);
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'alta' });
  await t('FUN-99', 'Fontes (v277, ?demo, Gestor): #/bo/fontes com 7 cartões .bo-src-w[data-id] (v281: em <details class="bo-item"> fechados, abertos antes das ações); esconder o Songbook pede confirmação, marca .bo-off e (Maestro) tira o Songbook da gaveta; mostrar repõe; Cancioneiro e Novos Cânticos com o interruptor desligado; suspender a sincronização do Coro pede confirmação e mostra «suspensa», retomar tira; «Correr já» fica desativado com «corrida pedida»; Pastas do Drive: acrescentar (ligação …/drive/folders/<id>, nome «Natal» → natal, uma subpasta por cântico) e retirar com confirmação', async () => {
    const bad = [], ev = [];
    const card = (page, id) => page.evaluate(i => { const s = document.querySelector(`#admin .bo-src-w[data-id="${i}"]`); if (!s) return null;
      const sw = k => { const b = s.querySelector(`.switch-row[data-k="${k}"]`); return b ? { on: b.classList.contains('on'), dis: b.disabled } : null; };
      return { off: (s.classList.contains('bo-off') || !!s.querySelector('.bo-off')), txt: s.textContent.replace(/\s+/g, ' '), vis: sw('visible'), sus: sw('suspended'), run: (b => b ? { dis: b.disabled } : null)(s.querySelector('.bo-run')), roots: [...s.querySelectorAll('.bo-roots li b')].map(b => b.textContent.trim()) }; }, id);
    const tog = async (page, id, k, confirm) => { await openFold(page, `#admin .bo-src-w[data-id="${id}"]`); await page.click(`#admin .bo-src-w[data-id="${id}"] .switch-row[data-k="${k}"]`); if (confirm !== undefined) { await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); if (!(await count(page, '#app-dlg[open]'))) bad.push(`${id} ${k}: sem confirmação`); else await page.click(confirm ? '#app-dlg-ok' : '#app-dlg-cancel'); } await sleep(1000); };
    let hidden = null;
    await withApp({ perfil: 'gestor', hash: '#/bo/fontes' }, async ({ page }) => {
      await page.waitForSelector('#admin .bo-src-w[data-id]', { timeout: 10000 }).catch(() => {});
      const ids = await page.evaluate(() => [...document.querySelectorAll('#admin .bo-src-w[data-id]')].map(s => s.dataset.id));
      ev.push('cartões: ' + ids.join(','));
      if (ids.length !== 7) bad.push(`${ids.length} cartões (esperados 7)`);
      for (const id of ['original', 'novos']) { const c = await card(page, id); if (!c || !c.vis || !c.vis.dis) bad.push(`${id}: interruptor «Visível» não está desligado`); }
      await tog(page, 'songbook', 'visible', false); let c = await card(page, 'songbook'); if (!c || c.off) bad.push('Cancelar escondeu na mesma o Songbook');
      await tog(page, 'songbook', 'visible', true); c = await card(page, 'songbook'); if (!c || !c.off || c.vis.on) bad.push('esconder o Songbook: ' + JSON.stringify(c && { off: c.off, vis: c.vis }));
      hidden = await page.evaluate(() => localStorage.getItem('cancioneiro.demo.fontes.escondidas'));
      await tog(page, 'songbook', 'visible'); c = await card(page, 'songbook'); if (!c || c.off || !c.vis.on) bad.push('mostrar o Songbook não repôs');
      await tog(page, 'coro_clu', 'suspended', true); c = await card(page, 'coro_clu'); if (!c || !/suspensa/.test(c.txt) || !c.sus.on) bad.push('suspender o Coro: ' + JSON.stringify(c && c.sus));
      await tog(page, 'coro_clu', 'suspended'); c = await card(page, 'coro_clu'); if (!c || /— suspensa/.test(c.txt) || c.sus.on) bad.push('retomar o Coro não tirou «suspensa»');
      await openFold(page, '#admin .bo-src-w[data-id="coros_companhia"]'); await page.click('#admin .bo-src-w[data-id="coros_companhia"] .bo-run'); await sleep(1000);
      c = await card(page, 'coros_companhia'); if (!c || !c.run || !c.run.dis || !/corrida pedida/.test(c.txt)) bad.push('Correr já: ' + JSON.stringify(c && { run: c.run, pedida: /corrida pedida/.test(c.txt) }));
      const r0 = (await card(page, 'coro_clu')).roots; ev.push('pastas: ' + r0.join(','));
      await openFold(page, '#admin .bo-src-w[data-id="coro_clu"]'); await page.click('#admin .bo-src-w[data-id="coro_clu"] .bo-root-add'); await page.waitForSelector('#app-dlg[open] #app-dlg-input', { timeout: 3000 }).catch(() => {});
      await page.fill('#app-dlg-input', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr'); await page.click('#app-dlg-ok'); await sleep(500);
      await page.fill('#app-dlg-input', 'Natal'); await page.click('#app-dlg-ok'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: 'Uma subpasta por cântico' }).first().click(); await sleep(1200);
      const r1 = (await card(page, 'coro_clu')).roots; if (!r1.includes('natal') || r1.length !== r0.length + 1) bad.push('acrescentar pasta: ' + r1.join(','));
      const i = r1.indexOf('natal'); await openFold(page, '#admin .bo-src-w[data-id="coro_clu"]'); await page.click(`#admin .bo-src-w[data-id="coro_clu"] .bo-roots li[data-i="${i}"] .bo-root-del`);
      await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok'); await sleep(1200);
      const r2 = (await card(page, 'coro_clu')).roots; if (r2.join(',') !== r0.join(',')) bad.push('retirar pasta: ' + r2.join(','));
    });
    // Songbook escondido: o Maestro não o vê na gaveta
    await withApp({ perfil: 'maestro', storage: { 'cancioneiro.demo.fontes.escondidas': ['songbook'] } }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      const sb = await count(page, '#az a[href="#/lista/livro-songbook"]'); ev.push('gaveta com Songbook escondido: ' + (sb ? 'tem' : 'sem'));
      if (sb) bad.push('Songbook escondido continua na gaveta');
    });
    await withApp({ perfil: 'maestro' }, async ({ page }) => { await page.click('#btn-menu'); await sleep(600); if (!(await count(page, '#az a[href="#/lista/livro-songbook"]'))) bad.push('sem o Songbook na gaveta com tudo visível'); });
    ev.push('guardado ao esconder: ' + hidden);
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-100', 'Pesquisa nas listas da gestão (v282–v283, ?demo, Gestor): input[data-search] em #/gestao, #/bo/grupos, #/bo/fontes e #/bo/folhas; um texto que existe deixa só os itens que correspondem (os outros [hidden]); um texto sem resultados mostra .bo-none «A pesquisar…» enquanto se escreve e «Nada encontrado.» depois de ~800 ms; limpar repõe tudo', async () => {
    const bad = [], ev = [];
    for (const [hash, q] of [['#/gestao', 'coral'], ['#/bo/grupos', 'liceus'], ['#/bo/fontes', 'songbook'], ['#/bo/folhas', 'missa']]) await withApp({ perfil: 'gestor', hash }, async ({ page }) => {
      await page.waitForSelector('#admin input[data-search]', { timeout: 10000 }).catch(() => {});
      if (!(await count(page, '#admin input[data-search]'))) { bad.push(`${hash}: sem input[data-search]`); return; }
      await sleep(400);
      const state = () => page.evaluate(() => { const items = [...document.querySelectorAll('#admin details.bo-item')].map(d => d.closest('li, .bo-src-w') || d); const none = document.querySelector('#admin [data-none]');
        return { total: items.length, shown: items.filter(h => !h.hidden).length, none: none && !none.hidden ? none.textContent.trim() : '' }; });
      const s0 = await state();
      await page.fill('#admin input[data-search]', q); await sleep(300); const s1 = await state();
      await page.fill('#admin input[data-search]', 'zzzqqq'); await sleep(200); const s2 = await state(); await sleep(1100); const s3 = await state();
      await page.fill('#admin input[data-search]', ''); await sleep(300); const s4 = await state();
      ev.push(`${hash}: ${s0.total} → «${q}» ${s1.shown} → «zzzqqq» «${s2.none}»/«${s3.none}» → limpo ${s4.shown}`);
      if (!s0.total) bad.push(`${hash}: sem itens`);
      else {
        if (!(s1.shown >= 1 && s1.shown < s0.total)) bad.push(`${hash} «${q}»: ${s1.shown} de ${s0.total} visíveis`);
        if (s2.none !== 'A pesquisar…') bad.push(`${hash}: a escrever sem resultados «${s2.none}» (esperado «A pesquisar…»)`);
        if (s3.none !== 'Nada encontrado.') bad.push(`${hash}: depois da pausa «${s3.none}» (esperado «Nada encontrado.»)`);
        if (s4.shown !== s0.total || s4.none) bad.push(`${hash}: limpar não repôs (${s4.shown}/${s0.total}, «${s4.none}»)`);
      }
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-101', 'Início da gestão guarda a posição (v284, ?demo, Gestor, 390×600): deslocar o início, abrir Estatísticas, Fontes, Utilizadores e Folhas (ligação posta no ecrã sem o Playwright deslocar) e voltar com #admin-back e com o voltar do browser → scrollY igual (±4 px)', async () => {
    const bad = [], ev = [];
    await withApp({ perfil: 'gestor', viewport: { width: 390, height: 600 } }, async ({ page }) => {
      await page.waitForSelector('#admin a.bo-row', { timeout: 10000 }).catch(() => {}); await sleep(800);
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      if (max < 80) { bad.push(`o início não desloca (altura a mais ${max} px)`); return; }
      for (const [href, back] of [['#/estatisticas', 'botão'], ['#/bo/fontes', 'browser'], ['#/gestao', 'botão'], ['#/bo/folhas', 'browser']]) {
        if (!(await count(page, `#admin a.bo-row[href="${href}"]`))) { bad.push('sem ligação ' + href); continue; }
        const y0 = await page.evaluate(h => { const a = document.querySelector(`#admin a.bo-row[href="${h}"]`), r = a.getBoundingClientRect(); const y = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, scrollY + r.top - innerHeight / 2)); window.scrollTo(0, y); return window.scrollY; }, href);
        await sleep(300);
        await page.evaluate(h => document.querySelector(`#admin a.bo-row[href="${h}"]`).click(), href); await sleep(900);
        if (back === 'botão') await page.click('#admin-back'); else await page.goBack();
        await page.waitForSelector('#admin a.bo-row', { timeout: 8000 }).catch(() => {}); await sleep(900);
        const y1 = await page.evaluate(() => window.scrollY);
        ev.push(`${href} (${back}) ${y0}→${y1}`);
        if (Math.abs(y1 - y0) > 4) bad.push(`${href} com voltar do ${back}: ${y0} → ${y1}`);
      }
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'baixa' });
  await t('FUN-102', 'Símbolo do perfil na gestão (v285, ?demo): #admin-perfil visível no canto superior direito de view-admin, com o símbolo e o aria-label do perfil ativo (Gestor no #/ e #/bo/fontes; Maestro em #/gestao); tocar abre #perfis com as opções; escolher Maestro sai da gestão para a lista', async () => {
    const bad = [], ev = [];
    const probe = page => page.evaluate(() => { const b = document.querySelector('#admin-perfil'), r = b && b.getBoundingClientRect(); return { exists: !!b, shown: !!b && !b.hidden && getComputedStyle(b).display !== 'none' && r.width > 0, right: r ? Math.round(innerWidth - r.right) : null, top: r ? Math.round(r.top) : null, label: b?.getAttribute('aria-label'), same: !!b && b.querySelector('svg')?.innerHTML === document.querySelector('#btn-perfil svg')?.innerHTML, admin: !document.querySelector('#view-admin')?.hidden }; });
    await withApp({ perfil: 'gestor' }, async ({ page }) => {
      await page.waitForSelector('#admin a.bo-row', { timeout: 10000 }).catch(() => {}); await sleep(500);
      for (const h of ['#/', '#/bo/fontes']) {
        if (h !== '#/') { await page.evaluate(x => { location.hash = x; }, h); await sleep(1200); }
        const p = await probe(page); ev.push(`${h}: ${JSON.stringify(p)}`);
        if (!p.exists || !p.shown) { bad.push(`${h}: sem #admin-perfil visível`); continue; }
        if (p.right > 64 || p.top > 80) bad.push(`${h}: #admin-perfil fora do canto superior direito (${p.right} px da direita, topo ${p.top})`);
        if (p.label !== 'Perfil: Gestor') bad.push(`${h}: aria-label «${p.label}»`);
        if (!p.same) bad.push(`${h}: símbolo diferente do #btn-perfil`);
      }
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(1000);
      await page.click('#admin-perfil'); await sleep(600);
      const d = await page.evaluate(() => ({ open: !!document.querySelector('#perfis')?.open, opts: [...document.querySelectorAll('#perfis .perfil-opt')].map(b => b.dataset.p), on: document.querySelector('#perfis .perfil-opt.on')?.dataset.p }));
      ev.push('perfis ' + JSON.stringify(d));
      if (!d.open) { bad.push('#admin-perfil não abriu #perfis'); return; }
      if (d.on !== 'gestor' || !d.opts.includes('maestro')) bad.push('#perfis sem Gestor ativo ou sem Maestro: ' + JSON.stringify(d));
      await page.click('#perfis .perfil-opt[data-p="maestro"]'); await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {}); await sleep(500);
      const m = await page.evaluate(() => ({ list: !document.querySelector('#view-list')?.hidden && document.querySelectorAll('#rows li a').length, admin: !document.querySelector('#view-admin')?.hidden, maestro: document.body.classList.contains('perfil-maestro') }));
      ev.push('Maestro ' + JSON.stringify(m));
      if (!m.list || m.admin || !m.maestro) bad.push('escolher Maestro não abriu a lista: ' + JSON.stringify(m));
    });
    await withApp({ perfil: 'maestro', hash: '#/gestao' }, async ({ page }) => {
      await sleep(1500); const p = await probe(page); ev.push('Maestro #/gestao: ' + JSON.stringify(p));
      if (!p.admin) bad.push('Maestro em #/gestao sem view-admin');
      else if (!p.shown || p.label !== 'Perfil: Maestro' || !p.same) bad.push('Maestro em #/gestao: #admin-perfil ' + JSON.stringify(p));
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-103', 'Voltar do início da gestão (v285, ?demo, Gestor): #admin-back visível no #/ com aria-label «Ver cânticos» → lista de cânticos no perfil Maestro (body.perfil-maestro, perfil guardado ativo = maestro, #/ continua); voltar à gestão pelo Perfil → Gestor; dentro (#/bo/fontes) o voltar diz «Voltar» e leva ao início da gestão sem mudar de perfil', async () => {
    const bad = [], ev = [];
    await withApp({ perfil: 'gestor' }, async ({ page }) => {
      await page.waitForSelector('#admin a.bo-row', { timeout: 10000 }).catch(() => {}); await sleep(500);
      const b = await page.evaluate(() => { const e = document.querySelector('#admin-back'); return { shown: !!e && !e.hidden && getComputedStyle(e).visibility !== 'hidden', label: e?.getAttribute('aria-label') }; });
      ev.push('#/ voltar ' + JSON.stringify(b));
      if (!b.shown) { bad.push('#/ sem #admin-back visível'); return; }
      if (b.label !== 'Ver cânticos') bad.push(`#/ voltar com aria-label «${b.label}»`);
      await page.click('#admin-back'); await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {}); await sleep(600);
      const m = await page.evaluate(() => { let act = null; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('cancioneiro.perfil.')) try { act = JSON.parse(localStorage.getItem(k)).active; } catch {} } return { list: !document.querySelector('#view-list')?.hidden && document.querySelectorAll('#rows li a').length, admin: !document.querySelector('#view-admin')?.hidden, maestro: document.body.classList.contains('perfil-maestro'), act, hash: location.hash }; });
      ev.push('depois ' + JSON.stringify(m));
      if (!m.list || m.admin) bad.push('voltar não abriu a lista: ' + JSON.stringify(m));
      if (!m.maestro) bad.push('voltar não mudou para o perfil Maestro');
      if (m.act !== 'maestro') bad.push(`perfil guardado ativo = ${m.act}`);
      if (!['', '#/'].includes(m.hash)) bad.push('hash mudou para ' + m.hash);
      await page.click('#btn-perfil'); await sleep(600);
      if (!(await count(page, '#perfis .perfil-opt[data-p="gestor"]'))) { bad.push('#perfis sem a opção Gestor depois de voltar'); return; }
      await page.click('#perfis .perfil-opt[data-p="gestor"]'); await page.waitForSelector('#admin a.bo-row', { timeout: 8000 }).catch(() => {}); await sleep(600);
      const g = await page.evaluate(() => ({ admin: !document.querySelector('#view-admin')?.hidden, title: document.querySelector('#admin-title')?.textContent.trim() }));
      if (!g.admin || g.title !== 'Gestão') bad.push('escolher Gestor não voltou à gestão: ' + JSON.stringify(g));
      await page.evaluate(() => { location.hash = '#/bo/fontes'; }); await sleep(1200);
      const lb = await page.evaluate(() => document.querySelector('#admin-back')?.getAttribute('aria-label'));
      if (lb !== 'Voltar') bad.push(`#/bo/fontes: voltar com aria-label «${lb}»`);
      await page.click('#admin-back'); await page.waitForSelector('#admin a.bo-row', { timeout: 8000 }).catch(() => {}); await sleep(600);
      const i = await page.evaluate(() => ({ admin: !document.querySelector('#view-admin')?.hidden, title: document.querySelector('#admin-title')?.textContent.trim(), gestor: document.body.classList.contains('perfil-gestor') }));
      ev.push('#/bo/fontes → ' + JSON.stringify(i));
      if (!i.admin || i.title !== 'Gestão' || !i.gestor) bad.push('voltar de #/bo/fontes: ' + JSON.stringify(i));
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'alta' });
  await t('FUN-104', 'Arranque fora do ?demo (v285, modo real simulado, conta Gestor): com o perfil guardado ativo = gestor, a app abre na lista de cânticos como Maestro (sem view-admin) e o Perfil oferece Gestor; com ativo = coro abre como Coro (só o Gestor passa a Maestro)', async () => {
    const bad = [], ev = [], K = 'cancioneiro.perfil.11111111-1111-4111-8111-111111111111';
    for (const [active, want] of [['gestor', 'maestro'], ['coro', 'coro']]) {
      await withApp({ real: { role: 'gestor' }, storage: { [K]: { max: 'gestor', active } }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
        await sleep(2500); // depois da resposta do my_role (o perfil é confirmado no servidor)
        const s = await page.evaluate(() => ({ list: !document.querySelector('#view-list')?.hidden && document.querySelectorAll('#rows li a').length, admin: !document.querySelector('#view-admin')?.hidden, perfil: [...document.body.classList].find(c => c.startsWith('perfil-')) }));
        ev.push(`ativo ${active}: ${JSON.stringify(s)}`);
        if (!s.list || s.admin) bad.push(`ativo ${active}: não abriu na lista (${JSON.stringify(s)})`);
        if (s.perfil !== 'perfil-' + want) bad.push(`ativo ${active}: abriu como ${s.perfil} (esperado ${want})`);
        if (active === 'gestor') {
          await page.click('#btn-perfil'); await sleep(600);
          if (!(await count(page, '#perfis .perfil-opt[data-p="gestor"]'))) bad.push('Perfil sem a opção Gestor');
        }
      });
    }
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'alta' });
  await t('FUN-87', 'Rascunhos de letra (v248, ?demo): Coro sem .draft-bar no cantico_por_transcrever e sem «Rascunhos de letra» na gaveta; Maestro com a entrada (e o cântico na lista), .draft-bar com .draft-text; «Rever e publicar» abre #editor com o rascunho, #edit-reset escondido e aviso em #edit-msg; Guardar tira a caixa e mostra a letra; noutra abertura «Descartar» (dois toques) tira a caixa e a letra continua «por transcrever»', async () => {
    const bad = [], H = '#/cantico/cantico_por_transcrever';
    await withApp({ perfil: 'coro', hash: H }, async ({ page }) => {
      await sleep(2000); if (await count(page, '.draft-bar')) bad.push('Coro vê a caixa do rascunho');
      if (/rascunho/i.test(await txt(page, '#song'))) bad.push('Coro vê texto do rascunho');
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(500); await page.click('#btn-menu'); await sleep(500);
      if (await count(page, 'a[href="#/lista/livro-rascunhos"]')) bad.push('Coro vê «Rascunhos de letra» na gaveta');
    });
    await withApp({ perfil: 'maestro' }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(600);
      if (!(await count(page, 'a[href="#/lista/livro-rascunhos"]'))) { bad.push('Maestro sem «Rascunhos de letra» na gaveta'); }
      else { await page.click('a[href="#/lista/livro-rascunhos"]'); await sleep(800); if (!(await slugsOf(page)).includes('cantico_por_transcrever')) bad.push('lista de rascunhos sem o cântico'); }
      await page.evaluate(h => { location.hash = h; }, H); await page.waitForSelector('.draft-bar', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '.draft-bar .draft-text'))) { bad.push('Maestro sem a caixa do rascunho'); return; }
      await page.click('#draft-edit'); await sleep(700);
      const ed = await page.evaluate(() => ({ open: document.querySelector('#editor').open, text: document.querySelector('#edit-text').value, reset: (e => !e || e.hidden || getComputedStyle(e).display === 'none')(document.querySelector('#edit-reset')), msg: document.querySelector('#edit-msg')?.textContent || '' }));
      if (!ed.open) { bad.push('«Rever e publicar» não abriu o editor'); return; }
      if (!/Primeira linha do rascunho/.test(ed.text)) bad.push('editor sem o texto do rascunho');
      if (!ed.reset) bad.push('#edit-reset visível no rascunho');
      if (!/public/i.test(ed.msg)) bad.push('#edit-msg sem aviso de que fica pública: «' + ed.msg.trim().slice(0, 60) + '»');
      await page.click('#edit-save'); await sleep(1500);
      if (await count(page, '.draft-bar')) bad.push('depois de publicar, a caixa continua');
      if (!/Primeira linha do rascunho/.test(await txt(page, '#song'))) bad.push('depois de publicar, a letra não aparece');
    });
    await withApp({ perfil: 'maestro', hash: H }, async ({ page }) => {
      await page.waitForSelector('#draft-discard', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '#draft-discard'))) { bad.push('sem «Descartar»'); return; }
      await page.click('#draft-discard'); await sleep(300);
      if (!(await count(page, '.draft-bar'))) bad.push('um só toque em «Descartar» descartou');
      await page.click('#draft-discard'); await sleep(1500);
      if (await count(page, '.draft-bar')) bad.push('«Descartar» (dois toques) não tirou a caixa');
      if (/Primeira linha do rascunho/.test(await txt(page, '#song'))) bad.push('depois de descartar, o rascunho aparece na letra');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-86', 'Rever recorte a partir da folha de revisão (v246/v247, ?demo, Maestro; folha de revisão = título «Rever recortes dos livros…», por publicar, sem created_by): abrir o cântico da folha abre logo dialog.crop-dlg; «Cancelar» volta à folha e reabrir abre de novo; «Manter o atual» volta a #/lista/colecao-rev1 só com os outros cânticos; folha só com esse cântico é apagada e a app sai dela; folha comum: sem abertura automática e o cântico fica', async () => {
    const bad = [];
    const rev = (id, title, slugs) => ({ id, title, audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), created_by: null, published: false, sections: [], songs: slugs.map((s, i) => ({ song_slug: s, position: i })) });
    const autoDlg = async page => { await page.waitForSelector('dialog.crop-dlg[open] [data-a=keep]', { timeout: 12000 }).catch(() => {}); return !!(await count(page, 'dialog.crop-dlg[open]')); };
    const decide = async page => {
      if (!(await autoDlg(page))) return 'o diálogo de revisão não abriu sozinho no cântico aberto da folha';
      await sleep(800); await page.click('dialog.crop-dlg [data-a=keep]'); await sleep(1800);
      return null;
    };
    // 0) Cancelar volta à folha; reabrir o cântico abre o diálogo de novo
    await withApp({ perfil: 'maestro', cols: [...demoCols(), rev('rev1', 'Rever recortes dos livros (1/1)', ['amazing_grace', 'salve_regina'])], hash: '#/cantico/amazing_grace/folha/rev1' }, async ({ page }) => {
      if (!(await autoDlg(page))) { bad.push('o diálogo não abriu sozinho'); return; }
      await page.click('dialog.crop-dlg [data-a=close]'); await sleep(1200);
      if (!/#\/lista\/colecao-rev1$/.test(page.url())) bad.push('«Cancelar» ficou em ' + page.url().split('#')[1]);
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace/folha/rev1'; });
      if (!(await autoDlg(page))) bad.push('reabrir o cântico da folha não abriu o diálogo de novo');
    });
    // folha comum (demo2, «Encontro de jovens», com created_by): sem abertura automática
    await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace/folha/demo2' }, async ({ page }) => {
      await sleep(3000); if (await count(page, 'dialog.crop-dlg[open]')) bad.push('folha comum abriu o diálogo de revisão sozinho');
    });
    // 1) folha com dois cânticos: volta à folha, sem o decidido
    await withApp({ perfil: 'maestro', cols: [...demoCols(), rev('rev1', 'Rever recortes dos livros (1/1)', ['amazing_grace', 'salve_regina'])], hash: '#/cantico/amazing_grace/folha/rev1' }, async ({ page }) => {
      const e = await decide(page); if (e) { bad.push('2 cânticos: ' + e); return; }
      if (!/#\/lista\/colecao-rev1$/.test(page.url())) bad.push('2 cânticos: depois de decidir ficou em ' + page.url().split('#')[1]);
      const s = await slugsOf(page);
      if (s.includes('amazing_grace')) bad.push('2 cânticos: o decidido continua na folha');
      if (!s.includes('salve_regina')) bad.push('2 cânticos: o outro cântico saiu da folha');
    });
    // 2) folha só com o cântico decidido: a folha é apagada e a app sai dela
    await withApp({ perfil: 'maestro', cols: [...demoCols(), rev('rev9', 'Rever recortes dos livros (9/9)', ['amazing_grace'])], hash: '#/cantico/amazing_grace/folha/rev9' }, async ({ page }) => {
      const e = await decide(page); if (e) { bad.push('1 cântico: ' + e); return; }
      if (/colecao-rev9/.test(page.url())) bad.push('1 cântico: ficou na folha apagada');
      await page.click('#btn-menu').catch(() => {}); await sleep(500);
      if (await count(page, 'a[href="#/lista/colecao-rev9"]')) bad.push('1 cântico: a folha vazia continua na gaveta');
    });
    // 3) uma folha comum com o mesmo cântico não é tocada
    await withApp({ perfil: 'maestro', cols: [...demoCols(), rev('rev1', 'Rever recortes dos livros (1/1)', ['amazing_grace', 'salve_regina'])], hash: '#/cantico/amazing_grace/folha/rev1' }, async ({ page }) => {
      const e = await decide(page); if (e) return;
      const d2 = await page.evaluate(() => (JSON.parse(localStorage.getItem('cancioneiro.demo.cols') || '[]').find(c => c.id === 'demo2') || {}).songs || []);
      if (!d2.some(x => x.song_slug === 'amazing_grace')) bad.push('a folha comum «Encontro de jovens» perdeu o cântico decidido');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-85', '«Rever recorte» no visor (v245, ?demo, Amazing Grace): Coro sem o botão no visor; Maestro com «Rever recorte» no recorte e na página inteira; abre dialog.crop-dlg; «Manter o atual» fecha o diálogo e o visor', async () => {
    const bad = [];
    const viewer = async page => { await page.waitForSelector('#song a.pdf', { timeout: 8000 }).catch(() => {}); await page.click('#song a.pdf'); for (let i = 0; i < 80 && !(await count(page, '#pdfpages .pdf-more button')); i++) await sleep(150); await sleep(300); };
    const btns = page => page.evaluate(() => [...document.querySelectorAll('#pdfpages .pdf-more button')].map(b => b.textContent.trim()));
    await withApp({ perfil: 'coro', hash: '#/cantico/amazing_grace' }, async ({ page }) => { await viewer(page); if ((await btns(page)).some(t => /Rever recorte/.test(t))) bad.push('Coro vê «Rever recorte» no visor'); });
    await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('.crop-bar button.crop-rev', { timeout: 8000 }).catch(() => {});
      await viewer(page);
      let b = await btns(page);
      if (!b.some(t => /^Rever recorte/.test(t))) { bad.push('Maestro sem «Rever recorte» no visor (botões: ' + b.join(' | ') + ')'); return; }
      const whole = b.find(t => /Ver a página inteira|Ver as páginas inteiras/.test(t));
      if (whole) {
        await page.locator('#pdfpages .pdf-more button', { hasText: whole }).click();
        for (let i = 0; i < 60 && !(await btns(page)).some(t => /Ver só a letra/.test(t)); i++) await sleep(150);
        b = await btns(page); if (!b.some(t => /^Rever recorte/.test(t))) bad.push('página inteira sem «Rever recorte»');
      }
      await page.locator('#pdfpages .pdf-more button', { hasText: 'Rever recorte' }).first().click();
      await page.waitForSelector('dialog.crop-dlg[open]', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, 'dialog.crop-dlg[open]'))) { bad.push('«Rever recorte» no visor não abriu o diálogo'); return; }
      await sleep(800); await page.click('dialog.crop-dlg [data-a=keep]'); await sleep(1500);
      if (await count(page, 'dialog.crop-dlg[open]')) bad.push('«Manter o atual» não fechou o diálogo');
      if (await page.evaluate(() => !document.querySelector('#pdfview').hidden)) bad.push('decidir não fechou o visor');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'baixa' });
  await t('FUN-94', '«Retirar este recorte» (v266, ?demo, Maestro, Amazing Grace com revisão de exemplo): o diálogo de revisão tem o botão vermelho (.danger-fill) «Retirar este recorte»; pede confirmação e «Cancelar» mantém tudo; confirmar fecha o diálogo, mostra «Recorte retirado.» e o cântico fica sem a partitura do Songbook nesta sessão', async () => {
    const bad = [], ev = [];
    await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('.crop-bar button.crop-rev', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '.crop-bar button.crop-rev'))) { bad.push('sem .crop-bar button.crop-rev no Amazing Grace'); return; }
      await page.click('.crop-bar button.crop-rev'); await page.waitForSelector('dialog.crop-dlg[open]', { timeout: 8000 }).catch(() => {}); await sleep(800);
      if (!(await count(page, 'dialog.crop-dlg[open]'))) { bad.push('o diálogo de revisão não abriu'); return; }
      const btn = await page.evaluate(() => { const b = document.querySelector('dialog.crop-dlg [data-a=remove]'); return b && { t: b.textContent.trim(), red: b.classList.contains('danger-fill') }; });
      if (!btn) { bad.push('sem [data-a=remove] no diálogo'); return; }
      ev.push(`botão «${btn.t}»${btn.red ? ' (danger-fill)' : ''}`);
      if (btn.t !== 'Retirar este recorte' || !btn.red) bad.push('botão: ' + JSON.stringify(btn));
      const scores = () => page.evaluate(() => document.querySelectorAll('#song a.pdf').length);
      const n0 = await scores();
      await page.click('dialog.crop-dlg [data-a=remove]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      if (!(await count(page, '#app-dlg[open]'))) { bad.push('«Retirar» não pediu confirmação'); return; }
      await page.click('#app-dlg-cancel'); await sleep(600);
      if (!(await count(page, 'dialog.crop-dlg[open]'))) bad.push('Cancelar a confirmação fechou o diálogo de revisão');
      await page.click('dialog.crop-dlg [data-a=remove]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      await page.click('#app-dlg-ok'); await sleep(1500);
      if (await count(page, 'dialog.crop-dlg[open]')) bad.push('confirmar não fechou o diálogo');
      if (!(await page.evaluate(() => document.body.innerText.includes('Recorte retirado.')))) bad.push('sem a mensagem «Recorte retirado.»');
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(500); await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await sleep(1500);
      const n1 = await scores(), crop = await count(page, '.crop-bar button.crop-rev');
      ev.push(`partituras (a.pdf) ${n0} → ${n1}`);
      if (!(n1 < n0)) bad.push(`depois de retirar o cântico continua com ${n1} partitura(s) (antes ${n0})`);
      if (crop) bad.push('depois de retirar ainda há «Rever recorte»');
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-84', 'Zoom na revisão de recortes (v243, ?demo, Maestro): .crop-zoom-n 100%; «+» ×2 → 225% e .crop-canvas mais larga (redesenho até 2400 px); limites 100–400%; desenho a 225% com frações 0,10/0,20 → 0,40/0,50 dá caixa left 10% top 20% width 30% height 30%; beliscão (TouchEvent) aumenta o zoom e o toque logo a seguir não marca canto (.crop-dot)', async () => {
    return withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      const bad = [];
      await page.waitForSelector('.crop-bar button.crop-rev', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '.crop-bar button.crop-rev'))) return 'Maestro sem a caixa de revisão';
      await page.click('.crop-bar button.crop-rev');
      await page.waitForSelector('dialog.crop-dlg[open] .crop-page[data-n="12"] canvas', { timeout: 15000 }).catch(() => {}); await sleep(1500);
      const D = 'dialog.crop-dlg[open]', zn = () => txt(page, D + ' .crop-zoom-n').then(s => s.trim());
      const z = async (sign, n = 1) => { for (let i = 0; i < n; i++) { await page.click(`${D} .crop-zoom [data-z="${sign}"]`); await sleep(120); } };
      const cw = () => page.evaluate(d => { const e = document.querySelector(d + ' .crop-page[data-n="12"] .crop-canvas'); const c = e && e.querySelector('canvas'); return e ? { css: e.getBoundingClientRect().width, px: c.width } : null; }, D);
      if (await zn() !== '100%') bad.push('zoom inicial ' + await zn());
      const w0 = await cw(); await z('+', 2); await sleep(900); const w1 = await cw();
      if (await zn() !== '225%') bad.push('«+» ×2 → ' + await zn() + ' (esperado 225%)');
      if (!w0 || !w1 || w1.css < w0.css * 2) bad.push(`largura ${w0 && Math.round(w0.css)} → ${w1 && Math.round(w1.css)} px (esperado ×2,25)`);
      else if (!(w1.px > w0.px) || w1.px > 2400) bad.push(`canvas ${w0.px} → ${w1.px} px (esperado mais nítido, ≤ 2400)`);
      // desenho a 225%: cliques sintéticos nas frações (o ponto pode estar fora do ecrã; a app só usa clientX/Y e o retângulo)
      const tap = (fx, fy) => page.evaluate(([d, fx, fy]) => { const e = document.querySelector(d + ' .crop-page[data-n="12"] .crop-canvas'), r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })); }, [D, fx, fy]);
      await tap(0.10, 0.20); await sleep(150); await tap(0.40, 0.50); await sleep(300);
      const box = await page.evaluate(d => { const b = document.querySelector(d + ' .crop-page[data-n="12"] .crop-box.draw'); return b ? ['left', 'top', 'width', 'height'].map(k => parseFloat(b.style[k])) : null; }, D);
      if (!box) bad.push('sem caixa desenhada a 225%');
      else if ([10, 20, 30, 30].some((v, i) => Math.abs(box[i] - v) > 1)) bad.push('caixa a 225%: ' + box.map(v => v.toFixed(1) + '%').join(' '));
      await z('+', 6); if (await zn() !== '400%') bad.push('máximo: ' + await zn());
      await z('-', 8); if (await zn() !== '100%') bad.push('mínimo: ' + await zn());
      // beliscão com dois dedos (TouchEvent sintético) e um toque logo a seguir
      const pinched = await page.evaluate(d => {
        const w = document.querySelector(d + ' .crop-pages'), r = w.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + Math.min(r.height / 2, 200);
        const T = (id, x, y) => new Touch({ identifier: id, target: w, clientX: x, clientY: y });
        const ev = (type, ts) => w.dispatchEvent(new TouchEvent(type, { touches: ts, targetTouches: ts, changedTouches: ts, bubbles: true, cancelable: true }));
        ev('touchstart', [T(1, cx - 40, cy), T(2, cx + 40, cy)]);
        ev('touchmove', [T(1, cx - 80, cy), T(2, cx + 80, cy)]);
        ev('touchend', []);
        const e = w.querySelector('.crop-page[data-n="12"] .crop-canvas'), rr = e.getBoundingClientRect();
        e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rr.left + rr.width * 0.7, clientY: rr.top + rr.height * 0.7 }));
        return { z: document.querySelector(d + ' .crop-zoom-n').textContent.trim(), dot: !!w.querySelector('.crop-dot') };
      }, D);
      if (pinched.z === '100%') bad.push('o beliscão não mudou o zoom');
      if (pinched.dot) bad.push('o toque logo a seguir ao beliscão marcou um canto');
      return bad.length ? bad.join('; ') : { pass: `225% → canvas ${w0.px}→${w1.px} px; beliscão → ${pinched.z}` };
    });
  }, { sev: 'baixa' });
  await t('FUN-83', 'Página inteira do livro com contorno (v242, ?demo, Amazing Grace com recorte c=12:0.0,0.12,0.513,0.62): o visor mostra o recorte e «Ver a página inteira»; nesta, a página com um contorno na cor do perfil (--accent, v253; --app-brand na v245) à volta do recorte e «Ver só a letra do cântico», que volta ao recorte', async () => {
    const songs = fixture.map(x => x.slug !== 'amazing_grace' ? x : { ...x, files: (x.files || []).map(f => f.path === 'livros/songbook.pdf#p=12' ? { ...f, path: 'livros/songbook.pdf#p=12&c=12:0.0,0.12,0.513,0.62' } : f) });
    return withApp({ perfil: 'coro', songs, hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      const bad = [], btn = () => page.evaluate(() => document.querySelector('#pdfpages .pdf-more button')?.textContent.trim() || '');
      const waitBtn = async re => { for (let i = 0; i < 80; i++) { if (re.test(await btn())) return true; await sleep(150); } return false; };
      await page.waitForSelector('#song a.pdf', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '#song a.pdf'))) return 'sem ligação para a página do livro';
      await page.click('#song a.pdf');
      if (!(await waitBtn(/Ver a página inteira/))) return 'recorte sem «Ver a página inteira» (botão: «' + await btn() + '»)';
      await page.click('#pdfpages .pdf-more button');
      if (!(await waitBtn(/Ver só a letra do cântico/))) bad.push('página inteira sem «Ver só a letra do cântico» (botão: «' + await btn() + '»)');
      else {
        await sleep(400);
        // o contorno: pixel no meio da aresta esquerda do recorte (x0 = 0, y entre 0,12 e 0,62) na cor --accent
        const px = await page.evaluate(() => {
          const c = document.querySelector('#pdfpages canvas'); if (!c) return null;
          const r = c.width / parseFloat(c.style.width || c.width), lw = 2.5 * r, d = c.getContext('2d').getImageData(Math.round(lw / 2), Math.round(c.height * 0.37), 1, 1).data;
          const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
          const t = document.createElement('canvas').getContext('2d'); t.fillStyle = acc || '#10835c'; t.fillRect(0, 0, 1, 1); const a = t.getImageData(0, 0, 1, 1).data;
          return { px: [d[0], d[1], d[2]], acc: [a[0], a[1], a[2]] };
        });
        if (!px) bad.push('página inteira sem canvas');
        else if (Math.hypot(px.px[0] - px.acc[0], px.px[1] - px.acc[1], px.px[2] - px.acc[2]) > 60) bad.push(`sem contorno na cor do perfil (--accent): pixel ${px.px} vs ${px.acc}`);
        await page.click('#pdfpages .pdf-more button');
        if (!(await waitBtn(/Ver a página inteira/))) bad.push('«Ver só a letra do cântico» não voltou ao recorte');
      }
      return bad.length ? bad.join('; ') : true;
    });
  }, { sev: 'baixa' });
  await t('FUN-81', 'Folha aquece as letras (v240, modo real simulado, Maestro, folha expirada — fora da pré-descarga): abrir a folha → um só op songs com os cânticos sem letra; abrir depois um deles → sem op song; abrir a folha outra vez → sem novo op songs', async () => {
    const id = '00000000-0000-4000-8000-0000000000f1', slugs = ['salve_regina', 'amazing_grace', 'santa_lucia'];
    const col = { id, title: 'Folha de teste expirada', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() - 864e5).toISOString(), created_by: null, published: true,
      songs: slugs.map((s, i) => ({ song_slug: s, position: i, no_chords: false, no_scores: false, edit: [] })), sections: [], groups: [] };
    return withApp({ real: { role: 'maestro', rest: tb => tb === 'collections' ? { body: [col] } : null }, wait: '#rows li a', timeout: 20000 }, async ({ page, calls }) => {
      const bad = [], sc = () => calls.filter(c => c.startsWith('songs:'));
      await sleep(2500); // pré-descarga (1 s depois das folhas): não inclui folhas expiradas
      const before = sc().length;
      await page.evaluate(h => { location.hash = h; }, '#/lista/colecao-' + id); await sleep(2000);
      const mine = sc().slice(before);
      if (mine.length !== 1) bad.push(`${mine.length} pedidos op songs ao abrir a folha (esperado 1)`);
      else { const got = mine[0].slice(6).split(',').sort().join(','); if (got !== [...slugs].sort().join(',')) bad.push('op songs pediu ' + got); }
      if (calls.some(c => /^song:/.test(c))) bad.push('pedidos op song durante a abertura da folha: ' + calls.filter(c => /^song:/.test(c)).join(', '));
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(1200);
      if (calls.includes('song:amazing_grace')) bad.push('abrir o cântico depois da folha voltou a pedir a letra (op song)');
      if (!/grace/i.test(await txt(page, '#song'))) bad.push('o cântico abriu sem letra');
      const n = sc().length; await page.evaluate(h => { location.hash = h; }, '#/lista/colecao-' + id); await sleep(1500);
      if (sc().length !== n) bad.push('abrir a folha outra vez pediu de novo');
      return bad.length ? bad.join('; ') : true;
    });
  }, { sev: 'média' });
  await t('FUN-82', 'Sem lotes repetidos (v241, modo real simulado, Maestro (Gestor até à v271), folha ativa, op songs com 3 s): abrir a folha enquanto a pré-descarga pede as letras → nenhum cântico pedido em dois op songs; no fim todos têm letra (o cântico abre sem op song)', async () => {
    const id = '00000000-0000-4000-8000-0000000000f2', slugs = ['salve_regina', 'amazing_grace', 'santa_lucia', 'adoro_te_devote'];
    const col = { id, title: 'Folha de teste ativa', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: null, published: true,
      songs: slugs.map((s, i) => ({ song_slug: s, position: i, no_chords: false, no_scores: false, edit: [] })), sections: [], groups: [] };
    // Gestor: vê todas as folhas (sem grupo próprio, Coro e Maestro não veem folhas — colGroupOk)
    return withApp({ real: { role: 'maestro', songsDelay: 3000, rest: tb => tb === 'collections' ? { body: [col] } : tb.startsWith('rpc/my_groups') ? { body: [{ group_id: '00000000-0000-4000-8000-0000000000a1', asked: true }] } : null }, wait: '#rows li a', timeout: 20000, settle: 300 }, async ({ page, calls }) => {
      const bad = [], sc = () => calls.filter(c => c.startsWith('songs:'));
      for (let i = 0; i < 60 && !sc().length; i++) await sleep(100); // a pré-descarga começou (1 s depois das folhas)
      if (!sc().length) { bad.push('a pré-descarga não pediu as letras da folha ativa'); }
      await page.evaluate(h => { location.hash = h; }, '#/lista/colecao-' + id); await sleep(4500);
      const seen = new Map();
      for (const c of sc()) for (const sl of c.slice(6).split(',').filter(Boolean)) seen.set(sl, (seen.get(sl) || 0) + 1);
      const dup = [...seen].filter(([, n]) => n > 1).map(([s, n]) => `${s}×${n}`);
      if (dup.length) bad.push('pedidos em dois lotes: ' + dup.join(', '));
      const miss = slugs.filter(s => !seen.has(s)); if (miss.length) bad.push('nunca pedidos: ' + miss.join(', '));
      await page.evaluate(() => { location.hash = '#/cantico/santa_lucia'; }); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(1000);
      if (calls.includes('song:santa_lucia')) bad.push('o cântico da folha voltou a pedir a letra (op song)');
      return bad.length ? bad.join('; ') : { pass: `${sc().length} op songs, ${seen.size} cânticos, sem repetidos` };
    });
  }, { sev: 'baixa' });
  await t('FUN-126', 'Lista guardada no IndexedDB (v324, modo real simulado): com o localStorage cheio (setItem da lista falha, como no iPhone com a lista de ~3,4 MB), a lista fica no IndexedDB «cancioneiro-lista» e não no localStorage; ao recarregar com a mesma versão abre a lista guardada sem novo pedido; com versão nova e sem IndexedDB nem espaço a versão não fica marcada (volta a pedir em vez de ficar presa na cópia antiga)', async () => {
    const bad = [], st = { v: 7 };
    const mode = { role: 'coro', rest: tb => tb === 'catalog_version' ? { body: [{ v: st.v }] } : null };
    await withApp({ real: mode, wait: '#rows li a', timeout: 20000, allowErrors: true, initScript: () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'cancioneiro.songs.v2') throw new DOMException('cheio', 'QuotaExceededError'); return o.call(this, k, v); }; } }, async ({ page, calls }) => {
      const songsGets = () => calls.filter(c => /^GET \/rest\/v1\/songs\b/.test(c)).length;
      const ver = () => page.evaluate(() => { try { return String(JSON.parse(localStorage.getItem('cancioneiro.songs.v2.versao'))).split('|')[0]; } catch (e) { return null; } });
      const idb = () => page.evaluate(() => new Promise(ok => { const r = indexedDB.open('cancioneiro-lista', 1); r.onsuccess = () => { try { const q = r.result.transaction('kv').objectStore('kv').get('cancioneiro.songs.v2'); q.onsuccess = () => ok((q.result || []).length); q.onerror = () => ok(-1); } catch (e) { ok(-2); } }; r.onerror = () => ok(-3); }));
      const reload = async () => { await page.reload(); await page.waitForSelector('#rows li a', { timeout: 20000 }).catch(() => {}); await sleep(2500); };
      await sleep(1500);
      const n0 = await idb(); if (!(n0 > 0)) bad.push('lista não ficou no IndexedDB: ' + n0);
      if (await page.evaluate(() => localStorage.getItem('cancioneiro.songs.v2'))) bad.push('lista ainda no localStorage');
      if (await ver() !== '7') bad.push('versão não guardada: ' + await ver());
      let n = songsGets(); await reload();
      if (songsGets() !== n) bad.push('mesma versão: voltou a pedir /rest/v1/songs');
      if (!(await count(page, '#rows li a'))) bad.push('mesma versão: lista vazia');
      // sem IndexedDB e sem espaço: a versão nova não pode ficar marcada
      await page.evaluate(() => new Promise(ok => { const r = indexedDB.deleteDatabase('cancioneiro-lista'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));
      await page.addInitScript(() => { try { Object.defineProperty(window, 'indexedDB', { value: { open: () => { throw new Error('sem IndexedDB'); }, deleteDatabase: () => ({}) }, configurable: true }); } catch (e) {} });
      st.v = 8; n = songsGets(); await reload();
      if (songsGets() === n) bad.push('versão nova: não descarregou');
      if (await ver() === '8') bad.push('sem onde guardar, a versão 8 ficou marcada (ficaria presa na cópia antiga)');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-80', 'Versão do catálogo (v238, modo real simulado): 1.ª abertura descarrega a lista e guarda a versão; ao recarregar com a mesma versão não pede /rest/v1/songs; com versão nova descarrega de novo e guarda-a; sem versão (erro) descarrega como antes', async () => {
    const bad = [], st = { v: 7, fail: false };
    const mode = { role: 'coro', rest: tb => tb === 'catalog_version' ? (st.fail ? { body: { message: 'erro' }, status: 500 } : { body: [{ v: st.v }] }) : null };
    await withApp({ real: mode, wait: '#rows li a', timeout: 20000, allowErrors: true }, async ({ page, calls }) => {
      const songsGets = () => calls.filter(c => /^GET \/rest\/v1\/songs\b/.test(c)).length;
      // v239: a chave é «versão|conta|perfil|folhas»; aqui só interessa a versão
      const ver = () => page.evaluate(() => { try { return String(JSON.parse(localStorage.getItem('cancioneiro.songs.v2.versao'))).split('|')[0]; } catch (e) { return null; } });
      const reload = async () => { await page.reload(); await page.waitForSelector('#rows li a', { timeout: 20000 }).catch(() => {}); await sleep(2500); };
      if (songsGets() < 1) bad.push('1.ª abertura não descarregou a lista');
      if (await ver() !== '7') bad.push('versão não guardada: ' + await ver());
      let n = songsGets(); await reload();
      if (songsGets() !== n) bad.push('mesma versão: voltou a pedir /rest/v1/songs');
      if (!(await count(page, '#rows li a'))) bad.push('mesma versão: lista vazia');
      st.v = 8; n = songsGets(); await reload();
      if (songsGets() === n) bad.push('versão nova: não descarregou');
      if (await ver() !== '8') bad.push('versão nova não guardada: ' + await ver());
      st.fail = true; n = songsGets(); await reload();
      if (songsGets() === n) bad.push('sem versão (erro): não descarregou');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-79', 'Revisão de recortes (v237, ?demo): Coro e Cancioneiro sem .crop-bar no amazing_grace; Maestro com .crop-bar → dialog.crop-dlg com páginas (.crop-page, canvas desenhado) e as caixas atual e proposta; dois toques numa página desenham .crop-box.draw e ativam «Usar o desenhado»; «Usar o desenhado» fecha, tira a caixa e não volta depois de recarregar; «Cancelar» não decide', async () => {
    const bad = [], H = '#/cantico/amazing_grace';
    for (const perfil of ['coro', 'cancioneiro']) await withApp({ perfil, hash: H }, async ({ page }) => { await sleep(2500); if (await count(page, '.crop-bar')) bad.push(perfil + ' vê a caixa de revisão'); });
    await withApp({ perfil: 'maestro', hash: H }, async ({ page }) => {
      await page.waitForSelector('.crop-bar button.crop-rev', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '.crop-bar button.crop-rev'))) { bad.push('Maestro sem a caixa de revisão'); return; }
      const openDlg = async () => { await page.click('.crop-bar button.crop-rev'); await page.waitForSelector('dialog.crop-dlg[open] .crop-page canvas', { timeout: 15000 }).catch(() => {}); await sleep(1500); };
      await openDlg();
      // Cancelar: não decide nada
      if (await count(page, 'dialog.crop-dlg[open]')) { await page.click('dialog.crop-dlg [data-a=close]'); await sleep(500); if (!(await count(page, '.crop-bar'))) bad.push('«Cancelar» tirou a caixa'); if (await page.evaluate(() => localStorage.getItem('cancioneiro.demo.cropdone'))) bad.push('«Cancelar» decidiu'); }
      await openDlg();
      const st = await page.evaluate(() => { const d = document.querySelector('dialog.crop-dlg[open]'); return d && { pages: [...d.querySelectorAll('.crop-page')].map(p => +p.dataset.n), drawn: [...d.querySelectorAll('.crop-page canvas')].filter(c => c.width > 0).length, cur: d.querySelectorAll('.crop-box.cur').length, prop: d.querySelectorAll('.crop-box.prop').length, drawDis: d.querySelector('[data-a=draw]')?.disabled }; });
      if (!st) { bad.push('o diálogo não abriu'); return; }
      if (st.pages.length < 3 || !st.pages.includes(12)) bad.push('páginas ' + JSON.stringify(st.pages) + ' (esperado 11–13)');
      if (st.drawn < st.pages.length) bad.push(`${st.pages.length - st.drawn} páginas sem desenho`);
      if (!st.prop) bad.push('sem caixa do proposto'); // o recorte atual da demo é a página inteira (sem &c=): sem caixa .cur
      if (st.drawDis !== true) bad.push('«Usar o desenhado» ativo sem desenho');
      const cv = page.locator('dialog.crop-dlg .crop-page[data-n="12"] .crop-canvas');
      await cv.scrollIntoViewIfNeeded(); const bb = await cv.boundingBox();
      if (!bb) { bad.push('página 12 sem área de desenho'); return; }
      await cv.click({ position: { x: bb.width * 0.2, y: bb.height * 0.2 } }); await sleep(200);
      await cv.click({ position: { x: bb.width * 0.7, y: bb.height * 0.6 } }); await sleep(300);
      const after = await page.evaluate(() => { const d = document.querySelector('dialog.crop-dlg[open]'); return { draw: d.querySelectorAll('.crop-box.draw').length, dis: d.querySelector('[data-a=draw]').disabled }; });
      if (after.draw !== 1) bad.push(`${after.draw} caixas desenhadas depois de dois toques`);
      if (after.dis) bad.push('«Usar o desenhado» continua desativado');
      await page.click('dialog.crop-dlg [data-a=draw]'); await sleep(1200);
      if (await count(page, 'dialog.crop-dlg[open]')) bad.push('«Usar o desenhado» não fechou');
      if (await count(page, '.crop-bar')) bad.push('a caixa de revisão continua');
      await page.reload(); await page.waitForSelector('#splash.gone', { state: 'attached' }); await sleep(2500);
      if (await count(page, '.crop-bar')) bad.push('a caixa volta depois de recarregar');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-03', 'Cântico: título, letra e tradução para português numa secção recolhida no fim da letra (v289), fora do seletor de língua: abre e fecha', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    if (!/Salve Regina/.test(await txt(page, '#song h1'))) return 'título errado';
    if (!/misericordiae/i.test(await txt(page, '#song'))) return 'letra original não aparece';
    if (await count(page, '#song .lang-switch button')) return 'a tradução aparece no seletor de língua';
    const st = await page.evaluate(() => { const d = document.querySelector('#song details.tr-sec'), k = [...document.querySelectorAll('#song > *')];
      return d && { open: d.open, sum: d.querySelector('summary').textContent.trim(), last: k.indexOf(d) > k.findIndex(e => e.classList.contains('stanza') || e.matches('.lyrics, .verse')) }; });
    if (!st) return 'sem secção de tradução (details.tr-sec)';
    if (st.open) return 'a secção começa aberta';
    if (st.sum !== 'Tradução em português') return 'título da secção: «' + st.sum + '»';
    if (!st.last) return 'a secção não está depois da letra';
    await page.click('#song .tr-sec summary'); await sleep(300);
    if (!(await page.evaluate(() => document.querySelector('#song .tr-sec').open))) return 'não abriu';
    if (!/misericórdia/i.test(await txt(page, '#song .tr-sec'))) return 'tradução não aparece na secção';
    if (!/misericordiae/i.test(await txt(page, '#song'))) return 'a letra original desapareceu';
    await page.click('#song .tr-sec summary'); await sleep(300);
    return !(await page.evaluate(() => document.querySelector('#song .tr-sec').open)) || 'segundo toque não fechou';
  }));
  await t('FUN-03b', 'Versão noutra língua (translation_language ≠ pt): fica no seletor de língua só com a língua («Espanhol») e nota «Versão em espanhol»; tradução pt na secção recolhida «Tradução em português» no fim da letra (v192, v286, v289)', () => withApp({ perfil: 'coro', hash: '#/cantico/versao_es', songs: [...fixture, { ...fixture.find(x => x.slug === 'de_colores'), slug: 'versao_es', number: 9200, title: 'Cântico com versão espanhola', language: 'en', translation: [{ type: 'verse', lines: ['Versión de ejemplo'] }], translation_language: 'es' }] }, async ({ page }) => {
    await page.waitForSelector('#song .lang-switch button');
    if (await count(page, '#song .tr-sec')) return 'versão espanhola como secção de tradução';
    const b = page.locator('#song .lang-switch button[data-mode="trad"]');
    const label = (await b.textContent()).trim();
    if (/Tradução/.test(label) || !/^Espanhol$/i.test(label)) return 'botão: «' + label + '»';
    await b.click(); await sleep(400);
    const note = (await txt(page, '#song .note')).trim();
    if (!/^Versão em espanhol$/i.test(note)) return 'nota: «' + note + '»';
    await page.evaluate(() => { location.hash = '#/cantico/salve_regina'; }); await sleep(600);
    await page.waitForSelector('#song .tr-sec summary').catch(() => {});
    const pt = ((await page.locator('#song .tr-sec summary').textContent().catch(() => '')) || '').trim();
    return /^Tradução em português$/.test(pt) || 'tradução pt: «' + pt + '»';
  }), { sev: 'média' });
  await t('FUN-47', 'Versões do mesmo cântico (v286): cada uma nas listas e na pesquisa com o seu título; na página de cada uma, seletor de língua com as outras (data-go) e a própria escolhida; mudar abre a outra no lugar; perfil Cancioneiro só vê versões a que tem acesso', async () => {
    const bad = [];
    await withApp({ perfil: 'coro', hash: '#/lista/livro-songbook.3' }, async ({ page }) => {
      await page.waitForSelector('#rows li a');
      if (!/Are you sleeping/.test(await txt(page, '#rows'))) bad.push('a versão inglesa não aparece no livro Songbook');
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(300);
      await page.fill('#search', 'Frei Martinho'); await sleep(900);
      if (!/Frei Martinho/.test(await txt(page, '#rows'))) bad.push('a pesquisa «Frei Martinho» não mostra a versão');
      await page.fill('#search', 'Are you sleeping'); await sleep(900);
      if (!/Are you sleeping/.test(await txt(page, '#rows'))) bad.push('a pesquisa «Are you sleeping» não mostra a versão');
      await page.fill('#search', ''); await sleep(300);
      await page.evaluate(() => { location.hash = '#/cantico/frere_jacques'; }); await sleep(800);
      const go = await page.evaluate(() => [...document.querySelectorAll('#song .lang-switch button[data-go]')].map(b => b.dataset.go));
      if (!go.includes('are_you_sleeping') || !go.includes('frei_martinho')) bad.push('seletor no principal: ' + go.join(' | '));
      await page.click('#song .lang-switch button[data-go="are_you_sleeping"]').catch(() => {}); await sleep(900);
      const h = await page.evaluate(() => location.hash);
      if (h !== '#/cantico/are_you_sleeping') bad.push('mudar de língua não abriu a versão: ' + h);
      if (!/Are you sleeping/i.test(await txt(page, '#song h1'))) bad.push('título da versão: ' + (await txt(page, '#song h1')));
      if (!/Brother John/.test(await txt(page, '#song'))) bad.push('a letra da versão não aparece');
      const st = await page.evaluate(() => ({ on: document.querySelector('#song .lang-switch button.on')?.dataset.mode, go: [...document.querySelectorAll('#song .lang-switch button[data-go]')].map(b => b.dataset.go) }));
      if (st.on !== 'orig') bad.push('na versão, a própria não está escolhida: ' + st.on);
      if (!st.go.includes('frere_jacques') || !st.go.includes('frei_martinho')) bad.push('seletor na versão: ' + st.go.join(' | '));
    });
    await withApp({ perfil: 'cancioneiro', hash: '#/cantico/frere_jacques' }, async ({ page }) => {
      await page.waitForSelector('#song h1').catch(() => {});
      const go = await page.evaluate(() => [...document.querySelectorAll('#song .lang-switch button[data-go]')].map(b => b.dataset.go));
      if (go.includes('are_you_sleeping')) bad.push('perfil Cancioneiro vê a versão do Songbook (fora do Cancioneiro)');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-48', 'Versões e Cancioneiro: perfil Cancioneiro só vê versões do Cancioneiro (frere_jacques: Francês | Português; frei_martinho: Francês | Português com Português escolhido) (v196, v286)', async () => {
    const bad = [];
    for (const [slug, on] of [['frere_jacques', 'Francês'], ['frei_martinho', 'Português']]) await withApp({ perfil: 'cancioneiro', hash: '#/cantico/' + slug }, async ({ page }) => {
      await page.waitForSelector('#song h1').catch(() => {});
      const l = await page.evaluate(() => [...document.querySelectorAll('#song .lang-switch button')].map(b => b.textContent.trim()));
      const o = await page.evaluate(() => document.querySelector('#song .lang-switch button.on')?.textContent.trim());
      if (l.join(' | ') !== 'Francês | Português') bad.push(`${slug}: seletor «${l.join(' | ')}» (esperado «Francês | Português»)`);
      if (o !== on) bad.push(`${slug}: escolhido «${o}» (esperado «${on}»)`);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-49', 'Ficheiros de cada versão ficam na própria versão (v286): frere_jacques sem a.pdf; are_you_sleeping com «Partitura» que abre o visor', () => withApp({ perfil: 'coro', hash: '#/cantico/frere_jacques' }, async ({ page }) => {
    await page.waitForSelector('#song .lang-switch');
    if (await count(page, '#song a.pdf')) return 'no principal aparece a partitura da versão inglesa';
    await page.evaluate(() => { location.hash = '#/cantico/are_you_sleeping'; }); await sleep(800);
    const a = page.locator('#song a.pdf').first();
    if (!(await a.count())) return 'na versão inglesa não aparece a partitura';
    const href = await a.getAttribute('href');
    if (!/^#\/cantico\/are_you_sleeping\/partitura(\/\d+)?$/.test(href || '')) return 'ligação da partitura: ' + href;
    await a.click(); await page.waitForSelector('#pdfpages canvas', { timeout: 12000 }).catch(() => {});
    return (await count(page, '#pdfpages canvas')) ? true : 'a partitura da versão não abriu: ' + (await txt(page, '#pdfpages'));
  }), { sev: 'média' });
  await t('FUN-04', 'A−/A+ mudam o tamanho da letra e a escolha fica guardada', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
    const fs0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs'));
    await page.click('#font-inc'); await page.click('#font-inc'); await sleep(200);
    const fs1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs'));
    if (parseInt(fs1) !== parseInt(fs0) + 4) return `A+ ${fs0} → ${fs1}`;
    for (let i = 0; i < 30; i++) await page.click('#font-dec');
    const min = parseInt(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs')));
    if (min < 12) return 'A− desce abaixo de 12 px';
    await page.reload(); await page.waitForSelector('#splash.gone', { state: 'attached' }); await sleep(1200);
    const fs2 = parseInt(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs')));
    return fs2 === min || `depois de recarregar: ${fs2} (esperado ${min})`;
  }));
  await t('FUN-05', 'Modo escuro: o botão alterna o tema e fica guardado', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
    const bg0 = await page.evaluate(() => getComputedStyle(document.querySelector('#view-song')).backgroundColor);
    await page.click('#btn-theme'); await sleep(300);
    const th = await page.evaluate(() => document.documentElement.dataset.theme);
    const bg1 = await page.evaluate(() => getComputedStyle(document.querySelector('#view-song')).backgroundColor);
    if (th !== 'dark' || bg0 === bg1) return `tema ${th}, fundo ${bg0} → ${bg1}`;
    await page.click('#btn-theme'); await sleep(200);
    return (await page.evaluate(() => document.documentElement.dataset.theme)) === undefined || 'não volta a seguir o sistema';
  }));
  await t('FUN-06', 'Acordes: Coro vê e esconde acordes; Cancioneiro nunca vê acordes', async () => {
    const coro = await withApp({ perfil: 'coro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('#song h1'); await sleep(300);
      if (!(await vis(page, '#btn-chords'))) return 'Coro: sem botão de acordes';
      const on = await page.evaluate(() => document.querySelector('#song').classList.contains('show-chords'));
      await page.click('#btn-chords'); await sleep(200);
      const off = await page.evaluate(() => document.querySelector('#song').classList.contains('show-chords'));
      return on !== off || 'o botão não alterna os acordes';
    });
    if (coro !== true && coro !== undefined) return typeof coro === 'string' ? coro : coro.fail;
    return withApp({ perfil: 'cancioneiro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('#song h1'); await sleep(300);
      if (await vis(page, '#btn-chords')) return 'Cancioneiro tem botão de acordes';
      return !/\[(G|C|D|Em)\]/.test(await page.evaluate(() => document.querySelector('#song').textContent)) || 'Cancioneiro recebe acordes no texto';
    });
  });
  await t('FUN-07', 'Preferidos (Coro): ☆ marca e desmarca; lista Preferidos atualiza', () => withApp({ perfil: 'coro', hash: '#/cantico/de_colores', favs: [] }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    await page.click('#btn-fav'); await sleep(300);
    if ((await page.getAttribute('#btn-fav', 'aria-pressed')) !== 'true') return 'aria-pressed não passou a true';
    await page.evaluate(() => { location.hash = '#/lista/favoritos'; }); await sleep(600);
    if (!/De Colores/i.test(await txt(page, '#rows'))) return 'não aparece em Preferidos';
    await page.evaluate(() => { location.hash = '#/cantico/de_colores'; }); await sleep(500);
    await page.click('#btn-fav'); await sleep(300);
    return (await page.getAttribute('#btn-fav', 'aria-pressed')) === 'false' || 'não desmarca';
  }));
  await t('FUN-07b', 'Estrela do cântico no Maestro: sempre estrela (sem .book), .on só nos Preferidos (não por estar numa folha), aria-label «Coleções e folhas» e abre #col-pick (v187)', () => withApp({ perfil: 'maestro', hash: '#/cantico/veni_creator_spiritus', favs: ['salve_regina'] }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    const st = () => page.evaluate(() => { const b = document.querySelector('#btn-fav'); return { book: b.classList.contains('book'), on: b.classList.contains('on'), label: b.getAttribute('aria-label') }; });
    let r = await st();
    if (r.book) return '#btn-fav ainda tem .book';
    if (r.on) return 'cântico numa folha mas não nos Preferidos aparece .on';
    if (r.label !== 'Coleções e folhas') return 'aria-label: «' + r.label + '»';
    await page.click('#btn-fav'); await sleep(400);
    if (!(await page.evaluate(() => document.querySelector('#col-pick').open))) return 'não abriu #col-pick';
    await page.click('#col-pick-close'); await sleep(300);
    await page.evaluate(() => { location.hash = '#/cantico/salve_regina'; }); await sleep(600);
    r = await st();
    return r.on || 'cântico nos Preferidos sem .on';
  }));
  await t('FUN-08', 'Menu ☰: abre a gaveta com livros e folhas; fecha no fundo', () => withApp({ perfil: 'maestro' }, async ({ page }) => {
    await page.click('#btn-menu'); await sleep(500);
    if (!(await page.evaluate(() => document.querySelector('#drawer').classList.contains('open')))) return 'gaveta não abriu';
    const t1 = await txt(page, '#az');
    if (!/Preferidos/.test(t1) || !/Missa de domingo/.test(t1)) return 'faltam Preferidos ou folhas: ' + t1.slice(0, 120);
    if (/Folha expirada/.test(t1) === false) { /* Maestro vê expiradas para renovar: verificado em FUN-09 */ }
    await page.mouse.click(W - 10, H / 2); await sleep(500);
    return !(await page.evaluate(() => document.querySelector('#drawer').classList.contains('open'))) || 'gaveta não fecha ao tocar fora';
  }));
  await t('FUN-09', 'Folhas por perfil: Coro vê a do Coro; Cancioneiro só a do Cancioneiro; expirada só para Maestro', async () => {
    const seen = {};
    for (const perfil of ['cancioneiro', 'coro', 'maestro']) {
      seen[perfil] = await withApp({ perfil }, async ({ page }) => { await page.click('#btn-menu'); await sleep(500); return { pass: await txt(page, '#az') }; }).then(r => r.pass || '');
    }
    const bad = [];
    if (/Missa de domingo/.test(seen.cancioneiro)) bad.push('Cancioneiro vê folha do Coro');
    if (!/Encontro de jovens/.test(seen.cancioneiro)) bad.push('Cancioneiro não vê a sua folha');
    if (!/Missa de domingo/.test(seen.coro)) bad.push('Coro não vê a folha do Coro');
    if (/Folha expirada/.test(seen.coro)) bad.push('Coro vê folha expirada');
    return bad.length ? bad.join('; ') : true;
  });
  await t('FUN-10', 'Folha publicada (Maestro): secções e cânticos só de leitura; .col-edit-bar na 1.ª linha (v208) com «Editar folha» e, à direita, button.edit-btn.col-share «Partilhar» (v215, fora do título)', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
    await page.waitForSelector('#rows li'); await sleep(300);
    const s = await txt(page, '#rows');
    if (!/Entrada/.test(s) || !/Comunhão/.test(s) || !/Veni Creator/i.test(s)) return 'conteúdo da folha: ' + s.slice(0, 150);
    if (!/Editar folha/.test(await txt(page, '#col-mode'))) return 'botão: «' + (await txt(page, '#col-mode')) + '»';
    // v208: a barra de edição é a 1.ª linha; v215: «Partilhar» é um botão com texto na barra, à direita de «Editar folha», fora do título
    if (!(await page.evaluate(() => { const b = document.querySelector('#rows > li.col-edit-bar'); return !!b && b === document.querySelector('#rows > li') && b.contains(document.querySelector('#col-mode')); }))) return '«Editar folha» não está na .col-edit-bar da 1.ª linha';
    if (!(await vis(page, '#col-share'))) return 'falta partilhar';
    const sh = await page.evaluate(() => { const b = document.querySelector('#col-share'), m = document.querySelector('#col-mode'); return { cls: b.matches('button.edit-btn.col-share'), txt: b.textContent.trim(), bar: !!b.closest('.col-edit-bar'), title: !!b.closest('#list-title'), right: b.getBoundingClientRect().left >= m.getBoundingClientRect().right - 1 }; });
    if (!sh.cls || sh.txt !== 'Partilhar' || !sh.bar || sh.title || !sh.right) return '«Partilhar»: ' + JSON.stringify(sh);
    for (const sel of ['#col-set', 'li.col-add', 'li[data-key]']) if (await count(page, '#rows ' + sel)) return 'na folha há ' + sel;
    return (await page.evaluate(() => document.body.classList.contains('col-editing'))) ? 'body.col-editing ainda existe' : true;
  }));
  await t('FUN-11', 'Nova folha: público segmentado, «Criar» abre logo a edição; a folha aparece na gaveta (v164)', () => withApp({ perfil: 'maestro' }, async ({ page }) => {
    await page.click('#btn-menu'); await sleep(500);
    await page.click('.col-new'); await sleep(500);
    if (!(await page.evaluate(() => document.querySelector('#col-dlg').open))) return 'diálogo não abriu';
    if (await count(page, '#col-del')) return 'Nova folha ainda tem «Apagar»';
    if ((await txt(page, '#col-save')).trim() !== 'Criar') return 'botão: «' + (await txt(page, '#col-save')) + '»';
    if ((await count(page, '#col-aud button[data-v]')) !== 2) return 'público não é segmentado';
    await page.click('#col-aud button[data-v="cancioneiro"]'); await sleep(200);
    await page.fill('#col-name', 'Folha de teste automática');
    await page.click('#col-save'); await sleep(900);
    if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) return '«Criar» não abriu a edição';
    await page.click('#ce-cancel'); await sleep(400);
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(300); }
    await page.click('#btn-menu'); await sleep(500);
    return /Folha de teste automática/.test(await txt(page, '#az')) || 'folha nova não aparece na gaveta';
  }));
  await t('FUN-12', 'Template só no diálogo «Nova folha» (#col-tpl-sel, com «Criar ou mudar templates…»); a janela de edição não tem template', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
    await page.click('#btn-menu'); await sleep(400); await page.click('.col-new'); await sleep(500);
    if (!(await vis(page, '#col-tpl-sel'))) return 'Nova folha sem escolha de template';
    const opts = await page.evaluate(() => [...document.querySelectorAll('#col-tpl-sel option')].map(o => o.textContent));
    if (!opts.some(o => /Criar ou mudar templates/.test(o))) return 'falta «Criar ou mudar templates…»: ' + opts.join(' | ');
    await page.click('#col-cancel'); await sleep(300);
    await page.click('#col-mode'); await sleep(500);
    return !(await page.evaluate(() => !!document.querySelector('#col-ed select[id*="tpl"], #col-ed #col-tpl-sel'))) || 'a edição tem escolha de template';
  }), { sev: 'média' });
  await t('FUN-105', 'Novo cântico: erro ao gerar de uma página aparece numa janela (#app-dlg com título «Não foi possível gerar»), não só na linha #sn-msg (v286)', () => withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => {
    await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(600);
    if (!(await page.evaluate(() => document.querySelector('#song-new').open))) return 'formulário não abriu';
    await page.click('#sn-url-go'); await page.waitForSelector('#app-dlg[open] #app-dlg-input', { timeout: 3000 }).catch(() => {});
    await page.fill('#app-dlg-input', 'https://exemplo.pt/letra'); await page.click('#app-dlg-ok'); await sleep(800);
    const d = await page.evaluate(() => ({ open: document.querySelector('#app-dlg').open, txt: document.querySelector('#app-dlg').textContent.replace(/\s+/g, ' ').trim(), msg: document.querySelector('#sn-msg').textContent.trim(), form: document.querySelector('#song-new').open }));
    if (!d.open) return 'sem janela de erro (linha: «' + d.msg + '»)';
    if (!/Não foi possível gerar/.test(d.txt)) return 'janela sem o título: «' + d.txt.slice(0, 80) + '»';
    await page.click('#app-dlg-ok'); await sleep(300);
    return (await page.evaluate(() => document.querySelector('#song-new').open)) || 'o formulário fechou com o erro';
  }), { sev: 'média' });
  await t('FUN-106', 'Novo cântico (v292): «Gerar de URL» com «Colar» oval dentro da caixa vazia (no lugar do «×»), que põe o endereço copiado na caixa e some; some também ao escrever; endereços com mais de 80 caracteres não são cortados; «×» no fim da caixa em uso apaga o texto e a caixa continua em uso; sem texto, sem «×»', () => withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => {
    await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(600);
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => 'Vejam isto: https://exemplo.pt/letras/autor/titulo/ ' } }); });
    await page.click('#sn-url-go'); await page.waitForSelector('#app-dlg[open] #app-dlg-input', { timeout: 3000 }).catch(() => {});
    await sleep(300);
    if (await vis(page, '#app-dlg-extra')) return 'botão extra no rodapé: «' + (await page.textContent('#app-dlg-extra')).trim() + '»';
    const inBox = await page.evaluate(() => { const p = document.querySelector('#app-dlg-paste'), i = document.querySelector('#app-dlg-input'); if (!p || p.hidden) return null;
      const a = p.getBoundingClientRect(), b = i.getBoundingClientRect(); return a.left >= b.left && a.right <= b.right + 1 && a.top >= b.top && a.bottom <= b.bottom + 1 && b.right - a.right < 20; });
    if (inBox === null) return 'sem «Colar» na caixa vazia';
    if (!inBox) return '«Colar» fora da caixa (ou longe do fim)';
    await page.type('#app-dlg-input', 'h'); await sleep(100);
    if (await vis(page, '#app-dlg-paste')) return '«Colar» não some ao escrever';
    await page.fill('#app-dlg-input', ''); await sleep(100);
    if (!(await vis(page, '#app-dlg-paste'))) return '«Colar» não volta com a caixa vazia';
    await page.click('#app-dlg-paste'); await sleep(300);
    if (await vis(page, '#app-dlg-paste')) return '«Colar» não some depois de colar';
    const v = await page.inputValue('#app-dlg-input').catch(() => '');
    if (v !== 'https://exemplo.pt/letras/autor/titulo/') return 'caixa do endereço depois de «Colar»: «' + v + '»';
    const long = 'https://exemplo.pt/' + 'x'.repeat(150);
    await page.fill('#app-dlg-input', long);
    if ((await page.inputValue('#app-dlg-input')).length !== long.length) return 'endereço comprido cortado na caixa';
    await page.click('#app-dlg-cancel').catch(() => page.keyboard.press('Escape')); await sleep(300);
    await page.click('#sn-title'); await sleep(100);
    if (await vis(page, '.clr-btn')) return '«×» numa caixa vazia';
    await page.keyboard.type('Título de teste'); await sleep(100);
    if (!(await vis(page, '.clr-btn'))) return 'sem «×» com texto';
    const box = await page.evaluate(() => { const b = document.querySelector('.clr-btn').getBoundingClientRect(), i = document.querySelector('#sn-title').getBoundingClientRect(); return b.right <= i.right + 1 && b.left >= i.left && b.top >= i.top - 1 && b.bottom <= i.bottom + 1; });
    if (!box) return '«×» fora da caixa';
    await page.click('.clr-btn'); await sleep(200);
    const st = await page.evaluate(() => ({ v: document.querySelector('#sn-title').value, f: document.activeElement?.id }));
    if (st.v) return 'não apagou: «' + st.v + '»';
    if (st.f !== 'sn-title') return 'a caixa perdeu o foco: ' + st.f;
    await page.click('#sn-text'); await page.keyboard.type('Uma linha'); await sleep(100);
    return (await vis(page, '.clr-btn')) || 'sem «×» na caixa da letra';
  }), { sev: 'média' });
  await t('FUN-107', 'Tradução vs versão (v288): cântico com tradução para português e com versão cantada em português não mostra «Tradução»; sem essa versão, mostra', async () => {
    const tr = [{ type: 'verse', lines: ['Tradução de exemplo'] }];
    const songs = fixture.map(x => x.slug === 'frere_jacques' ? { ...x, translation: tr, translation_language: 'pt' } : x);
    let r = true;
    await withApp({ perfil: 'coro', hash: '#/cantico/frere_jacques', songs }, async ({ page }) => {
      await page.waitForSelector('#song h1');
      if (await page.$('#song .tr-sec')) r = 'mostra «Tradução» apesar da versão «Frei Martinho» em português';
    });
    if (r !== true) return r;
    await withApp({ perfil: 'coro', hash: '#/cantico/frere_jacques', songs: songs.filter(x => x.slug !== 'frei_martinho') }, async ({ page }) => {
      await page.waitForSelector('#song h1');
      if (!(await page.$('#song .tr-sec'))) r = 'sem versão em português, falta «Tradução»';
    });
    return r;
  }, { sev: 'média' });
  await t('FUN-109', 'Cópia da letra no telemóvel (v299, modo real simulado): com data de alteração diferente volta a pedir a letra; sem licença para updated_at a lista carrega na mesma', async () => {
    const K = 'cancioneiro.letras.v4.11111111-1111-4111-8111-111111111111';
    const old = [['salve_regina', { lyrics: [{ type: 'verse', lines: ['COPIA VELHA'] }], translation: null, edited: false, nc: false, m: false, draft: null, u: 'antiga|' }]];
    let r = true;
    await withApp({ real: { role: 'coro' }, hash: '#/cantico/salve_regina', storage: { [K]: old }, wait: '#song h1', timeout: 20000 }, async ({ page, calls }) => {
      await sleep(1500);
      const t = await txt(page, '#song');
      if (/COPIA VELHA/.test(t)) r = 'mostra a cópia velha da letra';
      else if (!calls.some(c => /^song:salve_regina/.test(c))) r = 'não voltou a pedir a letra';
    });
    if (r !== true) return r;
    await withApp({ real: { role: 'coro', noUpdatedAt: true }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
      if (!(await count(page, '#rows li a'))) r = 'sem licença para updated_at, a lista não carregou';
    });
    return r;
  }, { sev: 'alta' });
  await t('FUN-110', 'Função a cair ao arrancar (v301, modo real simulado, HTTP 546 WORKER_LIMIT): a letra é pedida mais uma vez e aparece', async () => {
    let n = 0, r = true;
    const conteudo = (op) => op === 'song' && ++n === 1 ? { status: 546, body: { code: 'WORKER_LIMIT', message: 'Worker failed to boot' } } : null;
    await withApp({ real: { role: 'coro', conteudo }, hash: '#/cantico/salve_regina', wait: '#song h1', timeout: 20000 }, async ({ page, calls }) => {
      await sleep(2500);
      const k = calls.filter(c => /^song:salve_regina/.test(c)).length;
      if (k !== 2) r = `${k} pedidos da letra (esperado 2: o que caiu e a repetição)`;
      else if (!(await count(page, '#song .stanza'))) r = 'a letra não apareceu depois da repetição';
    });
    return r;
  }, { sev: 'média' });
  await t('FUN-120', 'Letras sem rede (v308, modo real simulado): ao abrir, um pedido offline guarda as letras do Cancioneiro e das folhas (IndexedDB); sem rede, um cântico nunca aberto mostra a letra guardada; ao reabrir na mesma semana não volta a pedir; v309: depois só pede os cânticos mudados; v310: só no perfil Cancioneiro — no Coro guarda as letras abertas', async () => {
    const MARK = 'Linha guardada para usar sem rede';
    const conteudo = op => op === 'offline' ? { body: { at: 'carimbo-1', songs: { amazing_grace: [[{ type: 'verse', lines: [MARK, 'segunda linha'] }], null, 0] } } } : null;
    const bad = [];
    await withApp({ real: { role: 'cancioneiro', conteudo }, wait: '#rows li a', timeout: 20000 }, async ({ page, ctx, calls }) => {
      await sleep(5000);
      const n1 = calls.filter(c => /^offline/.test(c)).length;
      if (n1 !== 1) bad.push(`pedidos offline ao abrir: ${n1} (esperado 1)`);
      await ctx.setOffline(true);
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; });
      await page.waitForSelector('#song .stanza', { timeout: 6000 }).catch(() => {});
      const t = await txt(page, '#song');
      if (!t.includes(MARK)) bad.push('sem rede: a letra guardada não apareceu');
      if (calls.some(c => /^song:amazing_grace/.test(c))) bad.push('pediu a letra ao servidor em vez de usar a cópia');
      await ctx.setOffline(false);
      await page.evaluate(() => { location.hash = '#/'; }); await page.reload(); await page.waitForSelector('#rows li a', { timeout: 15000 }); await sleep(5000);
      const n2 = calls.filter(c => /^offline/.test(c)).length;
      if (n2 !== 1) bad.push(`ao reabrir: ${n2} pedidos offline (esperado 1, renova só uma vez por semana)`);
      // v309 incremental: um cântico mudado desde a cópia (carimbo diferente) e passadas 6 h → só esse é pedido
      await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('cancioneiro-offline'); r.onsuccess = () => { const d = r.result, st = d.transaction('letras', 'readwrite').objectStore('letras'), c = st.openCursor(); c.onsuccess = () => { const cu = c.result; if (!cu) { d.close(); return ok(); } const v = cu.value; v.checked = 0; v.songs.amazing_grace.u = 'antigo'; cu.update(v); cu.continue(); }; }; }));
      await page.reload(); await page.waitForSelector('#rows li a', { timeout: 15000 }); await sleep(5000);
      const inc = calls.filter(c => /^offline/.test(c)).slice(1);
      if (inc.length !== 1 || inc[0] !== 'offline:amazing_grace') bad.push('incremental: ' + JSON.stringify(inc));
      const kept = await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('cancioneiro-offline'); r.onsuccess = () => { const d = r.result; const q = d.transaction('letras').objectStore('letras').count(); q.onsuccess = () => { ok(q.result); d.close(); }; }; r.onerror = () => ok(-1); }));
      if (kept !== 1) bad.push('cópia no IndexedDB: ' + kept);
    });
    // v310: no perfil Coro não há descarga; a letra aberta com rede fica guardada e abre sem rede depois de reabrir a app
    await withApp({ real: { role: 'coro', conteudo }, wait: '#rows li a', timeout: 20000 }, async ({ page, ctx, calls }) => {
      await sleep(5000);
      if (calls.some(c => /^offline/.test(c))) bad.push('Coro: pediu a cópia completa');
      await page.evaluate(() => { location.hash = '#/cantico/santa_lucia'; }); await page.waitForSelector('#song .stanza', { timeout: 8000 }).catch(() => {}); await sleep(1500);
      await page.evaluate(() => { location.hash = '#/'; for (const k of Object.keys(localStorage)) if (k.startsWith('cancioneiro.letras')) localStorage.removeItem(k); }); // sem a cache curta de letras: só o IndexedDB
      await page.reload(); await page.waitForSelector('#rows li a', { timeout: 15000 }); await sleep(2000);
      await ctx.setOffline(true);
      await page.evaluate(() => { location.hash = '#/cantico/santa_lucia'; }); await page.waitForSelector('#song .stanza', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '#song .stanza'))) bad.push('Coro: sem rede, o cântico já aberto não mostrou a letra guardada');
      await ctx.setOffline(false);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  // ---------- Notificações push (v303, sessão notificações): APIs do browser simuladas (opções initScript, userAgent, vapid de open()); o servidor é o Supabase simulado ----------
  const VAPID_T = 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'; // chave pública de exemplo (RFC 8292)
  const pushInit = st => {
    window.__push = { asked: 0, subs: 0, unsubs: 0 };
    let perm = st.perm || 'default', sub = null;
    const mk = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/teste', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/teste', keys: { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) } }), unsubscribe: async () => { window.__push.unsubs++; sub = null; return true; } });
    if (st.noPush) { delete window.PushManager; return; } // Safari do iPhone sem a app instalada: não há PushManager
    window.PushManager = window.PushManager || function () {};
    window.Notification = { get permission() { return perm; }, requestPermission: async () => { window.__push.asked++; perm = st.answer || 'granted'; return perm; } };
    const pm = { getSubscription: async () => sub, subscribe: async () => { window.__push.subs++; sub = mk(); return sub; } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: Object.assign(new EventTarget(), { ready: Promise.resolve({ pushManager: pm }), register: async () => ({}), getRegistration: async () => null }) });
  };
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
  await t('FUN-114', 'Notificações (v305, modo real simulado): o interruptor no Perfil só pede licença depois do toque; ligar grava a subscrição (push_subscribe), desligar apaga-a (push_unsubscribe)', async () => {
    let r = true;
    await withApp({ real: { role: 'coro' }, vapid: VAPID_T, initScript: pushInit, initArg: {}, wait: '#rows li a', timeout: 20000 }, async ({ page, calls }) => {
      await page.click('#btn-perfil'); await sleep(700);
      const sw = '#perfis-push .push-sw';
      if (!(await page.$(sw))) { r = 'sem interruptor de notificações no Perfil'; return; }
      if ((await swOn(page, sw)) !== false) { r = 'interruptor ligado antes de o tocar'; return; }
      if (await page.evaluate(() => window.__push.asked)) { r = 'pediu licença antes do toque'; return; }
      await page.click(sw); await sleep(900);
      const st = await page.evaluate(() => window.__push);
      if (st.asked !== 1 || st.subs !== 1) { r = `licença ${st.asked}×, subscrição ${st.subs}× (esperado 1 e 1)`; return; }
      if (!calls.some(c => /POST \/rest\/v1\/rpc\/push_subscribe/.test(c))) { r = 'não gravou a subscrição (push_subscribe)'; return; }
      if ((await swOn(page, sw)) !== true) { r = 'interruptor não ficou ligado'; return; }
      await page.click(sw); await sleep(900);
      if (!calls.some(c => /POST \/rest\/v1\/rpc\/push_unsubscribe/.test(c))) { r = 'desligar não apagou a subscrição (push_unsubscribe)'; return; }
      if ((await page.evaluate(() => window.__push.unsubs)) !== 1) { r = 'desligar não cancelou a subscrição no browser'; return; }
      if ((await swOn(page, sw)) !== false) r = 'interruptor não ficou desligado';
    });
    return r;
  }, { sev: 'alta' });
  await t('FUN-115', 'Notificações no iPhone sem a app no ecrã principal (v305): interruptor desativado, aviso «só com a app no ecrã principal» e «Como adicionar»', async () => {
    let r = true;
    await withApp({ real: { role: 'coro' }, vapid: VAPID_T, userAgent: IPHONE, initScript: pushInit, initArg: { noPush: true }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
      await page.click('#btn-perfil'); await sleep(700);
      const s = await page.evaluate(() => { const b = document.querySelector('#perfis-push .push-sw'); return b && { dis: b.disabled, txt: document.querySelector('#perfis-push').textContent }; });
      if (!s) { r = 'sem a secção de notificações'; return; }
      if (!s.dis) { r = 'interruptor ativo sem suporte'; return; }
      if (!/ecrã principal/.test(s.txt)) { r = 'sem o aviso do ecrã principal: ' + s.txt.slice(0, 120); return; }
      if (!(await page.$('#perfis-push .push-how'))) { r = 'sem «Como adicionar ao ecrã principal»'; return; }
      await page.click('#perfis-push .push-how'); await sleep(500);
      const m = await page.evaluate(() => document.querySelector('#app-dlg').open ? document.querySelector('#app-dlg').textContent : '');
      if (!/Partilhar/.test(m)) r = '«Como adicionar» não explicou o menu Partilhar';
    });
    return r;
  }, { sev: 'média' });
  await t('FUN-116', 'Notificações bloqueadas nas definições (v305): interruptor desativado e explicação de onde as permitir', async () => {
    let r = true;
    await withApp({ real: { role: 'cancioneiro' }, vapid: VAPID_T, initScript: pushInit, initArg: { perm: 'denied' }, wait: '#rows li a', timeout: 20000 }, async ({ page }) => {
      await page.click('#btn-perfil'); await sleep(700); // perfil Cancioneiro: a secção está na janela «i»
      const s = await page.evaluate(() => { const b = document.querySelector('#info-push .push-sw'); return b && { dis: b.disabled, txt: document.querySelector('#info-push').textContent }; });
      if (!s) { r = 'sem a secção de notificações na janela «i»'; return; }
      if (!s.dis) r = 'interruptor ativo com as notificações bloqueadas';
      else if (!/bloqueadas/.test(s.txt)) r = 'sem explicação: ' + s.txt.slice(0, 120);
      else if (await page.evaluate(() => window.__push.asked)) r = 'pediu licença sozinho';
    });
    return r;
  }, { sev: 'média' });
  await t('FUN-117', 'Tocar numa notificação com a app aberta (v305): a mensagem do service worker abre a folha; rotas que não são #/… são ignoradas', () => withApp({ perfil: 'coro' }, async ({ page }) => {
    const go = u => page.evaluate(u => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', url: u } })), u);
    await go('javascript:alert(1)'); await go('https://exemplo.invalid/#/x'); await sleep(200);
    if ((await page.evaluate(() => location.hash)) !== '#/') return 'aceitou uma rota estranha: ' + (await page.evaluate(() => location.hash));
    await go('#/lista/colecao-demo1'); await sleep(600);
    return (await page.evaluate(() => location.hash)) === '#/lista/colecao-demo1' || 'não abriu a folha: ' + (await page.evaluate(() => location.hash));
  }), { sev: 'média' });
  await t('FUN-108','Texto colado (v297): códigos HTML (&Eacute; &ccedil; &amp; &#233;) passam a letras na caixa da letra e do título', () => withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => {
    await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(600);
    const paste = (sel, v) => page.evaluate(([sel, v]) => { const el = document.querySelector(sel); el.focus(); el.value = v; el.dispatchEvent(new Event('paste', { bubbles: true })); }, [sel, v]);
    await paste('#sn-text', '&Eacute;s um raio de luz\nCora&ccedil;&atilde;o &amp; alma &#233;\n&Eacutes &laquo;R&B&raquo; &euro;5 &frac12; &hellip;'); await paste('#sn-title', 'Um Raio de Luz &Aacute;rdente');
    await sleep(200);
    const v = await page.evaluate(() => [document.querySelector('#sn-text').value, document.querySelector('#sn-title').value]);
    if (v[0] !== 'És um raio de luz\nCoração & alma é\nÉs «R&B» €5 ½ …') return 'letra: «' + v[0] + '»';
    return v[1] === 'Um Raio de Luz Árdente' || 'título: «' + v[1] + '»';
  }), { sev: 'média' });
  await t('FUN-13', 'Novo cântico (Coro): formulário, guardar, aparece em Novos Cânticos por aprovar', () => withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => {
    await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(600);
    if (!(await page.evaluate(() => document.querySelector('#song-new').open))) return 'formulário não abriu';
    await page.fill('#sn-title', 'Cântico de teste automático');
    await page.fill('#sn-text', 'Primeira linha de teste\nSegunda linha\n\nR: Refrão de teste');
    await page.click('#sn-save'); await sleep(1500);
    // pode pedir confirmação de parecidos
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(1000); }
    await page.evaluate(() => { location.hash = '#/'; }); await sleep(300);
    await page.evaluate(() => { location.hash = '#/lista/livro-novos'; }); await sleep(800);
    const s = await txt(page, '#rows');
    if (!/Cântico de teste automático/.test(s)) return 'não aparece em Novos Cânticos: ' + s.slice(0, 100);
    // v177: a marca «por aprovar» fica dentro de .n (por cima do número), não em .t
    const where = await page.evaluate(() => { const li = [...document.querySelectorAll('#rows li')].find(l => /Cântico de teste automático/.test(l.textContent)); if (!li) return null; const n = li.querySelector('.n'); const pend = n && n.querySelector('.pend'); return { n: !!pend, t: !!li.querySelector('.t .pend'), num: n ? n.textContent.replace(pend ? pend.textContent : '', '').trim() : '' }; });
    if (!where || !where.n) return '«por aprovar» não está em .n';
    if (where.num) return `cântico por aprovar mostra o número «${where.num}» (v179: só a etiqueta)`;
    return where.t ? '«por aprovar» ainda em .t' : true;
  }));
  await t('FUN-13b', 'Novo cântico de um Maestro também fica por aprovar (v165)', () => withApp({ perfil: 'maestro', hash: '#/lista/livro-novos' }, async ({ page }) => {
    await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(600);
    await page.fill('#sn-title', 'Cântico de teste do Maestro'); await page.fill('#sn-text', 'Linha um\nLinha dois');
    await page.click('#sn-save'); await sleep(1500);
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(1000); }
    const n = await page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.novos') || '[]').find(x => x.title === 'Cântico de teste do Maestro'));
    return !n ? 'não foi acrescentado' : n.approved === false || 'ficou aprovado logo';
  }));
  await t('FUN-13c', 'Apagar cântico novo aprovado: só em «Editar cântico» (#sn-del, com confirmação) e volta a Novos Cânticos; sem #song-reject na página; #sn-del escondido em cânticos que não são novos (v166)', () => withApp({ perfil: 'maestro', hash: '#/cantico/novo_teste_aprovado', storage: { 'cancioneiro.demo.novos': [{ slug: 'novo_teste_aprovado', number: 9100, title: 'Cântico novo de teste (aprovado)', author: null, language: 'pt', lyrics: [{ type: 'verse', lines: ['Linha de teste'] }], translation: null, cancioneiro: false, approved: true, added_by: 'demo@localhost', sources: [{ source: 'novos' }], tags: [], files: [] }] } }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    if (await count(page, '#song-reject')) return 'a página do cântico aprovado ainda tem #song-reject';
    await page.click('#btn-edit'); await sleep(600);
    if (!(await vis(page, '#sn-del'))) return '«Editar cântico» sem #sn-del num cântico novo';
    await page.click('#sn-del'); await sleep(400);
    if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) return 'apagar não pediu confirmação';
    await page.click('#app-dlg-ok'); await sleep(1200);
    if (!/#\/lista\/livro-novos-ap$/.test(await page.evaluate(() => location.hash))) return 'depois de apagar não foi para o livro Novos Cânticos (v296): ' + await page.evaluate(() => location.hash);
    if (await page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.novos') || '[]').some(x => x.slug === 'novo_teste_aprovado'))) return 'o cântico não foi apagado';
    const other = await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page: p2 }) => { await p2.waitForSelector('#btn-edit'); await p2.click('#btn-edit'); await sleep(500); return { pass: String(await vis(p2, '#sn-del')) }; });
    return other.pass === 'false' || '#sn-del visível num cântico que não é novo';
  }), { sev: 'média' });
  await t('FUN-14', 'Editar letra (Maestro): editor abre, guarda e mostra «Letra editada» com Repor original', () => withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
    await page.waitForSelector('#btn-edit'); await page.click('#btn-edit'); await sleep(600);
    if (!(await page.evaluate(() => document.querySelector('#editor').open || document.querySelector('#song-new').open))) return 'editor não abriu';
    const ta = (await page.evaluate(() => document.querySelector('#editor').open)) ? '#edit-text' : '#sn-text';
    await page.fill(ta, 'Linha editada pelo teste\n\nR: refrão editado');
    await page.click(ta === '#edit-text' ? '#edit-save' : '#sn-save'); await sleep(1200);
    const s = await txt(page, '#song');
    return /Linha editada pelo teste/.test(s) || 'a letra editada não aparece: ' + s.slice(0, 120);
  }));
  await t('FUN-15', 'Gravações: tocar abre o mini-leitor; parar fecha-o', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
    await page.waitForSelector('#song button.rec'); await page.click('#song button.rec'); await sleep(1500);
    if (!(await vis(page, '#mini-player'))) return 'mini-leitor não aparece';
    await page.click('#mini-stop'); await sleep(500);
    return !(await vis(page, '#mini-player')) || 'mini-leitor não fecha';
  }));
  await t('FUN-16', 'Partitura: visor PDF desenha a página, zoom +/− e Voltar', () => withApp({ perfil: 'coro', hash: '#/cantico/adoro_te_devote/partitura' }, async ({ page }) => {
    await page.waitForSelector('#pdfpages canvas', { timeout: 12000 }).catch(() => {});
    if (!(await count(page, '#pdfpages canvas'))) return 'nenhuma página desenhada: ' + (await txt(page, '#pdfpages'));
    const w0 = await page.evaluate(() => document.querySelector('#pdfpages canvas').getBoundingClientRect().width);
    await page.click('#pdf-zoom-in'); await sleep(800);
    const w1 = await page.evaluate(() => document.querySelector('#pdfpages canvas').getBoundingClientRect().width);
    if (!(w1 > w0)) return `zoom + não ampliou (${w0} → ${w1})`;
    await page.click('#pdf-back'); await sleep(600);
    return (await page.evaluate(() => document.querySelector('#pdfview').hidden && /#\/cantico\/adoro_te_devote$/.test(location.hash))) || 'Voltar não regressa ao cântico';
  }));
  await t('FUN-50', 'Descarregar partitura (#pdf-download) em todas as partituras: PDF tal como está (título.pdf), página de livro junta num PDF (pdf-lib), ao mudar de partitura o ficheiro é o da nova, erro de rede → #app-dlg (v199)', async () => {
    const bad = [];
    const grab = async page => {
      const dl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
      await page.click('#pdf-download');
      const d = await dl; if (!d) return null;
      return { name: d.suggestedFilename(), head: fs.readFileSync(await d.path()).subarray(0, 5).toString() };
    };
    const openScore = async (page, slug) => {
      // como a pessoa faz: volta ao cântico e abre a partitura (de uma partitura não se salta diretamente para outra)
      if (await page.evaluate(() => !document.querySelector('#pdfview').hidden)) { await page.click('#pdf-back'); await sleep(600); }
      await page.evaluate(s => { location.hash = '#/cantico/' + s; }, slug); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {});
      await page.evaluate(s => { location.hash = '#/cantico/' + s + '/partitura'; }, slug);
      await page.waitForSelector('#pdfpages canvas', { timeout: 15000 }).catch(() => {});
      return (await count(page, '#pdfpages canvas')) > 0;
    };
    // computador (sem toque): descarrega; PDF simples, depois página de livro, depois de novo o primeiro
    await withApp({ perfil: 'coro', hash: '#/cantico/adoro_te_devote', isMobile: false, hasTouch: false }, async ({ page }) => {
      if (!(await openScore(page, 'adoro_te_devote'))) { bad.push('adoro_te_devote: partitura não abriu'); return; }
      if (!(await vis(page, '#pdf-download'))) { bad.push('partitura normal sem #pdf-download'); return; }
      const a = await grab(page);
      if (!a) bad.push('adoro_te_devote: sem descarga'); else { if (a.head !== '%PDF-') bad.push('adoro_te_devote: não é PDF'); if (!/^Adoro-te-devote\.pdf$/i.test(a.name)) bad.push('nome «' + a.name + '» (esperado Adoro-te-devote.pdf)'); }
      if (!(await openScore(page, 'amazing_grace'))) { bad.push('amazing_grace (página do Songbook): partitura não abriu — ' + (await txt(page, '#pdfpages')).slice(0, 80) + ' / visor ' + (await page.evaluate(() => document.querySelector('#pdfview').hidden ? 'fechado' : 'aberto'))); return; }
      if (!(await vis(page, '#pdf-download'))) { bad.push('página de livro sem #pdf-download'); return; }
      const b = await grab(page);
      if (!b) bad.push('amazing_grace: sem descarga'); else { if (b.head !== '%PDF-') bad.push('página de livro: não é PDF'); if (!/^Amazing-Grace\.pdf$/i.test(b.name)) bad.push('ao mudar de partitura o ficheiro é «' + b.name + '» (esperado Amazing-Grace.pdf)'); }
    });
    // erro de rede ao descarregar → janela da app (sem erro JS)
    await withApp({ perfil: 'coro', hash: '#/cantico/adoro_te_devote', isMobile: false, hasTouch: false }, async ({ page }) => {
      if (!(await openScore(page, 'adoro_te_devote'))) { bad.push('erro de rede: partitura não abriu'); return; }
      await page.route(u => /\.pdf(\?|#|$)/.test(u.pathname || String(u)), r => r.abort());
      await page.click('#pdf-download'); await sleep(1500);
      const dlg = await page.evaluate(() => document.querySelector('#app-dlg')?.open ? document.querySelector('#app-dlg').textContent.replace(/\s+/g, ' ').trim() : '');
      if (!/descarregar/i.test(dlg)) bad.push('sem rede: sem aviso em #app-dlg (' + (dlg || 'nada') + ')');
    });
    // telemóvel: folha de partilha com o ficheiro
    await withApp({ perfil: 'coro', hash: '#/cantico/adoro_te_devote' }, async ({ page }) => {
      if (!(await openScore(page, 'adoro_te_devote'))) { bad.push('telemóvel: partitura não abriu'); return; }
      if (!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches))) { bad.push('telemóvel: contexto sem pointer coarse (teste)'); return; }
      await page.evaluate(() => { navigator.canShare = () => true; navigator.share = d => { window.__sh = (d.files || []).map(f => f.name + ':' + f.type + ':' + f.size).join(','); return Promise.resolve(); }; });
      await page.click('#pdf-download'); await sleep(1500);
      const sh = await page.evaluate(() => window.__sh || '');
      if (!/^Adoro-te-devote\.pdf:application\/pdf:\d+/i.test(sh)) bad.push('telemóvel: partilha «' + (sh || 'nada') + '»');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-17', 'Partilhar cântico: gera endereço #/p/<código> (copiado ou mostrado)', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina', permissions: ['clipboard-read', 'clipboard-write'] }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    await page.evaluate(() => { navigator.share = d => { window.__shared = d && d.url; return Promise.resolve(); }; });
    await page.click('#btn-share'); await sleep(800);
    // Coro escolhe entre «Copiar letra» e «Partilhar/Copiar endereço»
    if (await page.evaluate(() => document.querySelector('#app-dlg').open && !document.querySelector('#app-dlg-list').hidden)) {
      await page.locator('#app-dlg-list button').filter({ hasText: /endereço/i }).first().click(); await sleep(1200);
    }
    const nat = await page.evaluate(() => window.__shared || '');
    if (/#\/p\/demo_salve_regina/.test(nat)) return { pass: 'menu de partilha: ' + nat.replace(/^.*#/, '#') };
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    const dlg = await page.evaluate(() => (document.querySelector('#app-dlg-input')?.value || '') + ' ' + document.querySelector('#app-dlg-msg')?.textContent);
    return /#\/p\/demo_salve_regina/.test(clip + dlg) || `endereço não encontrado (clipboard «${clip.slice(0, 80)}», diálogo «${dlg.slice(0, 80)}»)`;
  }));
  await t('FUN-17b', 'Partilhar letra (Coro): copia sempre; com menu de partilha chama-se «Partilhar letra» e abre navigator.share({title,text}); sem menu, «Copiar letra» e aviso «Letra copiada» (v188)', async () => {
    const bad = [];
    // telemóvel (ecrã tátil): menu de partilha
    await withApp({ perfil: 'coro', hash: '#/cantico/salve_regina', permissions: ['clipboard-read', 'clipboard-write'] }, async ({ page }) => {
      await page.waitForSelector('#song h1');
      await page.evaluate(() => { navigator.share = d => { window.__share = d; return Promise.resolve(); }; });
      await page.click('#btn-share'); await sleep(500);
      const opt = page.locator('#app-dlg-list button').filter({ hasText: /letra/i }).first();
      const label = (await opt.textContent().catch(() => '')).trim();
      if (!/^Partilhar letra/.test(label)) bad.push('telemóvel: opção «' + label + '» (esperado «Partilhar letra»)');
      await opt.click().catch(() => {}); await sleep(800);
      const sh = await page.evaluate(() => window.__share || null), clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
      if (!sh || !sh.title || !/misericordiae/i.test(sh.text || '')) bad.push('telemóvel: navigator.share sem title/text da letra');
      if (!/misericordiae/i.test(clip)) bad.push('telemóvel: a letra não foi copiada');
    });
    // computador (sem ecrã tátil, Chromium): copia e avisa
    await withApp({ perfil: 'coro', hash: '#/cantico/salve_regina', isMobile: false, hasTouch: false, permissions: ['clipboard-read', 'clipboard-write'] }, async ({ page }) => {
      await page.waitForSelector('#song h1');
      await page.click('#btn-share'); await sleep(500);
      const opt = page.locator('#app-dlg-list button').filter({ hasText: /letra/i }).first();
      const label = (await opt.textContent().catch(() => '')).trim();
      if (!/^Copiar letra/.test(label)) bad.push('computador: opção «' + label + '» (esperado «Copiar letra»)');
      await opt.click().catch(() => {}); await sleep(800);
      const dlg = await page.evaluate(() => document.querySelector('#app-dlg').open ? document.querySelector('#app-dlg').textContent : '');
      if (!/Letra copiada/.test(dlg)) bad.push('computador: sem aviso «Letra copiada»');
      if (!/misericordiae/i.test(await page.evaluate(() => navigator.clipboard.readText().catch(() => '')))) bad.push('computador: a letra não foi copiada');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-18', 'Endereço partilhado sem conta: só letra (sem acordes) e tradução, com botão de entrar', () => withApp({ q: 'semconta', hash: '#/p/demo_amazing_grace', wait: '#song h1' }, async ({ page }) => {
    const s = await page.evaluate(() => document.querySelector('#song').textContent);
    if (!/Amazing Grace/.test(s)) return 'cântico partilhado não abriu';
    if (/\[(G|C|D)\]/.test(s)) return 'mostra acordes a quem não tem conta';
    return true;
  }));
  await t('FUN-19', 'Endereço partilhado inválido: mensagem clara (sem ecrã em branco)', () => withApp({ q: 'semconta', hash: '#/p/demo_nao_existe', wait: false, settle: 3500 }, async ({ page }) => {
    const s = await page.evaluate(() => document.body.innerText);
    return /já não é válido|não está disponível|inválid/i.test(s) || 'sem mensagem: ' + s.slice(0, 120);
  }));
  await t('FUN-20', 'Folha partilhada sem conta: lista com secções e abre cânticos', () => withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li' }, async ({ page }) => {
    const s = await txt(page, '#rows');
    if (!/Entrada/.test(s) || !/Veni Creator/i.test(s)) return 'lista da folha: ' + s.slice(0, 120);
    await page.locator('#rows li a').filter({ hasText: /Veni Creator/i }).first().click(); await sleep(1500);
    return /Veni Creator/i.test(await txt(page, '#song h1')) || 'cântico da folha não abriu';
  }));
  await t('FUN-21', 'Gestão de utilizadores: Gestor vê utilizadores e pedidos; Coro não tem acesso', async () => {
    const g = await withApp({ perfil: 'gestor', hash: '#/gestao' }, async ({ page }) => {
      await sleep(800); const s = await txt(page, '#admin');
      return /novo@exemplo\.pt/.test(s) && /coro@exemplo\.pt/.test(s) || 'Gestor: ' + s.slice(0, 120);
    });
    if (g !== true && g !== undefined) return g;
    return withApp({ perfil: 'coro', hash: '#/gestao' }, async ({ page }) => {
      await sleep(800); const s = await txt(page, '#admin');
      return !/coro@exemplo\.pt/.test(s) || 'Coro vê a lista de utilizadores';
    });
  });
  await t('FUN-22', 'Perfil: menu mostra só perfis até ao da pessoa; mudar de perfil esconde funções', () => withApp({ perfil: 'maestro' }, async ({ page }) => {
    await page.click('#btn-perfil'); await sleep(500);
    const opts = await page.locator('#perfis-list .perfil-opt').count();
    if (opts !== 3) return `Maestro vê ${opts} perfis (esperado 3)`;
    await page.locator('#perfis-list .perfil-opt[data-p="cancioneiro"]').click(); await sleep(600);
    await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await sleep(800);
    return !(await vis(page, '#btn-edit')) && !(await vis(page, '#btn-chords')) || 'no perfil Cancioneiro ainda há Editar / acordes';
  }));
  await t('FUN-23', 'Terminar sessão: volta ao ecrã de entrada e limpa a lista', () => withApp({ perfil: 'coro' }, async ({ page }) => {
    await page.evaluate(() => document.querySelector('#info').showModal());
    await page.click('#btn-logout'); await sleep(800);
    if (!(await vis(page, '#view-login'))) return 'ecrã de entrada não aparece';
    return !(await page.evaluate(() => localStorage.getItem('cancioneiro.songs.v2'))) || 'a lista guardada não foi apagada';
  }));
  await t('FUN-24', 'Ecrã de entrada (sem sessão): botão Google e ligação de privacidade', () => withApp({ q: 'semconta', wait: '#view-login:not([hidden])' }, async ({ page }) => {
    if (!(await vis(page, '#btn-google'))) return 'sem botão Google';
    return (await page.getAttribute('#view-login a[href="privacidade.html"]', 'href')) === 'privacidade.html' || 'sem ligação de privacidade';
  }));
  await t('FUN-24b', 'Regresso do Google (?code=): a capa fica ~2 s como numa abertura normal (v173)', () => withApp({ perfil: 'coro', q: 'code=teste-regresso', wait: false, settle: 0 }, async ({ page }) => {
    const t0 = Date.now();
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 15000 });
    const ms = Date.now() - t0;
    return ms >= 1500 ? { pass: ms + ' ms' } : `a capa saiu em ${ms} ms (esperado ≈ 2 s)`;
  }, ), { sev: 'baixa' });
  await t('FUN-25', 'Tutorial: aparece na 1.ª vez e «Saltar» fecha-o sem voltar a aparecer', () => withApp({ perfil: 'coro', tour: true, settle: 1500 }, async ({ page }) => {
    if (!(await vis(page, '.tour-box'))) return 'tutorial não apareceu';
    await page.click('.tour-skip'); await sleep(500);
    if (await vis(page, '.tour-box')) return 'Saltar não fechou';
    await page.reload(); await page.waitForSelector('#splash.gone', { state: 'attached' }); await sleep(1500);
    return !(await vis(page, '.tour-box')) || 'tutorial voltou a aparecer';
  }), { sev: 'média' });
  await t('FUN-51', 'Microfone só com can_listen (v201): sem permissão #btn-mic e .listen-only escondidos e o tutorial salta o passo do microfone; com permissão aparecem (modo real simulado); no ?demo sempre ativo', async () => {
    const bad = [];
    const tourMsgs = async page => {
      const seen = [];
      for (let i = 0; i < 25; i++) {
        const m = await page.evaluate(() => document.querySelector('.tour-msg')?.textContent || '');
        if (!m || seen.includes(m)) break; seen.push(m);
        const next = page.locator('.tour-nav button').last(); if (!(await next.count())) break;
        await next.click().catch(() => {}); await sleep(600);
      }
      return seen;
    };
    const shown = page => page.evaluate(() => ({ cls: document.body.classList.contains('can-listen'), mic: (e => !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none')(document.querySelector('#btn-mic')), help: [...document.querySelectorAll('.listen-only')].map(e => getComputedStyle(e).display !== 'none') }));
    for (const on of [false, true]) await withApp({ real: { canListen: on }, wait: '#rows li a', timeout: 20000 }, async ({ page, calls }) => {
      await sleep(800);
      const s = await shown(page), k = on ? 'com' : 'sem';
      if (!calls.some(c => /rpc\/can_listen/.test(c))) bad.push(k + ': a app não pediu rpc/can_listen');
      if (s.cls !== on) bad.push(`${k}: body.can-listen=${s.cls}`);
      if (s.mic !== on) bad.push(`${k}: #btn-mic ${s.mic ? 'visível' : 'escondido'}`);
      if (s.help.some(x => x !== on)) bad.push(`${k}: .listen-only ${on ? 'escondido' : 'visível'} (estilo calculado)`);
      const st = await page.evaluate(() => Object.keys(localStorage).filter(x => x.startsWith('cancioneiro.listen.')).map(x => x + '=' + localStorage.getItem(x)));
      if (!st.some(x => x.endsWith('=' + on))) bad.push(`${k}: valor não guardado (cancioneiro.listen.*: ${st.join(',') || 'nada'})`);
    });
    // tutorial: 1.ª abertura (sem valor guardado) e abertura com o valor já guardado no telemóvel
    const LK = 'cancioneiro.listen.11111111-1111-4111-8111-111111111111';
    for (const [on, cached] of [[false, false], [true, false], [true, true]]) await withApp({ real: { canListen: on }, tour: true, storage: cached ? { [LK]: on } : {}, wait: '#rows li a', timeout: 20000, settle: 1500 }, async ({ page }) => {
      const msgs = await tourMsgs(page), mic = msgs.some(m => /microfone/i.test(m));
      const k = `tutorial ${on ? 'com' : 'sem'} permissão${cached ? ' (já guardada)' : ' (1.ª abertura)'}`;
      if (!msgs.length) bad.push(k + ': não apareceu no modo real');
      else if (mic !== on) bad.push(`${k}: passo do microfone ${mic ? 'presente' : 'ausente'}`);
    });
    await withApp({ perfil: 'coro' }, async ({ page }) => { const s = await shown(page); if (!s.cls || !s.mic) bad.push('?demo: microfone escondido'); });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-26', 'Instalar a app: linha «Adicionar ao ecrã principal» no Perfil e na Informação', () => withApp({ perfil: 'coro', storage: { 'cancioneiro.instalada': 0 } }, async ({ page }) => {
    const d0 = await page.evaluate(() => document.querySelector('#app-dlg').open ? document.querySelector('#app-dlg').textContent.replace(/\s+/g, ' ').trim() : '');
    // a proposta «Instalar a app» pode abrir sozinha (instalada = 0): fecha-se e segue-se para as linhas do Perfil / Informação
    if (d0 && !/^Instalar a app/.test(d0)) return 'janela aberta ao abrir a app: «' + d0.slice(0, 120) + '»';
    if (d0) { await page.click('#app-dlg-cancel').catch(() => page.keyboard.press('Escape')); await sleep(400); }
    await page.click('#btn-perfil'); await sleep(400);
    const a = await vis(page, '#perfis-install');
    await page.click('#perfil-info').catch(() => {}); await sleep(400);
    const b = await vis(page, '#info-install');
    return a || b || 'sem proposta de instalação';
  }), { sev: 'baixa' });
  await t('FUN-27', 'Pesquisa por voz: abre a janela «A ouvir», mostra línguas e Cancelar fecha (sem transcrever)', () => withApp({ perfil: 'coro', permissions: ['microphone'] }, async ({ page, calls }) => {
    await page.click('#btn-mic'); await sleep(1200);
    if (!(await vis(page, '#listen'))) return 'janela de escuta não abriu';
    const langs = await count(page, '#listen-langs button');
    await page.click('#listen-cancel'); await sleep(500);
    if (await vis(page, '#listen')) return 'Cancelar não fechou';
    return langs > 0 || { warn: 'sem botões de língua' };
  }), { sev: 'média' });
  if (full) {
    await t('FUN-28', 'Exportar PDF de uma folha (pdf-lib): abre no visor e «Descarregar» dá um PDF', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).filter({ hasNotText: /Coro/ }).first().click(); await sleep(500);
      // v204: «Gerar PDF» abre as opções (acordes / partituras)
      if (await page.evaluate(() => !!document.querySelector('#app-dlg[open] #pdf-o-chords'))) { await page.click('#app-dlg-ok'); await pdfPick(page); }
      await page.waitForSelector('#pdfpages canvas', { timeout: 20000 }).catch(() => {});
      if (!(await count(page, '#pdfpages canvas'))) return 'PDF não apareceu no visor: ' + (await txt(page, '#pdfpages')).slice(0, 100);
      if (!(await vis(page, '#pdf-download'))) return 'sem botão Descarregar';
      await page.evaluate(() => { navigator.share = d => { window.__pdf = d && d.files ? d.files.map(f => f.type + ':' + f.size).join(',') : 'share'; return Promise.resolve(); }; navigator.canShare = () => true; });
      const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
      await page.click('#pdf-download');
      const d = await dl;
      if (d) { const head = fs.readFileSync(await d.path()).subarray(0, 5).toString(); return head === '%PDF-' ? { pass: d.suggestedFilename() } : 'descarregado mas não é PDF'; }
      const sh = await page.evaluate(() => window.__pdf || '');
      return /pdf/.test(sh) ? { pass: 'partilhado ' + sh } : 'Descarregar não produziu ficheiro';
    }), { sev: 'média' });
    await t('FUN-29', 'Rotas: endereços desconhecidos e cânticos inexistentes não partem a app', () => withApp({ perfil: 'coro', hash: '#/lista/nao-existe' }, async ({ page }) => {
      await page.evaluate(() => { location.hash = '#/cantico/nao_existe_xyz'; }); await sleep(800);
      await page.evaluate(() => { location.hash = '#/qualquer/coisa'; }); await sleep(500);
      await page.evaluate(() => { location.hash = '#/cantico/%E0%A4%A'; }); await sleep(500);
      return true;
    }));
    await t('FUN-30', 'Ligação direta a um cântico sobrevive a recarregar a página', () => withApp({ perfil: 'coro', hash: '#/cantico/de_colores' }, async ({ page }) => {
      await page.reload(); await page.waitForSelector('#song h1', { timeout: 10000 });
      return /De Colores/i.test(await txt(page, '#song h1')) || 'cântico não reabriu';
    }));
    await t('FUN-31', 'Categorias e livros: lista latim, Songbook, Novos Cânticos', () => withApp({ perfil: 'coro', hash: '#/lista/la' }, async ({ page }) => {
      const a = await count(page, '#rows li a');
      await page.evaluate(() => { location.hash = '#/lista/livro-songbook'; }); await sleep(600);
      const b = await count(page, '#rows li a');
      return a > 0 && b > 0 || `latim ${a}, songbook ${b}`;
    }), { sev: 'média' });
    const novoDemo = (slug, approved) => ({ slug, number: approved ? 9100 : 9101, title: 'Cântico novo de teste (' + (approved ? 'aprovado' : 'pendente') + ')', author: null, language: 'pt', lyrics: [{ type: 'verse', lines: ['Linha de teste'] }], translation: null, cancioneiro: false, approved, added_by: 'demo@localhost', sources: [{ source: 'novos' }], tags: [], files: [] });
    await t('FUN-31b', 'Novos cânticos (v296, nome v300): no topo «Adicionar cânticos» só com os por aprovar (e «+ Novo cântico»); em Livros, logo a seguir ao Coro, «Novos Cânticos» só com os aprovados', () => withApp({ perfil: 'maestro', hash: '#/lista/livro-novos', storage: { 'cancioneiro.demo.novos': [novoDemo('novo_teste_aprovado', true), novoDemo('novo_teste_pendente', false)] } }, async ({ page }) => {
      await page.waitForSelector('#novo-cantico', { timeout: 8000 }).catch(() => {});
      const st = (await txt(page, '#rows')) || '';
      if (/Novo aprovado|novo_teste_aprovado/i.test(await page.evaluate(() => [...document.querySelectorAll('#rows a')].map(a => a.getAttribute('href')).join(' ')))) return '«Novos por aprovar» mostra um aprovado';
      if (!(await page.evaluate(() => [...document.querySelectorAll('#rows a')].some(a => /novo_teste_pendente/.test(a.getAttribute('href')))))) return '«Novos por aprovar» sem o pendente: ' + st.slice(0, 80);
      await page.evaluate(() => { location.hash = '#/lista/livro-novos-ap'; }); await sleep(600);
      const ap = await page.evaluate(() => [...document.querySelectorAll('#rows a')].map(a => a.getAttribute('href')).join(' '));
      if (!/novo_teste_aprovado/.test(ap) || /novo_teste_pendente/.test(ap)) return 'livro Novos Cânticos: ' + ap;
      await page.click('#btn-menu'); await sleep(400);
      const az = await page.evaluate(() => [...document.querySelectorAll('#az > li')].map(x => x.classList.contains('cat-head') ? '#' + x.textContent.trim() : (x.querySelector('.t')?.textContent || '').trim()));
      const lv = az.slice(az.indexOf('#Livros') + 1);
      if (lv[0] !== 'Canc. Azul' || lv[1] !== 'Canc. Verde' || lv[2] !== 'Coro' || lv[3] !== 'Novos Cânticos') return 'Livros: ' + lv.slice(0, 4).join(' | ');
      if (az[1] !== 'Adicionar cânticos') return 'topo: ' + az.slice(0, 3).join(' | ');
      return true;
    }), { sev: 'média' });
    await t('FUN-32', 'Aprovar cântico novo (Maestro, v295): confirmação sem escolha de destino, a dizer que fica nos Novos Cânticos; Cancelar não aprova; aprovar não põe no Cancioneiro nem no livro do Coro', () => withApp({ perfil: 'maestro', hash: '#/cantico/novo_teste_pendente', storage: { 'cancioneiro.demo.novos': [novoDemo('novo_teste_pendente', false)] } }, async ({ page }) => {
      const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.novos') || '[]').find(x => x.slug === 'novo_teste_pendente'));
      await page.waitForSelector('#song-approve');
      if (!(await page.evaluate(() => document.querySelector('#song-reject')?.matches('.edit-btn.danger-btn')))) return '#song-reject não tem .edit-btn.danger-btn';
      await page.click('#song-approve'); await sleep(400);
      const st = await page.evaluate(() => document.querySelector('#app-dlg').open ? { list: !document.querySelector('#app-dlg-list').hidden, msg: document.querySelector('#app-dlg-msg').textContent, ok: document.querySelector('#app-dlg-ok').textContent.trim() } : null);
      if (!st) return 'Aprovar não abriu a confirmação';
      if (st.list) return 'ainda pergunta o destino (lista)';
      if (!/livro Novos Cânticos/.test(st.msg) || !/^Aprovar/.test(st.ok)) return 'confirmação: «' + st.msg + '» / «' + st.ok + '»';
      await page.click('#app-dlg-cancel'); await sleep(500);
      if ((await stored()).approved !== false) return 'Cancelar aprovou';
      await page.click('#song-approve'); await sleep(400);
      await page.click('#app-dlg-ok'); await sleep(1200);
      const s = await stored();
      if (s.approved !== true) return 'não ficou aprovado';
      if (s.cancioneiro === true) return 'foi para o Cancioneiro';
      if ((s.sources || []).some(x => x.source === 'coro_clu')) return 'foi para o livro do Coro';
      if (!(s.sources || []).some(x => x.source === 'novos')) return 'saiu dos Novos Cânticos';
      return (await count(page, '#song-approve')) ? 'o botão Aprovar continua na página' : true;
    }), { sev: 'média' });
  }

  // ---- v151–v155: secções da página inicial, antetítulo das categorias, menu em secções ----
  await t('FUN-33', 'Página inicial: cada secção com cânticos tem título; perfil Cancioneiro sem título por cima de «Todos os cânticos»', async () => {
    const bad = [];
    for (const perfil of ['cancioneiro', 'coro']) await withApp({ perfil }, async ({ page }) => {
      const r = await page.evaluate(() => { const li = [...document.querySelectorAll('#rows > li')]; return li.map(x => ({ head: x.classList.contains('cat-head'), t: x.textContent.trim() })); });
      if (!r.length) { bad.push(perfil + ': índice vazio'); return; }
      if (perfil === 'cancioneiro' && r[0].head) bad.push('Cancioneiro: título «' + r[0].t + '» por cima de Todos');
      if (perfil === 'coro' && !r[0].head) bad.push('Coro: sem título de secção no início (esperado «Cancioneiro»)');
      r.forEach((x, i) => { if (x.head && (!x.t || !r[i + 1] || r[i + 1].head)) bad.push(`${perfil}: título «${x.t}» sem categorias a seguir`); });
      if (!r.some(x => /Todos os cânticos/.test(x.t))) bad.push(perfil + ': falta «Todos os cânticos» por extenso');
      if (perfil === 'coro' && !r.some(x => x.head && /^Momentos da Missa$/i.test(x.t))) bad.push('Coro: falta o título «Momentos da Missa»');
      const empty = r.filter(x => !x.head && !x.t.replace(/\d+/g, '').trim()); if (empty.length) bad.push(perfil + `: ${empty.length} categorias sem nome`);
    });
    return bad.length ? bad.join('; ') : true;
  });
  await t('FUN-45', 'Secção Cancioneiro (Coro+): «Todos os cânticos» e restantes categorias só com cânticos do Cancioneiro (v189)', () => withApp({ perfil: 'coro', hash: '#/lista/todos' }, async ({ page }) => {
    await page.waitForSelector('#rows li a', { timeout: 8000 });
    const s = await txt(page, '#rows');
    const out = ['Pange lingua', 'Cântico no livro'].filter(x => s.includes(x));
    return out.length ? 'a lista Cancioneiro mostra cânticos fora do Cancioneiro: ' + out.join(', ') : true;
  }));
  await t('FUN-46', '«Todos os cânticos» (Coro+): secção no fim da página inicial com categorias tema-* (8, com Gestos; v306 Louvor e oração); ausente no perfil Cancioneiro, no menu ☰ e no seletor de categoria (v190/v191)', async () => {
    const bad = [];
    await withApp({ perfil: 'coro' }, async ({ page }) => {
      const r = await page.evaluate(() => { const li = [...document.querySelectorAll('#rows > li')]; const heads = li.filter(x => x.classList.contains('cat-head')).map(x => x.textContent.trim()); const i = li.findIndex(x => x.classList.contains('cat-head') && /^Todos os cânticos$/.test(x.textContent.trim()));
        return { heads, after: i < 0 ? [] : li.slice(i + 1).map(x => x.querySelector('a')?.getAttribute('href') || '#head') }; });
      if (r.heads[r.heads.length - 1] !== 'Todos os cânticos') bad.push('Coro: a última secção não é «Todos os cânticos»: ' + r.heads.join(' | '));
      // v191: 7 categorias, incluindo tema-gestos (o fixture tem «Para Gestos»? se não, a categoria vazia não aparece)
      if (!r.after.length || r.after.some(h => !/^#\/lista\/tema-(liturgia|espirituais|louvor|movimento|infantis|gestos|populares|autor)$/.test(h))) bad.push('Coro: categorias depois de «Todos os cânticos»: ' + r.after.join(', '));
      await page.evaluate(() => { location.hash = '#/lista/tema-liturgia'; }); await sleep(600);
      if (!/Salve Regina/.test(await txt(page, '#rows'))) bad.push('tema-liturgia sem «Salve Regina» (latim)');
      await page.evaluate(() => { location.hash = '#/'; }); await sleep(300);
      await page.click('#btn-menu'); await sleep(400);
      if (await count(page, '#az a[href^="#/lista/tema-"]')) bad.push('menu ☰ mostra categorias tema-*');
    });
    await withApp({ perfil: 'cancioneiro' }, async ({ page }) => {
      if (await count(page, '#rows a[href^="#/lista/tema-"]')) bad.push('perfil Cancioneiro mostra «Todos os cânticos»');
    });
    await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      await page.waitForSelector('#btn-edit'); await page.click('#btn-edit'); await sleep(500);
      // «Gestos» também é o nome curto de «Coro — para Gestos» (tag:Coro CLU||Para Gestos), que é legítimo: compara-se pelo valor
      const opts = await page.evaluate(() => [...document.querySelectorAll('#sn-cat option, #sn-cat optgroup')].map(o => ({ v: o.value || '', l: (o.label || o.textContent || '').trim() })));
      const temas = opts.filter(o => /^tag:Tema\|\|/.test(o.v) || o.l === 'Todos os cânticos' || (/^(Liturgia e Missa|Espirituais e gospel|Louvor e oração|Cânticos do Movimento|Infantis|Gestos|Populares e tradicionais|Pop, rock.*)$/.test(o.l) && !/^tag:(Coro CLU|CANTI 2024|Songbook)\|\|/.test(o.v)));
      if (temas.length) bad.push('seletor de categoria de «Editar cântico» tem temas: ' + temas.map(o => o.l + ' (' + o.v + ')').join(', '));
    });
    return bad.length ? bad.join('; ') : true;
  });
  await t('FUN-34', 'Páginas de categoria: antetítulo (.list-kicker) com a secção para Coro+; nenhum no perfil Cancioneiro', async () => {
    const bad = [], seen = [];
    await withApp({ perfil: 'coro' }, async ({ page }) => {
      const hrefs = await page.evaluate(() => [...document.querySelectorAll('#rows a[href^="#/lista/"]')].map(a => a.getAttribute('href')));
      for (const h of hrefs) {
        await page.evaluate(x => { location.hash = x; }, h); await sleep(200);
        const k = await page.evaluate(() => ({ k: document.querySelector('#list-title .list-kicker')?.textContent.trim() || '', n: [...document.querySelector('#list-title').childNodes].filter(n => !(n.classList && n.classList.contains('list-kicker'))).map(n => n.textContent).join('').trim() }));
        if (!k.k) bad.push(`${h}: sem antetítulo`); if (!k.n) bad.push(`${h}: nome vazio`);
        if (/^(Coro|Songbook|CANTI) — /.test(k.n)) bad.push(`${h}: nome ainda com o prefixo antigo «${k.n}»`);
        seen.push(`${k.k}/${k.n}`);
      }
    });
    await withApp({ perfil: 'cancioneiro', hash: '#/lista/la' }, async ({ page }) => {
      if (await count(page, '#list-title .list-kicker')) bad.push('Cancioneiro: tem antetítulo');
    });
    return bad.length ? bad.slice(0, 10).join('; ') : { pass: seen.length + ' categorias: ' + [...new Set(seen.map(x => x.split('/')[0]))].join(', ') };
  });
  await t('FUN-35', 'Menu ☰: Preferidos e Adicionar cânticos no topo (v300); «Livros» e «Folhas» (perfil Cancioneiro sem título «Livros»: Preferidos, Canc. Azul, Canc. Verde — v313); secção vazia escondida (v165/v184)', async () => {
    const get = o => withApp(o, async ({ page }) => { await page.click('#btn-menu'); await sleep(400); return { pass: await page.evaluate(() => JSON.stringify({ h: [...document.querySelectorAll('#az li.cat-head')].map(x => x.textContent.trim()), first: [...document.querySelectorAll('#az > li')].slice(0, 3).map(x => (x.classList.contains('cat-head') ? '#' : '') + x.textContent.trim().replace(/\d+$/, '').trim()), all: document.querySelector('#az').textContent })) }; }).then(r => JSON.parse(r.pass || '{"h":[],"first":[],"all":""}'));
    const bad = [];
    const can = await get({ perfil: 'cancioneiro', cols: [] }), coro = await get({ perfil: 'coro', cols: [] }), mae = await get({ perfil: 'maestro', cols: [] }), coroCols = await get({ perfil: 'coro' });
    if ([can, coro, mae].some(x => x.h.includes('Os meus cânticos'))) bad.push('ainda há «Os meus cânticos»');
    if (!/^Preferidos/.test(can.first[0] || '')) bad.push('Cancioneiro: o topo não começa por Preferidos: ' + can.first.join(' | '));
    if (!/^Preferidos/.test(coro.first[0] || '') || !/^Adicionar cânticos/.test(coro.first[1] || '')) bad.push('Coro: topo ' + coro.first.join(' | '));
    if (can.h.includes('Livros')) bad.push('Cancioneiro: tem o título «Livros» (v184: sem título)');
    if (!/^Canc\. Azul/.test(can.first[1] || '') || !/^Canc\. Verde/.test(can.first[2] || '')) bad.push('Cancioneiro: a 2.ª e 3.ª linhas não são «Canc. Azul» e «Canc. Verde»: ' + can.first.join(' | '));
    if (!coro.h.includes('Livros')) bad.push('Coro: sem «Livros»');
    if (/Songbook|CANTI|Coro CLU|Novos Cânticos|Adicionar cânticos/.test(can.all)) bad.push('Cancioneiro: mostra livros do Coro');
    if (can.h.includes('Folhas') || coro.h.includes('Folhas')) bad.push('«Folhas» aparece sem folhas para perfil < Maestro');
    if (!mae.h.includes('Folhas')) bad.push('Maestro sem folhas: falta «Folhas» (com + Nova folha)');
    if (!coroCols.h.includes('Folhas')) bad.push('Coro com folhas: falta «Folhas»');
    return bad.length ? bad.join('; ') : { pass: `Coro: ${coro.first.slice(0, 2).join(', ')} · ${coro.h.join('/')}` };
  });
  await t('FUN-36', 'Tutorial (Maestro): o passo que aponta para «+ Nova folha» encontra o elemento', () => withApp({ perfil: 'maestro', tour: true, settle: 1500 }, async ({ page }) => {
    for (let i = 0; i < 25; i++) {
      const m = await page.evaluate(() => document.querySelector('.tour-msg')?.textContent || '');
      if (/Nova folha/.test(m)) { await sleep(500); return (await page.evaluate(() => { const e = document.querySelector('.col-new'); return !!e && e.getBoundingClientRect().width > 0; })) || 'passo «Nova folha» sem o botão visível'; }
      const next = page.locator('.tour-nav button').last(); if (!(await next.count())) break;
      await next.click().catch(() => {}); await sleep(700);
    }
    return 'não chegou ao passo «Nova folha»';
  }), { sev: 'média' });
  // ---- v228: tutorial completo em cada perfil; ordem dos templates ----
  await t('FUN-71', 'Tutorial completo em cada perfil (v228; v230 a 390×844, 375×667 e 360×640, caixa sempre no ecrã; v272: o do Gestor é sobre a gestão — Pendentes, Gerir, Ver cânticos — e tem de abrir sozinho na 1.ª vez como os outros): com a lista de cânticos lenta (2,5 s) e grupos, percorre todos os passos até «Terminar»; cada passo com elemento fica destacado (.tour-hole visível, sem .center); passos do cântico presentes; Coro+ com temas e gravações; Maestro+ com «Editar cântico» e «Nova folha»', async () => {
    const bad = [], info = [];
    const L = { cancioneiro: 1, coro: 2, maestro: 3, gestor: 4 };
    // v230: também ecrãs mais baixos (na v229 a 375×667 a caixa saía pelo topo no passo 15/20)
    for (const vp of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 360, height: 640 }]) for (const perfil of Object.keys(L)) {
      const r = await withApp({ perfil, viewport: vp, tour: true, songsDelay: 2500, settle: 1500, storage: { 'cancioneiro.demo.mygroups': ['g1'], 'cancioneiro.demo.groupsAsked': true } }, async ({ page }) => {
        const st = () => page.evaluate(() => { const ov = document.querySelector('dialog.tour'); if (!ov || !ov.open) return null;
          const h = ov.querySelector('.tour-hole'), cs = getComputedStyle(h);
          const b = ov.querySelector('.tour-box').getBoundingClientRect();
          return { out: b.top < 0 || b.bottom > innerHeight, n: ov.querySelector('.tour-n')?.textContent || '', msg: ov.querySelector('.tour-msg')?.textContent || '', lit: cs.display !== 'none' && h.getBoundingClientRect().width > 0 && !ov.classList.contains('center') }; });
        const waitStep = async want => { for (let t = 0; t < 12000; t += 150) { const s = await st(); if (s && (!want || s.n.startsWith(want + ' /'))) return s; await sleep(150); } return null; };
        // a 1.ª abertura espera pela lista (até 8 s): o tutorial aparece depois de chegar
        let s = await waitStep(1); if (!s) return 'tutorial não apareceu';
        const N = +s.n.split('/')[1], msgs = [], dark = [];
        for (let i = 1; i <= N; i++) {
          if (i > 1) { const ce = await page.locator('.tour-next').click({ timeout: 5000 }).then(() => '', e => ' clique: ' + e.message.split('\n')[0].slice(0, 120)); s = await waitStep(i);
            if (!s) { const now = await page.evaluate(() => { const ov = document.querySelector('dialog.tour'); return ov ? `tour ${ov.open ? 'aberto' : 'fechado'} ${ov.querySelector('.tour-n')?.textContent}; janelas: ${[...document.querySelectorAll('dialog[open]')].map(d => d.id || d.className).join(',')}; caixa ${(r => `${Math.round(r.top)}–${Math.round(r.bottom)}`)(ov.querySelector('.tour-box').getBoundingClientRect())}, «Seguinte» ${(r => `${Math.round(r.top)}–${Math.round(r.bottom)}`)(ov.querySelector('.tour-next').getBoundingClientRect())}, ecrã ${innerHeight}; no ponto: ${(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e ? (e.id || e.className || e.tagName) : 'nada'; })(ov.querySelector('.tour-next'))}` : 'sem tour'; });
              return `parou no passo ${i - 1} / ${N} («${msgs.at(-1).slice(0, 40)}»): ${now}${ce}`; } }
          await sleep(250); s = await st() || s; // place() corre depois de showModal
          msgs.push(s.msg);
          if (s.out) dark.push(`${i}/${N} caixa fora do ecrã`);
          if (i > 1 && i < N && !s.lit) dark.push(`${i}/${N} «${s.msg.slice(0, 45)}»`); // só o 1.º e o último não apontam para nada
        }
        if (!/Terminar/.test(await txt(page, '.tour-next'))) return 'último passo sem «Terminar»';
        await page.locator('.tour-next').click(); await sleep(900);
        if (await vis(page, '.tour-box')) return '«Terminar» não fechou o tutorial';
        const has = re => msgs.some(m => re.test(m)), miss = [];
        if (perfil === 'gestor') { // v272: tutorial do Gestor sobre a gestão (5 passos)
          if (!has(/Pendentes/)) miss.push('Pendentes'); if (!has(/Gerir/)) miss.push('Gerir'); if (!has(/perfil Maestro/)) miss.push('Ver cânticos (perfil Maestro)');
          return miss.length ? 'faltam passos: ' + miss.join(', ') + (dark.length ? '; sem destaque: ' + dark.join(', ') : '') : dark.length ? 'sem destaque: ' + dark.join(', ') : { pass: `${N} passos (gestão)` };
        }
        if (!has(/Toque num cântico/)) miss.push('cântico');
        if (!has(/Os seus grupos/)) miss.push('grupos');
        if (L[perfil] >= 2 && !has(/categorias/)) miss.push('temas');
        if (L[perfil] >= 2 && !has(/gravações de cada voz/)) miss.push('gravações');
        if (L[perfil] >= 3 && !has(/Editar cântico/)) miss.push('Editar cântico');
        if (L[perfil] >= 3 && !has(/Nova folha/)) miss.push('Nova folha');
        const out = [];
        if (dark.length) out.push('sem destaque: ' + dark.join(', '));
        if (miss.length) out.push('faltam passos: ' + miss.join(', '));
        return out.length ? out.join('; ') : { pass: `${N} passos` + (has(/escolha aqui a língua/) ? ' (+língua)' : '') + (has(/acordes/) ? ' (+acordes)' : '') + (has(/partituras/) ? ' (+partituras)' : '') };
      });
      const k = `${perfil} ${vp.width}×${vp.height}`; if (r && r.pass) info.push(`${k} ${r.pass}`); else bad.push(`${k}: ${r && r.fail || r}`);
    }
    return bad.length ? bad.join(' | ') : { pass: info.join(' · ') };
  }, { sev: 'média' });
  await t('FUN-72', 'Ordem dos templates (v228): Missa, Missa completa, depois os outros por ordem alfabética (pt), em #col-tpl-sel e na lista «Criar ou mudar templates…»', () => {
    const mk = (id, title) => ({ id, title, sections: ['Entrada', 'Saída'] });
    const tpls = [mk('t1', 'Matrimónio'), mk('t2', 'Missa completa'), mk('t3', 'Funeral'), mk('t4', 'Baptismo'), mk('t5', 'Missa'), mk('t6', 'Adoração')];
    const want = ['Missa', 'Missa completa', 'Adoração', 'Baptismo', 'Funeral', 'Matrimónio'].join(' | ');
    return withApp({ perfil: 'maestro', storage: { 'cancioneiro.demo.tpls': tpls } }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(400); await page.click('.col-new'); await sleep(700);
      const sel = (await page.evaluate(() => [...document.querySelectorAll('#col-tpl-sel option')].filter(o => o.value && o.value !== 'gerir').map(o => o.textContent.split(' — ')[0]))).join(' | ');
      if (sel !== want) return `#col-tpl-sel: ${sel} (esperado ${want})`;
      await page.selectOption('#col-tpl-sel', 'gerir'); await sleep(700);
      const lst = (await page.evaluate(() => [...document.querySelectorAll('#tpl-list .tpl-row b')].map(b => b.textContent))).join(' | ');
      return lst === want || `lista de templates: ${lst} (esperado ${want})`;
    });
  }, { sev: 'baixa' });
  // ---- v159/v160: folhas em edição / publicadas ----
  await t('FUN-37', 'Folha por publicar: Coro e Cancioneiro não a veem; Maestro vê-a na gaveta com «não publicada»', async () => {
    const menu = perfil => withApp({ perfil }, async ({ page }) => { await page.click('#btn-menu'); await sleep(400); return { pass: await txt(page, '#az') }; }).then(r => r.pass || '');
    const bad = [];
    for (const p of ['coro', 'cancioneiro']) if (/Folha em edição/.test(await menu(p))) bad.push(p + ' vê a folha por publicar');
    const m = await menu('maestro');
    if (!/Folha em edição/.test(m)) bad.push('Maestro não vê a folha por publicar');
    // v162: a marca é um ícone de rascunho (svg.book-ic role=img aria-label «Não publicada»), sem texto
    const icon = await withApp({ perfil: 'maestro' }, async ({ page }) => { await page.click('#btn-menu'); await sleep(400);
      return { pass: JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#az a[href^="#/lista/colecao-"]')].map(a => ({ t: a.textContent.trim(), text: [...a.childNodes].filter(n => n.nodeName.toLowerCase() !== 'svg').map(n => n.textContent).join(''), draft: !!a.querySelector('svg.book-ic[role="img"][aria-label="Não publicada"]') })))) }; }).then(r => JSON.parse(r.pass || '[]'));
    const ed = icon.find(x => /Folha em edição/.test(x.t)), pub = icon.find(x => /Missa de domingo/.test(x.t));
    if (!ed || !ed.draft) bad.push('folha por publicar sem o ícone «Não publicada» (svg.book-ic role=img)');
    if (pub && pub.draft) bad.push('folha publicada com o ícone de rascunho');
    // o <title> do ícone também diz «Não publicada»: conta só o texto fora dos svg
    if (icon.some(x => /não publicada/i.test(x.text))) bad.push('ainda há texto «não publicada» no menu');
    const direct = await withApp({ perfil: 'coro', hash: '#/lista/colecao-demoE' }, async ({ page }) => ({ pass: await txt(page, '#rows') + '|' + await txt(page, '#status') }));
    if (/Veni Creator/i.test(direct.pass)) bad.push('Coro abre a folha por publicar pelo endereço');
    return bad.length ? bad.join('; ') : true;
  });
  await t('FUN-38', 'Editar folha trabalha numa cópia: nada grava até «Guardar» (#ce-save; desde v217 não muda published: só #ce-unpub despublica); «Cancelar» com alterações pede confirmação e deita fora; «Publicar» (#col-pub) só em folhas por publicar; folha vazia não se publica (v165)', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
    const col = id => page.evaluate(i => JSON.parse(localStorage.getItem('cancioneiro.demo.cols')).find(c => c.id === i), id);
    await page.waitForSelector('#col-mode');
    if (await count(page, '#col-pub')) return 'folha publicada mostra «Publicar»';
    await page.click('#col-mode'); await sleep(500);
    for (const id of ['#ce-aud', '#ce-name', '#ce-dur', '#ce-rows', '#ce-save', '#ce-cancel', '#ce-del']) if (!(await count(page, id))) return 'falta ' + id;
    for (const id of ['#ce-close', '#ce-pub']) if (await count(page, id)) return 'ainda existe ' + id;
    if ((await col('demo1')).published === false) return 'abrir a edição já mudou a folha (published=false)';
    await page.fill('#ce-name', 'Título mudado e cancelado'); await sleep(200);
    await page.click('#ce-cancel'); await sleep(400);
    if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) return '«Cancelar» com alterações não pediu confirmação';
    await page.click('#app-dlg-ok'); await sleep(500);
    let c = await col('demo1'); if (c.title !== 'Missa de domingo' || c.published === false) return 'cancelar gravou alterações: ' + JSON.stringify({ t: c.title, p: c.published });
    await page.click('#col-mode'); await sleep(500);
    await page.fill('#ce-name', 'Missa de domingo (guardada)'); await page.click('#ce-save'); await sleep(700);
    // v217: Guardar nunca muda published (só «Despublicar» despublica)
    c = await col('demo1'); if (c.title !== 'Missa de domingo (guardada)' || c.published === false) return 'Guardar (v217: continua publicada): ' + JSON.stringify({ t: c.title, p: c.published });
    await page.click('#col-mode'); await sleep(500); await page.click('#ce-unpub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok'); await sleep(600);
    if ((await col('demo1')).published !== false) return '«Despublicar» não despublicou';
    // v218: Despublicar fecha a edição
    if (await page.evaluate(() => document.querySelector('#col-ed').open)) return '«Despublicar» sem alterações não fechou a edição (v218)';
    await page.reload(); await page.waitForSelector('#col-pub', { timeout: 10000 }).catch(() => {});
    if (!(await vis(page, '#col-pub'))) return 'folha por publicar sem «Publicar» na página';
    await page.click('#col-pub'); await sleep(400);
    if (!(await page.evaluate(() => document.querySelector('#app-dlg').open && /^Publicar/.test(document.querySelector('#app-dlg-ok').textContent.trim())))) return '«Publicar» não pediu confirmação (v181)';
    await page.click('#app-dlg-cancel'); await sleep(400);
    if ((await col('demo1')).published !== false) return 'Cancelar a confirmação publicou';
    await page.click('#col-pub'); await sleep(400); await page.click('#app-dlg-ok'); await sleep(600);
    if ((await col('demo1')).published !== true) return '«Publicar» não publicou';
    // folha por publicar e sem cânticos: alerta, não publica
    await page.evaluate(() => { const cs = JSON.parse(localStorage.getItem('cancioneiro.demo.cols')); cs.push({ id: 'vazia', title: 'Folha vazia', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 864e5).toISOString(), published: false, sections: [], songs: [] }); localStorage.setItem('cancioneiro.demo.cols', JSON.stringify(cs)); location.hash = '#/lista/colecao-vazia'; });
    await page.reload(); await page.waitForSelector('#col-pub', { timeout: 10000 }).catch(() => {});
    await page.click('#col-pub'); await sleep(500);
    const alert = await page.evaluate(() => document.querySelector('#app-dlg').open && document.querySelector('#app-dlg-msg').textContent);
    if (!alert) return 'folha vazia: sem alerta';
    await page.click('#app-dlg-ok'); await sleep(300);
    return (await col('vazia')).published === false || 'folha vazia foi publicada';
  }));
  await t('FUN-39', 'Edição: tocar num item mostra .ce-acts (up/down/del/ok); Descer muda a ordem; Apagar pede confirmação; secção escolhida tem .ce-name (v165)', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(600);
    const order = () => page.evaluate(() => [...document.querySelectorAll('#ce-rows li[data-key]')].map(l => l.dataset.key));
    const o0 = await order();
    await page.click('#ce-rows li[data-key="veni_creator_spiritus"] a'); await sleep(300);
    const acts = await page.evaluate(() => [...document.querySelectorAll('#ce-rows li[data-key="veni_creator_spiritus"] .ce-acts button[data-act]')].map(b => b.dataset.act));
    if (acts.join() !== 'lyr,up,down,del,ok') return 'ações: ' + acts.join() + ' (esperado lyr,up,down,del,ok; lyr = Editar nesta folha desde v204)';
    await page.click('#ce-rows li[data-key="veni_creator_spiritus"] .ce-acts button[data-act="down"]'); await sleep(600);
    const o1 = await order();
    if (o1.indexOf('veni_creator_spiritus') <= o0.indexOf('veni_creator_spiritus')) return `Descer não mudou a ordem: ${o0} → ${o1}`;
    await page.click('#ce-rows li[data-key="adoro_te_devote"] a'); await sleep(300);
    await page.click('#ce-rows li[data-key="adoro_te_devote"] .ce-acts button[data-act="del"]'); await sleep(400);
    if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) return 'Apagar não pediu confirmação';
    await page.click('#app-dlg-ok'); await sleep(600);
    if ((await order()).includes('adoro_te_devote')) return 'não removeu';
    const sec = await page.evaluate(() => [...document.querySelectorAll('#ce-rows li.col-sec')].find(l => /Saída/.test(l.textContent))?.dataset.key);
    await page.click(`#ce-rows li[data-key="${sec}"] .sec-line`); await sleep(300);
    return (await count(page, `#ce-rows li[data-key="${sec}"] .ce-name`)) ? true : 'secção escolhida sem .ce-name';
  }));
  await t('FUN-40', 'Edição: «+ Adicionar cântico» por secção — Comunhão traz as sugestões do momento (v227: Coro + Coros & Companhia, sem duplicados, «Sugestões para «Comunhão» (…)»), Saída vem vazia; «+ Adicionar secção» no fim', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(600);
    const secs = await page.evaluate(() => [...document.querySelectorAll('#ce-rows li.col-add button[data-sec]')].map(b => b.dataset.sec));
    if (!secs.includes('e2') || !secs.includes('e3')) return 'linhas «+ Adicionar cântico»: ' + secs.join(',');
    if (!(await page.evaluate(() => document.querySelector('#ce-rows li:last-child')?.matches('li.col-add.col-add-end')))) return '«+ Adicionar secção» não está no fim';
    await page.click('#ce-rows li.col-add button[data-sec="e2"]'); await sleep(500);
    const com = await page.evaluate(() => ({ n: document.querySelectorAll('#sa-list li').length, msg: document.querySelector('#sa-msg').textContent }));
    if (!com.n || !/Comunhão/.test(com.msg)) return 'Comunhão sem pré-preenchimento: ' + JSON.stringify(com);
    // v227: sugestões do Coro e de Coros & Companhia, sem duplicados, Coro primeiro
    const sug = await page.evaluate(() => [...document.querySelectorAll('#sa-list li b')].map(b => b.textContent.trim()));
    if (!/^Sugestões para «Comunhão» \(.+\)\. Escreva para procurar outros\.$/.test(com.msg.trim())) return '#sa-msg (v227): «' + com.msg.trim() + '»';
    if (new Set(sug).size !== sug.length) return 'sugestões repetidas: ' + sug.join(' | ');
    if (!sug.includes('Adoro te devote') || !sug.includes('Ave verum corpus')) return 'sugestões de Comunhão: ' + sug.join(' | ');
    await page.click('#sa-close'); await sleep(300);
    await page.click('#ce-rows li.col-add button[data-sec="e3"]'); await sleep(500);
    const sai = await page.evaluate(() => document.querySelectorAll('#sa-list li').length);
    await page.click('#sa-close');
    return sai === 0 ? { pass: `Comunhão: ${com.n} cânticos` } : `Saída mostra ${sai} cânticos`;
  }));
  await t('FUN-42', 'Edição: várias mudanças (acrescentar, mover, mudar o nome, nova/apagar secção, remover, público, título, duração) só ficam gravadas com «Guardar» — recarregar mostra todas (v165)', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    const col = () => page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.cols')).find(c => c.id === 'demoE'));
    const keys = () => page.evaluate(() => [...document.querySelectorAll('#ce-rows li[data-key]')].map(l => l.dataset.key + '=' + l.textContent.trim().slice(0, 30)));
    const sel = async (key, act) => { await page.click(`#ce-rows li[data-key="${key}"] ${key.startsWith('sec:') ? '.sec-line' : 'a'}`); await sleep(300); if (act) { await page.click(`#ce-rows li[data-key="${key}"] .ce-acts button[data-act="${act}"]`); await sleep(400); } };
    const before = JSON.stringify(await col());
    let step = 'abrir edição'; const at = n => { step = n; };
    try {
    await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
    at('acrescentar'); await page.click('#ce-rows li.col-add button[data-sec="e3"]'); await sleep(400);
    await page.fill('#sa-q', 'salve'); await sleep(500);
    await page.locator('#sa-list button:not([disabled])').first().click(); await sleep(500);
    if (await page.evaluate(() => document.querySelector('#sec-add')?.open)) { await page.click('#sa-close'); await sleep(300); } // escolher um cântico já fecha a janela
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.locator('#app-dlg-list button').filter({ hasText: /^Cântico completo/ }).first().click(); await sleep(400); } // v208: «Acrescentar «X»»
    at('mover'); await sel('salve_regina', 'up');
    at('nome da secção'); await sel('sec:e3'); await page.click('#ce-rows li[data-key="sec:e3"] .ce-name'); await sleep(300); await page.fill('#app-dlg-input', 'Final'); await page.click('#app-dlg-ok'); await sleep(400);
    at('nova secção'); await page.click('#col-add-sec'); await sleep(300); await page.fill('#app-dlg-input', 'Ofertório'); await page.click('#app-dlg-ok'); await sleep(400);
    at('remover'); await sel('adoro_te_devote', 'del'); await page.click('#app-dlg-ok'); await sleep(400);
    at('público'); await page.click('#ce-aud button[data-v="cancioneiro"]'); await sleep(200);
    at('título'); await page.fill('#ce-name', 'Folha renomeada pelo teste'); await sleep(200);
    at('duração'); await page.selectOption('#ce-dur', '1m'); await sleep(300);
    } catch (e) { throw new Error(`passo «${step}»: ${e.message.split('\n')[0]}`); }
    if (JSON.stringify(await col()) !== before) return 'mudanças gravadas antes de «Guardar»';
    const k = await keys();
    await page.click('#ce-save'); await sleep(800);
    await page.reload(); await page.waitForSelector('#col-mode', { timeout: 10000 }); await sleep(300);
    const c = await col(), bad = [];
    const slugs = c.songs.map(x => x.song_slug), titles = c.sections.map(x => x.title);
    if (!slugs.includes('salve_regina')) bad.push('acrescentar'); if (slugs.includes('adoro_te_devote')) bad.push('remover');
    if (!titles.includes('Final')) bad.push('mudar o nome da secção'); if (!titles.includes('Ofertório')) bad.push('nova secção');
    if (c.audience !== 'cancioneiro') bad.push('público'); if (c.title !== 'Folha renomeada pelo teste') bad.push('título'); if (c.duration !== '1m') bad.push('duração');
    if (c.published !== false) bad.push('não ficou por publicar');
    await page.click('#col-mode'); await sleep(500);
    if (JSON.stringify((await keys()).map(x => x.split('=')[0])) !== JSON.stringify(k.map(x => x.split('=')[0]))) bad.push('ordem (mover)');
    return bad.length ? 'não ficou gravado: ' + bad.join(', ') : true;
  }));

  // ---- v204: Editar nesta folha (letra só numa folha), indicadores e opções do PDF ----
  await t('FUN-52', 'Editar nesta folha (v204): ✎ (data-act="lyr") abre #cl-ed com uma caixa por estrofe; Guardar desativado sem estrofes; Cancelar com alterações pede confirmação; Guardar fica na cópia (nada gravado) e marca .col-edited; «Guardar» da folha grava (collyrics); «Editar texto» → #cl-text; Repor pede confirmação e apaga a versão; igual ao original = sem versão', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    let step = 'início'; const late = []; const at = n => { step = n; };
    try {
    const SLUG = 'veni_creator_spiritus', K = 'demoE/' + SLUG;
    const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem('cancioneiro.demo.collyr') || '{}')[k] || null, K);
    const marked = () => page.evaluate(sl => !!document.querySelector(`#ce-rows li[data-key="${sl}"] small.col-edited`), SLUG);
    const openLyr = async () => {
      at('abrir ✎');
      // o item já escolhido mostra .ce-acts (na v204 por cima da ligação): só se toca no item se ainda não estiver escolhido
      if (!(await vis(page, `#ce-rows li[data-key="${SLUG}"] .ce-acts button[data-act="lyr"]`))) { await page.click(`#ce-rows li[data-key="${SLUG}"] a`); await sleep(300); }
      await page.click(`#ce-rows li[data-key="${SLUG}"] .ce-acts button[data-act="lyr"]`);
      await page.waitForSelector('#cl-ed[open] #cl-sts input', { timeout: 8000 }).catch(() => {});
      return page.locator('#cl-sts input').count();
    };
    const dlgOk = async () => { await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); const t = await page.evaluate(() => document.querySelector('#app-dlg[open] #app-dlg-ok')?.textContent.trim() || ''); return t; };
    const editor = async () => { at('Editar folha'); await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500); };
    await editor();
    const n = await openLyr();
    if (n !== 2) return `#cl-sts com ${n} caixas (esperadas 2, uma por estrofe)`;
    for (const i of [0, 1]) await page.locator('#cl-sts input').nth(i).uncheck();
    if (!(await page.evaluate(() => document.querySelector('#cl-save').disabled))) return 'Guardar ativo sem estrofes';
    await page.locator('#cl-sts input').nth(0).check();
    if (await page.evaluate(() => document.querySelector('#cl-save').disabled)) return 'Guardar desativado com 1 estrofe';
    at('Cancelar 1');
    await page.click('#cl-cancel');
    if (!/Sair sem guardar/.test(await dlgOk())) return 'Cancelar com alterações sem confirmação «Sair sem guardar»';
    await page.click('#app-dlg-cancel'); await sleep(300);
    if (!(await page.evaluate(() => document.querySelector('#cl-ed').open))) return 'cancelar a confirmação fechou #cl-ed';
    await page.click('#cl-cancel'); await dlgOk(); await page.click('#app-dlg-ok'); await sleep(400);
    if (await page.evaluate(() => document.querySelector('#cl-ed').open)) return 'Sair sem guardar não fechou #cl-ed';
    if (await marked()) return 'Cancelar deixou a marca .col-edited';
    at('guardar na cópia');
    // só a 1.ª estrofe → Guardar (na cópia)
    await openLyr(); await page.locator('#cl-sts input').nth(1).uncheck(); await page.click('#cl-save'); await sleep(400);
    if (await page.evaluate(() => document.querySelector('#cl-ed').open)) return 'Guardar não fechou #cl-ed';
    if (!(await marked())) return 'depois de Guardar a linha não tem small.col-edited «editado nesta folha»';
    if (await stored()) return 'a versão da folha foi gravada antes do «Guardar» da folha';
    at('Guardar da folha');
    await page.click('#ce-save'); await sleep(900);
    const v = await stored();
    if (!v || v.length !== 1) return '«Guardar» da folha não gravou a versão (1 estrofe): ' + JSON.stringify(v)?.slice(0, 80);
    // Editar texto
    await editor(); await openLyr();
    if (!(await vis(page, '#cl-reset'))) return 'com versão da folha, sem «Repor original» (#cl-reset)';
    at('Editar texto');
    await page.click('#cl-text-btn'); await sleep(200);
    if (!(await vis(page, '#cl-text')) || !(await page.inputValue('#cl-text')).trim()) return '«Editar texto» não mostrou #cl-text com a letra';
    if (await vis(page, '#cl-sts')) return '«Editar texto» deixou as caixas visíveis';
    await page.fill('#cl-text', ''); await sleep(200);
    if (!(await page.evaluate(() => document.querySelector('#cl-save').disabled))) return 'Guardar ativo com o texto vazio';
    await page.click('#cl-cancel'); await dlgOk(); await page.click('#app-dlg-ok'); await sleep(400);
    // Repor original: confirmação, tira a marca e apaga ao guardar a folha
    at('Repor');
    await openLyr(); await page.click('#cl-reset');
    if (!/Repor original/.test(await dlgOk())) return 'Repor sem confirmação «Repor original»';
    // v207: «Repor» entrou na regra das confirmações vermelhas (app.js appConfirm)
    if (!(await page.evaluate(() => document.querySelector('#app-dlg-ok').matches('.danger-fill')))) late.push('confirmação «Repor original» sem .danger-fill (v207)');
    await page.click('#app-dlg-ok'); await sleep(400);
    if (await marked()) return 'depois de Repor a linha continua marcada';
    await page.click('#ce-save'); await sleep(900);
    if (await stored()) return 'Repor + Guardar da folha não apagou a versão';
    at('igual ao original');
    // igual ao original: todas as estrofes → sem versão
    await editor(); await openLyr(); await page.click('#cl-save'); await sleep(400);
    if (await marked()) return 'guardar igual ao original marcou a linha';
    return late.length ? late.join('; ') : true;
    } catch (e) { throw new Error(`passo «${step}»: ${e.message.split('\n')[0]}`); }
  }), { sev: 'alta' });
  const FOLHA_LYR = [{ type: 'verse', lines: ['[G]Linha de teste desta [D]folha'] }];
  const colsWithEdit = (id, slug) => demoCols().map(c => c.id === id ? { ...c, edits: [{ song_slug: slug, edited_at: new Date().toISOString() }] } : c);
  await t('FUN-53', 'Cântico aberto da folha (v204–v206): todas as ligações da folha são #/cantico/<slug>/folha/<id>; o editado tem small.col-edited «editado nesta folha»; aberto da folha: .note.col-ver «Na folha «título»» (+ « · letra desta folha» com versão), sem ligações, sem #btn-edit/#btn-add-rec/#btn-add-score/#song-approve/#song-reject/#ver-promo; #/cantico/<slug> volta ao original com #btn-edit (Maestro); perfil Cancioneiro sem acordes', async () => {
    const bad = [];
    const HIDE = ['#btn-edit', '#btn-add-rec', '#btn-add-score', '#song-approve', '#song-reject', '#ver-promo'];
    for (const [perfil, id, slug, title] of [['maestro', 'demo1', 'salve_regina', 'Missa de domingo'], ['coro', 'demo1', 'salve_regina', 'Missa de domingo'], ['cancioneiro', 'demo2', 'amazing_grace', 'Encontro de jovens']]) await withApp({ perfil, hash: '#/lista/colecao-' + id, cols: colsWithEdit(id, slug), storage: { 'cancioneiro.demo.collyr': { [id + '/' + slug]: FOLHA_LYR } } }, async ({ page }) => {
      await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {});
      const rows = await page.evaluate(() => [...document.querySelectorAll('#rows li a[href^="#/cantico/"]')].map(a => ({ href: a.getAttribute('href'), mark: a.querySelector('small.col-edited')?.textContent.trim() || '' })));
      const k = perfil;
      const notFolha = rows.filter(r => !/\/folha\//.test(r.href)); if (notFolha.length) bad.push(`${k}: ligações sem /folha/: ${notFolha.map(r => r.href).join(', ')}`);
      const row = rows.find(r => r.href === `#/cantico/${slug}/folha/${id}`);
      if (!row) { bad.push(`${k}: linha de ${slug} sem #/cantico/${slug}/folha/${id}`); return; }
      if (!/^editado nesta folha/.test(row.mark)) bad.push(`${k}: sem «editado nesta folha»`);
      const others = rows.filter(r => r !== row && r.mark); if (others.length) bad.push(`${k}: marca em cânticos não editados`);
      await page.click(`#rows li a[href="${row.href}"]`); await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {}); await sleep(800);
      const r = await page.evaluate(() => { const n = document.querySelector('#song .note.col-ver'); return { note: n ? n.textContent.replace(/\s+/g, ' ').trim() : '', links: n ? n.querySelectorAll('a').length : -1, text: document.querySelector('#song').textContent, chords: document.querySelectorAll('#song .ch').length }; });
      if (r.note !== `Na folha «${title}» · letra desta folha`) bad.push(`${k}: nota «${r.note}»`);
      if (r.links > 0) bad.push(`${k}: nota com ligações`);
      if (!/Linha de teste desta/.test(r.text)) bad.push(`${k}: não mostra a letra desta folha`);
      for (const h of HIDE) if (await vis(page, h)) bad.push(`${k}: ${h} visível no cântico aberto da folha`);
      if (perfil === 'cancioneiro' && r.chords) bad.push('Cancioneiro: letra da folha com acordes');
      // outro cântico da mesma folha, sem versão
      const other = rows.find(x => x !== row);
      if (other) {
        await page.evaluate(h => { location.hash = h; }, other.href); await sleep(800);
        const n2 = await page.evaluate(() => document.querySelector('#song .note.col-ver')?.textContent.replace(/\s+/g, ' ').trim() || '');
        if (n2 !== `Na folha «${title}»`) bad.push(`${k}: cântico sem versão, nota «${n2}»`);
        if (await vis(page, '#btn-edit')) bad.push(`${k}: #btn-edit visível no cântico sem versão aberto da folha`);
      }
      // fora da folha: original
      await page.evaluate(sl => { location.hash = '#/cantico/' + sl; }, slug); await sleep(800);
      const r3 = await page.evaluate(() => ({ note: !!document.querySelector('#song .note.col-ver'), text: document.querySelector('#song').textContent }));
      if (r3.note) bad.push(`${k}: fora da folha ainda com .note.col-ver`);
      if (/Linha de teste desta/.test(r3.text)) bad.push(`${k}: fora da folha mostra a letra da folha`);
      if (perfil === 'maestro' && !(await vis(page, '#btn-edit'))) bad.push('maestro: fora da folha sem «Editar cântico»');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-54', 'PDF da folha (v204): «Partilhar folha» com 4 linhas (endereço, um só «Gerar PDF», e «Enviar endereço/PDF por email» desligadas, que não fecham a janela, v216) → opções #pdf-o-chords e #pdf-o-scores (button.switch-row, aria-checked desde v205; ligadas numa folha Coro, desligadas numa Cancioneiro); ficheiro <título>-coro / -acordes / -partituras / sem sufixo', async () => {
    const bad = []; let menuChecked = false;
    const gen = async (page, chords, scores) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      const pdfs = await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).count();
      if (pdfs !== 1) bad.push(`${pdfs} opções «Gerar PDF» (esperada 1)`);
      // v216: 4 linhas — endereço, Gerar PDF, e as duas de email desligadas (tocar nelas não fecha a janela)
      if (!menuChecked) {
        menuChecked = true;
        const m = await page.evaluate(() => [...document.querySelectorAll('#app-dlg-list button')].map(b => ({ t: b.textContent.replace(/\s+/g, ' ').trim(), d: b.disabled })));
        const ok = m.length === 4 && !m[0].d && /^Gerar PDF/.test(m[1].t) && !m[1].d && /^Enviar endereço por email/.test(m[2].t) && m[2].d && /^Enviar PDF por email/.test(m[3].t) && m[3].d;
        if (!ok) bad.push('menu «Partilhar folha»: ' + JSON.stringify(m.map(x => x.t.slice(0, 30) + (x.d ? ' [desligada]' : ''))));
        await page.evaluate(() => [...document.querySelectorAll('#app-dlg-list button[disabled]')].forEach(b => { b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); })); await sleep(300);
        if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) bad.push('tocar numa opção desligada fechou a janela');
      }
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      const st = { c: await swOn(page, '#pdf-o-chords'), s: await swOn(page, '#pdf-o-scores') };
      if (chords !== undefined) { await swSet(page, '#pdf-o-chords', chords); await swSet(page, '#pdf-o-scores', scores); }
      await page.click('#app-dlg-ok'); await pdfPick(page);
      await page.waitForSelector('#pdfpages canvas', { timeout: 25000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl;
      return { st, name: d ? d.suggestedFilename() : null };
    };
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', isMobile: false, hasTouch: false }, async ({ page }) => {
      const a = await gen(page);
      if (!(a.st.c === true && a.st.s === true)) bad.push('folha Coro: opções ' + JSON.stringify(a.st) + ' (esperadas ligadas)');
      if (a.name !== 'Missa-de-domingo-coro.pdf') bad.push('acordes+partituras: ficheiro ' + a.name);
    });
    for (const [c, sc, suf] of [[true, false, '-acordes'], [false, true, '-partituras'], [false, false, '']]) await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', isMobile: false, hasTouch: false }, async ({ page }) => {
      const a = await gen(page, c, sc); if (a.name !== `Missa-de-domingo${suf}.pdf`) bad.push(`${suf || 'sem opções'}: ficheiro ${a.name}`);
    });
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo2', isMobile: false, hasTouch: false }, async ({ page }) => {
      const a = await gen(page);
      if (!(a.st.c === false && a.st.s === false)) bad.push('folha Cancioneiro: opções ' + JSON.stringify(a.st) + ' (esperadas desligadas)');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });

  await t('FUN-55', 'PDF da folha usa a versão da folha (v204): estrofe retirada em «Editar nesta folha» não aparece no PDF; as outras aparecem (texto extraído com vendor/pdfjs)', () => {
    const orig = fixture.find(x => x.slug === 'salve_regina').lyrics, ver = orig.filter((_, i) => i !== 2);
    const first = st => st.lines[0].replace(/\[[^\]]*\]/g, '').trim();
    return withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', isMobile: false, hasTouch: false, cols: colsWithEdit('demo1', 'salve_regina'), storage: { 'cancioneiro.demo.collyr': { 'demo1/salve_regina': ver } } }, async ({ page }) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      if (await page.evaluate(() => !!document.querySelector('#app-dlg[open] #pdf-o-chords'))) { await swSet(page, '#pdf-o-chords', false); await swSet(page, '#pdf-o-scores', false); await page.click('#app-dlg-ok'); }
      await page.waitForSelector('#pdfpages canvas', { timeout: 25000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl;
      if (!d) return 'sem descarga do PDF';
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      const text = await page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
        let out = ''; for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).join(' ') + '\n';
        return out;
      }, b64);
      const norm = x => x.normalize('NFC').replace(/\s+/g, ' ').trim();
      const T = norm(text), bad = [];
      orig.forEach((st, i) => { const has = T.includes(norm(first(st))); if (i === 2 && has) bad.push('estrofe retirada (3.ª) aparece no PDF'); if (i !== 2 && !has) bad.push(`${i + 1}.ª estrofe não aparece no PDF`); });
      return bad.length ? bad.join('; ') : { pass: `${T.length} caracteres extraídos` };
    });
  }, { sev: 'média' });

  await t('FUN-56', 'Acordes e partituras por cântico na folha (v206): #cl-chords/#cl-scores (switch, ligados) só numa folha Coro e se o cântico tem acordes / partituras; Cancelar com mudança pede confirmação; Guardar marca «editado nesta folha · sem acordes / · sem partituras» e grava no_chords/no_scores com «Guardar» da folha; aberto da folha sem .ch nem #btn-chords / sem .scores a; Repor volta tudo a false', async () => {
    const bad = [];
    const cols = page => page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.cols') || '[]'));
    const openLyr = async (page, slug) => {
      if (!(await vis(page, `#ce-rows li[data-key="${slug}"] .ce-acts button[data-act="lyr"]`))) { await page.click(`#ce-rows li[data-key="${slug}"] a`); await sleep(300); }
      await page.click(`#ce-rows li[data-key="${slug}"] .ce-acts button[data-act="lyr"]`);
      await page.waitForSelector('#cl-ed[open] #cl-sts input', { timeout: 8000 }).catch(() => {}); await sleep(200);
    };
    const mark = (page, slug) => page.evaluate(sl => document.querySelector(`#ce-rows li[data-key="${sl}"] small.col-edited`)?.textContent.trim() || '', slug);
    // folha Cancioneiro: sem interruptores; mudar para Coro → amazing_grace tem acordes
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo2' }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await openLyr(page, 'amazing_grace');
      if (await vis(page, '#cl-chords') || await vis(page, '#cl-scores')) bad.push('folha Cancioneiro: interruptores visíveis');
      await page.click('#cl-cancel'); await sleep(300);
      await page.click('#ce-aud button[data-v="coro"]'); await sleep(300);
      if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(700); } // v219/v220: folha publicada → confirmar; grava logo e fecha a edição
      if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) { await page.click('#col-mode'); await sleep(500); }
      await openLyr(page, 'amazing_grace');
      if (!(await vis(page, '#cl-chords'))) { bad.push('folha Coro: amazing_grace (com acordes) sem #cl-chords'); return; }
      if ((await swOn(page, '#cl-chords')) !== true) bad.push('#cl-chords não começa ligado');
      await swSet(page, '#cl-chords', false);
      await page.click('#cl-cancel');
      await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      if (!/Sair sem guardar/.test(await page.evaluate(() => document.querySelector('#app-dlg[open] #app-dlg-ok')?.textContent || ''))) bad.push('Cancelar com interruptor mudado sem confirmação');
      await page.click('#app-dlg-cancel'); await sleep(300);
      await page.click('#cl-save'); await sleep(400);
      const m = await mark(page, 'amazing_grace');
      if (m !== 'editado nesta folha · sem acordes') bad.push(`marca «${m}» (esperado «editado nesta folha · sem acordes»)`);
      await page.click('#ce-save'); await sleep(900);
      const e = (await cols(page)).find(c => c.id === 'demo2')?.songs.find(x => x.song_slug === 'amazing_grace');
      if (!e || e.no_chords !== true) bad.push('no_chords não gravado com «Guardar» da folha: ' + JSON.stringify(e));
      // aberto da folha: sem acordes
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace/folha/demo2'; }); await sleep(900);
      if (await page.evaluate(() => document.querySelectorAll('#song .ch').length)) bad.push('aberto da folha com no_chords: há .ch');
      if (await vis(page, '#btn-chords')) bad.push('aberto da folha com no_chords: #btn-chords visível');
      await page.evaluate(() => { location.hash = '#/cantico/amazing_grace'; }); await sleep(900);
      if (!(await page.evaluate(() => document.querySelectorAll('#song .ch').length))) bad.push('fora da folha amazing_grace sem acordes');
      // Repor: volta tudo a false
      await page.evaluate(() => { location.hash = '#/lista/colecao-demo2'; }); await sleep(600);
      await page.click('#col-mode'); await sleep(500); await openLyr(page, 'amazing_grace');
      await page.click('#cl-reset'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok'); await sleep(400);
      if (await mark(page, 'amazing_grace')) bad.push('depois de Repor a marca continua');
      await page.click('#ce-save'); await sleep(900);
      const e2 = (await cols(page)).find(c => c.id === 'demo2')?.songs.find(x => x.song_slug === 'amazing_grace');
      if (e2 && (e2.no_chords || e2.no_scores)) bad.push('Repor + Guardar não pôs no_chords/no_scores a false');
    });
    // partituras: demo1 / adoro_te_devote
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await openLyr(page, 'adoro_te_devote');
      if (!(await vis(page, '#cl-scores'))) { bad.push('adoro_te_devote (com partitura) sem #cl-scores'); return; }
      await swSet(page, '#cl-scores', false); await page.click('#cl-save'); await sleep(400);
      const m = await mark(page, 'adoro_te_devote');
      if (m !== 'editado nesta folha · sem partituras') bad.push(`marca «${m}»`);
      await page.click('#ce-save'); await sleep(900);
      await page.evaluate(() => { location.hash = '#/cantico/adoro_te_devote/folha/demo1'; }); await sleep(900);
      if (await page.evaluate(() => document.querySelectorAll('#song .scores a').length)) bad.push('aberto da folha com no_scores: há .scores a');
      await page.evaluate(() => { location.hash = '#/cantico/adoro_te_devote'; }); await sleep(900);
      if (!(await page.evaluate(() => document.querySelectorAll('#song .scores a').length))) bad.push('fora da folha adoro_te_devote sem partitura');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });

  await t('FUN-57', 'PDF da folha respeita no_chords / no_scores (v206): folha Coro com amazing_grace e santa_lucia, «Acordes» e «Partituras» ligados; com no_chords num cântico os acordes do PDF diminuem mas os do outro ficam; com no_scores num cântico o PDF tem menos páginas', async () => {
    const CHORD = /^[A-G](#|b)?(m|maj|min|dim|aug|sus)?\d*(\/[A-G](#|b)?)?$/;
    const folha = flags => [...demoCols(), { id: 'demoP', title: 'Folha PDF', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: 'demo@localhost', sections: [],
      songs: [{ song_slug: 'amazing_grace', position: 0, ...(flags.amazing_grace || {}) }, { song_slug: 'santa_lucia', position: 1, ...(flags.santa_lucia || {}) }] }];
    const gen = flags => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoP', isMobile: false, hasTouch: false, cols: folha(flags) }, async ({ page }) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      await swSet(page, '#pdf-o-chords', true); await swSet(page, '#pdf-o-scores', true); await page.click('#app-dlg-ok'); await pdfPick(page);
      await page.waitForSelector('#pdfpages canvas', { timeout: 30000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl;
      if (!d) return { err: 'sem descarga' };
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      return page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
        const items = []; for (let i = 1; i <= doc.numPages; i++) items.push(...(await (await doc.getPage(i)).getTextContent()).items.map(x => x.str.trim()).filter(Boolean));
        return { pages: doc.numPages, items };
      }, b64);
    });
    const A = await gen({}), B = await gen({ amazing_grace: { no_chords: true } }), C = await gen({ santa_lucia: { no_scores: true } });
    for (const [k, r] of [['base', A], ['no_chords', B], ['no_scores', C]]) if (!r || r.err) return `${k}: ${r ? r.err : 'sem resultado'}`;
    const chords = r => r.items.filter(x => CHORD.test(x)).length;
    const cA = chords(A), cB = chords(B), bad = [];
    if (!cA) bad.push('PDF com «Acordes» ligado sem acordes no texto (o teste não consegue ler os acordes)');
    else { if (!(cB < cA)) bad.push(`no_chords em amazing_grace: acordes ${cA} → ${cB} (esperado menos)`); if (!(cB > 0)) bad.push('no_chords num cântico tirou também os acordes do outro'); }
    if (!(C.pages < A.pages)) bad.push(`no_scores em santa_lucia: páginas ${A.pages} → ${C.pages} (esperado menos)`);
    return bad.length ? { fail: bad.join('; '), evidence: `acordes ${cA}/${cB}, páginas ${A.pages}/${C.pages}` } : { pass: `acordes ${cA} → ${cB} com no_chords; páginas ${A.pages} → ${C.pages} com no_scores` };
  }, { sev: 'média' });

  // ---- v255: Gerar PDF com Partituras → janela «Partituras» para escolher quais entram ----
  await t('FUN-91', 'Escolher partituras do PDF (v255–v266, ?demo, Maestro; v264: só as partituras do próprio cântico — as herdadas das versões não entram; v265: com uma só opção a nota não tem a página, que fica no aria-label; v266/v268: com várias opções no mesmo livro, «primeiras palavras…» em vez da página só se todas tiverem texto e forem diferentes): «Gerar PDF» com Partituras e >1 partitura → janela «Partituras» (.pdf-pick) agrupada por origem (.pdf-pick-grp com interruptor .pdf-pick-src: «Partituras do Coro», nome do livro sem «Livro» desde v262), cânticos pela ordem da folha (.pdf-pick-song, «Secção · Autor · opção»), opções .pdf-pick-opt só com >1 no mesmo cântico e origem; páginas seguidas = «pág. N–M» (v260); 2 recortes do mesmo ficheiro = 2 opções independentes, parcial → aria-checked mixed + .part (v261); tocar na origem toda ligada desliga e volta a ligar; tudo desligado → «Gerar» desativado; Cancelar não gera; Adoro desligado → partitura não pedida e menos páginas; repetido = uma linha; no_scores e 0–1 partituras → sem janela', async () => {
    const bad = [], ev = [], exp = new Date(Date.now() + 7 * 864e5).toISOString();
    const mk = (id, songs) => ({ id, title: 'Folha ' + id, audience: 'coro', duration: '1w', expires_at: exp, created_by: 'demo@localhost', sections: [],
      songs: songs.map((x, i) => ({ position: i, ...(typeof x === 'string' ? { song_slug: x } : x) })) });
    const cols = [...demoCols(), mk('pk2', ['adoro_te_devote', 'salve_regina', 'adoro_te_devote']), mk('pk1', ['adoro_te_devote', { song_slug: 'salve_regina', no_scores: true }]), mk('pk0', ['veni_creator_spiritus']),
      mk('pkL', ['amazing_grace', 'santa_lucia']), mk('pkS', ['be_thou_my_vision', 'frere_jacques']), mk('pkV', ['frere_jacques']), mk('pkV2', ['frere_jacques', 'amazing_grace']), mk('pkT', ['gaudeamus_igitur'])];
    // be_thou_my_vision: Songbook págs. 240 e 241 (seguidas); frere_jacques: dois recortes do mesmo ficheiro, págs. 30 e 33 (v261)
    const bk = (label, path) => ({ kind: 'score', label, path, mime: 'application/pdf', sort: 6 });
    const songs = fixture.map(x => x.slug === 'be_thou_my_vision' ? { ...x, files: [bk('Songbook, pág. 240', 'livros/songbook.pdf#p=240'), bk('Songbook, pág. 241', 'livros/songbook.pdf#p=241')] }
      : x.slug === 'frere_jacques' ? { ...x, files: [bk('Songbook, pág. 30', 'livros/songbook.pdf'), bk('Songbook, pág. 33', 'livros/songbook.pdf')] }
      : x.slug === 'gaudeamus_igitur' ? { ...x, files: [bk('Songbook, pág. 50', 'livros/songbook.pdf#p=50'), bk('Songbook, pág. 60', 'livros/songbook.pdf#p=60')] } : x);
    // v264: Frère Jacques com Songbook pág. 26 e a versão Are you sleeping com pág. 27 (herdada; não entra na folha)
    const songsV = fixture.map(x => x.slug === 'frere_jacques' ? { ...x, files: [bk('Songbook, pág. 26', 'livros/songbook.pdf#p=26')] }
      : x.slug === 'are_you_sleeping' ? { ...x, files: [bk('Songbook, pág. 27', 'livros/songbook.pdf#p=27')] } : x);
    const opts = async page => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      await swSet(page, '#pdf-o-chords', false); await swSet(page, '#pdf-o-scores', true); await page.click('#app-dlg-ok'); await sleep(700);
    };
    const dlg = page => page.evaluate(() => {
      const d = document.querySelector('#app-dlg'), p = d && d.open && d.querySelector('.pdf-pick'); if (!p) return null;
      const ok = document.querySelector('#app-dlg-ok');
      const row = b => ({ aria: b.getAttribute('aria-label') || '', t: (b.querySelector('.pdf-pick-lbl')?.firstChild?.textContent || '').trim(), sub: (b.querySelector('.pdf-pick-lbl small')?.textContent || '').trim(), a: b.getAttribute('aria-checked'), on: b.classList.contains('on'), part: b.classList.contains('part') });
      return { title: document.querySelector('#app-dlg-title').textContent.trim(), ok: ok.textContent.trim(), dis: ok.disabled,
        grps: [...p.querySelectorAll('.pdf-pick-grp')].map(g => ({ src: row(g.querySelector('.pdf-pick-src')), songs: [...g.querySelectorAll('.pdf-pick-song')].map(row), opts: [...g.querySelectorAll('.pdf-pick-opt')].map(row) })) };
    });
    const pdfPages = async page => {
      await page.waitForSelector('#pdfpages canvas', { timeout: 30000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl; if (!d) return null;
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      return page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        return (await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise).numPages;
      }, b64);
    };
    const W = { perfil: 'maestro', isMobile: false, hasTouch: false, cols, songs };
    // 1) Missa de domingo: uma origem, dois cânticos (uma opção cada); origem liga/desliga tudo; parcial; Gerar desativado; Cancelar
    await withApp({ ...W, hash: '#/lista/colecao-demo1' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      if (!a) { bad.push('demo1: sem janela «Partituras» depois das opções'); return; }
      ev.push('demo1: ' + a.grps.map(g => g.src.t + ' [' + g.songs.map(x => x.t + ' — ' + x.sub).join('; ') + ']').join(' '));
      if (a.title !== 'Partituras' || a.ok !== 'Gerar') bad.push(`título/botão: ${a.title}/${a.ok}`);
      if (a.grps.length !== 1 || a.grps[0].src.t !== 'Partituras do Coro') bad.push('origens ' + JSON.stringify(a.grps.map(g => g.src.t)));
      else {
        const g = a.grps[0];
        if (g.songs.map(x => x.t).join('|') !== 'Adoro te devote|Salve Regina') bad.push('cânticos ' + JSON.stringify(g.songs.map(x => x.t)));
        if (g.songs.map(x => x.sub).join('|') !== 'Comunhão · S. Tomás de Aquino · Partitura (PDF)|Comunhão · Antífona mariana · Partitura (PDF)') bad.push('notas ' + JSON.stringify(g.songs.map(x => x.sub)));
        if (g.opts.length) bad.push(`${g.opts.length} opções soltas (cada cântico tem uma só)`);
        if ([g.src, ...g.songs].some(x => x.a !== 'true' || !x.on)) bad.push('não começa tudo ligado');
      }
      if (a.dis) bad.push('«Gerar» desativado com tudo ligado');
      const src = page.locator('#app-dlg .pdf-pick-src').first(), song = page.locator('#app-dlg .pdf-pick-song');
      await src.click(); await sleep(150);
      let b = await dlg(page); if (!b || !b.dis || [b.grps[0].src, ...b.grps[0].songs].some(x => x.on || x.a !== 'false')) bad.push('origem desligada: ' + JSON.stringify(b && { dis: b.dis, src: b.grps[0].src }));
      await src.click(); await sleep(150);
      b = await dlg(page); if (!b || b.dis || [b.grps[0].src, ...b.grps[0].songs].some(x => x.a !== 'true')) bad.push('origem ligada de novo: nem tudo ligado');
      await song.nth(0).click(); await sleep(150);
      b = await dlg(page); if (!b || b.grps[0].src.a !== 'mixed' || !b.grps[0].src.part || b.grps[0].songs[0].a !== 'false') bad.push('um cântico desligado: origem ' + JSON.stringify(b && b.grps[0].src));
      await src.click(); await sleep(150);
      b = await dlg(page); if (!b || b.grps[0].src.a !== 'true' || b.grps[0].songs[0].a !== 'true') bad.push('origem meio ligada: tocar não ligou tudo');
      await page.click('#app-dlg-cancel'); await sleep(1500);
      if (await page.evaluate(() => !document.querySelector('#pdfview').hidden)) bad.push('Cancelar abriu o PDF');
    });
    // 2) tudo ligado vs. Adoro te devote desligado: a partitura não é pedida e o PDF encolhe
    const run = off => withApp({ ...W, hash: '#/lista/colecao-demo1' }, async ({ page }) => {
      await opts(page); if (!(await dlg(page))) return { err: 'sem janela' };
      if (off) await page.locator('#app-dlg .pdf-pick-song').filter({ hasText: off }).first().click();
      await sleep(150);
      const req = []; page.on('request', r => { const m = r.url().match(/demo\/([a-z_]+)\.pdf/); if (m) req.push(m[1]); });
      await page.click('#app-dlg-ok');
      const n = await pdfPages(page); return { n, req };
    });
    const all = await run(null), less = await run('Adoro te devote');
    if (all.err || less.err || !all.n || !less.n) bad.push('PDF não gerado: ' + JSON.stringify({ all, less }));
    else {
      ev.push(`páginas ${all.n} → ${less.n}; pedidos ${all.req.join(',') || '—'} → ${less.req.join(',') || '—'}`);
      if (!(less.n < all.n)) bad.push(`Adoro desligado: páginas ${all.n} → ${less.n} (esperado menos)`);
      if (less.req.includes('adoro_te_devote')) bad.push('Adoro desligado: a partitura foi pedida na mesma');
    }
    // 3) livros: origem = nome do livro (v262), nota «Autor · pág. N»
    await withApp({ ...W, hash: '#/lista/colecao-pkL' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      if (!a) { bad.push('pkL: sem janela'); return; }
      const got = a.grps.map(g => g.src.t + ': ' + g.songs.map(x => x.t + ' — ' + x.sub).join('; ')).join(' | ');
      ev.push('livros: ' + got);
      if (got !== 'Songbook: Amazing Grace — John Newton (1779) | CANTI 2024: Santa Lucia — Teodoro Cottrau (1849)') bad.push('pkL (v265: sem a página quando há uma só opção): ' + got);
      if (a.grps.some(g => /^Livro /.test(g.src.t))) bad.push('origem ainda com «Livro»');
      await page.click('#app-dlg-cancel');
    });
    // 4) páginas seguidas = uma opção «pág. 240–241»; dois recortes do mesmo ficheiro = duas opções independentes (v261)
    await withApp({ ...W, hash: '#/lista/colecao-pkS' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      if (!a) { bad.push('pkS: sem janela'); return; }
      const g = a.grps.find(x => x.src.t === 'Songbook');
      ev.push('pkS: ' + a.grps.map(x => x.src.t + ': ' + x.songs.map(y => y.t + ' — ' + y.sub).join('; ') + (x.opts.length ? ' {' + x.opts.map(o => o.t).join(', ') + '}' : '')).join(' | '));
      if (!g) { bad.push('pkS: sem origem Songbook ' + JSON.stringify(a.grps.map(x => x.src.t))); return; }
      const bt = g.songs.find(x => x.t === 'Be Thou My Vision');
      if (!bt || !/pág\. 240–241$/.test(bt.aria) || /pág\./.test(bt.sub)) bad.push('págs. seguidas: ' + JSON.stringify(bt && { sub: bt.sub, aria: bt.aria }) + ' (esperado aria-label «…, pág. 240–241» e, v265, a nota sem página)');
      // v268: os dois recortes partilham o ficheiro → o mesmo texto → ficam as páginas (as primeiras palavras só quando todas diferem)
      if (g.opts.map(o => o.t).join('|') !== 'pág. 30|pág. 33') bad.push('recortes do mesmo ficheiro (v268: textos iguais → páginas): opções ' + JSON.stringify(g.opts.map(o => o.t)));
      if (a.grps.some(x => x.src.t === 'Partituras do Coro')) bad.push('v264: aparece «Partituras do Coro» (a partitura herdada de Are you sleeping não devia entrar na folha)');
      await page.locator('#app-dlg .pdf-pick-opt').nth(0).click(); await sleep(150);
      const b = await dlg(page), gb = b && b.grps.find(x => x.src.t === 'Songbook'), fj = gb && gb.songs.find(x => x.t === 'Frère Jacques'), o30 = gb && gb.opts[0], o33 = gb && gb.opts[1];
      if (!o30 || o30.a !== 'false' || !o33 || o33.a !== 'true') bad.push('pág. 30 desligada: ' + JSON.stringify([o30 && o30.a, o33 && o33.a]) + ' (esperado false/true, independentes)');
      if (!fj || fj.a !== 'mixed' || !fj.part) bad.push('cântico com 1 de 2 recortes: ' + JSON.stringify(fj && { a: fj.a, part: fj.part }) + ' (esperado mixed + .part)');
      if (!gb || gb.src.a !== 'mixed' || !gb.src.part) bad.push('origem: ' + JSON.stringify(gb && { a: gb.src.a, part: gb.src.part }) + ' (esperado mixed + .part)');
      await page.locator('#app-dlg .pdf-pick-song').filter({ hasText: 'Be Thou My Vision' }).first().click(); await sleep(150);
      const c = await dlg(page), bt2 = c && c.grps.find(x => x.src.t === 'Songbook').songs.find(x => x.t === 'Be Thou My Vision');
      if (!bt2 || bt2.a !== 'false') bad.push('págs. 240–241 juntas: o cântico não desligou');
      await page.click('#app-dlg-cancel');
    });
    // v264: numa folha só entram as partituras do próprio cântico — a herdada da versão (Are you sleeping, pág. 27) não aparece; sem « · Língua»
    await withApp({ ...W, songs: songsV, hash: '#/lista/colecao-pkV' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      // Frère Jacques só com a sua pág. 26 → 1 partitura → sem janela
      if (a) { bad.push('pkV: janela com a partitura herdada da versão: ' + a.grps.map(x => x.src.t + ': ' + x.songs.map(y => y.t + ' — ' + y.sub).join('; ') + (x.opts.length ? ' {' + x.opts.map(o => o.t).join(', ') + '}' : '')).join(' | ')); await page.click('#app-dlg-cancel'); }
      else ev.push('pkV: sem janela (só a pág. 26 própria)');
    });
    await withApp({ ...W, songs: songsV, hash: '#/lista/colecao-pkV2' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      if (!a) { bad.push('pkV2: sem janela'); return; }
      const all = a.grps.flatMap(x => [...x.songs.map(y => y.t + ' — ' + y.sub), ...x.opts.map(o => o.t)]).join(' | ');
      ev.push('pkV2: ' + all);
      if (/pág\. 27|Inglês|Francês/.test(all)) bad.push('pkV2: herdada da versão ou língua na janela: ' + all);
      await page.click('#app-dlg-cancel');
    });
    // v266/v268: duas partituras do mesmo cântico em ficheiros diferentes e textos diferentes → «primeiras palavras…» em vez da página
    await withApp({ ...W, hash: '#/lista/colecao-pkT' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      if (!a) { bad.push('pkT: sem janela'); return; }
      const g = a.grps.find(x => x.src.t === 'Songbook'), o = g ? g.opts.map(x => x.t) : [];
      ev.push('pkT: ' + o.join(' / '));
      if (o.length !== 2 || o.some(x => !/^«.+…»$/.test(x)) || o[0] === o[1]) bad.push('pkT (textos diferentes → primeiras palavras): ' + JSON.stringify(o));
      await page.click('#app-dlg-cancel');
    });
    // 5) o mesmo cântico duas vezes = uma linha
    await withApp({ ...W, hash: '#/lista/colecao-pk2' }, async ({ page }) => {
      await opts(page); const a = await dlg(page);
      const n = a ? a.grps.reduce((k, g) => k + g.songs.length, 0) : 0;
      if (!a) bad.push('pk2: sem janela'); else if (n !== 2) bad.push(`pk2 (adoro ×2 + salve): ${n} linhas de cântico (esperadas 2)`);
      if (a) await page.click('#app-dlg-cancel');
    });
    // 6) no_scores tira o cântico → só 1 partitura → sem janela, gera logo; sem partituras → sem janela
    for (const id of ['pk1', 'pk0']) await withApp({ ...W, hash: '#/lista/colecao-' + id }, async ({ page }) => {
      await opts(page);
      if (await dlg(page)) bad.push(`${id}: janela «Partituras» com ${id === 'pk1' ? '1 partitura (outra com no_scores)' : '0 partituras'}`);
      else if (!(await pdfPages(page))) bad.push(`${id}: PDF não gerado`);
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });

  // ---- v260: Gerar PDF com «Autor» e «Tradução em português» (desligados por omissão) ----
  await t('FUN-93', 'Autor e tradução no PDF (v260, ?demo): «Gerar PDF» com #pdf-o-author «Autor» e #pdf-o-trans «Tradução em português» desligados por omissão (Maestro: Acordes, Partituras, Autor, Tradução; o ramo Cancioneiro «só Autor e Tradução» não se alcança: esse perfil não tem #col-share); sem elas o PDF não tem autores nem tradução; com Autor aparecem «S. Tomás de Aquino» e «Antífona mariana»; com Tradução a do Salve Regina («/» entre versos, «/ /» entre estrofes); tradução com translation_language «es» não entra', async () => {
    const bad = [], ev = [];
    const sws = page => page.evaluate(() => [...document.querySelectorAll('#app-dlg[open] .switch-row')].map(b => ({ id: b.id, t: b.textContent.trim(), a: b.getAttribute('aria-checked') })));
    const gen = (perfil, hash, set, songs) => withApp({ perfil, hash, isMobile: false, hasTouch: false, ...(songs ? { songs } : {}) }, async ({ page }) => {
      await page.waitForSelector('#col-share', { timeout: 10000 }); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      const st = await sws(page);
      if (await count(page, '#app-dlg[open] #pdf-o-chords')) { await swSet(page, '#pdf-o-chords', false); await swSet(page, '#pdf-o-scores', false); }
      for (const [id, v] of Object.entries(set)) await swSet(page, id, v);
      await page.click('#app-dlg-ok');
      await page.waitForSelector('#pdfpages canvas', { timeout: 30000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl; if (!d) return { st, text: null };
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      const text = await page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
        let out = ''; for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).join(' ') + ' ';
        return out;
      }, b64);
      return { st, text: text.normalize('NFC').replace(/\s+/g, ' ') };
    }).catch(e => ({ err: e.message.slice(0, 100) }));
    const A = await gen('maestro', '#/lista/colecao-demo1', {});
    if (!A || A.err || !A.text) { return 'Maestro: PDF não gerado ' + JSON.stringify(A && A.err); }
    ev.push('Maestro: ' + A.st.map(x => x.t + '=' + x.a).join(', '));
    if (A.st.map(x => x.id).join(',') !== 'pdf-o-chords,pdf-o-scores,pdf-o-author,pdf-o-trans') bad.push('Maestro: interruptores ' + A.st.map(x => x.id || x.t).join(','));
    const au = A.st.find(x => x.id === 'pdf-o-author'), tr = A.st.find(x => x.id === 'pdf-o-trans');
    if (!au || au.t !== 'Autor' || au.a !== 'false') bad.push('Autor: ' + JSON.stringify(au));
    if (!tr || tr.t !== 'Tradução em português' || tr.a !== 'false') bad.push('Tradução: ' + JSON.stringify(tr));
    if (/S\. Tomás de Aquino|Antífona mariana/.test(A.text)) bad.push('sem «Autor»: o PDF tem autores');
    if (/Salve, Rainha/.test(A.text)) bad.push('sem «Tradução»: o PDF tem a tradução');
    const B = await gen('maestro', '#/lista/colecao-demo1', { '#pdf-o-author': true, '#pdf-o-trans': true });
    if (!B || !B.text) bad.push('com Autor e Tradução: PDF não gerado');
    else {
      for (const x of ['S. Tomás de Aquino', 'Antífona mariana']) if (!B.text.includes(x)) bad.push('com «Autor»: sem «' + x + '»');
      if (!/Salve, Rainha, mãe de misericórdia,\s*\/\s*vida, doçura e esperança nossa, salve\./.test(B.text)) bad.push('com «Tradução»: sem a tradução com «/» entre versos');
      if (!/esperança nossa, salve\.\s*\/\s*\/\s*A vós bradamos/.test(B.text)) bad.push('com «Tradução»: sem «/ /» entre estrofes');
      const m = B.text.match(/Salve, Rainha.{0,60}/); ev.push('tradução: «' + (m ? m[0] : '—') + '…»');
    }
    // tradução que não é em português (translation_language «es») não entra
    const es = fixture.map(x => x.slug === 'salve_regina' ? { ...x, translation_language: 'es' } : x);
    const C = await gen('maestro', '#/lista/colecao-demo1', { '#pdf-o-trans': true }, es);
    if (!C || !C.text) bad.push('tradução «es»: PDF não gerado'); else if (/Salve, Rainha/.test(C.text)) bad.push('tradução com translation_language «es» entra no PDF');
    // o perfil Cancioneiro não tem «Partilhar folha» (#col-share só com lvl ≥ 3), por isso o ramo «só Autor e Tradução» não se alcança na UI
    await withApp({ perfil: 'cancioneiro', hash: '#/lista/colecao-demo2', isMobile: false, hasTouch: false }, async ({ page }) => { await sleep(800); ev.push('Cancioneiro: ' + ((await count(page, '#col-share')) ? 'com' : 'sem') + ' #col-share'); });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });

  // ---- v256: data do evento na folha; PDF no modelo da Missa ----
  await t('FUN-92', 'Data do evento e PDF no modelo da Missa (v256, ?demo, Maestro): #col-date (type=date) na Nova folha grava event_date; #ce-date em Editar folha grava, mostra-se ao reabrir e limpar grava null; PDF (sem acordes nem partituras) da Missa de domingo com data 2026-10-14: 1 página, cabeçalho «Missa de domingo» + «14 de outubro de 2026», «Entrada: Veni Creator Spiritus» e «Comunhão: Adoro te devote», sem autores nem tradução, letra serif (Times); sem data só o título; v257: folha com 10 cânticos em 2 colunas (x dos títulos) e ≤ 2 páginas', async () => {
    const bad = [], ev = [];
    const colOf = (page, pred) => page.evaluate(src => JSON.parse(localStorage.getItem('cancioneiro.demo.cols') || '[]').find(new Function('c', 'return ' + src)), pred);
    const setDate = (page, sel, v) => page.evaluate(([q, x]) => { const e = document.querySelector(q); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
    // Nova folha
    await withApp({ perfil: 'maestro', isMobile: false, hasTouch: false }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(500); await page.click('.col-new'); await sleep(500);
      const ty = await page.evaluate(() => document.querySelector('#col-date')?.type);
      if (ty !== 'date') { bad.push('Nova folha: #col-date ' + (ty || 'não existe')); return; }
      await page.fill('#col-name', 'Folha com data'); await setDate(page, '#col-date', '2026-10-14'); await page.click('#col-save'); await sleep(1000);
      const c = await colOf(page, "c.title === 'Folha com data'"); ev.push('nova: ' + (c ? c.event_date : 'não gravada'));
      if (!c || c.event_date !== '2026-10-14') bad.push('Nova folha: event_date ' + JSON.stringify(c && c.event_date));
    });
    // Editar folha
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', isMobile: false, hasTouch: false }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      if (!(await count(page, '#ce-date'))) { bad.push('Editar folha sem #ce-date'); return; }
      if (await page.inputValue('#ce-date')) bad.push('#ce-date preenchido numa folha sem data');
      await setDate(page, '#ce-date', '2026-10-14'); await page.click('#ce-save'); await sleep(800);
      let c = await colOf(page, "c.id === 'demo1'"); if (!c || c.event_date !== '2026-10-14') bad.push('Editar folha: event_date ' + JSON.stringify(c && c.event_date));
      await page.click('#col-mode'); await sleep(500);
      const v = await page.inputValue('#ce-date'); if (v !== '2026-10-14') bad.push('ao reabrir #ce-date = ' + JSON.stringify(v));
      await setDate(page, '#ce-date', ''); await page.click('#ce-save'); await sleep(800);
      c = await colOf(page, "c.id === 'demo1'"); ev.push('editar: grava e limpa → ' + JSON.stringify(c && c.event_date));
      if (!c || (c.event_date !== null && c.event_date !== undefined)) bad.push('limpar a data: event_date ' + JSON.stringify(c && c.event_date));
    });
    // PDF
    const pdfOf = (date, extra = null) => withApp({ perfil: 'maestro', hash: '#/lista/colecao-' + (extra ? extra.id : 'demo1'), isMobile: false, hasTouch: false, cols: [...demoCols().map(c => c.id === 'demo1' && date ? { ...c, event_date: date } : c), ...(extra ? [extra] : [])] }, async ({ page }) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      await swSet(page, '#pdf-o-chords', false); await swSet(page, '#pdf-o-scores', false); await page.click('#app-dlg-ok');
      await page.waitForSelector('#pdfpages canvas', { timeout: 30000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl; if (!d) return null;
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      return page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
        const items = [], fam = new Set();
        const pos = [];
        for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); tc.items.forEach(x => { if (x.str.trim()) { items.push(x.str.trim()); pos.push({ p: i, s: x.str.trim(), x: Math.round(x.transform[4]) }); } }); Object.values(tc.styles).forEach(st => fam.add(st.fontFamily)); }
        return { pages: doc.numPages, items, fam: [...fam], pos };
      }, b64);
    });
    const A = await pdfOf('2026-10-14'), B = await pdfOf(null);
    if (!A || !B) bad.push('PDF não gerado: ' + JSON.stringify({ A: !!A, B: !!B }));
    else {
      const T = A.items.join(' ').normalize('NFC').replace(/\s+/g, ' ');
      ev.push(`com data: ${A.pages} pág., início «${A.items.slice(0, 2).join(' / ')}», fontes ${A.fam.join('/')}`);
      if (A.pages !== 1) bad.push(`${A.pages} páginas (esperada 1)`);
      if (A.items[0] !== 'Missa de domingo') bad.push('1.º texto: ' + A.items[0]);
      if (!A.items.includes('14 de outubro de 2026')) bad.push('sem «14 de outubro de 2026» no cabeçalho');
      for (const x of ['Entrada: Veni Creator Spiritus', 'Comunhão: Adoro te devote']) if (!T.includes(x)) bad.push('sem «' + x + '»');
      for (const x of ['Rabano Mauro', 'S. Tomás de Aquino', 'Antífona mariana', 'Salve, Rainha, mãe de misericórdia']) if (T.includes(x)) bad.push('tem «' + x + '» (sem autores nem traduções)');
      if (!A.fam.length || A.fam.some(f => !/serif/i.test(f) || /sans/i.test(f))) bad.push('fontes ' + A.fam.join('/') + ' (esperado serif/Times)');
      const TB = B.items.join(' ');
      if (B.items[0] !== 'Missa de domingo') bad.push('sem data: 1.º texto ' + B.items[0]);
      if (/\d+ de [a-zç]+ de \d{4}/.test(TB)) bad.push('sem data: há uma data no PDF');
      ev.push(`sem data: ${B.pages} pág., início «${B.items.slice(0, 2).join(' / ')}»`);
    }
    // v257: sempre 2 colunas, mesmo com ≥ 6 cânticos (antes 3–4); no máximo 2 páginas
    const ten = ['salve_regina', 'amazing_grace', 'adoro_te_devote', 'ave_verum_corpus', 'veni_creator_spiritus', 'santa_lucia', 'be_thou_my_vision', 'frere_jacques', 'de_colores', 'gaudeamus_igitur'];
    const C = await pdfOf(null, { id: 'demo10', title: 'Folha com dez', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: 'demo@localhost', sections: [], songs: ten.map((x, i) => ({ song_slug: x, position: i })) });
    if (!C) bad.push('folha com 10 cânticos: PDF não gerado');
    else {
      const titles = new Set(fixture.filter(x => ten.includes(x.slug)).map(x => x.title));
      const xs = [...new Set(C.pos.filter(q => titles.has(q.s)).map(q => q.x))].sort((a, b) => a - b);
      ev.push(`10 cânticos: ${C.pages} pág., títulos em x=${xs.join('/')}`);
      if (C.pages > 2) bad.push(`10 cânticos: ${C.pages} páginas (máximo 2)`);
      if (xs.length !== 2) bad.push(`10 cânticos: títulos em ${xs.length} colunas (x=${xs.join('/')}; esperadas 2)`);
    }
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'média' });

  // ---- v208: escolher como acrescentar em Editar folha; .col-edit-bar no topo ----
  await t('FUN-58', 'Editar folha (v208): .col-edit-bar é a 1.ª linha de #rows; depois de escolher em #sa-list, «Acrescentar «X»» com «Cântico completo» (acrescenta, sem #cl-ed) e «Versão desta folha» (acrescenta e abre #cl-ed); Cancelar no #cl-ed deixa o cântico completo', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    await page.waitForSelector('#rows li', { timeout: 8000 });
    if (!(await page.evaluate(() => document.querySelector('#rows > li')?.classList.contains('col-edit-bar')))) return '.col-edit-bar não é a 1.ª linha de #rows';
    const has = sl => page.evaluate(x => !!document.querySelector(`#ce-rows li[data-key="${x}"]`), sl);
    const pick = async q => {
      await page.click('#ce-rows li.col-add button[data-sec="e3"]'); await sleep(400);
      await page.fill('#sa-q', q); await sleep(500);
      await page.locator('#sa-list button:not([disabled])').first().click(); await sleep(500);
      return page.evaluate(() => document.querySelector('#app-dlg').open ? { title: document.querySelector('#app-dlg-title, #app-dlg h2')?.textContent.trim() || '', opts: [...document.querySelectorAll('#app-dlg-list button')].map(b => b.textContent.trim()) } : null);
    };
    await page.click('#col-mode'); await sleep(500);
    const a = await pick('salve');
    if (!a) return 'sem a escolha «Acrescentar «…»» depois de escolher o cântico';
    if (!/^Acrescentar «Salve Regina/.test(a.title)) return 'título da escolha: ' + a.title;
    if (!(/^Cântico completo/.test(a.opts[0] || '') && /^Versão desta folha/.test(a.opts[1] || ''))) return 'opções: ' + a.opts.join(' | ');
    await page.locator('#app-dlg-list button').nth(0).click(); await sleep(500);
    if (await page.evaluate(() => document.querySelector('#cl-ed').open)) return '«Cântico completo» abriu #cl-ed';
    if (!(await has('salve_regina'))) return '«Cântico completo» não acrescentou';
    const b = await pick('amazing');
    if (!b) return 'segunda escolha não apareceu';
    await page.locator('#app-dlg-list button').nth(1).click();
    await page.waitForSelector('#cl-ed[open]', { timeout: 8000 }).catch(() => {});
    if (!(await page.evaluate(() => document.querySelector('#cl-ed').open))) return '«Versão desta folha» não abriu #cl-ed';
    if (!(await has('amazing_grace'))) return '«Versão desta folha» não acrescentou o cântico';
    await page.click('#cl-cancel'); await sleep(400);
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) await page.click('#app-dlg-ok'), await sleep(300);
    if (await page.evaluate(() => document.querySelector('#cl-ed').open)) return 'Cancelar não fechou #cl-ed';
    if (!(await has('amazing_grace'))) return 'Cancelar no #cl-ed tirou o cântico';
    if (await page.evaluate(() => !!document.querySelector('#ce-rows li[data-key="amazing_grace"] small.col-edited'))) return 'Cancelar no #cl-ed deixou-o marcado como editado';
    return true;
  }), { sev: 'média' });

  // ---- v209: grupos ----
  const grpState = page => page.evaluate(() => ({ mine: JSON.parse(localStorage.getItem('cancioneiro.demo.mygroups') || 'null'), asked: JSON.parse(localStorage.getItem('cancioneiro.demo.groupsAsked') || 'null') }));
  const dlgSw = page => page.evaluate(() => [...document.querySelectorAll('#app-dlg[open] .switch-row[data-g]')].map(b => ({ g: b.dataset.g, on: b.getAttribute('aria-checked') === 'true', vis: !b.closest('[hidden]') })));
  await t('FUN-59', 'Grupos na 1.ª abertura (v209, ?grupos): janela «Os seus grupos» com um .switch-row[data-g] por grupo (g1..g5), «Guardar» e sem Cancelar; Guardar grava os escolhidos e não volta a perguntar', () => withApp({ perfil: 'coro', q: 'grupos', settle: 1500 }, async ({ page }) => {
    await page.waitForSelector('#app-dlg[open]', { timeout: 8000 }).catch(() => {});
    const d = await page.evaluate(() => ({ open: document.querySelector('#app-dlg').open, title: document.querySelector('#app-dlg[open] h2, #app-dlg-title')?.textContent.trim() || '', ok: document.querySelector('#app-dlg-ok')?.textContent.trim(), cancel: (b => b && !b.hidden && b.getBoundingClientRect().width > 0)(document.querySelector('#app-dlg-cancel')) }));
    if (!d.open) return 'a pergunta dos grupos não apareceu';
    if (!/Os seus grupos/.test(d.title)) return 'título: ' + d.title;
    if (d.ok !== 'Guardar') return 'botão: ' + d.ok;
    if (d.cancel) return 'tem Cancelar';
    const sw = await dlgSw(page);
    if (sw.map(x => x.g).join() !== 'g1,g2,g3,g4,g5') return 'interruptores: ' + sw.map(x => x.g).join();
    for (const x of sw) if (x.g !== 'g3' && x.on) await page.click(`#app-dlg .switch-row[data-g="${x.g}"]`);
    if (!(await dlgSw(page)).find(x => x.g === 'g3').on) await page.click('#app-dlg .switch-row[data-g="g3"]');
    await page.click('#app-dlg-ok'); await sleep(600);
    const st = await grpState(page);
    if (JSON.stringify(st.mine) !== '["g3"]' || st.asked !== true) return 'gravado: ' + JSON.stringify(st);
    // sem ?grupos não volta a perguntar
    await page.evaluate(() => { location.search = '?demo&perfil=coro'; }); await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 10000 }).catch(() => {}); await sleep(1500);
    return !(await page.evaluate(() => document.querySelector('#app-dlg').open && /Os seus grupos/.test(document.querySelector('#app-dlg').textContent))) || 'voltou a perguntar os grupos';
  }), { sev: 'média' });
  await t('FUN-60', 'Grupos no Perfil (v209): #perfis-groups com h3 «Grupos» e os interruptores (muda logo); sem nenhum aparece .grp-none «Sem grupo, não recebe folhas.» e o Coro deixa de ver as folhas; perfil só Cancioneiro: os grupos estão em #info-groups', async () => {
    const bad = [];
    await withApp({ perfil: 'coro' }, async ({ page }) => {
      await page.click('#btn-perfil'); await sleep(500);
      const r = await page.evaluate(() => { const el = document.querySelector('#perfis-groups'); return { h3: el?.querySelector('h3')?.textContent.trim(), n: el ? el.querySelectorAll('.switch-row[data-g]').length : 0 }; });
      if (r.h3 !== 'Grupos' || r.n !== 5) { bad.push(`coro: #perfis-groups h3=${r.h3} interruptores=${r.n}`); return; }
      for (const g of ['g1', 'g2', 'g3', 'g4', 'g5']) { await page.click(`#perfis-groups .switch-row[data-g="${g}"]`); await sleep(250); }
      const st = await grpState(page);
      if (JSON.stringify(st.mine) !== '[]') bad.push('coro: depois de desligar todos, gravado ' + JSON.stringify(st.mine));
      const none = await page.evaluate(() => document.querySelector('#perfis-groups .grp-none')?.textContent.trim() || '');
      if (none !== 'Sem grupo, não recebe folhas.') bad.push('coro: .grp-none «' + none + '»');
      await page.click('#perfis-close'); await sleep(300);
      await page.click('#btn-menu'); await sleep(500);
      if (await page.evaluate(() => [...document.querySelectorAll('a[href^="#/lista/colecao-"]')].some(a => a.getBoundingClientRect().width > 0))) bad.push('coro sem grupo ainda vê folhas na gaveta');
    });
    await withApp({ perfil: 'cancioneiro' }, async ({ page }) => {
      await page.click('#btn-perfil'); await sleep(500);
      const r = await page.evaluate(() => ({ solo: document.body.classList.contains('solo'), n: document.querySelectorAll('#info-groups .switch-row[data-g]').length, infoOpen: document.querySelector('#info').open }));
      if (!r.infoOpen) bad.push('cancioneiro: o símbolo do perfil não abriu a informação');
      if (r.n !== 5) bad.push(`cancioneiro: #info-groups com ${r.n} interruptores (solo=${r.solo})`);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-61', 'Visibilidade por grupos no ?demo (v209): folha só do grupo g1 → Coro e Maestro em g2 não a veem, em g1 veem (v210), Gestor vê sempre; folha sem grupos → vista por quem tem algum grupo; sem grupo nenhuma', async () => {
    const bad = [];
    const cols = () => demoCols().map(c => c.id === 'demo1' ? { ...c, groups: [{ group_id: 'g1' }] } : c);
    const sees = async (perfil, mine) => withApp({ perfil, cols: cols(), storage: { 'cancioneiro.demo.mygroups': mine, 'cancioneiro.demo.groupsAsked': true } }, async ({ page }) => {
      if (perfil === 'gestor') { await page.evaluate(() => { location.hash = '#/bo/folhas'; }); await page.waitForSelector('#admin a[href^="#/lista/colecao-"]', { timeout: 10000 }).catch(() => {}); } // v272: o Gestor vê as folhas em Gestão → Folhas
      else { await page.click('#btn-menu'); await sleep(500); }
      return page.evaluate(() => [...document.querySelectorAll('a[href^="#/lista/colecao-"]')].map(a => a.getAttribute('href').slice('#/lista/colecao-'.length)));
    });
    const want = [['coro', ['g2'], { demo1: false }], ['coro', ['g1'], { demo1: true }], ['maestro', [], { demo1: false }], ['maestro', ['g2'], { demo1: false }], ['maestro', ['g1'], { demo1: true }], ['gestor', [], { demo1: true }], ['cancioneiro', ['g4'], { demo2: true }], ['cancioneiro', [], { demo2: false }], ['coro', [], { demo1: false }]];
    for (const [perfil, mine, exp] of want) {
      const got = await sees(perfil, mine);
      if (!Array.isArray(got)) { bad.push(`${perfil} ${mine}: ${JSON.stringify(got)}`); continue; }
      for (const [id, v] of Object.entries(exp)) if (got.includes(id) !== v) bad.push(`${perfil} [${mine}] ${v ? 'não vê' : 'vê'} ${id}`);
    }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-62', 'Publicar com grupos (v209/v212): «Publicar «X»» com «Todos» [data-g="*"] e todos os grupos ligados e visíveis; desligar «Todos» desliga todos e desativa OK; ligar todos um a um liga «Todos»; escolher um grupo → publica só para ele; .col-meta «Coro · até …» + «Grupos: Liceus» (por publicar: só a 1.ª); #ce-groups mostra o grupo; sem .pend-top', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    await page.waitForSelector('#col-pub', { timeout: 8000 }).catch(() => {});
    if (!(await vis(page, '#col-pub'))) return 'sem #col-pub na folha por publicar';
    if (await count(page, '.pend-top')) return 'folha por publicar ainda com .pend-top (v212)';
    if (await count(page, '#col-share')) return 'folha por publicar com «Partilhar» (v215: só publicada)';
    const metas = () => page.evaluate(() => [...document.querySelectorAll('.col-meta')].map(m => m.textContent.replace(/\s+/g, ' ').trim()));
    const m0 = await metas();
    if (m0.length !== 1 || !/^Coro · até /.test(m0[0])) return 'folha por publicar: .col-meta ' + JSON.stringify(m0);
    await page.click('#col-pub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await sleep(300);
    const t0 = await page.evaluate(() => document.querySelector('#app-dlg[open]')?.textContent || '');
    if (!/Publicar «Folha em edição»/.test(t0)) return 'janela: ' + t0.slice(0, 60);
    let sw = await dlgSw(page);
    const all = sw.find(x => x.g === '*');
    if (!all || !all.on) return '«Todos» ausente ou desligado';
    if (!/^Todos$/.test(await page.evaluate(() => document.querySelector('#app-dlg .switch-row[data-g="*"]').textContent.trim()))) return 'rótulo de [data-g="*"] não é «Todos»';
    if (!sw.filter(x => x.g !== '*').every(x => x.on && x.vis)) return 'com «Todos» ligado os grupos não estão todos ligados e visíveis';
    await page.click('#app-dlg .switch-row[data-g="*"]'); await sleep(200);
    sw = await dlgSw(page);
    if (sw.some(x => x.on)) return 'desligar «Todos» não desligou os grupos';
    if (!(await page.evaluate(() => document.querySelector('#app-dlg-ok').disabled))) return 'OK ativo sem nenhum grupo';
    for (const g of ['g1', 'g2', 'g3', 'g4', 'g5']) { await page.click(`#app-dlg .switch-row[data-g="${g}"]`); await sleep(100); }
    if (!(await dlgSw(page)).find(x => x.g === '*').on) return 'ligar todos os grupos não ligou «Todos»';
    for (const g of ['g1', 'g3', 'g4', 'g5']) { await page.click(`#app-dlg .switch-row[data-g="${g}"]`); await sleep(100); }
    if ((await dlgSw(page)).find(x => x.g === '*').on) return 'desligar um grupo não desligou «Todos»';
    if (await page.evaluate(() => document.querySelector('#app-dlg-ok').disabled)) return 'OK desativado com um grupo';
    await page.click('#app-dlg-ok'); await sleep(900);
    const c = await page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.cols')).find(x => x.id === 'demoE'));
    if (c.published !== true) return 'não publicou';
    if (JSON.stringify((c.groups || []).map(x => x.group_id)) !== '["g2"]') return 'grupos gravados: ' + JSON.stringify(c.groups);
    const m1 = await metas();
    if (!(m1.length === 2 && /^Coro · até /.test(m1[0]) && m1[1] === 'Grupos: Liceus')) return 'folha publicada: .col-meta ' + JSON.stringify(m1);
    await page.click('#col-mode'); await sleep(500);
    const cg = await page.evaluate(() => document.querySelector('#ce-groups')?.textContent.trim());
    return cg === 'Liceus' || '#ce-groups: ' + cg;
  }), { sev: 'média' });
  await t('FUN-65', 'Folha publicada para todos (v212): .col-meta «Grupos: Todos»; vários grupos pela ordem dos grupos («Grupos: Liceus, CLU»); #col-aud e #ce-aud com Cancioneiro antes de Coro; #ce-groups «Todos»', async () => {
    const bad = [];
    for (const [groups, want] of [[[], 'Grupos: Todos'], [[{ group_id: 'g3' }, { group_id: 'g2' }], 'Grupos: Liceus, CLU']]) await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: demoCols().map(c => c.id === 'demo1' ? { ...c, published: true, groups } : c) }, async ({ page }) => {
      await page.waitForSelector('.col-meta', { timeout: 8000 }).catch(() => {});
      const m = await page.evaluate(() => [...document.querySelectorAll('.col-meta')].map(x => x.textContent.replace(/\s+/g, ' ').trim()));
      if (m[1] !== want) bad.push(`grupos ${JSON.stringify(groups.map(x => x.group_id))}: «${m[1]}» (esperado «${want}»)`);
      if (!groups.length) {
        await page.click('#col-mode'); await sleep(500);
        const r = await page.evaluate(() => ({ ce: [...document.querySelectorAll('#ce-aud button[data-v]')].map(b => b.dataset.v).join(), grp: document.querySelector('#ce-groups')?.textContent.trim() }));
        if (r.ce !== 'cancioneiro,coro') bad.push('#ce-aud: ' + r.ce);
        if (r.grp !== 'Todos') bad.push('#ce-groups: ' + r.grp);
      }
    });
    await withApp({ perfil: 'maestro' }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(500); await page.click('.col-new'); await sleep(500);
      const o = await page.evaluate(() => [...document.querySelectorAll('#col-aud button[data-v]')].map(b => b.dataset.v).join());
      if (o !== 'cancioneiro,coro') bad.push('#col-aud: ' + o);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'baixa' });
  await t('FUN-64', 'Maestro só com os seus grupos (v210, mygroups g2+g3): Publicar mostra só Liceus e CLU, sem «Todos», OK desativado até escolher; #ce-groups igual; folha nova nasce com g2+g3', async () => {
    const bad = [];
    const st = { 'cancioneiro.demo.mygroups': ['g2', 'g3'], 'cancioneiro.demo.groupsAsked': true };
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE', storage: st }, async ({ page }) => {
      await page.waitForSelector('#col-pub', { timeout: 8000 }).catch(() => {});
      await page.click('#col-pub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await sleep(300);
      const sw = await dlgSw(page);
      if (sw.map(x => x.g).join() !== 'g2,g3') bad.push('Publicar: interruptores ' + sw.map(x => x.g).join());
      if (sw.some(x => x.on)) bad.push('Publicar: grupos já ligados');
      if (!(await page.evaluate(() => document.querySelector('#app-dlg-ok').disabled))) bad.push('Publicar: OK ativo sem grupo');
      await page.click('#app-dlg .switch-row[data-g="g3"]'); await sleep(200);
      if (await page.evaluate(() => document.querySelector('#app-dlg-ok').disabled)) bad.push('Publicar: OK desativado com CLU');
      await page.click('#app-dlg-cancel'); await sleep(300);
      await page.click('#col-mode'); await sleep(500); await page.click('#ce-groups'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await sleep(300);
      const sw2 = await dlgSw(page);
      if (sw2.map(x => x.g).join() !== 'g2,g3') bad.push('#ce-groups: interruptores ' + sw2.map(x => x.g).join());
      await page.click('#app-dlg-cancel'); await sleep(200);
    });
    await withApp({ perfil: 'maestro', storage: st }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(500); await page.click('.col-new'); await sleep(500);
      await page.fill('#col-name', 'Folha de teste dos grupos'); await page.click('#col-save'); await sleep(1000);
      const c = await page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.demo.cols') || '[]').find(x => x.title === 'Folha de teste dos grupos'));
      if (!c) { bad.push('folha nova não gravada'); return; }
      const g = (c.groups || []).map(x => x.group_id).sort().join();
      if (g !== 'g2,g3') bad.push('folha nova com grupos «' + g + '» (esperado g2,g3)');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta' });
  await t('FUN-66', 'Estado da folha em Editar folha (v213): #ce-state «Publicada · Despublicar» numa publicada (#ce-unpub → confirmação «Despublicar «X»?» → por publicar logo e fecha a edição, v218; com alterações: «Guardar e despublicar» / «Descartar e despublicar», Cancelar não muda nada) e «Por publicar» sem #ce-unpub; Guardar mantém publicada (v217; aviso «Folha guardada — continua publicada»), também com o título mudado; exceto mudar o público (v219, FUN-68)', async () => {
    const bad = [];
    const col = (page, id) => page.evaluate(i => JSON.parse(localStorage.getItem('cancioneiro.demo.cols')).find(x => x.id === i), id);
    const state = page => page.evaluate(() => document.querySelector('#ce-state')?.textContent.replace(/\s+/g, ' ').trim() || '');
    const pub = () => demoCols().map(c => c.id === 'demo1' ? { ...c, published: true } : c);
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      if (await state(page) !== 'Publicada · Despublicar') bad.push('publicada: #ce-state «' + await state(page) + '»');
      await page.click('#ce-unpub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      const q = await page.evaluate(() => document.querySelector('#app-dlg[open]')?.textContent || '');
      if (!/Despublicar «Missa de domingo»\?/.test(q)) bad.push('confirmação: ' + q.slice(0, 60));
      await page.click('#app-dlg-cancel'); await sleep(300);
      if ((await col(page, 'demo1')).published !== true) bad.push('cancelar a confirmação despublicou');
      await page.click('#ce-unpub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      const okT = await page.evaluate(() => document.querySelector('#app-dlg-ok').textContent.trim());
      if (okT !== 'Despublicar') bad.push('sem alterações: OK «' + okT + '» (esperado «Despublicar»)');
      await page.click('#app-dlg-ok'); await sleep(700);
      if ((await col(page, 'demo1')).published !== false) bad.push('Despublicar não pôs por publicar logo');
      if (await page.evaluate(() => document.querySelector('#col-ed').open)) bad.push('Despublicar não fechou a edição (v218)');
      if (!(await vis(page, '#col-pub'))) bad.push('depois de despublicar a página não tem #col-pub');
      await page.click('#col-mode'); await sleep(500);
      if (await state(page) !== 'Por publicar') bad.push('depois de despublicar: #ce-state «' + await state(page) + '»');
      if (await count(page, '#ce-unpub')) bad.push('«Por publicar» ainda com #ce-unpub');
    });
    // v218: Despublicar com alterações → «Guardar e despublicar» / «Descartar e despublicar»; Cancelar não muda nada
    for (const [choice, wantTitle] of [[null, null], ['Guardar e despublicar', 'Missa de domingo (despublicada)'], ['Descartar e despublicar', 'Missa de domingo']]) await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.fill('#ce-name', 'Missa de domingo (despublicada)'); await sleep(200);
      await page.click('#ce-unpub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      const opts = await page.evaluate(() => [...document.querySelectorAll('#app-dlg-list button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
      if (!(opts.length === 2 && /^Guardar e despublicar/.test(opts[0]) && /^Descartar e despublicar/.test(opts[1]))) { bad.push('com alterações: opções ' + JSON.stringify(opts)); return; }
      if (!choice) {
        await page.click('#app-dlg-cancel'); await sleep(400);
        const c = await col(page, 'demo1');
        if (c.published !== true || c.title !== 'Missa de domingo') bad.push('Cancelar mudou a folha: ' + JSON.stringify({ t: c.title, p: c.published }));
        if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) bad.push('Cancelar fechou a edição');
        return;
      }
      await page.locator('#app-dlg-list button').filter({ hasText: choice }).first().click(); await sleep(900);
      const c = await col(page, 'demo1');
      if (c.published !== false) bad.push(`${choice}: não despublicou`);
      if (c.title !== wantTitle) bad.push(`${choice}: título «${c.title}» (esperado «${wantTitle}»)`);
      if (await page.evaluate(() => document.querySelector('#col-ed').open)) bad.push(`${choice}: a edição ficou aberta`);
      if (!(await vis(page, '#col-pub'))) bad.push(`${choice}: sem #col-pub`);
    });
    // só grupos mudados → continua publicada
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.click('#ce-groups'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      await page.click('#app-dlg .switch-row[data-g="*"]'); await sleep(150); await page.click('#app-dlg .switch-row[data-g="g3"]'); await sleep(150);
      await page.click('#app-dlg-ok'); await sleep(400);
      await page.click('#ce-save'); await sleep(900);
      const t1 = await page.evaluate(() => [...document.querySelectorAll('.toast, #toast')].map(x => x.textContent).join(' '));
      const c = await col(page, 'demo1');
      if (c.published !== true) bad.push('só grupos mudados: ficou por publicar');
      if (JSON.stringify((c.groups || []).map(x => x.group_id)) !== '["g3"]') bad.push('grupos gravados: ' + JSON.stringify(c.groups));
      if (!/continua publicada/.test(t1)) bad.push('aviso: «' + t1.trim().slice(0, 60) + '»');
    });
    // outra mudança → por publicar
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.fill('#ce-name', 'Missa de domingo (mudada)'); await sleep(200);
      await page.click('#ce-save'); await sleep(900);
      const t2 = await page.evaluate(() => [...document.querySelectorAll('.toast, #toast')].map(x => x.textContent).join(' '));
      const c2 = await col(page, 'demo1');
      // v217: Guardar nunca muda published
      if (c2.published !== true) bad.push('mudar o título despublicou (v217: continua publicada)');
      if (c2.title !== 'Missa de domingo (mudada)') bad.push('título não gravado');
      if (!/Folha guardada — continua publicada/.test(t2)) bad.push('aviso: «' + t2.trim().slice(0, 60) + '»');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-68', 'Mudar o público de uma folha publicada (v220): grava logo (público + por publicar), fecha a edição e mostra #col-pub; sem alterações: confirmação «Mudar» («Público mudado — folha por publicar»); com alterações: «Guardar e mudar» (título novo) / «Descartar e mudar» (título antigo), «Folha guardada — por publicar (mudou o público)»; Cancelar não muda nada; folha por publicar não pergunta', async () => {
    const bad = [];
    const col = (page, id) => page.evaluate(i => JSON.parse(localStorage.getItem('cancioneiro.demo.cols')).find(x => x.id === i), id);
    const aud = page => page.evaluate(() => document.querySelector('#ce-aud button[aria-pressed="true"], #ce-aud button.on')?.dataset.v || '');
    const toastTxt = page => page.evaluate(() => [...document.querySelectorAll('.toast, #toast')].map(x => x.textContent).join(' '));
    const pub = () => demoCols().map(c => c.id === 'demo1' ? { ...c, published: true } : c);
    const after = async (page, k, title, toastRe) => {
      const c = await col(page, 'demo1');
      if (c.published !== false || c.audience !== 'cancioneiro') bad.push(`${k}: ${JSON.stringify({ p: c.published, a: c.audience })}`);
      if (c.title !== title) bad.push(`${k}: título «${c.title}» (esperado «${title}»)`);
      if (await page.evaluate(() => document.querySelector('#col-ed').open)) bad.push(`${k}: a edição ficou aberta`);
      if (!(await vis(page, '#col-pub'))) bad.push(`${k}: sem #col-pub`);
      const meta = await page.evaluate(() => document.querySelector('.col-meta')?.textContent.replace(/\s+/g, ' ').trim() || '');
      if (!/^Cancioneiro · /.test(meta)) bad.push(`${k}: meta «${meta}»`);
      const t1 = await toastTxt(page); if (!toastRe.test(t1)) bad.push(`${k}: aviso «${t1.trim().slice(0, 70)}»`);
    };
    // sem alterações
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.click('#ce-aud button[data-v="cancioneiro"]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      const ok = await page.evaluate(() => document.querySelector('#app-dlg').open ? document.querySelector('#app-dlg-ok').textContent.trim() : '');
      if (ok !== 'Mudar') { bad.push('sem alterações: OK «' + ok + '» (esperado «Mudar»)'); return; }
      await page.click('#app-dlg-cancel'); await sleep(300);
      if (await aud(page) !== 'coro' || (await col(page, 'demo1')).audience !== 'coro') bad.push('Cancelar mudou o público');
      if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) bad.push('Cancelar fechou a edição');
      await page.click('#ce-aud button[data-v="cancioneiro"]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok'); await sleep(900);
      await after(page, 'sem alterações', 'Missa de domingo', /Público mudado — folha por publicar/);
    });
    // com alterações
    for (const [choice, title] of [['Guardar e mudar', 'Missa de domingo (mudada)'], ['Descartar e mudar', 'Missa de domingo'], [null, null]]) await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', cols: pub() }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.fill('#ce-name', 'Missa de domingo (mudada)'); await sleep(200);
      await page.click('#ce-aud button[data-v="cancioneiro"]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
      const opts = await page.evaluate(() => [...document.querySelectorAll('#app-dlg-list button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
      if (!(opts.length === 2 && /^Guardar e mudar/.test(opts[0]) && /^Descartar e mudar/.test(opts[1]))) { bad.push('com alterações: opções ' + JSON.stringify(opts)); return; }
      if (!choice) {
        await page.click('#app-dlg-cancel'); await sleep(400);
        const c = await col(page, 'demo1');
        if (c.audience !== 'coro' || c.published !== true || c.title !== 'Missa de domingo') bad.push('com alterações, Cancelar mudou a folha: ' + JSON.stringify({ a: c.audience, p: c.published, t: c.title }));
        if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) bad.push('com alterações, Cancelar fechou a edição');
        return;
      }
      await page.locator('#app-dlg-list button').filter({ hasText: choice }).first().click(); await sleep(900);
      await after(page, choice, title, choice.startsWith('Guardar') ? /Folha guardada — por publicar \(mudou o público\)/ : /Público mudado — folha por publicar/);
    });
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await page.click('#ce-aud button[data-v="cancioneiro"]'); await sleep(400);
      if (await page.evaluate(() => document.querySelector('#app-dlg').open)) bad.push('folha por publicar: pediu confirmação ao mudar o público');
      if (!(await page.evaluate(() => document.querySelector('#col-ed').open))) bad.push('folha por publicar: mudar o público fechou a edição');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-69', 'Ordem das estrofes em «Editar nesta folha» (v222): #cl-sts li[data-k] com .cl-mv ↑/↓ (↑ da 1.ª e ↓ da última desativados; não mexem no checkbox); outra ordem = versão (.col-edited) gravada pela ordem mostrada; reabrir mostra a ordem da versão; Repor original repõe a ordem', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo2' }, async ({ page }) => {
    const SL = 'amazing_grace', K = 'demo2/' + SL;
    // data-k é a posição mostrada: a estrofe identifica-se pelo texto
    const keys = () => page.evaluate(() => [...document.querySelectorAll('#cl-sts li[data-k]')].map(l => ({ k: l.querySelector('.cl-st')?.textContent.trim().slice(0, 40), on: l.querySelector('input').checked, up: l.querySelector('[data-mv="-1"]')?.disabled, down: l.querySelector('[data-mv="1"]')?.disabled })));
    const openLyr = async () => {
      if (!(await vis(page, `#ce-rows li[data-key="${SL}"] .ce-acts button[data-act="lyr"]`))) { await page.click(`#ce-rows li[data-key="${SL}"] a`); await sleep(300); }
      await page.click(`#ce-rows li[data-key="${SL}"] .ce-acts button[data-act="lyr"]`);
      await page.waitForSelector('#cl-ed[open] #cl-sts li[data-k]', { timeout: 8000 }).catch(() => {}); await sleep(200);
    };
    const mark = () => page.evaluate(sl => !!document.querySelector(`#ce-rows li[data-key="${sl}"] small.col-edited`), SL);
    await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
    await openLyr();
    const k0 = await keys();
    if (k0.length < 2) return 'menos de 2 estrofes em #cl-sts li[data-k]: ' + k0.length;
    if (!k0[0].up || k0[0].down) return '1.ª estrofe: ↑ devia estar desativado e ↓ ativo';
    if (!k0[k0.length - 1].down) return 'última estrofe: ↓ devia estar desativado';
    if (!k0.every(x => x.on)) return 'estrofes não começam todas marcadas';
    // desmarcar a 2.ª e movê-la para cima: leva o estado (desmarcada)
    await page.locator('#cl-sts li[data-k] input').nth(1).uncheck();
    await page.locator('#cl-sts li[data-k]').nth(1).locator('[data-mv="-1"]').click(); await sleep(200);
    let k1 = await keys();
    if (k1[0].k !== k0[1].k || k1[1].k !== k0[0].k) return 'mover ↑ não trocou a ordem: ' + k1.map(x => x.k).join(',');
    if (k1[0].on !== false || k1[1].on !== true) return 'mover mexeu nos checkboxes: ' + JSON.stringify(k1.map(x => x.on));
    // voltar a marcar: ordem trocada com todas marcadas → versão
    await page.locator('#cl-sts li[data-k] input').nth(0).check();
    await page.click('#cl-save'); await sleep(400);
    if (!(await mark())) return 'ordem diferente do original não marcou «editado nesta folha»';
    await page.click('#ce-save'); await sleep(900);
    const v = await page.evaluate(k => JSON.parse(localStorage.getItem('cancioneiro.demo.collyr') || '{}')[k] || null, K);
    if (!v || v.length !== k0.length) return 'versão gravada: ' + JSON.stringify(v)?.slice(0, 80);
    // reabrir: pela ordem da versão
    await page.click('#col-mode'); await sleep(500); await openLyr();
    const k2 = await keys();
    if (k2[0].k !== k0[1].k) return 'ao reabrir a ordem não é a da versão: ' + k2.map(x => x.k).join(',');
    // Repor original repõe a ordem
    await page.click('#cl-reset'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok'); await sleep(400);
    if (await mark()) return 'depois de Repor a marca continua';
    await openLyr();
    const k3 = await keys();
    if (k3.map(x => x.k).join() !== k0.map(x => x.k).join()) return 'Repor não repôs a ordem: ' + k3.map(x => x.k).join(',');
    return true;
  }), { sev: 'média' });
  await t('FUN-70', 'Coros & Companhia (v226, ?demo): ave_verum_corpus tem a secção «Ouvir» (.rec-out a.rec-link target=_blank rel=noopener, https) e o chip da fonte; o livro (#/lista/livro-cc) está na gaveta do Coro e não na do Cancioneiro', async () => {
    const bad = [];
    await withApp({ perfil: 'coro', hash: '#/cantico/ave_verum_corpus' }, async ({ page }) => {
      await page.waitForSelector('#song h1', { timeout: 8000 }).catch(() => {});
      const r = await page.evaluate(() => { const a = [...document.querySelectorAll('#song .rec-out a.rec-link')]; return { h2: document.querySelector('#song .rec-out h2')?.textContent.trim(), links: a.map(x => ({ href: x.getAttribute('href'), t: x.target, rel: x.rel })), chip: [...document.querySelectorAll('#song .src-chip')].map(x => x.textContent.trim()) }; });
      if (r.h2 !== 'Ouvir') bad.push('sem secção «Ouvir»');
      if (!r.links.length) bad.push('sem a.rec-link');
      for (const l of r.links) { if (!/^https:\/\//.test(l.href || '')) bad.push('ligação sem https: ' + l.href); if (l.t !== '_blank' || !/noopener/.test(l.rel)) bad.push('ligação sem target=_blank/rel=noopener'); }
      if (!r.chip.includes('Coros & Companhia')) bad.push('chip da fonte: ' + r.chip.join(', '));
      await page.evaluate(() => { location.hash = '#/'; }); await page.waitForSelector('#btn-menu', { state: 'visible', timeout: 5000 }).catch(() => {}); await sleep(300); // ☰ só na página inicial
      await page.click('#btn-menu'); await sleep(500);
      if (!(await count(page, 'a[href="#/lista/livro-cc"]'))) bad.push('Coro: o livro não está na gaveta');
    });
    await withApp({ perfil: 'cancioneiro' }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(500);
      if (await count(page, 'a[href="#/lista/livro-cc"]')) bad.push('Cancioneiro: o livro aparece na gaveta');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-63', 'Gestão e grupos (v209, Gestor; v280 grupos em #/bo/grupos e fora de #/gestao; v281 itens em <details>): .adm-groups por utilizador em #/gestao; em #/bo/grupos li[data-group] (g1..g5), .grp-ren e .grp-del; #grp-add com nome obrigatório e único sem distinguir maiúsculas; Retirar pede os grupos destino', () => withApp({ perfil: 'gestor', hash: '#/gestao' }, async ({ page }) => {
    await page.waitForSelector('.adm-groups', { timeout: 10000 }).catch(() => {});
    const nUsers = await page.evaluate(() => document.querySelectorAll('.adm-groups').length);
    if (await count(page, '#grp-add')) return '#/gestao ainda tem a secção Grupos (v280: só em #/bo/grupos)';
    await page.evaluate(() => { location.hash = '#/bo/grupos'; }); // v280: os grupos passaram para Gestão → Grupos
    await page.waitForSelector('li[data-group]', { timeout: 10000 }).catch(() => {});
    const r = await page.evaluate(n => ({ users: n, groups: [...document.querySelectorAll('li[data-group]')].map(l => l.dataset.group + (l.querySelector('.grp-ren') && l.querySelector('.grp-del') ? '' : '!')) }), nUsers);
    if (!r.users) return 'sem .adm-groups nos utilizadores';
    if (r.groups.join() !== 'g1,g2,g3,g4,g5') return 'grupos: ' + r.groups.join();
    const sub = '#grp-add button[type=submit]';
    if (!(await page.evaluate(q => document.querySelector(q).disabled, sub))) return 'Acrescentar grupo ativo sem nome';
    await page.fill('#grp-name', 'liceus'); await sleep(200); await page.click(sub); await sleep(600);
    const err = await page.evaluate(() => (document.querySelector('#app-dlg[open]')?.textContent || '') + (document.querySelector('.toast')?.textContent || '') + (document.querySelector('#gestao, .admin')?.textContent || ''));
    if (!/Já existe um grupo com esse nome/.test(err)) return 'nome repetido (maiúsculas) aceite ou sem aviso';
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(300); }
    await page.fill('#grp-name', 'Grupo novo de teste'); await page.click(sub); await sleep(800);
    const n = await page.evaluate(() => [...document.querySelectorAll('li[data-group]')].filter(l => /Grupo novo de teste/.test(l.textContent)).length);
    if (n !== 1) return 'grupo novo não apareceu';
    await openFold(page, 'li[data-group="g5"]');
    await page.click('li[data-group="g5"] .grp-del'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
    const t1 = await page.evaluate(() => document.querySelector('#app-dlg[open]')?.textContent || '');
    if (!/Retirar o grupo «Fraternidade»/.test(t1)) return 'Retirar: ' + t1.slice(0, 60);
    if ((await dlgSw(page)).some(x => x.g === 'g5')) return 'a escolha de destino inclui o próprio grupo';
    await page.click('#app-dlg .switch-row[data-g="g1"]'); await sleep(200); await page.click('#app-dlg-ok'); await sleep(800);
    if (await page.evaluate(() => !!document.querySelector('li[data-group="g5"]'))) return 'o grupo não foi retirado';
    return true;
  }), { sev: 'média' });

  await t('FUN-67', 'PDF da folha a preto (v256, modelo da Missa; antes v214 com a cor do público; v257 também os rótulos das partituras): em todas as páginas (letras e partituras, opções por omissão), em qualquer perfil e público, só preto (e cinzento da numeração); nem #1f6aa8 (--folha-coro) nem #0e7f58 (--folha-cancioneiro) (cores lidas com pdfjs getOperatorList)', async () => {
    const bad = [], ev = [];
    const colorsOf = async (perfil, id) => withApp({ perfil, hash: '#/lista/colecao-' + id, isMobile: false, hasTouch: false }, async ({ page }) => {
      await page.waitForSelector('#col-share'); await page.click('#col-share'); await sleep(500);
      await page.locator('#app-dlg-list button').filter({ hasText: /Gerar PDF/ }).first().click(); await sleep(500);
      if (await page.evaluate(() => !!document.querySelector('#app-dlg[open] #pdf-o-chords'))) { await page.click('#app-dlg-ok'); await pdfPick(page); }
      await page.waitForSelector('#pdfpages canvas', { timeout: 30000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await page.click('#pdf-download'); const d = await dl;
      if (!d) return null;
      const b64 = fs.readFileSync(await d.path()).toString('base64');
      return page.evaluate(async b => {
        const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
        const O = lib.OPS, out = new Set();
        const hex = a => typeof a === 'string' ? a.toLowerCase() : '#' + [...a].slice(0, 3).map(v => Math.round((v <= 1 ? v * 255 : v)).toString(16).padStart(2, '0')).join('');
        for (let p = 1; p <= doc.numPages; p++) { const ol = await (await doc.getPage(p)).getOperatorList(); // v257: também as páginas das partituras (rótulos a preto)
        ol.fnArray.forEach((f, i) => { if ([O.setFillRGBColor, O.setStrokeRGBColor].includes(f)) out.add(hex(ol.argsArray[i].length === 1 ? ol.argsArray[i][0] : ol.argsArray[i])); }); }
        return [...out];
      }, b64);
    });
    const OK = new Set(['#000000', '#737373']);
    for (const [perfil, id] of [['maestro', 'demo1'], ['maestro', 'demo2'], ['gestor', 'demo1'], ['gestor', 'demo2']]) {
      const cs = await colorsOf(perfil, id);
      if (!cs) { bad.push(`${perfil}/${id}: sem PDF`); continue; }
      ev.push(`${perfil}/${id}: ${cs.join(' ') || '(só a cor por omissão)'}`);
      const other = cs.filter(c => !OK.has(c)); if (other.length) bad.push(`${perfil}/${id}: cores além do preto: ${other.join(' ')}`);
    }
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' | ') } : { pass: ev.join(' | ') };
  }, { sev: 'baixa' });

  // ---- v150: endereços partilhados guardados no telemóvel ----
  await t('SHR-01', 'Folha partilhada: a lista traz a letra de todos os cânticos (sem acordes) e fica guardada em cancioneiro.partilhados', () => withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li' }, async ({ page }) => {
    await sleep(500);
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('cancioneiro.partilhados') || '{}'));
    const e = st.demoC_demo1;
    if (!e || !Array.isArray(e.songs) || !e.songs.length) return 'nada guardado para a folha: ' + Object.keys(st).join(',');
    const chords = e.songs.filter(x => JSON.stringify(x.lyrics).match(/\[[A-G][^\]]*\]/));
    return chords.length ? 'guardado com acordes: ' + chords.map(x => x.slug).join(',') : { pass: e.songs.length + ' cânticos guardados' };
  }));
  await t('SHR-02', 'Folha partilhada: abrir um cântico não pede nada à rede (vem da memória) e abre sem rede', () => withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li' }, async ({ page, ctx }) => {
    await page.evaluate(() => { window.__calls = 0; const f = window.fetch; window.fetch = (...a) => { window.__calls++; return f(...a); }; });
    await ctx.setOffline(true);
    await page.locator('#rows li a').filter({ hasText: /Veni Creator/i }).first().click(); await sleep(800);
    const ok = /Veni Creator/i.test(await txt(page, '#song h1')), calls = await page.evaluate(() => window.__calls);
    await ctx.setOffline(false);
    if (!ok) return 'sem rede, o cântico da folha não abriu';
    return calls === 0 || `${calls} pedidos ao abrir o cântico`;
  }));
  await t('SHR-03', 'Folha partilhada sem rede depois de recarregar (service worker + armazenamento)', () => withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li', sw: true, isMobile: false, hasTouch: false }, async ({ page, ctx }) => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('#rows li', { timeout: 10000 }); await sleep(800);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' }).catch(() => {});
    await page.waitForSelector('#rows li', { timeout: 12000 }).catch(() => {});
    const list = /Veni Creator/i.test(await txt(page, '#rows'));
    await page.evaluate(() => { location.hash = '#/p/demoC_demo1/salve_regina'; }); await sleep(1000);
    const song = /Salve Regina/i.test(await txt(page, '#song h1'));
    await ctx.setOffline(false);
    return list && song || `sem rede após recarregar: lista ${list}, cântico ${song}`;
  }), { sev: 'média' });
  await t('SHR-04', 'Partilhas expiradas são apagadas do armazenamento ao abrir', () => withApp({ q: 'semconta', hash: '#/p/demoC_demo1', wait: '#rows li', storage: { 'cancioneiro.partilhados': { velho_token_expirado: { expires_at: '2020-01-01T00:00:00Z', list: { items: [] }, songs: [] } } } }, async ({ page }) => {
    await sleep(500);
    const st = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('cancioneiro.partilhados') || '{}')));
    return !st.includes('velho_token_expirado') || 'entrada expirada continua guardada';
  }), { sev: 'baixa' });
  await t('SHR-05', 'Cântico partilhado sozinho também fica guardado e abre sem rede', () => withApp({ q: 'semconta', hash: '#/p/demo_salve_regina', wait: '#song h1' }, async ({ page, ctx }) => {
    const st = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('cancioneiro.partilhados') || '{}')));
    if (!st.includes('demo_salve_regina')) return 'não guardado: ' + st.join(',');
    await ctx.setOffline(true);
    await page.evaluate(() => { location.hash = '#/'; }); await sleep(300);
    await page.evaluate(() => { location.hash = '#/p/demo_salve_regina'; }); await sleep(800);
    const ok = /Salve Regina/i.test(await txt(page, '#song h1'));
    await ctx.setOffline(false);
    return ok || 'sem rede não abriu';
  }), { sev: 'média' });
  await t('SHR-06', 'Preferidos: letras descarregadas ao abrir, como as folhas (modo real simulado)', () => withApp({ real: { rest: tb => tb.startsWith('favorites') ? { body: [{ slug: 'de_colores' }, { slug: 'santa_lucia' }] } : null }, wait: '#rows li a', timeout: 20000, settle: 7000 }, async ({ calls }) => {
    // v238+: as letras vêm em lote (op songs, calls «songs:a,b»), ou uma a uma (op song)
    const got = [...calls.filter(c => c.startsWith('song:')).map(c => c.slice(5)), ...calls.filter(c => c.startsWith('songs:')).flatMap(c => c.slice(6).split(','))].filter(Boolean);
    const miss = ['de_colores', 'santa_lucia'].filter(x => !got.includes(x));
    return miss.length ? `letras não pedidas: ${miss.join(', ')} (pedidos: ${got.join(',') || 'nenhum'})` : { pass: 'pedidas: ' + got.join(', ') };
  }), { sev: 'média' });

  // ===================== Ligações (na app) =====================
  dim('Ligações e navegação — app', 'média');
  await t('LNK-20', 'Todas as ligações internas (#/…) visíveis no índice, gaveta e cântico abrem um ecrã válido (Maestro; desde v272 o Gestor abre a gestão)', () => withApp({ perfil: 'maestro' }, async ({ page }) => {
    await page.click('#btn-menu'); await sleep(400);
    const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="#/"]')].map(a => a.getAttribute('href')))]);
    const bad = [];
    for (const h of hrefs.slice(0, 60)) {
      await page.evaluate(x => { location.hash = x; }, h); await sleep(250);
      const ok = await page.evaluate(() => !document.querySelector('#view-list').hidden || !document.querySelector('#view-song').hidden || !document.querySelector('#view-admin').hidden);
      if (!ok) bad.push(h);
    }
    return bad.length ? 'sem ecrã: ' + bad.join(', ') : { pass: hrefs.length + ' ligações' };
  }));

  // ===================== Segurança (interface) =====================
  dim('Segurança — interface', 'crítica');
  await t('SEG-40', 'XSS: títulos, autores, letras, rótulos e etiquetas com HTML não executam (lista, pesquisa, cântico, folha, partilha)', () => withApp({ perfil: 'maestro', songs: xssFixture() }, async ({ page }) => {
    const routes = ['#/', '#/cantico/salve_regina', '#/cantico/amazing_grace', '#/lista/colecao-demo1', '#/lista/favoritos', '#/lista/la'];
    for (const h of routes) { await page.evaluate(x => { location.hash = x; }, h); await sleep(400); }
    await page.fill('#search', 'img'); await sleep(900);
    await page.fill('#search', 'Ave'); await sleep(1200);
    await page.evaluate(() => { location.hash = '#/cantico/salve_regina'; }); await sleep(400);
    const sw = page.locator('#song .tr-sec summary'); if (await sw.count()) { await sw.first().click(); await sleep(300); }
    await page.hover('#song').catch(() => {});
    const x = await page.evaluate(() => window.__xss || 0);
    const injected = await page.evaluate(() => document.querySelectorAll('#song img[src="x"], #rows img[src="x"], svg[onload]').length);
    return x === 0 && injected === 0 || `script executado ${x}× / ${injected} elementos injetados`;
  }), { sev: 'crítica' });
  await t('SEG-41', 'XSS: nome de folha e de secção com HTML não executam', () => withApp({ perfil: 'maestro', cols: [{ ...demoCols()[0], title: 'Folha ' + XSS, sections: [{ id: 's1', title: XSS, position: 0 }] }] }, async ({ page }) => {
    await page.click('#btn-menu'); await sleep(400);
    await page.evaluate(() => { location.hash = '#/lista/colecao-demo1'; }); await sleep(600);
    return (await page.evaluate(() => window.__xss || 0)) === 0 || 'script executado';
  }), { sev: 'crítica' });
  await t('SEG-42', 'Letra protegida: copiar, menu de contexto e selecionar texto bloqueados na letra', () => withApp({ perfil: 'coro', hash: '#/cantico/salve_regina' }, async ({ page }) => {
    const r = await page.evaluate(() => {
      const el = document.querySelector('#song p, #song .stanza, #song li') || document.querySelector('#song');
      const evs = ['copy', 'contextmenu', 'selectstart'].map(n => { const e = new Event(n, { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; });
      return evs;
    });
    return r.every(Boolean) || 'não bloqueado: ' + JSON.stringify(r);
  }), { sev: 'baixa' });
  await t('SEG-43', 'Modo ?demo não funciona fora de localhost (só em localhost/127.0.0.1)', () => {
    const js = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    return /const DEMO = \['localhost', '127\.0\.0\.1'\]\.includes\(location\.hostname\)/.test(js) || 'condição do DEMO mudou';
  });
  await t('SEG-44', 'CSP do index.html não bloqueia nada da app em uso normal (modo real simulado)', () => withApp({ real: {}, hash: '#/cantico/salve_regina', wait: '#song h1', timeout: 20000 }, async ({ page, errs }) => {
    const csp = errs.filter(e => /Content Security Policy|CSP/i.test(e));
    return csp.length ? csp.join(' | ') : true;
  }, ), { sev: 'alta' });

  // ===================== Estabilidade =====================
  dim('Estabilidade — interface', 'alta');
  await t('EST-10', 'Sessão longa: 150 navegações sem erros, memória e nós DOM estáveis', () => withApp({ perfil: 'maestro', hash: '#/' }, async ({ page }) => {
    const m = () => page.evaluate(() => ({ heap: performance.memory ? performance.memory.usedJSHeapSize : 0, nodes: document.getElementsByTagName('*').length }));
    const hashes = ['#/', '#/cantico/salve_regina', '#/lista/la', '#/cantico/amazing_grace', '#/lista/favoritos', '#/lista/colecao-demo1', '#/cantico/adoro_te_devote'];
    for (let i = 0; i < 14; i++) { await page.evaluate(x => { location.hash = x; }, hashes[i % hashes.length]); await sleep(80); }
    const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage');
    const a = await m();
    for (let i = 0; i < (full ? 150 : 60); i++) { await page.evaluate(x => { location.hash = x; }, hashes[i % hashes.length]); await sleep(60); }
    await page.evaluate(() => { location.hash = '#/'; }); await sleep(400);
    await cdp.send('HeapProfiler.collectGarbage');
    const b = await m();
    const grow = (b.heap - a.heap) / 1e6;
    const ev = `heap ${Math.round(a.heap / 1e6)} → ${Math.round(b.heap / 1e6)} MB, nós ${a.nodes} → ${b.nodes}`;
    return grow > 15 || b.nodes > a.nodes * 1.5 + 200 ? { warn: ev } : { pass: ev };
  }));
  await t('EST-11', 'Service worker regista-se, guarda a app e abre sem rede (offline)', () => withApp({ perfil: 'coro', sw: true, isMobile: false, hasTouch: false }, async ({ page, ctx }) => {
    const ok = await page.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active).catch(() => false));
    if (!ok) return 'service worker não ficou ativo';
    await page.reload(); await page.waitForSelector('#splash.gone', { state: 'attached' }); await sleep(1500);
    const caches = await page.evaluate(() => caches.keys());
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' }).catch(() => {});
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 15000 }).catch(() => {});
    await sleep(1000);
    const shell = await page.evaluate(() => !!document.querySelector('#view-list') && getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)');
    const rows = await count(page, '#rows li');
    await ctx.setOffline(false);
    return shell ? { pass: `caches ${caches.join(',')}; ${rows} linhas sem rede` } : 'sem rede a app não abre';
  }), { sev: 'alta' });
  await t('EST-12', 'Service worker: ao mudar de versão apaga as caches antigas (exceto cancioneiro-media)', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    return /ks\.filter\(k => k !== CACHE && k !== 'cancioneiro-media'\)\.map\(k => caches\.delete\(k\)\)/.test(sw) && /skipWaiting/.test(sw) && /clients\.claim/.test(sw) || 'activate do sw.js mudou';
  });
  await t('EST-13', 'localStorage corrompido não impede a app de abrir', () => withApp({ perfil: 'coro', storage: { 'cancioneiro.prefs': '{nao-json', 'cancioneiro.songs.v2': '[[[', 'cancioneiro.favs.demo': 'x', 'cancioneiro.perfil.demo': '{' } }, async ({ page }) => {
    await page.waitForSelector('#rows li a', { timeout: 8000 }).catch(() => {});
    return (await count(page, '#rows li a')) > 0 || 'índice vazio com localStorage corrompido';
  }), { sev: 'média' });

  // ===================== Resiliência (modo real, Supabase simulado) =====================
  dim('Resiliência', 'alta');
  await t('RES-01', 'Supabase em baixo, com sessão guardada: a capa sai e há mensagem (não fica presa)', () => withApp({ real: { down: true }, wait: false, settle: 0, allowErrors: true }, async ({ page }) => {
    const t0 = Date.now();
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 16000 }).catch(() => {});
    const ms = Date.now() - t0;
    await sleep(2500);
    const gone = await page.evaluate(() => document.querySelector('#splash').classList.contains('gone'));
    const msg = await page.evaluate(() => (document.querySelector('#status')?.textContent || '') + ' ' + (document.querySelector('#login-msg')?.textContent || ''));
    if (!gone) return 'presa na capa verde';
    return msg.trim() ? { pass: `${ms} ms; «${msg.trim().slice(0, 80)}»` } : { warn: `capa saiu em ${ms} ms mas sem mensagem para a pessoa` };
  }));
  await t('RES-02', 'Supabase lento (7 s por pedido): a app abre com a sessão guardada em ≤ 12 s', () => withApp({ real: { slowMs: 7000 }, wait: false, settle: 0, allowErrors: true }, async ({ page }) => {
    const t0 = Date.now();
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 20000 }).catch(() => {});
    const ms = Date.now() - t0;
    return ms <= 12000 ? { pass: ms + ' ms' } : `${ms} ms até sair da capa`;
  }), { sev: 'média' });
  await t('RES-03', 'Função conteudo com erro 500 ao abrir um cântico: mensagem no cântico, sem erro JS', () => withApp({ real: { conteudo: op => op === 'song' ? { status: 500, body: { error: 'falha simulada' } } : null }, hash: '#/cantico/salve_regina', wait: '#song h1', timeout: 20000 }, async ({ page }) => {
    await sleep(1500);
    const s = await txt(page, '#song');
    return /não foi possível|erro|tente|ligação/i.test(s) ? { pass: s.split('\n').find(l => /possível|erro|tente|ligação/i.test(l)) } : 'sem mensagem: ' + s.slice(0, 120);
  }));
  await t('RES-04', 'Limite de uso (429): a mensagem do servidor chega à pessoa', () => withApp({ real: { conteudo: op => op === 'song' ? { status: 429, body: { error: 'limite', message: 'Atingiu o limite de uso por agora. Tente de novo mais tarde.' } } : null }, hash: '#/cantico/salve_regina', wait: '#song h1', timeout: 20000 }, async ({ page }) => {
    await sleep(1500);
    return /limite/i.test(await txt(page, '#song')) || 'mensagem de limite não aparece: ' + (await txt(page, '#song')).slice(0, 120);
  }));
  await t('RES-05', 'Sessão expirada (401 e renovação recusada): não fica em ciclo, mostra entrada ou mensagem', () => withApp({ real: { refreshFail: true, rest: tb => tb === 'songs' ? { status: 401, body: { message: 'JWT expired' } } : null, conteudo: () => ({ status: 401, body: { error: 'sem acesso' } }) }, wait: false, settle: 0, allowErrors: true }, async ({ page, calls }) => {
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 16000 }).catch(() => {});
    await sleep(4000);
    const n = calls.length;
    await sleep(3000);
    const loop = calls.length - n;
    const login = await vis(page, '#view-login');
    const msg = await page.evaluate(() => document.querySelector('#status')?.textContent || '');
    if (loop > 10) return `${loop} pedidos em 3 s (ciclo de renovação)`;
    return login || msg ? { pass: login ? 'ecrã de entrada' : msg.slice(0, 80) } : { warn: 'sem ecrã de entrada nem mensagem' };
  }));
  await t('RES-06', 'Partitura indisponível (armazenamento 403): mensagem «Não foi possível abrir a partitura»', () => withApp({ real: { conteudo: op => op === 'file' ? { status: 500, body: { error: 'ficheiro indisponível' } } : null }, hash: '#/cantico/adoro_te_devote/partitura', wait: false, settle: 6000, allowErrors: true }, async ({ page }) => {
    const s = await txt(page, '#pdfpages');
    return /não foi possível|indisponível/i.test(s) || 'sem mensagem: «' + s.slice(0, 100) + '»';
  }));
  await t('RES-07', 'Sem rede a meio: marcar preferido repõe o estado e avisa', () => withApp({ real: { rest: (tb, req) => tb.startsWith('favorites') && req.method() !== 'GET' ? { status: 503, body: { message: 'sem rede' } } : null }, hash: '#/cantico/de_colores', wait: '#song h1', timeout: 20000 }, async ({ page }) => {
    await sleep(800);
    const before = await page.getAttribute('#btn-fav', 'aria-pressed');
    await page.click('#btn-fav'); await sleep(1200);
    const after = await page.getAttribute('#btn-fav', 'aria-pressed');
    const alert = await page.evaluate(() => document.querySelector('#app-dlg').open ? document.querySelector('#app-dlg-msg').textContent : '');
    if (after !== before) return `ficou ${after} sem gravar no servidor`;
    return alert ? { pass: alert.slice(0, 80) } : { warn: 'repôs mas sem aviso' };
  }), { sev: 'média' });
  await t('RES-08', 'Dados incompletos (sem autor, letra vazia, sem ficheiros, número em falta) não partem a app', () => withApp({ perfil: 'coro', songs: [...fixture, { ...fixture[0], slug: 'incompleto', title: 'Incompleto', author: null, lyrics: [], translation: null, files: null, tags: null, sources: [], number: null }, { ...fixture[1], slug: 'sem_linhas', title: 'Sem linhas', lyrics: [{ type: 'verse', lines: [] }], files: [{ kind: 'score', label: null, path: null }] }], hash: '#/cantico/incompleto' }, async ({ page }) => {
    await sleep(800);
    await page.evaluate(() => { location.hash = '#/cantico/sem_linhas'; }); await sleep(800);
    await page.evaluate(() => { location.hash = '#/'; }); await sleep(500);
    await page.fill('#search', 'Incompleto'); await sleep(800);
    return (await count(page, '#rows li')) > 0 || 'não encontra o cântico incompleto';
  }), { sev: 'média' });
  if (full) {
    await t('RES-09', 'Sessão guardada sem Supabase e sem cópia da lista: mensagem em vez de ecrã vazio', () => withApp({ real: { rest: tb => tb === 'songs' ? { status: 503, body: { message: 'indisponível' } } : null }, wait: false, settle: 0, allowErrors: true }, async ({ page }) => {
      await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 16000 }).catch(() => {});
      await sleep(3000);
      const s = await page.evaluate(() => document.querySelector('#status')?.textContent || '');
      return s.trim() ? { pass: s.slice(0, 80) } : { warn: 'lista vazia sem mensagem' };
    }));
  }

  await t('RES-10', 'Voltar à app depois de > 5 min em segundo plano recarrega cânticos, preferidos e folhas; antes dos 5 min não (modo real simulado) (v194)', () => withApp({ real: {}, wait: '#rows li a', timeout: 20000, settle: 1500 }, async ({ page, calls }) => {
    const n = () => calls.filter(c => /\/rest\/v1\/(songs|favorites|collections)/.test(c)).length;
    const show = () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    const n0 = n(); await show(); await sleep(1000);
    if (n() !== n0) return 'recarregou logo (antes dos 5 min)';
    await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 6 * 60e3; }); // 6 min depois
    await show(); await sleep(2000);
    const got = calls.slice(n0).filter(c => /\/rest\/v1\/(songs|favorites|collections)/.test(c)).map(c => c.match(/\/rest\/v1\/(\w+)/)[1]);
    const miss = ['songs', 'favorites', 'collections'].filter(x => !got.includes(x));
    return miss.length ? 'depois de 6 min não recarregou: ' + miss.join(', ') : { pass: 'recarregou ' + [...new Set(got)].join(', ') };
  }), { sev: 'média' });

  await t('RES-12', 'Guardar a folha falha (v218, modo real simulado, rpc save_collection → 500): em «Guardar», «Guardar e despublicar» e ao mudar o público (v220, «Não foi possível mudar: …») a edição (#col-ed) fica aberta com o erro em #ce-msg e não há nenhum update de collections (published fica)', async () => {
    const bad = [];
    const CID = '00000000-0000-4000-8000-00000000f0f1';
    const colRow = { id: CID, title: 'Folha real simulada', audience: 'coro', duration: '1w', expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: 'teste@example.invalid', published: true,
      songs: [{ song_slug: 'salve_regina', position: 0, no_chords: false, no_scores: false, edit: null }], sections: [], groups: [] };
    for (const via of ['Guardar', 'Guardar e despublicar', 'Mudar o público']) await withApp({ real: { role: 'maestro', rest: (tb, req) => {
      if (tb.startsWith('rpc/save_collection')) return { status: 500, body: { message: 'falha simulada', code: 'XX000' } };
      if (tb.startsWith('rpc/my_groups')) return { body: [{ group_id: '00000000-0000-4000-8000-0000000000a1', asked: true }] }; // o Maestro num grupo: sem isto a folha só aparecia por corrida (antes de my_groups chegar)
      if (tb.startsWith('collections') && req.method() === 'GET') return { body: [colRow] };
      return null;
    } }, hash: '#/lista/colecao-' + CID, wait: '#col-mode', timeout: 20000, allowErrors: true }, async ({ page, calls }) => {
      await page.click('#col-mode'); await sleep(600);
      if (via !== 'Mudar o público') { await page.fill('#ce-name', 'Folha real simulada (mudada)'); await sleep(200); }
      const n0 = calls.length;
      if (via === 'Guardar') await page.click('#ce-save');
      else if (via === 'Mudar o público') { // v220: sem alterações → confirmação «Mudar» e grava logo
        await page.click('#ce-aud button[data-v="cancioneiro"]'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {}); await page.click('#app-dlg-ok');
      }
      else {
        await page.click('#ce-unpub'); await page.waitForSelector('#app-dlg[open]', { timeout: 3000 }).catch(() => {});
        await page.locator('#app-dlg-list button').filter({ hasText: 'Guardar e despublicar' }).first().click();
      }
      await sleep(1500);
      const after = calls.slice(n0);
      if (!after.some(c => /rpc\/save_collection/.test(c))) bad.push(`${via}: a app não chamou rpc/save_collection`);
      const r = await page.evaluate(() => ({ open: document.querySelector('#col-ed').open, msg: document.querySelector('#ce-msg')?.textContent.trim() || '' }));
      if (!r.open) bad.push(`${via}: a edição fechou depois do erro`);
      if (!r.msg) bad.push(`${via}: sem erro em #ce-msg`);
      else if (via === 'Mudar o público' && !/^Não foi possível mudar/.test(r.msg)) bad.push(`${via}: #ce-msg «${r.msg.slice(0, 60)}» (esperado «Não foi possível mudar: …»)`);
      const upd = after.filter(c => /^PATCH \/rest\/v1\/collections/.test(c));
      if (upd.length) bad.push(`${via}: houve update de collections (${upd.join(', ')})`);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('RES-11', 'Lista de cânticos recusada pelo servidor (42501) com cópia guardada: a app mostra o aviso «Não foi possível atualizar a lista…» em vez de ficar calada (v195)', () => withApp({ real: { rest: tb => tb === 'songs' ? { status: 401, body: { code: '42501', message: 'permission denied for table songs' } } : null }, storage: { 'cancioneiro.songs.v2': fixture.map(({ lyrics, translation, lyrics_edit, ...x }) => ({ ...x, has_translation: !!translation, is_edited: false })) }, wait: false, settle: 0, allowErrors: true }, async ({ page }) => {
    await page.waitForSelector('#splash.gone', { state: 'attached', timeout: 16000 }).catch(() => {});
    const seen = await page.waitForFunction(() => /Não foi possível atualizar a lista/.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 12000 }).then(() => true).catch(() => false);
    return seen || 'sem aviso quando a lista não atualiza';
  }), { sev: 'alta' });

  // ===================== Escalabilidade / desempenho =====================
  dim('Escalabilidade e desempenho — interface', 'média');
  const big = bigFixture(2000);
  await t('ESC-10', 'Índice com 2000 cânticos: abre e desenha em tempo razoável', () => withApp({ perfil: 'coro', songs: big, settle: 0 }, async ({ page, loadMs }) => {
    await page.waitForSelector('#rows li a', { timeout: 15000 });
    const n = await count(page, '#rows li');
    const long = await page.evaluate(() => new Promise(r => { let tot = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => tot += e.duration)).observe({ type: 'longtask', buffered: true }); } catch (e) {} setTimeout(() => r(tot), 300); }));
    const ev = `${n} linhas, abriu em ${loadMs} ms (inclui capa de 2 s), tarefas longas ${Math.round(long)} ms`;
    return loadMs > 6000 ? { warn: ev } : { pass: ev };
  }));
  await t('ESC-11', 'Pesquisa em 2000 cânticos: resposta < 400 ms por tecla', () => withApp({ perfil: 'coro', songs: big }, async ({ page }) => {
    const ms = await page.evaluate(async () => {
      const inp = document.querySelector('#search'); const out = [];
      for (const q of ['c', 'ca', 'can', 'cant', 'cânt', 'teste 19']) { const t0 = performance.now(); inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); out.push(performance.now() - t0); }
      return out;
    });
    const max = Math.max(...ms);
    return max < 400 ? { pass: 'máx. ' + Math.round(max) + ' ms' } : { warn: 'máx. ' + Math.round(max) + ' ms: ' + ms.map(Math.round).join(', ') };
  }));
  await t('ESC-12', 'Métricas de carregamento (FCP, LCP, CLS) no telemóvel', () => withApp({ perfil: 'coro', settle: 300 }, async ({ page }) => {
    const m = await page.evaluate(() => new Promise(r => {
      const o = { fcp: 0, lcp: 0, cls: 0 };
      try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.name === 'first-contentful-paint') o.fcp = e.startTime; })).observe({ type: 'paint', buffered: true }); } catch (e) {}
      try { new PerformanceObserver(l => l.getEntries().forEach(e => o.lcp = e.startTime)).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
      try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) o.cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
      setTimeout(() => r(o), 500);
    }));
    const ev = `FCP ${Math.round(m.fcp)} ms, LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)} (local, sem rede real)`;
    return m.cls > 0.1 || m.fcp > 1800 ? { warn: ev } : { pass: ev };
  }), { sev: 'baixa' });

  // ===================== Usabilidade e acessibilidade =====================
  dim('Usabilidade e acessibilidade', 'média');
  const screens = [['índice', { perfil: 'maestro' }], ['cântico', { perfil: 'maestro', hash: '#/cantico/salve_regina' }], ['folha', { perfil: 'maestro', hash: '#/lista/colecao-demo1' }], ['gestão', { perfil: 'gestor', hash: '#/gestao' }], ['folha-edição', { perfil: 'maestro', hash: '#/lista/colecao-demoE', open: '#col-mode' }]];
  await t('USA-10', 'Alvos de toque ≥ 44×44 px (botões e ligações visíveis)', async () => {
    const small = [];
    for (const [name, o] of screens) await withApp(o, async ({ page }) => {
      const s = await page.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button], input, select')].filter(e => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width && r.height && st.visibility !== 'hidden' && r.top < innerHeight && r.bottom > 0 && !e.closest('[hidden]'); })
        .map(e => { const r = e.getBoundingClientRect(); let w = r.width, h = r.height;
          // área de toque alargada por ::after (position:absolute com inset negativo), como nos segmentados e botões pequenos
          const a = getComputedStyle(e, '::after');
          if (a.content !== 'none' && a.position === 'absolute') { const px = v => parseFloat(v) || 0; w = Math.max(w, w - px(a.left) - px(a.right), px(a.width)); h = Math.max(h, h - px(a.top) - px(a.bottom), px(a.height)); } // inset negativo ou tamanho próprio (ex.: height: var(--hit))
          // campo dentro de uma caixa maior que recebe o toque (ex.: pesquisa): conta a caixa
          if (e.tagName === 'INPUT' && e.parentElement) { const pr = e.parentElement.getBoundingClientRect(); w = Math.max(w, pr.width); h = Math.max(h, pr.height); }
          return { id: e.id || e.className.baseVal || e.className || ((e.parentElement?.closest('[id]')?.id || '') + '>' + e.tagName.toLowerCase()), w: Math.round(w), h: Math.round(h), inl: getComputedStyle(e).display === 'inline' }; })
        .filter(x => (x.w < 44 || x.h < 44) && !x.inl && !/^#\//.test(x.id)));
      for (const x of s) small.push(`${name}: ${String(x.id).slice(0, 30)} ${x.w}×${x.h}`);
    });
    // exceções decididas pela sessão principal (tests/baseline.json → tapExceptions): botões de 40 px e linhas densas de 32 px
    const exc = JSON.parse(fs.readFileSync(path.join(TESTS, 'baseline.json'), 'utf8')).tapExceptions || {};
    const uniq = [...new Set(small)].filter(x => !Object.keys(exc).some(k => x.includes(': ' + k + ' ')));
    return uniq.length ? { warn: `${uniq.length} alvos < 44 px: ${uniq.slice(0, 12).join('; ')}` } : { pass: 'exceções aceites: ' + Object.keys(exc).join(', ') };
  });
  await t('USA-11', 'Ecrãs pequenos (320 px) e paisagem: sem deslocamento horizontal', async () => {
    const bad = [];
    for (const vp of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
      for (const [name, o] of [...screens, ['partilhado', { q: 'semconta', hash: '#/p/demo_salve_regina', wait: '#song h1' }]]) await withApp({ ...o, viewport: vp }, async ({ page }) => {
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (ov > 1) bad.push(`${name} ${vp.width}×${vp.height}: +${ov} px`);
        // diálogos abertos também cabem
        if (name === 'índice') { await page.click('#btn-perfil'); await sleep(300); const d = await page.evaluate(() => { const r = document.querySelector('dialog[open]')?.getBoundingClientRect(); return r ? r.right - innerWidth : 0; }); if (d > 1) bad.push(`perfil ${vp.width}: diálogo sai ${d} px`); }
      });
    }
    return bad.length ? bad.join('; ') : true;
  });
  await t('USA-12', 'Contraste de texto (WCAG AA 4.5:1) no índice e no cântico, claro e escuro, nos 4 perfis (cores por perfil desde v203); folha e edição', async () => {
    const bad = [];
    const PERFIS4 = ['cancioneiro', 'coro', 'maestro', 'gestor'];
    const cs = [...PERFIS4.flatMap(p => [[screens[0][0] + '/' + p, { ...screens[0][1], perfil: p }], [screens[1][0] + '/' + p, { ...screens[1][1], perfil: p }]]), screens[2], screens[4]];
    for (const scheme of ['light', 'dark']) for (const [name, o] of cs) await withApp({ ...o, scheme }, async ({ page }) => {
      const r = await page.evaluate(() => {
        const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
        const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
        // fundo efetivo: o primeiro antepassado opaco; no body conta também o ::before (folha em edição: fundo branco por cima do verde)
        const bgOf = el => { for (let e = el; e; e = e.parentElement) { const st = getComputedStyle(e);
          if (e === document.body) { const b = getComputedStyle(e, '::before'); const bc = parse(b.backgroundColor); if (b.content !== 'none' && bc && bc.a > 0.9) return bc; }
          if (st.backgroundImage && st.backgroundImage !== 'none') return 'img'; const c = parse(st.backgroundColor); if (c && c.a > 0.9) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
        const out = [];
        for (const el of document.querySelectorAll('body *')) {
          if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
          const rc = el.getBoundingClientRect(); if (!rc.width || rc.top > innerHeight || rc.bottom < 0 || el.closest('[hidden],dialog:not([open]),.drawer:not(.open),#splash')) continue;
          const st = getComputedStyle(el); if (st.visibility === 'hidden' || +st.opacity < 0.5) continue;
          const fg = parse(st.color), bg = bgOf(el); if (!fg || bg === 'img') continue;
          const L1 = lum(fg), L2 = lum(bg), cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          const big = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && +st.fontWeight >= 700);
          if (cr < (big ? 3 : 4.5)) out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} «${el.textContent.trim().slice(0, 18)}» ${cr.toFixed(2)}`);
        }
        return [...new Set(out)];
      });
      for (const x of r) bad.push(`${name}/${scheme}: ${x}`);
    });
    return bad.length ? { warn: `${bad.length} textos abaixo de AA: ${bad.slice(0, 10).join('; ')}` } : true;
  });
  await t('USA-13', 'Teclado: Tab percorre os controlos com foco visível; Escape fecha diálogos', () => withApp({ perfil: 'coro', isMobile: false, hasTouch: false }, async ({ page }) => {
    const seen = [], noRing = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab'); await sleep(60);
      const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null;
        // o anel pode estar no próprio elemento ou numa caixa à volta (:focus-within, ex.: .search)
        const ring = x => { const st = getComputedStyle(x); return st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0 || st.boxShadow !== 'none'; };
        return { id: e.id || e.className || e.tagName, ring: ring(e) || (!!e.parentElement && e.parentElement.matches(':focus-within') && ring(e.parentElement)) }; });
      if (f) { seen.push(f.id); if (!f.ring) noRing.push(f.id); }
    }
    await page.click('#btn-perfil'); await sleep(300);
    await page.keyboard.press('Escape'); await sleep(300);
    const open = await page.evaluate(() => !!document.querySelector('dialog[open]'));
    if (!seen.length) return 'Tab não move o foco';
    if (open) return 'Escape não fecha o diálogo Perfil';
    return noRing.length ? { warn: 'sem indicação de foco: ' + [...new Set(noRing)].join(', ') } : { pass: seen.join(' → ') };
  }));
  await t('USA-14', 'Nomes acessíveis: todos os botões e ligações visíveis têm texto ou aria-label; idioma da página pt', async () => {
    const bad = [];
    for (const [name, o] of screens) await withApp(o, async ({ page }) => {
      const r = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input, select, textarea')].filter(e => e.getBoundingClientRect().width && !e.closest('[hidden]'))
        .filter(e => !(e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText.trim() || e.getAttribute('placeholder') || (e.labels && e.labels.length) || e.getAttribute('aria-labelledby')))
        .map(e => e.id || e.className || e.outerHTML.slice(0, 40)));
      for (const x of r) bad.push(`${name}: ${x}`);
      if (name === 'índice' && (await page.evaluate(() => document.documentElement.lang)) !== 'pt') bad.push('html lang ≠ pt');
    });
    return bad.length ? [...new Set(bad)].slice(0, 15).join('; ') : true;
  });
  await t('USA-15', 'Diálogos têm título e botão de fechar visível', () => withApp({ perfil: 'maestro' }, async ({ page }) => {
    const ids = await page.evaluate(() => [...document.querySelectorAll('dialog')].map(d => ({ id: d.id, h: !!d.querySelector('h2'), close: !!d.querySelector('button[id$="close"], button[id$="cancel"], .dlg-x, button[id$="-x"]') })));
    const bad = ids.filter(d => !d.h || !d.close).map(d => d.id + (!d.h ? ' sem título' : ' sem fechar'));
    return bad.length ? { warn: bad.join(', ') } : true;
  }), { sev: 'baixa' });
  await t('USA-17', 'Livro no cântico (Maestro): opções .col-pick[data-k] com aria-pressed; original com aria-disabled; acrescentar ao Cancioneiro e retirar com confirmação; teclado (Espaço/Enter) (v165)', () => withApp({ perfil: 'maestro', hash: '#/cantico/pange_lingua', isMobile: false, hasTouch: false }, async ({ page }) => {
    await page.waitForSelector('#song h1'); await page.click('#btn-fav'); await sleep(500);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#col-pick .col-pick[data-k]')].map(b => ({ k: b.dataset.k, pressed: b.getAttribute('aria-pressed'), on: b.classList.contains('on'), dis: b.getAttribute('aria-disabled'), tag: b.tagName })));
    if (!rows.length) return 'sem opções .col-pick[data-k]';
    if (await count(page, '#pick-canc, #pick-fav, #pick-coro, #col-pick input[type=checkbox]')) return 'ainda há #pick-*/checkboxes';
    const bad = rows.filter(x => x.tag !== 'BUTTON' || !['true', 'false'].includes(x.pressed) || (x.pressed === 'true') !== x.on).map(x => x.k);
    if (bad.length) return 'aria-pressed/.on incoerentes: ' + bad.join(',');
    if (!rows.some(x => x.k === 'cancioneiro') || !rows.some(x => x.k === 'fav')) return 'faltam cancioneiro/fav: ' + rows.map(x => x.k).join(',');
    if (rows.some(x => x.k === 'coro')) return 'ainda há a opção Coro (saiu na v174)';
    // v186: cada opção tem um ícone svg.pick-ic antes do nome
    const noIcon = await page.evaluate(() => [...document.querySelectorAll('#col-pick .col-pick[data-k]')].filter(b => { const i = b.querySelector('svg.pick-ic'); const span = b.querySelector('span'); return !i || (span && (i.compareDocumentPosition(span) & Node.DOCUMENT_POSITION_FOLLOWING) === 0); }).map(b => b.dataset.k));
    if (noIcon.length) return 'opções sem svg.pick-ic antes do nome: ' + noIcon.join(',');
    const c0 = rows.find(x => x.k === 'cancioneiro').pressed;
    await page.focus('#col-pick .col-pick[data-k="cancioneiro"]'); await page.keyboard.press(c0 === 'true' ? 'Enter' : 'Space'); await sleep(700);
    if (c0 === 'true') { if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) return 'retirar do Cancioneiro não pediu confirmação'; await page.click('#app-dlg-ok'); await sleep(700); }
    else if (await page.evaluate(() => document.querySelector('#app-dlg').open)) return 'acrescentar pediu confirmação';
    const c1 = await page.getAttribute('#col-pick .col-pick[data-k="cancioneiro"]', 'aria-pressed');
    if (c1 === c0) return `aria-pressed não mudou (${c0})`;
    if (c1 === 'true') { // e agora retirar: tem de confirmar
      await page.focus('#col-pick .col-pick[data-k="cancioneiro"]'); await page.keyboard.press('Enter'); await sleep(500);
      if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) return 'retirar do Cancioneiro não pediu confirmação';
      await page.click('#app-dlg-cancel'); await sleep(400);
      if ((await page.getAttribute('#col-pick .col-pick[data-k="cancioneiro"]', 'aria-pressed')) !== 'true') return 'cancelar a confirmação retirou na mesma';
    }
    const fixed = await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page: p2 }) => { await p2.waitForSelector('#song h1'); await p2.click('#btn-fav'); await sleep(400); return { pass: String(await p2.getAttribute('#col-pick .col-pick[data-k="cancioneiro"]', 'aria-disabled')) }; });
    return fixed.pass === 'true' || 'cântico do original: opção Cancioneiro sem aria-disabled=true';
  }));
  await t('USA-24', 'Cores por perfil (v203): <html> e <body> com .perfil-X do perfil ativo (e só esse), mudar de perfil troca a classe e --brand; capa (.splash::before, v221) sempre com o gradiente --app-brand #10835c; títulos das janelas (dialog h2) em --accent com contraste ≥ 4.5:1', async () => {
    const bad = [], ev = [];
    const rgb = 'rgb(16, 131, 92)';
    for (const perfil of ['cancioneiro', 'coro', 'maestro', 'gestor']) for (const scheme of ['light', 'dark']) await withApp({ perfil, scheme }, async ({ page }) => {
      const r = await page.evaluate(() => {
        const cls = el => [...el.classList].filter(c => c.startsWith('perfil-'));
        const probe = (v, el = document.body) => { const d = document.createElement('div'); d.style.color = `var(${v})`; el.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        const sp = document.querySelector('#splash, .splash');
        // v221: o verde da capa é o ::before (gradiente --app-brand → --app-brand-deep); a .splash já não redefine --brand
        const spBg = sp ? getComputedStyle(sp, '::before').backgroundImage : '', spBrand = /rgb\(16, 131, 92\)/.test(spBg) ? 'rgb(16, 131, 92)' : spBg;
        const dlg = document.querySelector('#info'); dlg.showModal();
        const h2 = dlg.querySelector('h2'), hc = getComputedStyle(h2).color, acc = probe('--accent', dlg);
        let bg = 'rgba(0, 0, 0, 0)'; for (let e = h2; e && (bg === 'rgba(0, 0, 0, 0)' || /, 0\)$/.test(bg)); e = e.parentElement) bg = getComputedStyle(e).backgroundColor;
        dlg.close();
        const p = c => (c.match(/[\d.]+/g) || []).map(Number);
        const lum = q => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(q[0]) + 0.7152 * f(q[1]) + 0.0722 * f(q[2]); };
        const x = lum(p(hc)), y = lum(p(bg));
        return { html: cls(document.documentElement), body: cls(document.body), brand: probe('--brand'), spBrand, spBg, hc, acc, bg, cr: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
      });
      const k = `${perfil}/${scheme}`;
      if (JSON.stringify(r.html) !== JSON.stringify(['perfil-' + perfil])) bad.push(`${k}: <html> ${r.html.join(' ') || 'sem perfil-'}`);
      if (JSON.stringify(r.body) !== JSON.stringify(['perfil-' + perfil])) bad.push(`${k}: <body> ${r.body.join(' ') || 'sem perfil-'}`);
      if (r.spBrand !== rgb) bad.push(`${k}: fundo da capa (.splash::before) ${r.spBrand} (esperado o gradiente a partir de ${rgb})`);
      if (r.hc !== r.acc) bad.push(`${k}: dialog h2 ${r.hc} ≠ --accent ${r.acc}`);
      if (r.cr < 4.5) bad.push(`${k}: dialog h2 ${r.hc} sobre ${r.bg} ${r.cr.toFixed(2)}:1`);
      ev.push(`${k} brand ${r.brand} h2 ${r.cr.toFixed(1)}:1`);
    });
    // mudar de perfil (Gestor → Coro) troca a classe e a cor da marca
    await withApp({ perfil: 'gestor' }, async ({ page }) => {
      const before = await page.evaluate(() => (() => { const d = document.createElement('div'); d.style.color = 'var(--brand)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })());
      await page.waitForSelector('#btn-perfil:visible, #bo-perfil', { timeout: 10000 }).catch(() => {}); await page.click((await vis(page, '#btn-perfil')) ? '#btn-perfil' : '#bo-perfil'); // v272: o Gestor começa na gestão await sleep(400);
      const b = page.locator('#perfis-list .perfil-opt[data-p="coro"]').first();
      if (!(await b.count())) { bad.push('mudar de perfil: opção «Coro» não encontrada no Perfil'); return; }
      await b.click(); await sleep(700);
      const r = await page.evaluate(() => ({ html: [...document.documentElement.classList].filter(c => c.startsWith('perfil-')), bg: (() => { const d = document.createElement('div'); d.style.color = 'var(--brand)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })() }));
      if (JSON.stringify(r.html) !== '["perfil-coro"]') bad.push('depois de mudar para Coro: <html> ' + r.html.join(' '));
      if (r.bg === before) bad.push('depois de mudar para Coro --brand manteve-se ' + before);
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' | ') } : { pass: ev.join(' | ') };
  }, { sev: 'média', where: 'app.js setPerfil (~2016), theme.css :root.perfil-*, styles.css .splash / dialog h2' });
  await t('USA-18', 'Texto e ícones sobre a cor da marca: texto ≥ 4.5:1 e opaco; ícones ≥ 3:1 (índice e gaveta nos 4 perfis — o Gestor no cântico, desde v272 começa na gestão —, folha, e com a janela de edição aberta) (v203: cores por perfil)', async () => {
    const bad = [], ev = [];
    for (const o of [{ perfil: 'cancioneiro' }, { perfil: 'cancioneiro', act: 'menu' }, { perfil: 'coro' }, { perfil: 'coro', act: 'menu' }, { perfil: 'gestor', hash: '#/cantico/salve_regina' }, { perfil: 'maestro' }, { perfil: 'maestro', act: 'menu' }, { perfil: 'maestro', hash: '#/lista/colecao-demo1' }, { perfil: 'maestro', hash: '#/lista/colecao-demoE', open: '#col-mode' }]) await withApp(o, async ({ page }) => {
      if (o.act === 'menu') { await page.click('#btn-menu'); await sleep(500); }
      const r = await page.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        const rgb = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p; };
        const lum = p => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
        const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const probe = v => { const d = document.createElement('div'); d.style.color = `var(${v})`; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return rgb(c); };
        const brands = [probe('--brand'), probe('--brand-deep')].filter(Boolean);
        const isBrand = c => c && c[3] !== 0 && brands.some(b => Math.abs(b[0] - c[0]) + Math.abs(b[1] - c[1]) + Math.abs(b[2] - c[2]) < 6);
        const bgOf = el => { for (let e = el; e; e = e.parentElement) { const st = getComputedStyle(e);
          if (e === document.body) { const b = getComputedStyle(e, '::before'); const bc = rgb(b.backgroundColor); if (b.content !== 'none' && bc && (bc[3] === undefined || bc[3] > 0.9)) return bc; }
          const c = rgb(st.backgroundColor); if (c && (c[3] === undefined || c[3] > 0.9)) return c; const g = st.backgroundImage.match(/rgba?\([^)]+\)/g); if (g) return rgb(g[0]); } return null; };
        const op = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
        const out = [];
        for (const el of document.querySelectorAll('body *')) {
          const rc = el.getBoundingClientRect(); if (!rc.width || rc.top > innerHeight || rc.bottom < 0 || el.closest('[hidden],dialog:not([open]),.drawer:not(.open),#splash')) continue;
          const bg = bgOf(el); if (!isBrand(bg)) continue;
          if (el.closest('button:disabled, [aria-disabled=true]')) continue; // controlos desativados estão fora da regra de contraste (WCAG 1.4.3)
          const st = getComputedStyle(el);
          const text = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
          if (text) { const c = rgb(st.color), r = cr(c, bg), o = op(el) * (c[3] ?? 1); if (r < 4.5) out.push(`texto «${el.textContent.trim().slice(0, 16)}» ${r.toFixed(2)}`); if (o < 0.999) out.push(`texto «${el.textContent.trim().slice(0, 16)}» opacidade ${o.toFixed(2)}`); }
          if (el.tagName === 'svg') { const s = getComputedStyle(el.querySelector('path,circle,rect') || el); const c = rgb(s.stroke !== 'none' ? s.stroke : s.fill); if (c) { const r = cr(c, bg); if (r < 3) out.push(`ícone ${el.closest('[id]')?.id || ''} ${r.toFixed(2)}`); } }
        }
        return { out: [...new Set(out)], brand: brands.map(b => 'rgb(' + b.slice(0, 3).join(',') + ')') };
      });
      ev.push(r.brand.join(' / '));
      for (const x of r.out) bad.push(`${o.hash || o.act || 'índice'}: ${x}`);
    });
    return bad.length ? { fail: `${bad.length} problemas: ${bad.slice(0, 10).join('; ')}`, evidence: ev[0] } : { pass: 'marca ' + ev[0] };
  }, { sev: 'média' });
  await t('USA-19', 'Campos obrigatórios: «*» (.req) e botão desativado até preencher — Novo cântico, Nova folha, Editar folha, Template, Gestão (email), caixa de texto da app (v171)', async () => {
    const bad = [];
    const dis = (page, sel) => page.evaluate(x => { const b = document.querySelector(x); return !!b && (b.disabled || b.getAttribute('aria-disabled') === 'true'); }, sel);
    const check = async (page, name, btn, fields, fill) => {
      if (!(await count(page, fields.map(f => `label:has(${f}) .req, ${f} ~ .req, ${f} + .req`).join(', ')))) bad.push(`${name}: sem «*» (.req)`);
      for (const f of fields) await page.fill(f, '');
      await sleep(150);
      if (!(await dis(page, btn))) bad.push(`${name}: ${btn} ativo com campos vazios`);
      await fill(); await sleep(250);
      if (await dis(page, btn)) bad.push(`${name}: ${btn} continua desativado depois de preencher`);
    };
    // Novo cântico (Coro): título + letra
    await withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => {
      await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(500);
      await check(page, 'Novo cântico', '#sn-save', ['#sn-title', '#sn-text'], async () => { await page.fill('#sn-title', 'T'); await page.fill('#sn-text', 'linha'); });
      await page.fill('#sn-text', ''); await sleep(200); if (!(await dis(page, '#sn-save'))) bad.push('Novo cântico: Guardar ativo sem letra nem PDF');
    });
    // Nova folha e Template (Maestro)
    await withApp({ perfil: 'maestro' }, async ({ page }) => {
      await page.click('#btn-menu'); await sleep(400); await page.click('.col-new'); await sleep(500);
      await check(page, 'Nova folha', '#col-save', ['#col-name'], () => page.fill('#col-name', 'Folha'));
      await page.selectOption('#col-tpl-sel', 'gerir'); await sleep(600);
      if (await count(page, '#tpl-new')) { await page.click('#tpl-new'); await sleep(500);
        await check(page, 'Template', '#tpl-save', ['#tpl-name', '#tpl-secs'], async () => { await page.fill('#tpl-name', 'T'); await page.fill('#tpl-secs', 'Entrada'); });
        await page.fill('#tpl-secs', ''); await sleep(200); if (!(await dis(page, '#tpl-save'))) bad.push('Template: Guardar ativo sem secções');
      } else bad.push('Template: «+ Novo template» não encontrado');
    });
    // Editar folha: título e caixa de texto da app (Nova secção)
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1' }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
      await check(page, 'Editar folha', '#ce-save', ['#ce-name'], () => page.fill('#ce-name', 'Missa'));
      await page.click('#col-add-sec'); await sleep(300);
      await page.fill('#app-dlg-input', ''); await sleep(150);
      if (!(await dis(page, '#app-dlg-ok'))) bad.push('caixa de texto: OK ativo vazio');
      await page.press('#app-dlg-input', 'Enter'); await sleep(300);
      if (!(await page.evaluate(() => document.querySelector('#app-dlg').open))) bad.push('caixa de texto: Enter com o campo vazio confirmou');
      await page.fill('#app-dlg-input', 'Secção'); await sleep(150);
      if (await dis(page, '#app-dlg-ok')) bad.push('caixa de texto: OK desativado depois de preencher');
    });
    // Gestão: acrescentar pessoa só com email válido
    await withApp({ perfil: 'gestor', hash: '#/gestao' }, async ({ page }) => {
      await page.waitForSelector('#add-email', { timeout: 8000 }).catch(() => {});
      if (!(await count(page, '#add-email'))) { bad.push('Gestão: sem #add-email'); return; }
      const btn = '#adm-add button[type=submit]';
      await page.fill('#add-email', 'nao-e-email'); await sleep(200);
      if (!(await dis(page, btn))) bad.push('Gestão: Acrescentar ativo com email inválido');
      await page.fill('#add-email', 'pessoa@example.invalid'); await sleep(200);
      if (await dis(page, btn)) bad.push('Gestão: Acrescentar desativado com email válido');
      if (!(await count(page, '#adm-add .req'))) bad.push('Gestão: email sem «*»');
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('USA-20', 'Botões lado a lado numa linha de ações com a mesma largura (±1 px; na .pend-bar à direita, sem ocupar a linha): .edit-actions, .info-actions, .pend-bar, .edit-bar, .file-btns (v175/v177)', async () => {
    const bad = [], seen = [];
    const measure = async (page, where) => {
      const r = await page.evaluate(() => [...document.querySelectorAll('.edit-actions, .info-actions, .pend-bar, .edit-bar, .file-btns')].filter(c => c.getBoundingClientRect().width && !c.closest('[hidden], dialog:not([open])'))
        .map(c => ({ c: (c.closest('[id]')?.id || '') + ' .' + c.className.split(' ')[0], w: [...c.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && !b.hidden && getComputedStyle(b).display !== 'none' && b.closest('.edit-actions, .info-actions, .pend-bar, .edit-bar, .file-btns') === c; }).map(b => Math.round(b.getBoundingClientRect().width * 10) / 10) }))
        .filter(x => x.w.length >= 2));
      for (const x of r) { seen.push(`${where}: ${x.c} [${x.w.join(', ')}]`); if (Math.max(...x.w) - Math.min(...x.w) > 1) bad.push(`${where}: ${x.c} larguras ${x.w.join(' / ')}`); }
    };
    await withApp({ perfil: 'coro' }, async ({ page }) => { await page.click('#btn-perfil'); await sleep(300); await page.click('#perfil-info').catch(() => {}); await sleep(400); await measure(page, 'Informação'); });
    await withApp({ perfil: 'coro', hash: '#/lista/livro-novos' }, async ({ page }) => { await page.waitForSelector('#novo-cantico'); await page.click('#novo-cantico'); await sleep(500); await measure(page, 'Novo cântico'); });
    await withApp({ perfil: 'maestro', hash: '#/cantico/novo_por_aprovar' }, async ({ page }) => { await page.waitForSelector('#song h1'); await measure(page, 'Cântico por aprovar'); });
    await withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => { await page.waitForSelector('#btn-edit'); await measure(page, 'Cântico'); await page.click('#btn-edit'); await sleep(500); await measure(page, 'Editar cântico'); });
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => { await page.waitForSelector('#col-mode'); await measure(page, 'Folha por publicar'); await page.click('#col-mode'); await sleep(500); await measure(page, 'Editar folha'); });
    if (!seen.length) return 'nenhuma linha de ações com 2+ botões encontrada';
    return bad.length ? bad.join('; ') : { pass: seen.length + ' linhas: ' + seen.slice(0, 4).join('; ') };
  }, { sev: 'baixa' });
  await t('USA-21', 'Confirmações destrutivas (Apagar, Remover, Retirar, Recusar, Repor, Sair sem guardar) com #app-dlg-ok.danger-fill; caixas de texto e outras confirmações sem (v176; Repor desde v207)', () => withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
    const ok = () => page.evaluate(() => ({ t: document.querySelector('#app-dlg-ok').textContent.trim(), d: document.querySelector('#app-dlg-ok').classList.contains('danger-fill'), open: document.querySelector('#app-dlg').open }));
    const bad = [];
    await page.waitForSelector('#col-mode'); await page.click('#col-mode'); await sleep(500);
    // caixa de texto (nova secção): sem danger-fill
    await page.click('#col-add-sec'); await sleep(300); let o = await ok();
    if (!o.open) bad.push('«Nova secção» não abriu'); else if (o.d) bad.push('caixa de texto com danger-fill');
    await page.click('#app-dlg-cancel'); await sleep(300);
    // v207: repor original em «Editar nesta folha» (precisa de uma versão: tira a 2.ª estrofe e guarda na cópia)
    const lyr = async () => { const sel = '#ce-rows li[data-key="adoro_te_devote"]'; if (!(await vis(page, sel + ' .ce-acts button[data-act="lyr"]'))) { await page.click(sel + ' a'); await sleep(300); } await page.click(sel + ' .ce-acts button[data-act="lyr"]'); await page.waitForSelector('#cl-ed[open] #cl-sts input', { timeout: 8000 }).catch(() => {}); await sleep(200); };
    await lyr(); await page.locator('#cl-sts input').nth(1).uncheck(); await page.click('#cl-save'); await sleep(400);
    await lyr(); await page.click('#cl-reset'); await sleep(300);
    o = await ok(); if (!/^Repor/.test(o.t) || !o.d) bad.push(`repor original: «${o.t}» danger-fill=${o.d}`);
    await page.click('#app-dlg-cancel'); await sleep(300); await page.click('#cl-cancel'); await sleep(300);
    if (await page.evaluate(() => document.querySelector('#app-dlg').open)) { await page.click('#app-dlg-ok'); await sleep(300); }
    // remover cântico
    await page.click('#ce-rows li[data-key="veni_creator_spiritus"] a'); await sleep(300);
    await page.click('#ce-rows li[data-key="veni_creator_spiritus"] .ce-acts button[data-act="del"]'); await sleep(300);
    o = await ok(); if (!/^Remover/.test(o.t) || !o.d) bad.push(`remover: «${o.t}» danger-fill=${o.d}`);
    await page.click('#app-dlg-ok'); await sleep(400);
    // sair sem guardar (há alterações)
    await page.click('#ce-cancel'); await sleep(300);
    o = await ok(); if (!/^Sair sem guardar/.test(o.t) || !o.d) bad.push(`sair sem guardar: «${o.t}» danger-fill=${o.d}`);
    await page.click('#app-dlg-cancel'); await sleep(300);
    // apagar folha
    await page.click('#ce-del'); await sleep(300);
    o = await ok(); if (!/^Apagar/.test(o.t) || !o.d) bad.push(`apagar folha: «${o.t}» danger-fill=${o.d}`);
    await page.click('#app-dlg-cancel'); await sleep(300);
    return bad.length ? bad.join('; ') : true;
  }), { sev: 'baixa' });
  await t('USA-22', 'Editar folha: rodapé em linha a 390 e 320 px (Apagar | Cancelar | Guardar), em coluna (.stack) a ~260 px (Guardar, Cancelar, Apagar de cima para baixo) (v182/v185)', async () => {
    const bad = [], ev = [];
    for (const w of [390, 320, 260]) await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demo1', viewport: { width: w, height: 700 }, open: '#col-mode' }, async ({ page }) => {
      const r = await page.evaluate(() => { const a = document.querySelector('#col-ed .edit-actions'); if (!a) return null; const bs = [...a.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width); const ys = new Set(bs.map(b => Math.round(b.getBoundingClientRect().top)));
        return { stack: a.classList.contains('stack'), rows: ys.size, order: bs.slice().sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top || x.getBoundingClientRect().left - y.getBoundingClientRect().left).map(b => b.textContent.trim()) }; });
      if (!r) { bad.push(w + ' px: sem .edit-actions'); return; }
      ev.push(`${w}: ${r.stack ? 'coluna' : 'linha'} [${r.order.join(', ')}]`);
      if (w >= 320 && (r.stack || r.rows > 1)) bad.push(`${w} px: devia estar em linha`);
      if (w < 280 && !r.stack) bad.push(`${w} px: sem .stack`);
      // v185: principal primeiro = à direita em linha, em cima em coluna (ordem por posição, não DOM)
      const want = r.rows > 1 ? 'Guardar,Cancelar,Apagar' : 'Apagar,Cancelar,Guardar';
      if (r.order.join(',') !== want) bad.push(`${w} px (${r.rows > 1 ? 'coluna' : 'linha'}): ordem ${r.order.join(', ')} (esperado ${want.replace(/,/g, ', ')})`);
    });
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(' · ') } : { pass: ev.join(' · ') };
  }, { sev: 'baixa' });
  await t('USA-23', 'Ação principal primeiro = à direita em linha, em cima em coluna: OK|Cancelar (também vermelho), Fechar|Terminar sessão, Procurar|Cancelar, Publicar|Editar folha (também a 220 px), Aprovar|Recusar (v185)', async () => {
    const bad = [];
    // v185: «principal primeiro» = à direita na mesma linha, em cima quando em coluna
    const primary = (page, a, b) => page.evaluate(([x, y]) => { const A = document.querySelector(x)?.getBoundingClientRect(), B = document.querySelector(y)?.getBoundingClientRect(); if (!A || !B || !A.width || !B.width) return null; return Math.abs(A.top - B.top) <= 2 ? A.left > B.left : A.top < B.top; }, [a, b]);
    const want = async (page, a, b, what) => { const r = await primary(page, a, b); if (r === null) bad.push(`${what}: botões não visíveis`); else if (!r) bad.push(`${what}: ${a} não está à direita (ou em cima) de ${b}`); };
    await withApp({ perfil: 'coro' }, async ({ page }) => { await page.evaluate(() => document.querySelector('#info').showModal()); await sleep(300); await want(page, '#info-close', '#btn-logout', 'Informação'); });
    await withApp({ perfil: 'coro', permissions: ['microphone'] }, async ({ page }) => { await page.click('#btn-mic'); await sleep(1000); await want(page, '#listen-stop', '#listen-cancel', 'Ouvir'); await page.click('#listen-cancel').catch(() => {}); });
    await withApp({ perfil: 'maestro', hash: '#/cantico/novo_por_aprovar' }, async ({ page }) => { await page.waitForSelector('#song-approve'); await want(page, '#song-approve', '#song-reject', 'Cântico por aprovar'); });
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE', viewport: { width: 220, height: 700 } }, async ({ page }) => { await page.waitForSelector('#col-mode'); await want(page, '#col-pub', '#col-mode', 'Folha por publicar a 220 px'); });
    await withApp({ perfil: 'maestro', hash: '#/lista/colecao-demoE' }, async ({ page }) => {
      await page.waitForSelector('#col-mode'); await want(page, '#col-pub', '#col-mode', 'Folha por publicar');
      await page.click('#col-mode'); await sleep(500);
      await page.click('#col-add-sec'); await sleep(300); await want(page, '#app-dlg-ok', '#app-dlg-cancel', 'Caixa de texto'); await page.click('#app-dlg-cancel'); await sleep(300);
      await page.click('#ce-del'); await sleep(300); await want(page, '#app-dlg-ok', '#app-dlg-cancel', 'Confirmação vermelha (Apagar)'); await page.click('#app-dlg-cancel'); await sleep(300);
    });
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'baixa' });
  if (full) {
    await t('USA-26', 'Zoom com os dedos (v225): html touch-action auto e body manipulation; gesturestart não é bloqueado na lista nem no cântico e é bloqueado com o visor de partituras aberto; campos de texto com letra ≥ 16 px (sem zoom automático no iPhone)', () => withApp({ perfil: 'maestro', hash: '#/cantico/adoro_te_devote' }, async ({ page }) => {
    const bad = [];
    const ta = await page.evaluate(() => ({ html: getComputedStyle(document.documentElement).touchAction, body: getComputedStyle(document.body).touchAction }));
    if (ta.html !== 'auto') bad.push('html touch-action ' + ta.html);
    if (ta.body !== 'manipulation') bad.push('body touch-action ' + ta.body);
    const blocked = () => page.evaluate(() => { const e = new Event('gesturestart', { cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
    if (await blocked()) bad.push('gesturestart bloqueado no cântico');
    await page.evaluate(() => { location.hash = '#/cantico/adoro_te_devote/partitura'; });
    await page.waitForSelector('#pdfpages canvas', { timeout: 12000 }).catch(() => {});
    if (!(await blocked())) bad.push('gesturestart não bloqueado com o visor aberto (o visor tem pinch próprio)');
    await page.click('#pdf-back').catch(() => {}); await sleep(600);
    if (await blocked()) bad.push('gesturestart bloqueado depois de fechar o visor');
    // campos de texto: letra ≥ 16 px (pesquisa e janelas com campos)
    const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.id || e.name || e.tagName) + ' ' + getComputedStyle(e).fontSize));
    if (small.length) bad.push('campos com letra < 16 px: ' + small.slice(0, 6).join(', '));
    return bad.length ? bad.join('; ') : true;
  }), { sev: 'média' });
  await t('USA-16', 'Componentes seguem o padrão (design/tokens.json): botões principais usam as cores dos tokens', () => withApp({ perfil: 'maestro', hash: '#/cantico/amazing_grace' }, async ({ page }) => {
      const tok = JSON.parse(fs.readFileSync(path.join(ROOT, 'design/tokens.json'), 'utf8'));
      // desde v203 as cores dependem do perfil (design/tokens.json → perfis); o perfil Maestro tem o seu accent
      const pm = (tok.perfis?.tokens || []).find(x => x.id === 'maestro')?.values?.accent;
      const accent = (pm && (pm.light || pm)) || tok.color.tokens.find(x => x.name === 'accent').value.light;
      const hex2rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`; };
      const got = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
      const btn = await page.evaluate(() => { const b = document.querySelector('#btn-edit'); return b ? getComputedStyle(b).backgroundColor + ' / ' + getComputedStyle(b).color : ''; });
      return got.toLowerCase() === accent.toLowerCase() || hex2rgb(got) === hex2rgb(accent) ? { pass: `--accent ${got}; Editar ${btn}` } : `--accent ${got} ≠ token ${accent}`;
    }), { sev: 'baixa' });
  }

  // ===================== Compatibilidade =====================
  dim('Compatibilidade', 'média');
  await t('COM-01', 'Computador (Chromium 1280×800, rato): índice, cântico e gaveta', () => withApp({ perfil: 'coro', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, hash: '#/cantico/salve_regina' }, async ({ page }) => {
    await page.waitForSelector('#song h1');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    return ov <= 1 || `deslocamento horizontal ${ov} px`;
  }));
  await t('COM-02', 'WebKit (Safari) disponível para testes', async () => {
    let wk = null;
    try { wk = await webkit.launch(); } catch (e) { return { skip: 'Playwright WebKit não está instalado neste ambiente (só Chromium em /opt/pw-browsers); testes Safari ficam manuais (ver MAN-01..03)' }; }
    try {
      return await withApp({ perfil: 'coro', engine: wk, hash: '#/cantico/salve_regina' }, async ({ page }) => /Salve Regina/.test(await txt(page, '#song h1')) || 'cântico não abriu no WebKit');
    } finally { await wk.close(); }
  });
  await t('COM-03', 'PWA: manifest válido (nome, ícones 192 e 512, display standalone, theme_color)', () => {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    const sizes = m.icons.map(i => i.sizes);
    if (!sizes.includes('192x192') || !sizes.includes('512x512')) return 'ícones: ' + sizes.join(',');
    if (m.display !== 'standalone' || !m.name || !m.theme_color) return 'manifest incompleto';
    // v302: identidade fixa, descrição e capturas (instalação mais rica no Android), ícones adaptáveis à parte
    if (m.id !== './' || !m.description) return 'sem id «./» ou sem description';
    const mask = m.icons.filter(i => i.purpose === 'maskable').map(i => i.sizes);
    if (!mask.includes('192x192') || !mask.includes('512x512')) return 'ícones maskable: ' + mask.join(',');
    if (m.icons.some(i => /any maskable|maskable any/.test(i.purpose || ''))) return 'ícone com «any maskable» (devem ser separados)';
    if (!(m.screenshots || []).some(x => x.form_factor === 'narrow')) return 'sem capturas narrow';
    return (m.shortcuts || []).every(x => x.url && x.name) || 'atalho sem name/url';
  });
  await t('FUN-111', 'Instalar (v303): guia adaptado — iPhone Safari (3 passos, Partilhar na barra de baixo), Safari 26 (ícone da página à esquerda do endereço, nota «Partilhar diretamente», «Abrir como app web»), Chrome no iPhone (barra do endereço), dentro de outra app («Abrir no Safari» + «Copiar endereço»), Android Samsung («Adicionar página a»), computador (código QR)', async () => {
    const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
    const IOS26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
    const CRIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1';
    const INAPP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0';
    const SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
    const bad = [];
    const dlg = async (o) => {
      let out = '';
      await withApp({ perfil: 'coro', ...o }, async ({ page }) => {
        await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.getElementById('perfis-install').click(); });
        await sleep(900);
        out = await page.evaluate(() => { const d = document.getElementById('app-dlg'); return d.open ? (document.getElementById('app-dlg-title').textContent + ' | ' + d.innerText + ' | svg:' + !!d.querySelector('.inst-qr svg') + ' | li:' + d.querySelectorAll('.inst-steps li').length) : 'fechada'; });
      });
      return out;
    };
    const ios = await dlg({ userAgent: IOS }); if (!/li:3/.test(ios) || !/barra de baixo/.test(ios)) bad.push('iPhone: ' + ios.slice(0, 160));
    const i26 = await dlg({ userAgent: IOS26 }); if (!/esquerda do endereço/.test(i26) || !/Abrir como app web/.test(i26) || !/Partilhar\s+diretamente/.test(i26)) bad.push('Safari 26: ' + i26.slice(0, 160));
    const cr = await dlg({ userAgent: CRIOS }); if (!/barra do endereço/.test(cr)) bad.push('Chrome iPhone: ' + cr.slice(0, 160));
    const ia = await dlg({ userAgent: INAPP }); if (!/Abrir no Safari/.test(ia) || !/Copiar endereço/.test(ia)) bad.push('outra app: ' + ia.slice(0, 160));
    const sm = await dlg({ userAgent: SAMSUNG }); if (!/Adicionar página a/.test(sm)) bad.push('Samsung: ' + sm.slice(0, 160));
    const pc = await dlg({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } }); if (!/svg:true/.test(pc) || !/Instalar no telemóvel/.test(pc)) bad.push('computador: ' + pc.slice(0, 160));
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('FUN-113', 'Proposta de instalar (v304, install.js à parte): 1.ª abertura no telemóvel sem a app instalada abre «Instalar a app»; com a app instalada não abre; 2.ª abertura mostra o cartão no fundo e «×» esconde-o 14 dias (v305)', async () => {
    let r = true;
    await withApp({ perfil: 'coro', storage: { 'cancioneiro.instalada': 0, 'cancioneiro.instalar.v2': 1, 'cancioneiro.aberturas': 0 } }, async ({ page }) => {
      await sleep(2500);
      const t = await page.evaluate(() => document.getElementById('app-dlg').open ? document.getElementById('app-dlg-title').textContent : '');
      if (t !== 'Instalar a app') r = 'sem a proposta (título: «' + t + '»)';
    });
    if (r !== true) return r;
    await withApp({ perfil: 'coro' }, async ({ page }) => { await sleep(2500); if (await page.evaluate(() => document.getElementById('app-dlg').open)) r = 'instalada: a proposta abriu'; });
    if (r !== true) return r;
    // v305: da 2.ª abertura em diante, cartão no fundo; «×» esconde-o 14 dias
    const st = { 'cancioneiro.instalada': 0, 'cancioneiro.instalar.v2': 1, 'cancioneiro.aberturas': 1 };
    await withApp({ perfil: 'coro', storage: st }, async ({ page }) => {
      await sleep(2000);
      if (!(await count(page, '#inst-card'))) { r = '2.ª abertura: sem cartão'; return; }
      if (await page.evaluate(() => document.getElementById('app-dlg').open)) { r = '2.ª abertura: abriu uma janela'; return; }
      await page.click('#inst-card .inst-card-x'); await sleep(300);
      if (await count(page, '#inst-card')) r = '«×» não fechou o cartão';
      else { const until = await page.evaluate(() => +JSON.parse(localStorage.getItem('cancioneiro.instalar.cartao') || '0')); if (until < Date.now() + 13 * 864e5) r = 'fechar não guardou 14 dias'; }
    });
    return r;
  }, { sev: 'baixa' });
  await t('FUN-112', 'Entrada dentro de outra app (v303, modo real sem sessão): Instagram no iPhone mostra o aviso #login-inapp com «Abrir no Safari» (v305; antes «Copiar endereço»); no Safari mostra os passos de instalar (v307)', async () => {
    const INAPP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0';
    const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
    let r = true;
    const see = async ua => { let v; await withApp({ real: { role: 'coro' }, noSession: true, userAgent: ua, wait: '#view-login:not([hidden])', timeout: 20000 }, async ({ page }) => {
      v = await page.evaluate(() => { const b = document.getElementById('login-inapp'); return { shown: !!b && !b.hidden && !!b.offsetParent, btn: document.getElementById('login-inapp-btn').textContent }; }); }); return v; };
    const a = await see(INAPP); if (!a.shown || a.btn !== 'Abrir no Safari') r = 'Instagram: ' + JSON.stringify(a);
    const b = await see(IOS); if (!b.shown) r = 'Safari: sem a caixa de instalar'; // v307: no Safari a caixa tem os passos de instalar (FUN-119)
    return r;
  }, { sev: 'média' });
  await t('FUN-119', 'Entrada no telemóvel (v307, norma 6 das webapps: instalar antes de entrar; modo real sem sessão): como no CRM (c6019a8): «1. Primeiro, instale a app neste telemóvel» ACIMA de «2. Depois, entre» e do Google — Safari do iPhone com os passos à vista (sem botão), Chrome do Android com «Instalar a app»; Instagram mostra «Abrir no Safari» acima do Google; computador sem caixa', async () => {
    const UAS = { ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
      android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      inapp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0' };
    const bad = [];
    const see = async (ua, mobile) => { let v; await withApp({ real: { role: 'coro' }, noSession: true, userAgent: ua, isMobile: mobile, hasTouch: mobile, viewport: mobile ? { width: 390, height: 844 } : undefined, wait: '#view-login:not([hidden])', timeout: 20000 }, async ({ page }) => {
      await page.waitForFunction(() => !document.getElementById('login-inapp').hidden, null, { timeout: 4000 }).catch(() => {});
      v = await page.evaluate(() => { const b = document.getElementById('login-inapp'), g = document.getElementById('btn-google'), s2 = document.getElementById('login-step2');
        return { shown: !b.hidden && !!b.offsetParent, btn: document.getElementById('login-inapp-btn').textContent, above: b.getBoundingClientRect().bottom <= g.getBoundingClientRect().top, steps: !document.getElementById('login-step1').hidden && !s2.hidden, inline: !!b.querySelector('.inst-steps li'), btnShown: !document.getElementById('login-inapp-btn').hidden, s1: document.getElementById('login-step1').textContent }; }); }); return v; };
    const io = await see(UAS.ios, true); if (!io.shown || !io.inline || io.btnShown || !io.above || !io.steps || !/1\. Primeiro, instale a app neste telemóvel/.test(io.s1)) bad.push('iPhone: ' + JSON.stringify(io));
    const an = await see(UAS.android, true); if (!an.shown || an.btn !== 'Instalar a app' || !an.btnShown || an.inline || !an.above || !an.steps) bad.push('Android: ' + JSON.stringify(an));
    const i = await see(UAS.inapp, true); if (!i.shown || i.btn !== 'Abrir no Safari' || !i.above) bad.push('Instagram: ' + JSON.stringify(i));
    const d = await see(undefined, false); if (d.shown) bad.push('computador: caixa visível');
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  await t('COM-03b', 'PWA (v302): com a app instalada pede ao browser para guardar os dados de forma persistente (storage.persist); no browser não pede', async () => {
    const init = standalone => {
      window.__persist = 0;
      const st = navigator.storage; st.persisted = async () => false; st.persist = async () => { window.__persist++; return true; };
      if (standalone) { const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode: standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); }
    };
    let r = true;
    await withApp({ perfil: 'coro', initScript: init, initArg: true }, async ({ page }) => { const n = await page.evaluate(() => window.__persist); if (n !== 1) r = `instalada: persist chamado ${n} vezes (esperado 1)`; });
    if (r !== true) return r;
    await withApp({ perfil: 'coro', initScript: init, initArg: false }, async ({ page }) => { const n = await page.evaluate(() => window.__persist); if (n !== 0) r = `no browser: persist chamado ${n} vezes (esperado 0)`; });
    return r;
  }, { sev: 'baixa' });
}
