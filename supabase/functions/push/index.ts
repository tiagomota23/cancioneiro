// Notificações push (Web Push / VAPID). Chamada pelo gatilho push_on_publish (pg_net, sem chave) quando uma folha é
// publicada. Não recebe dados: envia só o que está em push_outbox por enviar, por isso chamá-la sem razão não faz nada.
// Nunca envia letras nem emails: a notificação leva o título da folha, a data e a rota na app.
// Segredo: VAPID_PRIVATE_KEY (JWK P-256 com d, x, y). A chave pública correspondente está em config.js.
import { send, vapidKeys } from './webpush.js';

const SB = Deno.env.get('SUPABASE_URL');
const SK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const SUBJECT = 'https://tiagomota23.github.io/cancioneiro/'; // contacto VAPID: o endereço da app (sem email)
const HDR = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const ENDPOINT_OK = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com)\//;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

async function rest(path, init = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...HDR, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const patch = (path, body) => rest(path, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body) });
const dia = d => new Date(d + 'T12:00:00Z').toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Lisbon' });

let vapid = null;
async function deliver(subs, payload, topic) {
  vapid ||= await vapidKeys(JSON.parse(Deno.env.get('VAPID_PRIVATE_KEY') || '{}'));
  const ok = [], gone = [], bad = [];
  for (let i = 0; i < subs.length; i += 20) {
    await Promise.all(subs.slice(i, i + 20).map(async s => {
      if (!ENDPOINT_OK.test(s.endpoint)) { gone.push(s); return; }
      let st = 0;
      try { st = await send(s, payload, vapid, { subject: SUBJECT, ttl: 86400, topic }); } catch (_) { st = 0; }
      (st >= 200 && st < 300 ? ok : st === 404 || st === 410 ? gone : bad).push(s);
    }));
  }
  const now = new Date().toISOString(), ids = a => a.map(s => s.id).join(',');
  if (ok.length) await patch(`push_subs?id=in.(${ids(ok)})`, { last_ok_at: now, fails: 0 });
  if (gone.length) await rest(`push_subs?id=in.(${ids(gone)})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  for (const s of bad) await patch(`push_subs?id=eq.${s.id}`, { last_fail_at: now, fails: (s.fails || 0) + 1 });
  return { ok: ok.length, gone: gone.length, failed: bad.length };
}

async function folha(ev) {
  const [c] = await rest(`collections?id=eq.${ev.ref}&select=id,title,event_date,published,expires_at`);
  if (!c || !c.published || new Date(c.expires_at) < new Date()) return { ok: 0, skipped: true };
  const subs = await rest('rpc/push_folha_subs', { method: 'POST', body: JSON.stringify({ cid: c.id, actor: ev.actor || '' }) });
  return deliver(subs, {
    title: 'Folha nova',
    body: c.title + (c.event_date ? ' — ' + dia(c.event_date) : ''),
    url: '#/lista/colecao-' + c.id,
    tag: 'folha-' + c.id,
  }, 'folha-' + String(c.id).replace(/-/g, '').slice(0, 26));
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  try {
    const since = new Date(Date.now() - 86400e3).toISOString();
    const evs = await rest(`push_outbox?sent_at=is.null&created_at=gte.${since}&order=id&limit=10&select=id,kind,ref,actor`);
    const out = [];
    for (const ev of evs) {
      // reservar o evento (duas chamadas ao mesmo tempo não o enviam duas vezes)
      const got = await rest(`push_outbox?id=eq.${ev.id}&sent_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ sent_at: new Date().toISOString() }) });
      if (!got.length) continue;
      const r = ev.kind === 'folha' ? await folha(ev) : { ok: 0 };
      await patch(`push_outbox?id=eq.${ev.id}`, { sent: r.ok });
      out.push({ id: ev.id, ...r });
    }
    return json({ events: out });
  } catch (e) {
    return json({ error: String(e.message || e).slice(0, 200) }, 500);
  }
});
