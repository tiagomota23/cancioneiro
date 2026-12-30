// Supabase Edge Function: atualização semanal do cancioneiro Verbum Dei (https://lisboa.verbumdei.org/cancioneiro/, v323).
// O site publica todos os cânticos em /apps/cancioneiro/?api=all (JSON). Cânticos já ligados (song_sources verbumdei,
// ref = slug da página no site): acrescenta a secção (song_tags grp «Verbum Dei» = coleção do site) e, se a letra no
// site mudou e a do Cancioneiro ainda é a do Verbum Dei (1.ª linha MARK, sem edição de um Maestro), atualiza-a
// (cifra.js). Cânticos novos no site: só são comunicados por email (a webapp verifica se já existem com outro nome
// antes de criar). Nada se apaga: o que sai do site fica (só é comunicado). Como a sync-librone.
import { parse, MARK } from './cifra.js';
const SB = Deno.env.get('SUPABASE_URL'); const SK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); const RESEND = Deno.env.get('RESEND_API_KEY');
const ADMIN = 'tiago.mota@gmail.com'; const APP = 'https://tiagomota23.github.io/cancioneiro/';
const SITE = 'https://lisboa.verbumdei.org/cancioneiro/';
const API = 'https://lisboa.verbumdei.org/apps/cancioneiro/?api=all';
const GRP = 'Verbum Dei';
const COL: Record<string, string> = { '1': 'Principal', '2': 'Antigo', '3': 'Internacional' };
const HDR = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...HDR, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
async function all(path: string) {
  const out = [];
  for (let off = 0; ; off += 1000) { const r = await rest(`${path}&limit=1000&offset=${off}`); out.push(...r); if (r.length < 1000) return out; }
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const list = (items: string[]) => `<ul style="padding-left:20px;margin:8px 0">${items.map(x => `<li>${x}</li>`).join('')}</ul>`;
const wrap = (title: string, body: string) => `<div style="font-family:Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e3e3e3;border-radius:12px;overflow:hidden"><div style="background:#1ab07f;color:#ffffff;padding:16px 22px;font-size:20px;letter-spacing:4px">CANCIONEIRO</div><div style="padding:22px;color:#333333;font-size:15px;line-height:1.5"><h2 style="margin:0 0 14px;font-size:18px;color:#12966a">${title}</h2>${body}</div></div>`;
async function sendEmail(subject: string, html: string) {
  if (!RESEND || !ADMIN) return;
  await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Cancioneiro <onboarding@resend.dev>', to: [ADMIN], subject, html }) });
}
// comparação só do texto: sem acordes nem linhas entre parênteses (marcas, «opcional», indicações)
const plain = (ly: { lines?: string[] }[]) => ly.map(st => (st.lines || []).join('\n')).join('\n').split('\n').map(l => l.replace(/\[[^\]]*\]/g, '')).filter(l => !/^\s*\(.*\)\s*$/.test(l)).join('\n');
const words = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || []).join(' ');
const songUrl = (slug: string) => `${SITE}${encodeURIComponent(slug)}/`;
const head = (tom?: string) => tom ? `${MARK.slice(0, -1)} · tom original ${tom.replace(/\s/g, '')})` : MARK;

