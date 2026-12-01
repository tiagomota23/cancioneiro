// Cópia de segurança do Cancioneiro para o Google Drive (corre na GitHub Action «Cópia de segurança», .github/workflows/backup.yml).
// Pede tudo à função backup do Supabase (identifica-se com o token OIDC do GitHub) e escreve no Drive de DESTINO (uma conta Google
// à parte, nunca o Drive do Coro), na pasta «Cancioneiro — cópia de segurança» (a autorização drive.file só deixa ver e mexer
// nos ficheiros que a própria app criou nessa conta):
//   LEIA-ME — Manual do Cancioneiro (Google Doc) + MANUAL.md + RECONSTRUIR.md
//   canticos/NNNN - Título/   Título.txt (ficha, letra com acordes, tradução), gravações, partituras e atalhos para as páginas dos livros
//   livros/                   os livros completos e as páginas (songbook/, canti2024/)
//   outros/                   ficheiros do armazenamento que não pertencem a nenhum cântico
//   base-de-dados/            dados.json (todas as tabelas), esquema.sql (estrutura completa para reconstruir)
//   codigo/                   cancioneiro.bundle (repositório git completo) e cancioneiro-codigo.zip
//   ambiente/                 AMBIENTE.md e as instruções de cada sessão do Claude (docs/sessoes/): para recriar o ambiente de desenvolvimento
//   removidos/                o que deixou de existir no Cancioneiro (nada é apagado)
// É incremental: o estado (o que já foi copiado e com que impressão digital) fica em .estado.json na pasta da cópia.
// Os registos da Action são públicos (repositório público): só se escrevem contagens, nunca letras nem tokens.
import fs from 'node:fs';
import crypto from 'node:crypto';

