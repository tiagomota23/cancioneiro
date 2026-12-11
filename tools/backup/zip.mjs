// Cópia de segurança diária do Cancioneiro: um ZIP com tudo o que é preciso para relançar o projeto a partir de uma sessão
// nova do Claude Code, enviado para o OneDrive pessoal do Tiago (pasta da app: OneDrive/Aplicações/<app>/), mais um espelho
// incremental dos ficheiros do bucket «coro» nessa mesma pasta (armazenamento/coro/…): só se descarregam do Supabase os
// ficheiros novos ou alterados (etag e tamanho), para poupar o tráfego de saída do plano gratuito (pedido do Tiago, 11 dez).
// Corre na GitHub Action «Cópia de segurança diária» (.github/workflows/copia-diaria.yml), que prepara antes:
//   <dir>/codigo/cancioneiro.bundle (repositório com todos os ramos)
// Uso: node tools/backup/zip.mjs <dir>
// Conteúdo do ZIP (cancioneiro-AAAA-MM-DD.zip):
//   LEIA-ME.md                 = docs/RECONSTRUIR.md: começar aqui (inclui o texto para a sessão nova do Claude Code)
//   MANUAL.md                  manual da app
//   ambiente/                  AMBIENTE.md e sessoes/*.md (as sessões do Claude e as suas instruções)
//   codigo/cancioneiro.bundle  repositório git completo (todos os ramos e o histórico)
//   base-de-dados/             esquema.sql (estrutura completa: tabelas, funções, políticas, gatilhos, cron, bucket) e dados.json
//   armazenamento/objetos.json lista dos ficheiros do bucket (caminho, tamanho, tipo, etag); os ficheiros em si estão no
//                              espelho do OneDrive, armazenamento/coro/… (fora do ZIP)
//   externos/                  cópias das partituras que estão em sites externos (songs.pdf_url) + externos.json
//   canticos/                  um .txt legível por cântico (ficha, letra com acordes, tradução)
//   servicos/                  github.json (repositório, Pages, Actions) e supabase.json (funções, segredos por nome, auth)
//   manifesto.json             data, commit, contagens e sha256 de cada ficheiro
// Espelho: armazenamento/estado.json (o que já lá está, por etag e tamanho); a cada execução confirma-se pela listagem do
// OneDrive (percorrendo as pastas) e repõe-se o que faltar. Ficheiros que saem do bucket vão para armazenamento/removidos/ (nada é apagado).
// Guarda 7 cópias diárias + a última de cada uma das 4 semanas anteriores; as outras vão para a reciclagem do OneDrive.
// Falha (e o GitHub avisa por email) se faltar algum ficheiro, se o ZIP não passar o teste ou se o envio não bater certo.
// Os registos da Action são públicos: só contagens, nunca letras, nomes de pessoas nem tokens.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const FN = 'https://hmfjbyiesghqhwhqgnem.supabase.co/functions/v1/backup';
const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';
const { ACTIONS_ID_TOKEN_REQUEST_URL: TURL, ACTIONS_ID_TOKEN_REQUEST_TOKEN: TTOK, GITHUB_SHA, GITHUB_TOKEN, GITHUB_REPOSITORY = 'tiagomota23/cancioneiro' } = process.env;
const DIR = process.argv[2];
if (!TURL || !DIR) { console.error('Só corre na GitHub Action (permissions: id-token: write): node tools/backup/zip.mjs <dir>'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now();
const today = new Date().toISOString().slice(0, 10);
const NAME = `cancioneiro-${today}`;
const OUT = path.join(DIR, NAME);           // pasta que vai para o ZIP
const ZIP = path.join(DIR, NAME + '.zip');
const w = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const cp = (from, rel) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(from, f); };
async function pool(items, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await f(items[k], k); } })); }