async function claimJob(job: string) {
  const since = new Date(Date.now() - 10 * 60e3).toISOString();
  const r = await rest(`job_requests?job=eq.${job}&requested_at=gte.${since}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
  return Array.isArray(r) && r.length > 0;
}
Deno.serve(async () => {
  if (!(await claimJob('sync-verbumdei').catch(() => false))) return json({ error: 'sem pedido do agendamento' }, 403);
  const sum = { newSongs: [] as string[], gone: [] as string[], tags: [] as string[], lyrics: [] as string[], songs: 0 };
  let error: string | null = null;
  try {
    const r = await fetch(API, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Cancioneiro)' } });
    if (!r.ok) throw new Error(`api=all HTTP ${r.status}`);
    const site = await r.json();
    if (!Array.isArray(site) || site.length < 500) throw new Error(`lista com só ${Array.isArray(site) ? site.length : 0} cânticos (mudou o formato?)`);
    sum.songs = site.length;
    const linked = await all('song_sources?source=eq.verbumdei&select=song_slug,ref&order=song_slug');
    const byRef = new Map<string, string[]>(); for (const x of linked) { if (!byRef.has(x.ref)) byRef.set(x.ref, []); byRef.get(x.ref)!.push(x.song_slug); }
    const tags = new Set((await all(`song_tags?grp=eq.${encodeURIComponent(GRP)}&select=song_slug,tag&order=song_slug`)).map((x: { song_slug: string; tag: string }) => x.song_slug + '|' + x.tag));
    const mine = new Map((await all(`songs?select=slug,title,lyrics&lyrics_edit=is.null&lyrics->0->lines->>0=like.${encodeURIComponent('(letra do cancioneiro Verbum Dei*')}&order=slug`)).map((s: { slug: string }) => [s.slug, s]));
    const seen = new Set<string>();
    for (const c of site) {
      seen.add(c.slug);
      const slugs = byRef.get(c.slug);
      if (!slugs) { sum.newSongs.push(`<a href="${songUrl(c.slug)}">${esc(c.titulo)}</a>`); continue; }
      const cat = COL[String(c.colecao_id)];
      for (const slug of slugs) {
        if (cat && !tags.has(slug + '|' + cat)) {
          await rest('song_tags?on_conflict=song_slug,grp,tag', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify([{ song_slug: slug, grp: GRP, tag: cat }]) });
          tags.add(slug + '|' + cat); sum.tags.push(`${esc(c.titulo)} — ${esc(cat)}`);
        }
        // letras: só as que ainda são as do Verbum Dei (1.ª linha MARK) e sem edição de um Maestro
        const s = mine.get(slug) as { slug: string; title: string; lyrics: { lines?: string[] }[] } | undefined;
        if (!s || !c.cifra_raw) continue;
        const p = parse(c.cifra_raw);
        if (!p.lyrics.length || words(plain(s.lyrics.slice(1))) === words(plain(p.lyrics))) continue;
        const lyrics = [{ type: 'verse', lines: [head(c.tom_original)] }, ...p.lyrics];
        await rest(`songs?slug=eq.${encodeURIComponent(slug)}&lyrics_edit=is.null`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lyrics, has_chords: p.chords, updated_at: new Date().toISOString() }) });
        sum.lyrics.push(`<a href="${songUrl(c.slug)}">${esc(s.title)}</a>`);
      }
    }
    for (const [ref] of byRef) if (!seen.has(ref)) sum.gone.push(esc(ref));
  } catch (e) { error = String((e as Error).message || e); }
  await rest('verbumdei_sync_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ summary: sum, error }) }).catch(() => {});
  const any = sum.newSongs.length + sum.gone.length + sum.tags.length + sum.lyrics.length;
  if (error) await sendEmail('Cancioneiro: atualização do «Verbum Dei» falhou', wrap('Atualização do «Verbum Dei» falhou', `<p>${esc(error)}</p><p><a href="${SITE}">Ver o site</a></p>`));
  else if (any) {
    const sec = (t: string, a: string[]) => a.length ? `<p><b>${t} (${a.length})</b></p>${list(a)}` : '';
    await sendEmail(`Cancioneiro: novidades no «Verbum Dei» (${any})`, wrap('Novidades no «Verbum Dei»', `<p>A verificação semanal do lisboa.verbumdei.org encontrou:</p>` +
      sec('Cânticos novos no site — para rever (ver se já existem com outro nome; se não, criar)', sum.newSongs) +
      sec('Letras atualizadas (iguais às do site; as editadas por um Maestro não mudam)', sum.lyrics) +
      sec('Secções acrescentadas', sum.tags) +
      sec('Saíram do site (mantidos no Cancioneiro)', sum.gone) + `<p><a href="${SITE}">Ver o site</a> · <a href="${APP}">Abrir o Cancioneiro</a></p>`));
  }
  return json({ newSongs: sum.newSongs.length, gone: sum.gone, tags: sum.tags.length, lyrics: sum.lyrics.length, songs: sum.songs, error }, error ? 500 : 200);
});