const FN = 'https://hmfjbyiesghqhwhqgnem.supabase.co/functions/v1/backup';
const ROOT_NAME = 'Cancioneiro — cópia de segurança';
const FOLDER = 'application/vnd.google-apps.folder', SHORTCUT = 'application/vnd.google-apps.shortcut';
const { ACTIONS_ID_TOKEN_REQUEST_URL: TURL, ACTIONS_ID_TOKEN_REQUEST_TOKEN: TTOK } = process.env;
const FILES = { bundle: process.argv[2], zip: process.argv[3], manual: 'docs/MANUAL.md', rebuild: 'docs/RECONSTRUIR.md', env: 'docs/AMBIENTE.md', sessions: 'docs/sessoes' };
if (!TURL) { console.error('Só corre na GitHub Action (permissions: id-token: write)'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 32);

// ---------- função backup (Supabase) ----------
async function fn(op, body) {
  const oidc = (await (await fetch(`${TURL}&audience=cancioneiro-backup`, { headers: { Authorization: `Bearer ${TTOK}` } })).json()).value;
  const r = await fetch(`${FN}?op=${op}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${oidc}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`backup ${op} → ${r.status} ${d.error || ''}`);
  return d;
}

// ---------- Google Drive ----------
let gtok = null, gAt = 0;
async function token() {
  if (!gtok || Date.now() - gAt > 45 * 60e3) {
    const t = await fn('google');
    if (/drive\.readonly|auth\/drive( |$)/.test(t.scope || '') || !/drive\.file/.test(t.scope || '')) throw new Error('A autorização do destino tem de ser só drive.file: autorizar de novo em /functions/v1/drive-auth?para=copia');
    gtok = t.access_token; gAt = Date.now(); console.log(`::add-mask::${gtok}`);
  }
  return gtok;
}
let calls = 0, nextWrite = 0;
// o Drive aceita cerca de 3 escritas por segundo por conta: as escritas (criar, alterar, enviar) seguem a um ritmo fixo
async function writeSlot() { const now = Date.now(), t = Math.max(now, nextWrite); nextWrite = t + 400; if (t > now) await sleep(t - now); }
const limited = (status, text) => status === 429 || status >= 500 || (status === 403 && /rate|quota|usageLimits/i.test(text));
async function g(method, url, { json, body, headers = {}, raw = false } = {}) {
  for (let i = 0; ; i++) {
    calls++;
    if (method !== 'GET') await writeSlot();
    const r = await fetch(url.startsWith('http') ? url : 'https://www.googleapis.com/drive/v3/' + url, {
      method, headers: { Authorization: `Bearer ${await token()}`, ...(json ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}), ...headers },
      body: json ? JSON.stringify(json) : body });
    if (r.ok) return raw ? r : (r.status === 204 ? null : r.json());
    const t = await r.text();
    if (limited(r.status, t) && i < 8) { await sleep(Math.min(64e3, 2 ** i * 2000) + Math.random() * 1000); continue; }
    if (r.status === 401 && i < 1) { gtok = null; continue; }
    throw new Error(`Drive ${method} ${url.split('?')[0].slice(0, 60)} → ${r.status} ${t.slice(0, 200)}`);
  }
}
const q = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
async function findChild(parent, name, folder) {
  const r = await g('GET', `files?q=${encodeURIComponent(`name='${q(name)}' and '${parent}' in parents and trashed=false and mimeType${folder ? '=' : '!='}'${FOLDER}'`)}&fields=files(id,md5Checksum,size,shortcutDetails)`);
  return r.files[0] || null;
}
async function mkFolder(name, parent) { return (await g('POST', 'files?fields=id', { json: { name, mimeType: FOLDER, parents: [parent] } })).id; }
async function upload(name, parent, mime, buf, id) { // id: substitui o conteúdo (o Drive guarda as versões anteriores)
  const meta = id ? { name } : { name, parents: [parent] };
  // sessão de envio retomável; se o Drive a dá por perdida (404/410, p.ex. depois de erros 500) abre-se uma nova
  for (let s = 0; ; s++) {
    const start = await g(id ? 'PATCH' : 'POST', `https://www.googleapis.com/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=resumable&fields=id`,
      { json: meta, headers: { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(buf.length) }, raw: true });
    const loc = start.headers.get('location');
    for (let i = 0; ; i++) {
      const r = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': mime }, body: buf });
      if (r.ok) return (await r.json()).id;
      const t = await r.text();
      if ((r.status === 404 || r.status === 410) && s < 4) { await sleep(2 ** s * 2000 + Math.random() * 1000); break; }
      if (i < 8 && limited(r.status, t)) { await sleep(Math.min(64e3, 2 ** i * 2000) + Math.random() * 1000); continue; }
      throw new Error(`upload ${r.status} ${t.slice(0, 200)}`);
    }
  }
}
const move = (id, from, to, name) => from === to ? g('PATCH', `files/${id}?fields=id`, { json: { name } })
  : g('PATCH', `files/${id}?addParents=${to}&removeParents=${from}&fields=id`, { json: name ? { name } : {} });
async function pool(items, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await f(items[k], k); } })); }