// ---------- função backup (Supabase), com o token OIDC do GitHub ----------
async function fn(op, body) {
  const oidc = (await (await fetch(`${TURL}&audience=cancioneiro-backup`, { headers: { Authorization: `Bearer ${TTOK}` } })).json()).value;
  const r = await fetch(`${FN}?op=${op}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${oidc}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`backup ${op} → ${r.status} ${d.error || ''}`);
  return d;
}

// ---------- texto legível de cada cântico ----------
const clean = s => String(s ?? '').replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'sem título';
const LANG = { pt: 'português', la: 'latim', it: 'italiano', en: 'inglês', es: 'espanhol', fr: 'francês', de: 'alemão', gl: 'galego', ru: 'russo', sw: 'suaíli', ln: 'lingala', cu: 'eslavo eclesiástico', nap: 'napolitano', fur: 'friulano', xx: 'outra' };
const SRC = { original: 'Cancioneiro original', coro_clu: 'Coro CLU', songbook: 'Songbook', canti2024: 'CANTI 2024', novos: 'Novos Cânticos', coros_companhia: 'Coros & Companhia', librone: 'Librone dei canti' };
const stanzas = v => (v || []).map(st => (st.type === 'chorus' ? 'Refrão:\n' : '') + (st.lines || []).join('\n')).join('\n\n');
function songText(s, sources, tags, files) {
  const L = [String(s.title || '').toUpperCase(), s.author || null, '', `Número: ${s.number}`, `Língua: ${LANG[s.language] || s.language || '—'}`];
  if (sources.length) L.push(`Fontes: ${sources.map(x => SRC[x.source] || x.source).join(', ')}`);
  if (tags.length) L.push(`Etiquetas: ${tags.map(t => `${t.grp}: ${t.tag}`).join(' · ')}`);
  if (s.rights) L.push(`Direitos: ${s.rights}`);
  if (s.approved === false) L.push('Estado: por aprovar');
  if (s.lyrics_edit) L.push(`Letra editada por ${s.edited_by || '?'}${s.edited_at ? ' em ' + s.edited_at.slice(0, 10) : ''} (abaixo a editada; a original está em base-de-dados/dados.json)`);
  for (const f of files) L.push(`Ficheiro: ${f.label || f.kind || ''} → ${/^https?:/.test(f.path) ? f.path : 'armazenamento/coro/' + f.path.replace(/#.*$/, '')}`);
  if (s.pdf_url) L.push(`Partitura: ${/^https?:/.test(s.pdf_url) ? s.pdf_url + ' (cópia em externos/ se o site respondeu)' : 'armazenamento/coro/' + s.pdf_url}`);
  L.push('', '— LETRA —' + (s.has_chords ? ' (acordes entre [ ], antes da sílaba)' : ''), '', stanzas(s.lyrics_edit || s.lyrics));
  if (s.translation) L.push('', `— TRADUÇÃO (${LANG[s.translation_language] || s.translation_language || ''}) —`, '', stanzas(s.translation));
  return L.filter(x => x !== null).join('\n') + '\n';
}

// ---------- OneDrive (Microsoft Graph) ----------
let mtok = null, mAt = 0;
async function mstoken() {
  if (!mtok || Date.now() - mAt > 40 * 60e3) {
    const t = await fn('onedrive');
    if (/Files\.ReadWrite(\.All)?( |$)|Files\.Read\.All/i.test(t.scope || '')) throw new Error('A autorização do OneDrive tem de ser só da pasta da app (Files.ReadWrite.AppFolder)');
    mtok = t.access_token; mAt = Date.now(); console.log(`::add-mask::${mtok}`);
  }
  return mtok;
}
async function graph(method, url, body) {
  for (let i = 0; ; i++) {
    const r = await fetch(url.startsWith('http') ? url : GRAPH + url, { method, headers: { Authorization: `Bearer ${await mstoken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    if (r.ok) return r.status === 204 ? null : r.json();
    const t = await r.text();
    if ((r.status === 429 || r.status >= 500) && i < 6) { await sleep((+r.headers.get('retry-after') || 2 ** i * 2) * 1000); continue; }
    if (r.status === 401 && i < 1) { mtok = null; continue; }
    throw new Error(`OneDrive ${method} ${url.split('?')[0].slice(0, 80)} → ${r.status} ${t.slice(0, 200)}`);
  }
}
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
async function uploadLarge(file, name) { // sessão de envio em pedaços de 10 MiB (múltiplo de 320 KiB, como a Graph exige)
  const size = fs.statSync(file).size, CH = 32 * 320 * 1024, fd = fs.openSync(file, 'r');
  try {
    for (let s = 0; ; s++) {
      const { uploadUrl } = await graph('POST', `/special/approot:/${encPath(name)}:/createUploadSession`, { item: { '@microsoft.graph.conflictBehavior': 'replace' } });
      let pos = 0, item = null, lost = false;
      while (pos < size && !item) {
        const n = Math.min(CH, size - pos), buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, pos);
        for (let i = 0; ; i++) {
          const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Length': String(n), 'Content-Range': `bytes ${pos}-${pos + n - 1}/${size}` }, body: buf }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
          if (r.status === 200 || r.status === 201) { item = await r.json(); break; }
          if (r.status === 202) { const d = await r.json(); pos = +String(d.nextExpectedRanges?.[0] || `${pos + n}-`).split('-')[0]; break; }
          if (r.status === 404 && s < 3) { lost = true; break; } // sessão perdida: começa outra
          if ((r.status === 0 || r.status === 429 || r.status >= 500) && i < 8) { await sleep(Math.min(60e3, 2 ** i * 2000)); continue; }
          throw new Error(`envio ${r.status} ${(await r.text()).slice(0, 200)}`);
        }
        if (lost) break;
      }
      if (item) return item;
      if (!lost) throw new Error('envio terminou sem resposta final');
    }
  } finally { fs.closeSync(fd); }
}
const weekOf = d => { const t = new Date(d + 'T00:00:00Z'); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3); const y = t.getUTCFullYear(); return `${y}-${Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)}`; };

// ---------- programa ----------
fs.rmSync(OUT, { recursive: true, force: true });
console.log('A ler a base de dados…');
const data = await fn('data');
const { objects } = await fn('objects');
const { sql } = await fn('schema');
console.log(`${data.songs.length} cânticos, ${objects.length} ficheiros no armazenamento`);
w('base-de-dados/dados.json', JSON.stringify({ gerado: new Date().toISOString(), ...data }, null, 1));
w('base-de-dados/esquema.sql', sql);
w('armazenamento/objetos.json', JSON.stringify(objects.map(o => ({ name: o.name, size: +o.size, mimetype: o.mimetype || null, etag: o.etag || null })), null, 1));

// 1) armazenamento: espelho incremental no OneDrive (armazenamento/coro/<caminho>)
const MIR = 'armazenamento/coro', ST = 'armazenamento/estado.json';
const keyOf = o => `${o.etag || ''}:${+o.size}`;
async function odGetBytes(url) { // conteúdo de um ficheiro do OneDrive (a Graph redireciona para o endereço de download)
  for (let i = 0; ; i++) {
    const r = await fetch(GRAPH + url, { headers: { Authorization: `Bearer ${await mstoken()}` } }).catch(() => null);
    if (r && r.ok) return Buffer.from(await r.arrayBuffer());
    if (r && r.status === 404) return null;
    if (i < 5) { await sleep(2 ** i * 2000); continue; }
    throw new Error(`OneDrive GET ${url.slice(0, 80)} → ${r ? r.status : 'falhou'}`);
  }
}
async function odPut(rel, buf) { // envio de um ficheiro pequeno (≤ 4 MB) para a pasta da app
  for (let i = 0; ; i++) {
    const r = await fetch(`${GRAPH}/special/approot:/${encPath(rel)}:/content?@microsoft.graph.conflictBehavior=replace`, { method: 'PUT', headers: { Authorization: `Bearer ${await mstoken()}`, 'Content-Type': 'application/octet-stream' }, body: buf }).catch(() => null);
    if (r && r.ok) return r.json();
    if (r && r.status === 401 && i < 1) { mtok = null; continue; }
    if ((!r || r.status === 429 || r.status >= 500) && i < 6) { await sleep((+r?.headers.get('retry-after') || 2 ** i * 2) * 1000); continue; }
    throw new Error(`OneDrive PUT ${rel.slice(0, 60)} → ${r ? r.status : 'falhou'}`);
  }
}
async function odUpload(rel, buf) {
  if (buf.length <= 4e6) return odPut(rel, buf);
  const tmp = path.join(DIR, 'envio.tmp'); fs.writeFileSync(tmp, buf);
  try { return await uploadLarge(tmp, rel); } finally { fs.rmSync(tmp, { force: true }); }
}
const mstate = JSON.parse((await odGetBytes(`/special/approot:/${ST}:/content`))?.toString() || '{"files":{}}');
mstate.files ||= {};
const saveMState = () => odPut(ST, Buffer.from(JSON.stringify(mstate)));
// confirmar pela listagem do OneDrive o que o estado diz que lá está (um ficheiro apagado à mão volta a ser enviado)
const onOD = new Map();
const mirRoot = await graph('GET', `/special/approot:/${MIR}?$select=id`).catch(() => null);
for (const queue = mirRoot ? [[mirRoot.id, '']] : []; queue.length; ) { // percorre as pastas do espelho
  const [fid, pre] = queue.shift();
  for (let url = `/items/${fid}/children?$select=id,name,size,folder,file&$top=1000`; url; ) {
    const r = await graph('GET', url);
    for (const it of r.value) {
      if (it.folder) queue.push([it.id, pre + it.name + '/']);
      else if (it.file) onOD.set(pre + it.name, { id: it.id, size: +it.size });
    }
    url = r['@odata.nextLink'] || null;
  }
}
for (const [n, f] of Object.entries(mstate.files)) { const od = onOD.get(n); if (!od || od.id !== f.id || od.size !== f.size) delete mstate.files[n]; }
const todo = objects.filter(o => mstate.files[o.name]?.k !== keyOf(o));
console.log(`armazenamento: ${objects.length} no bucket, ${objects.length - todo.length} já no espelho, ${todo.length} por copiar`);
// primeira vez (espelho vazio): aproveitar os ficheiros do ZIP mais recente que já está no OneDrive, sem tráfego do Supabase
const seed = new Map();
if (todo.length > 100) {
  const kids0 = (await graph('GET', `/special/approot/children?$select=id,name,size&$top=200`)).value
    .filter(k => /^cancioneiro-\d{4}-\d{2}-\d{2}\.zip$/.test(k.name)).sort((a, b) => b.name.localeCompare(a.name));
  for (const z of kids0) {
    const buf = await odGetBytes(`/items/${z.id}/content`).catch(() => null);
    if (!buf) continue;
    const sd = path.join(DIR, 'semente'); fs.rmSync(sd, { recursive: true, force: true }); fs.mkdirSync(sd, { recursive: true });
    fs.writeFileSync(path.join(DIR, 'semente.zip'), buf);
    try { execFileSync('unzip', ['-qq', path.join(DIR, 'semente.zip'), '*/armazenamento/*', '-d', sd]); } catch { continue; }
    const top = fs.readdirSync(sd)[0], objs = JSON.parse(fs.readFileSync(path.join(sd, top, 'armazenamento/objetos.json'), 'utf8'));
    if (!fs.existsSync(path.join(sd, top, MIR))) continue; // ZIP já do formato novo, sem ficheiros
    for (const o of objs) seed.set(o.name, { k: keyOf(o), file: path.join(sd, top, MIR, o.name) });
    console.log(`semente: ${z.name} (${seed.size} ficheiros)`);
    break;
  }
}
// endereços assinados (2 h) só para o que tem mesmo de vir do Supabase
const signed = new Map();
async function signBatch(paths) { for (const u of (await fn('sign', { paths })).urls) if (u.url) signed.set(u.path, { url: u.url, at: Date.now() }); }
const fromSB = todo.filter(o => { const sd = seed.get(o.name); return !(sd && sd.k === keyOf(o) && fs.existsSync(sd.file) && fs.statSync(sd.file).size === +o.size); });
for (let i = 0; i < fromSB.length; i += 400) await signBatch(fromSB.slice(i, i + 400).map(o => o.name));
const failed = [];
let bytesSB = 0, bytesUp = 0, done = 0;
const need = new Set(fromSB.map(o => o.name));
await pool(todo, 4, async o => {
  let buf = null;
  if (!need.has(o.name)) buf = fs.readFileSync(seed.get(o.name).file);
  else for (let i = 0; ; i++) {
    if (!signed.has(o.name) || Date.now() - signed.get(o.name).at > 90 * 60e3 || i === 2) await signBatch([o.name]).catch(() => {});
    const r = await fetch(signed.get(o.name)?.url || 'about:blank').catch(() => null);
    if (r && r.ok) { const b = Buffer.from(await r.arrayBuffer()); if (o.size == null || b.length === +o.size) { buf = b; bytesSB += b.length; break; } }
    if (i < 4) { await sleep(2000 * (i + 1)); continue; }
    break;
  }
  if (!buf) { failed.push(o.name); return; }
  const it = await odUpload(`${MIR}/${o.name}`, buf).catch(() => null);
  if (!it || +it.size !== buf.length) { failed.push(o.name); return; }
  mstate.files[o.name] = { k: keyOf(o), id: it.id, size: +it.size }; bytesUp += buf.length;
  if (++done % 100 === 0) await saveState100();
});
async function saveState100() { await saveMState().catch(() => {}); }
// ficheiros que saíram do bucket: vão para armazenamento/removidos/ (nada é apagado)
const live = new Set(objects.map(o => o.name));
const gone = Object.keys(mstate.files).filter(n => !live.has(n));
if (gone.length) {
  let rid = (await graph('GET', `/special/approot:/armazenamento/removidos`).catch(() => null))?.id;
  if (!rid) rid = (await graph('POST', `/special/approot:/armazenamento:/children`, { name: 'removidos', folder: {}, '@microsoft.graph.conflictBehavior': 'fail' })).id;
  for (const n of gone) {
    await graph('PATCH', `/items/${mstate.files[n].id}`, { parentReference: { id: rid }, name: `${today} — ${n.replace(/\//g, ' — ')}` }).catch(() => {});
    delete mstate.files[n];
  }
}
mstate.at = new Date().toISOString();
await saveMState();
for (const o of objects) if (mstate.files[o.name]?.k !== keyOf(o) && !failed.includes(o.name)) failed.push(o.name);
console.log(`armazenamento: ${done}/${todo.length} copiados (${(bytesSB / 1e6).toFixed(1)} MB do Supabase, ${(bytesUp / 1e6).toFixed(1)} MB enviados), ${gone.length} para removidos/, ${objects.length - failed.length}/${objects.length} no espelho`);

// 2) partituras em sites externos (se o site não responder, fica registado em externos.json)
const ext = data.songs.filter(s => /^https?:\/\//.test(s.pdf_url || ''));
const extLog = [];
await pool(ext, 4, async s => {
  const r = await fetch(s.pdf_url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (Cancioneiro, cópia de segurança)' } }).catch(() => null);
  const buf = r && r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  const ok = !!(buf && buf.length && buf.length < 50e6 && buf.subarray(0, 4).toString() === '%PDF');
  if (ok) w(`externos/${s.slug}.pdf`, buf);
  extLog.push({ slug: s.slug, url: s.pdf_url, copiado: ok });
});
w('externos/externos.json', JSON.stringify(extLog.sort((a, b) => a.slug.localeCompare(b.slug)), null, 1));
console.log(`externos: ${extLog.filter(x => x.copiado).length}/${ext.length} copiados`);

// 3) cânticos legíveis
const by = (rows, k) => rows.reduce((m, r) => (m.get(r[k]) || m.set(r[k], []).get(r[k])).push(r) && m, new Map());
const srcBy = by(data.song_sources || [], 'song_slug'), tagBy = by(data.song_tags || [], 'song_slug'), fileBy = by(data.song_files || [], 'song_slug');
for (const s of data.songs) w(`canticos/${String(s.number).padStart(4, '0')} - ${clean(s.title)}.txt`, songText(s, srcBy.get(s.slug) || [], tagBy.get(s.slug) || [], fileBy.get(s.slug) || []));

// 4) documentos, ambiente e serviços
cp('docs/RECONSTRUIR.md', 'LEIA-ME.md');
cp('docs/MANUAL.md', 'MANUAL.md');
cp('docs/AMBIENTE.md', 'ambiente/AMBIENTE.md');
for (const f of fs.readdirSync('docs/sessoes').filter(f => f.endsWith('.md'))) cp(`docs/sessoes/${f}`, `ambiente/sessoes/${f}`);
if (fs.existsSync('docs/servicos/supabase.json')) cp('docs/servicos/supabase.json', 'servicos/supabase.json');
if (fs.existsSync(path.join(DIR, 'codigo/cancioneiro.bundle'))) { fs.mkdirSync(path.join(OUT, 'codigo'), { recursive: true }); fs.renameSync(path.join(DIR, 'codigo/cancioneiro.bundle'), path.join(OUT, 'codigo/cancioneiro.bundle')); }
// configuração do GitHub (o que não está nos ficheiros do repositório); o que o token da Action não pode ler fica null
const gh = async p => { const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}${p}`, { headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } }).catch(() => null); return r && r.ok ? r.json() : null; };
const repo = await gh(''), pages = await gh('/pages'), wf = await gh('/actions/workflows'), br = await gh('/branches?per_page=100'), sec = await gh('/actions/secrets'), vars = await gh('/actions/variables');
w('servicos/github.json', JSON.stringify({
  repositorio: repo && { full_name: repo.full_name, visibility: repo.visibility, default_branch: repo.default_branch, homepage: repo.homepage, has_pages: repo.has_pages },
  pages: pages && { html_url: pages.html_url, source: pages.source, build_type: pages.build_type, cname: pages.cname, https_enforced: pages.https_enforced },
  workflows: wf && wf.workflows.map(x => ({ name: x.name, path: x.path, state: x.state })),
  ramos: br && br.map(b => b.name),
  segredos_do_repositorio: sec && sec.secrets.map(s => s.name), variaveis_do_repositorio: vars && vars.variables.map(v => v.name),
}, null, 1));

// 5) verificação antes de empacotar
const faltam = [...failed.map(n => `ficheiro ${n.split('/')[0]}/…`)];
for (const rel of ['base-de-dados/dados.json', 'base-de-dados/esquema.sql', 'codigo/cancioneiro.bundle', 'servicos/github.json', 'servicos/supabase.json', 'LEIA-ME.md', 'MANUAL.md', 'ambiente/AMBIENTE.md'])
  if (!fs.existsSync(path.join(OUT, rel)) || !fs.statSync(path.join(OUT, rel)).size) faltam.push(rel);
if (!data.songs.length || sql.length < 10000) faltam.push('base de dados incompleta');
if (faltam.length) { console.error(`Em falta (${faltam.length}): ${faltam.slice(0, 20).join(', ')}`); process.exit(1); }

// 6) manifesto (sha256 de cada ficheiro) e ZIP
const list = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else list.push(f); } };
walk(OUT);
const manifest = { data: new Date().toISOString(), commit: GITHUB_SHA || null, canticos: data.songs.length, ficheiros_armazenamento: objects.length,
  espelho: { pasta: MIR, ficheiros: Object.keys(mstate.files).length, trafego_supabase_mb: +(bytesSB / 1e6).toFixed(1) },
  externos: { total: ext.length, copiados: extLog.filter(x => x.copiado).length }, tabelas: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])),
  ficheiros: list.map(f => ({ caminho: path.relative(OUT, f), bytes: fs.statSync(f).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') })) };
w('manifesto.json', JSON.stringify(manifest, null, 1));
fs.rmSync(ZIP, { force: true });
execFileSync('zip', ['-r', '-q', '-X', '-n', '.m4a:.mp3:.mp4:.ogg:.wav:.pdf:.jpg:.jpeg:.png:.webp:.bundle', ZIP, NAME], { cwd: DIR });
execFileSync('unzip', ['-tqq', ZIP]);
const size = fs.statSync(ZIP).size;
console.log(`ZIP: ${list.length + 1} ficheiros, ${(size / 1e6).toFixed(0)} MB, teste ok`);

// 7) envio para o OneDrive e verificação
const item = await uploadLarge(ZIP, NAME + '.zip');
if (+item.size !== size) { console.error(`OneDrive: tamanho ${item.size} ≠ ${size}`); process.exit(1); }
const kids = [];
for (let url = `/special/approot/children?$select=id,name,size&$top=200`; url; ) { const r = await graph('GET', url); kids.push(...r.value); url = r['@odata.nextLink'] || null; }
const zips = kids.map(k => ({ ...k, d: (k.name.match(/^cancioneiro-(\d{4}-\d{2}-\d{2})\.zip$/) || [])[1] })).filter(k => k.d).sort((a, b) => b.d.localeCompare(a.d));
if (!zips.some(k => k.name === NAME + '.zip' && +k.size === size)) { console.error('OneDrive: a cópia de hoje não aparece na pasta'); process.exit(1); }
// retenção: as 7 mais recentes + a mais recente de cada uma das 4 semanas seguintes
const keep = new Set(zips.slice(0, 7).map(k => k.id)), weeks = new Set();
for (const k of zips.slice(7)) { const wk = weekOf(k.d); if (!weeks.has(wk) && weeks.size < 4) { weeks.add(wk); keep.add(k.id); } }
let removed = 0;
for (const k of zips) if (!keep.has(k.id)) { await graph('DELETE', `/items/${k.id}`); removed++; }
console.log(`OneDrive: enviado ${(size / 1e6).toFixed(0)} MB; ${keep.size} cópias guardadas, ${removed} antigas para a reciclagem · ${Math.round((Date.now() - t0) / 1000)} s`);
