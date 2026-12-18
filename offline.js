// Letras para usar sem rede (v308, pedido do Tiago, 18 dez): os cânticos do Cancioneiro e das folhas ativas da pessoa
// ficam neste aparelho (IndexedDB), num só pedido ao servidor (op offline, com limite próprio). Renova-se no máximo uma
// vez por semana (e só desce tudo se alguma letra mudou); um cântico alterado entretanto vem da rede quando se abre.
// Sem renovar há 30 dias (ex.: conta retirada), a cópia é apagada. Sair da conta apaga-a.
export function init(c) {
  const { api, uid, lvl, lyrStamp, T } = c;
  const DB = 'cancioneiro-offline', ST = 'letras', WEEK = 7 * 864e5, MAX_AGE = 30 * 864e5;
  let rec = null, busy = null; // { at, saved, lvl, songs: { slug: { lyrics, translation, edited, u } } }

  const db = () => new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  async function tx(mode, fn) {
    const d = await db();
    try {
      return await new Promise((ok, no) => { const t = d.transaction(ST, mode), q = fn(t.objectStore(ST)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); });
    } finally { d.close(); }
  }
  const key = () => 'u.' + uid();
  async function load() {
    try { rec = (await tx('readonly', s => s.get(key()))) || null; } catch (e) { rec = null; }
    if (rec && Date.now() - rec.saved > MAX_AGE) { await clear(); }
    return rec;
  }
  async function save() { try { await tx('readwrite', s => s.put(rec, key())); } catch (e) { /* sem espaço: fica em memória */ } }
  async function clear() { rec = null; try { await tx('readwrite', s => s.clear()); } catch (e) {} }

  // renova a cópia (ao abrir a app, com rede): no máximo uma vez por semana, ou se o perfil mudou de nível de acordes
  function sync(force) {
    return busy || (busy = (async () => {
      if (!navigator.onLine) return;
      if (!rec) await load();
      const chords = lvl() >= 2;
      if (!force && rec && (rec.lvl >= 2) === chords && Date.now() - rec.saved < WEEK) return;
      const d = await api('offline', rec && (rec.lvl >= 2) === chords ? { have: rec.at } : {});
      if (d.same) { rec.saved = Date.now(); await save(); return; }
      const songs = {};
      for (const [sl, [lyrics, translation, edited]] of Object.entries(d.songs || {})) songs[sl] = { lyrics, translation, edited: !!edited, u: lyrStamp(sl) };
      rec = { at: d.at, saved: Date.now(), lvl: lvl(), songs };
      await save();
      T.track('offline', 'copia', { n: Object.keys(songs).length });
    })().catch(() => {}).finally(() => { busy = null; }));
  }
  // a letra guardada, no formato da cache de letras da app; fresh: só se o cântico não mudou desde a cópia
  function get(slug, fresh) {
    const s = rec && rec.songs[slug];
    if (!s || (fresh && s.u !== lyrStamp(slug))) return null;
    return { lyrics: s.lyrics, translation: s.translation, edited: s.edited, nc: rec.lvl < 2, m: false, draft: null, u: s.u };
  }
  const count = () => rec ? Object.keys(rec.songs).length : 0;
  const savedAt = () => rec ? rec.saved : 0;
  return { load, sync, get, clear, count, savedAt };
}