// ---------- nomes e texto ----------
const clean = s => String(s ?? '').replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'sem título';
const LANG = { pt: 'português', la: 'latim', it: 'italiano', en: 'inglês', es: 'espanhol', fr: 'francês', de: 'alemão', gl: 'galego', ru: 'russo', sw: 'suaíli', ln: 'lingala', cu: 'eslavo eclesiástico', nap: 'napolitano', fur: 'friulano', xx: 'outra' };
function stanzas(v) { return (v || []).map(st => (st.type === 'chorus' ? 'Refrão:\n' : '') + st.lines.join('\n')).join('\n\n'); }
function songText(s, extra) {
  const L = [s.title.toUpperCase(), s.author ? s.author : null, ''];
  L.push(`Número: ${s.number}`, `Língua: ${LANG[s.language] || s.language || '—'}`);
  if (extra.sources.length) L.push(`Fontes: ${extra.sources.join(', ')}`);
  if (s.cancioneiro) L.push('No Cancioneiro: sim');
  if (extra.tags.length) L.push(`Etiquetas: ${extra.tags.join(' · ')}`);
  if (s.rights) L.push(`Direitos: ${s.rights}`);
  if (s.approved === false) L.push('Estado: por aprovar');
  if (s.lyrics_edit) L.push(`Letra editada por ${s.edited_by || '?'}${s.edited_at ? ' em ' + s.edited_at.slice(0, 10) : ''} (abaixo a versão editada; a original está em base-de-dados/dados.json)`);
  if (extra.books.length) L.push(`Livros: ${extra.books.join('; ')}`);
  if (/^https?:\/\//.test(s.pdf_url || '')) L.push(`Partitura externa: ${s.pdf_url} (cópia nesta pasta, se o site respondeu)`);
  L.push('', '— LETRA —' + (s.has_chords ? ' (acordes entre [ ], antes da sílaba)' : ''), '', stanzas(s.lyrics_edit || s.lyrics));
  if (s.translation) L.push('', `— TRADUÇÃO (${LANG[s.translation_language] || s.translation_language || ''}) —`, '', stanzas(s.translation));
  return L.filter(x => x !== null).join('\n') + '\n';
}
const extOf = (path, mime) => (path.match(/\.([a-z0-9]{2,4})$/i) || [])[1]?.toLowerCase() || ({ 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[mime] || 'bin');

// ---------- programa ----------
const t0 = Date.now();
const st = { counts: {} };
const count = k => { st.counts[k] = (st.counts[k] || 0) + 1; };
// pasta da cópia (procurada pelo nome: com drive.file só se veem os ficheiros criados por esta app)
const found = await g('GET', `files?q=${encodeURIComponent(`name='${q(ROOT_NAME)}' and mimeType='${FOLDER}' and 'root' in parents and trashed=false`)}&fields=files(id)`);
const root = found.files[0]?.id || await mkFolder(ROOT_NAME, 'root');
const stateFile = (await g('GET', `files?q=${encodeURIComponent(`name='.estado.json' and '${root}' in parents and trashed=false`)}&fields=files(id)`)).files[0];
const S = stateFile ? await (await g('GET', `files/${stateFile.id}?alt=media`, { raw: true })).json() : { folders: {}, songs: {}, files: {} };
S.folders ||= {}; S.songs ||= {}; S.files ||= {};
for (const f of ['canticos', 'livros', 'outros', 'base-de-dados', 'codigo', 'ambiente', 'removidos']) S.folders[f] ||= (await findChild(root, f, true))?.id || await mkFolder(f, root);
// guarda o estado de tempos a tempos (se a Action parar a meio, a próxima continua daí)
let dirty = 0, saving = Promise.resolve();
function saveState(force) { // um de cada vez (os envios correm em paralelo)
  if (!force && ++dirty % 200) return saving;
  saving = saving.catch(() => {}).then(async () => { S.stateId = await upload('.estado.json', root, 'application/json', Buffer.from(JSON.stringify(S)), S.stateId || stateFile?.id); });
  return saving;
}
// ficheiro com impressão digital: só envia se mudou
async function put(key, name, parent, mime, buf, hash = sha(buf)) {
  let cur = S.files[key];
  if (!cur) { // talvez já exista de uma execução interrompida: aproveita-se (o mesmo conteúdo não se envia de novo)
    const ex = await findChild(parent, name);
    if (ex) { cur = S.files[key] = { id: ex.id, hash: ex.md5Checksum === crypto.createHash('md5').update(buf).digest('hex') ? hash : '', parent, name }; }
  }
  if (cur && cur.hash === hash && cur.parent === parent && cur.name === name) return cur.id;
  let id;
  if (cur && cur.parent === parent) { id = await upload(name, parent, mime, buf, cur.id); count('atualizados'); }
  else { if (cur) await move(cur.id, cur.parent, S.folders.removidos).catch(() => {}); id = await upload(name, parent, mime, buf); count('novos'); }
  S.files[key] = { id, hash, parent, name }; await saveState();
  return id;
}

try { // em caso de erro, o estado fica guardado (a próxima execução continua daí, sem duplicar)
console.log('A ler a base de dados…');
const data = await fn('data');
const { objects } = await fn('objects');
const { sql } = await fn('schema');
const objMap = new Map(objects.map(o => [o.name, o]));
console.log(`${data.songs.length} cânticos, ${objects.length} ficheiros no armazenamento`);

// endereços de download, em lotes, quando são precisos
const signed = new Map(); // caminho → { url, at } (os endereços valem 2 horas; renovam-se ao fim de 90 minutos)
const fresh = p => signed.has(p) && Date.now() - signed.get(p).at < 90 * 60e3;
async function sign(path) {
  const need = [path, ...[...objMap.keys()].filter(p => p !== path && !fresh(p)).slice(0, 399)];
  const at = Date.now();
  for (const u of (await fn('sign', { paths: need })).urls) if (u.url) signed.set(u.path, { url: u.url, at });
}
async function bytesOf(path) {
  for (let i = 0; ; i++) {
    if (!fresh(path) || i === 2) await sign(path);
    const r = await fetch(signed.get(path)?.url || 'about:blank').catch(() => null);
    if (r && r.ok) return Buffer.from(await r.arrayBuffer());
    if (i < 3) { await sleep(2000); continue; }
    throw new Error(`download ${r ? r.status : 'falhou'}`);
  }
}
const objHash = o => `${o.etag || ''}:${o.size}`;
async function putObject(key, name, parent, path) {
  const o = objMap.get(path); if (!o) return null;
  let cur = S.files[key];
  if (!cur) { const ex = await findChild(parent, name); if (ex && +ex.size === +o.size) { cur = S.files[key] = { id: ex.id, hash: objHash(o), parent, name }; await saveState(); } }
  if (cur && cur.hash === objHash(o) && cur.parent === parent && cur.name === name) return cur.id;
  return put(key, name, parent, o.mimetype || 'application/octet-stream', await bytesOf(path), objHash(o));
}
const used = new Set(), wanted = new Set(); // wanted: atalhos e ficheiros que os cânticos ainda têm nesta execução

// 1) livros: completos e páginas
const BOOKS = { songbook: 'Songbook', canti2024: 'CANTI 2024' };
for (const [b, label] of Object.entries(BOOKS)) {
  S.folders['livro:' + b] ||= (await findChild(S.folders.livros, label, true))?.id || await mkFolder(label, S.folders.livros);
  if (objMap.has(`livros/${b}.pdf`)) { await putObject(`obj:livros/${b}.pdf`, `${label} (livro completo).pdf`, S.folders.livros, `livros/${b}.pdf`); used.add(`livros/${b}.pdf`); }
  const pages = objects.filter(o => o.name.startsWith(`livros/${b}/`));
  await pool(pages, 3, async o => { await putObject('obj:' + o.name, o.name.split('/').pop(), S.folders['livro:' + b], o.name); used.add(o.name); });
}
console.log(`livros: ${Object.values(st.counts).reduce((a, b) => a + b, 0)} enviados`);

// 2) cânticos: uma pasta cada
const by = (rows, k) => rows.reduce((m, r) => (m.get(r[k]) || m.set(r[k], []).get(r[k])).push(r) && m, new Map());
const srcBy = by(data.song_sources, 'song_slug'), tagBy = by(data.song_tags, 'song_slug'), fileBy = by(data.song_files, 'song_slug');
const SRC = { original: 'Cancioneiro original', coro_clu: 'Coro CLU', songbook: 'Songbook', canti2024: 'CANTI 2024', novos: 'Novos Cânticos', coros_companhia: 'Coros & Companhia', librone: 'Librone dei canti' };
const live = new Set(), missingExternal = [];
await pool(data.songs, 3, async s => {
  live.add(s.slug);
  const name = `${String(s.number).padStart(4, '0')} - ${clean(s.title)}`;
  let f = S.songs[s.slug];
  if (!f) { const ex = await findChild(S.folders.canticos, name, true); f = S.songs[s.slug] = { id: ex?.id || await mkFolder(name, S.folders.canticos), name }; if (!ex) count('pastas'); }
  else if (f.name !== name || f.removed) { await move(f.id, f.removed ? S.folders.removidos : S.folders.canticos, S.folders.canticos, name); f.name = name; delete f.removed; }
  const files = fileBy.get(s.slug) || [];
  const books = [], shortcuts = [];
  for (const x of files.filter(x => x.path.startsWith('livros/'))) {
    const m = x.path.match(/^livros\/(\w+)\.pdf#(.*)$/); if (!m) continue;
    const p = +(m[2].match(/(?:^|&)p=(\d+)/) || [])[1] || 1, c = (m[2].match(/(?:^|&)c=([^&]+)/) || [])[1];
    const pages = c ? [...new Set(c.split('|').map(r => +r.split(':')[0]))] : [p];
    books.push(`${BOOKS[m[1]] || m[1]}, pág. ${pages.join(', ')}`);
    for (const n of pages) shortcuts.push({ book: m[1], n });
  }
  const extra = { sources: (srcBy.get(s.slug) || []).map(x => SRC[x.source] || x.source), tags: (tagBy.get(s.slug) || []).map(t => `${t.grp}: ${t.tag}`), books };
  await put(`txt:${s.slug}`, `${clean(s.title)}.txt`, f.id, 'text/plain; charset=UTF-8', Buffer.from(songText(s, extra)));
  // gravações e partituras (nomes como na app; repetidos ficam numerados)
  const seen = new Map();
  const own = files.filter(x => !x.path.startsWith('livros/'));
  if (s.pdf_url && objMap.has(s.pdf_url)) own.push({ path: s.pdf_url, label: 'Partitura (Cancioneiro original)', mime: 'application/pdf' });
  // partitura num site externo: guarda-se uma cópia (se o site deixar de existir, fica esta); se não responder, mantém-se a anterior
  if (/^https?:\/\//.test(s.pdf_url || '')) {
    const r = await fetch(s.pdf_url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (Cancioneiro, cópia de segurança)' } }).catch(() => null);
    const buf = r && r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    if (buf && buf.length && buf.length < 50e6 && buf.subarray(0, 4).toString() === '%PDF') await put(`url:${s.slug}`, 'Partitura (site externo).pdf', f.id, 'application/pdf', buf);
    else { count('partituras externas indisponíveis'); if (!S.files[`url:${s.slug}`]) missingExternal.push(s.slug); }
  }
  for (const x of own) {
    if (!objMap.has(x.path)) continue;
    let base = clean(x.label || (x.kind === 'score' ? 'Partitura' : 'Gravação'));
    const k = base.toLowerCase(); seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) > 1) base += ` (${seen.get(k)})`;
    wanted.add(`obj:${x.path}@${s.slug}`);
    await putObject(`obj:${x.path}@${s.slug}`, `${base}.${extOf(x.path, x.mime)}`, f.id, x.path); used.add(x.path);
  }
  // atalhos para as páginas dos livros (sem duplicar os PDF)
  for (const { book, n } of shortcuts) {
    const page = `livros/${book}/p${String(n).padStart(3, '0')}.pdf`, target = S.files['obj:' + page]?.id; used.add(page);
    wanted.add(`lnk:${s.slug}:${page}`);
    if (!target) continue;
    const key = `lnk:${s.slug}:${page}`, nm = `${BOOKS[book] || book}, pág. ${n}`;
    if (S.files[key]?.parent === f.id && S.files[key]?.target === target) continue;
    const ex = await findChild(f.id, nm);
    if (ex && ex.shortcutDetails?.targetId === target) { S.files[key] = { id: ex.id, parent: f.id, target, name: nm }; continue; }
    const id = (await g('POST', 'files?fields=id', { json: { name: nm, mimeType: SHORTCUT, parents: [f.id], shortcutDetails: { targetId: target } } })).id;
    S.files[key] = { id, parent: f.id, target, name: nm }; count('atalhos'); await saveState();
  }
});
// cânticos que deixaram de existir: a pasta vai para removidos/ (nada é apagado)
for (const [slug, f] of Object.entries(S.songs)) if (!live.has(slug) && !f.removed) { await move(f.id, S.folders.canticos, S.folders.removidos).catch(() => {}); f.removed = true; count('cânticos removidos'); }
// atalhos e ficheiros que um cântico deixou de ter (ex.: recorte de livro retirado, gravação apagada): vão para removidos/
for (const k of Object.keys(S.files).filter(k => (k.startsWith('lnk:') || (k.startsWith('obj:') && k.includes('@'))) && !wanted.has(k))) {
  const slug = k.startsWith('lnk:') ? k.split(':')[1] : k.slice(k.lastIndexOf('@') + 1);
  if (!live.has(slug)) continue; // cântico removido: a pasta inteira já foi para removidos/
  await move(S.files[k].id, S.files[k].parent, S.folders.removidos).catch(() => {}); delete S.files[k]; count('removidos');
}
console.log(`cânticos: ${live.size}`);

// 3) ficheiros do armazenamento que não ficaram em nenhum cântico
const rest = objects.filter(o => !used.has(o.name));
await pool(rest, 3, async o => { await putObject('obj:' + o.name, o.name.replace(/\//g, ' — '), S.folders.outros, o.name); });
console.log(`outros: ${rest.length}`);

// 4) base de dados, código e manual
const today = new Date().toISOString().slice(0, 10);
await put('db:dados', 'dados.json', S.folders['base-de-dados'], 'application/json', Buffer.from(JSON.stringify({ gerado: new Date().toISOString(), ...data }, null, 1)));
await put('db:esquema', 'esquema.sql', S.folders['base-de-dados'], 'text/plain; charset=UTF-8', Buffer.from(sql));
if (FILES.bundle && fs.existsSync(FILES.bundle)) await put('code:bundle', 'cancioneiro.bundle', S.folders.codigo, 'application/octet-stream', fs.readFileSync(FILES.bundle));
if (FILES.zip && fs.existsSync(FILES.zip)) await put('code:zip', 'cancioneiro-codigo.zip', S.folders.codigo, 'application/zip', fs.readFileSync(FILES.zip));
for (const [k, path, name] of [['doc:manual', FILES.manual, 'MANUAL.md'], ['doc:rebuild', FILES.rebuild, 'RECONSTRUIR.md']])
  if (fs.existsSync(path)) await put(k, name, root, 'text/markdown; charset=UTF-8', fs.readFileSync(path));
// ambiente de desenvolvimento: AMBIENTE.md e as instruções de cada sessão (docs/sessoes/*.md)
const envDocs = [['doc:ambiente', FILES.env, 'AMBIENTE.md'],
  ...(fs.existsSync(FILES.sessions) ? fs.readdirSync(FILES.sessions).filter(f => f.endsWith('.md')).sort().map(f => ['doc:sessao:' + f, `${FILES.sessions}/${f}`, f]) : [])]
  .filter(([, path]) => fs.existsSync(path));
for (const [k, path, name] of envDocs) await put(k, name, S.folders.ambiente, 'text/markdown; charset=UTF-8', fs.readFileSync(path));
for (const k of Object.keys(S.files).filter(k => k.startsWith('doc:sessao:') && !envDocs.some(([e]) => e === k))) { // sessão que deixou de existir
  await move(S.files[k].id, S.files[k].parent, S.folders.removidos).catch(() => {}); delete S.files[k]; count('removidos');
}
// manual também como Google Doc (legível no telemóvel); se o Drive não converter Markdown, fica só o .md
if (fs.existsSync(FILES.manual)) {
  const buf = fs.readFileSync(FILES.manual), h = sha(buf);
  if (S.files['doc:gdoc']?.hash !== h) {
    try {
      if (S.files['doc:gdoc']) await g('DELETE', `files/${S.files['doc:gdoc'].id}`).catch(() => {});
      const start = await g('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id',
        { json: { name: 'LEIA-ME — Manual do Cancioneiro', parents: [root], mimeType: 'application/vnd.google-apps.document' }, headers: { 'X-Upload-Content-Type': 'text/markdown' }, raw: true });
      const r = await fetch(start.headers.get('location'), { method: 'PUT', headers: { 'Content-Type': 'text/markdown' }, body: buf });
      if (r.ok) { S.files['doc:gdoc'] = { id: (await r.json()).id, hash: h }; count('manual (Google Doc)'); } else console.log('Manual como Google Doc: o Drive não converteu (fica o MANUAL.md)');
    } catch (e) { console.log('Manual como Google Doc: ' + e.message.slice(0, 120)); }
  }
}
// 5) verificação: inventário de tudo o que a app criou no Drive, comparado com o que devia lá estar
const inv = [];
for (let page = ''; ;) {
  const r = await g('GET', `files?q=${encodeURIComponent('trashed=false')}&fields=nextPageToken,files(id,name,parents,mimeType)&pageSize=1000${page ? '&pageToken=' + page : ''}`);
  inv.push(...r.files); if (!(page = r.nextPageToken)) break;
}
const known = new Set([root, S.stateId, ...Object.values(S.folders), ...Object.values(S.songs).map(f => f.id), ...Object.values(S.files).map(f => f.id)]);
const extra = inv.filter(x => !known.has(x.id) && !(x.parents || []).includes(S.folders.removidos) && x.id !== S.folders['removidos:duplicados']);
if (extra.length) { // restos de execuções interrompidas (nunca se apagam: vão para removidos/duplicados)
  S.folders['removidos:duplicados'] ||= (await findChild(S.folders.removidos, 'duplicados', true))?.id || await mkFolder('duplicados', S.folders.removidos);
  for (const x of extra) if (x.id !== S.folders['removidos:duplicados'] && (x.parents || [])[0]) await move(x.id, x.parents[0], S.folders['removidos:duplicados']).catch(() => {});
}
const ids = new Set(inv.map(x => x.id));
const faltam = [];
for (const s of data.songs) {
  const f = S.songs[s.slug];
  if (!f || f.removed || !ids.has(f.id)) faltam.push(`pasta ${s.number}`);
  else if (!S.files[`txt:${s.slug}`] || !ids.has(S.files[`txt:${s.slug}`].id)) faltam.push(`texto ${s.number}`);
}
const copied = new Set(Object.keys(S.files).filter(k => k.startsWith('obj:') && ids.has(S.files[k].id)).map(k => k.slice(4).replace(/@[^@]*$/, '')));
for (const o of objects) if (!copied.has(o.name)) faltam.push(`ficheiro ${o.name.split('/')[0]}/…`);
for (const k of ['db:dados', 'db:esquema', 'code:bundle', 'code:zip', 'doc:manual', 'doc:rebuild', ...envDocs.map(([k]) => k)]) if (!S.files[k] || !ids.has(S.files[k].id)) faltam.push(k);
console.log(`Verificação: ${inv.length} itens no Drive · ${data.songs.length} cânticos · ${objects.length} ficheiros · ${extra.length} duplicados arrumados · ${missingExternal.length} partituras externas sem cópia · ${faltam.length} em falta`);
S.last = { at: new Date().toISOString(), songs: data.songs.length, objects: objects.length, counts: st.counts, verificacao: { itens: inv.length, duplicados: extra.length, emFalta: faltam.length, externasSemCopia: missingExternal } };
if (faltam.length) { await saveState(true); throw new Error(`Cópia incompleta: ${faltam.length} em falta (ex.: ${faltam.slice(0, 5).join(', ')})`); }
await saveState(true);
console.log(`Feito em ${Math.round((Date.now() - t0) / 1000)} s · ${calls} pedidos ao Drive · ${JSON.stringify(st.counts)} · ${today}`);
} catch (e) { console.error('Erro: a guardar o estado antes de sair'); await saveState(true).catch(() => {}); throw e; }
