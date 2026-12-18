// Letras para usar sem rede (v308, pedido do Tiago, 18 dez): os cânticos do Cancioneiro e das folhas ativas da pessoa
// ficam neste aparelho (IndexedDB), num só pedido ao servidor (op offline, com limite próprio). Depois (v309) só se
// pedem os cânticos que mudaram ou entraram no Cancioneiro; um cântico alterado entretanto vem da rede quando se abre.
// Sem renovar há 30 dias (ex.: conta retirada), a cópia é apagada. Sair da conta apaga-a.
export function init(c) {
  const { api, uid, lvl, lyrStamp, T, canc } = c; // canc(): os cânticos do Cancioneiro na lista atual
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

  // renova a cópia ao abrir a app (com rede). v309, incremental: a lista de cânticos diz quais mudaram desde a cópia
  // (updated_at / edited_at) e quais entraram no Cancioneiro; pede só esses (no máximo de 6 em 6 horas). A cópia
  // completa só na 1.ª vez ou se o perfil mudou de nível de acordes. Sem nada a pedir, uma vez por semana um pedido vazio
  // confirma que a conta ainda tem acesso (senão, aos 30 dias, a cópia apaga-se).
  const fresh = (rows, sl) => { const s = rows[sl]; return s ? { lyrics: s[0], translation: s[1], edited: !!s[2], u: lyrStamp(sl) } : null; };
  function sync(force) {
    return busy || (busy = (async () => {
      if (!navigator.onLine) return;
      if (!rec) await load();
      const chords = lvl() >= 2;
      if (!rec || (rec.lvl >= 2) !== chords) {
        const d = await api('offline', {}), songs = {};
        for (const sl of Object.keys(d.songs || {})) songs[sl] = fresh(d.songs, sl);
        // none: cânticos do Cancioneiro que o servidor não deu (ex.: por aprovar) — não se pedem de novo enquanto não mudarem
        const none = {}; for (const sl of canc()) if (!songs[sl]) none[sl] = lyrStamp(sl);
        rec = { at: d.at, saved: Date.now(), checked: Date.now(), lvl: lvl(), songs, none };
        await save(); T.track('offline', 'copia', { n: Object.keys(songs).length });
        return;
      }
      if (!force && Date.now() - (rec.checked || 0) < 6 * 3600e3) return;
      if (!canc().length) return; // a lista ainda não chegou: sem ela, tudo pareceria mudado
      const changed = Object.keys(rec.songs).filter(sl => rec.songs[sl].u !== lyrStamp(sl));
      const none = rec.none || (rec.none = {});
      const added = canc().filter(sl => !rec.songs[sl] && none[sl] !== lyrStamp(sl));
      const want = [...new Set([...changed, ...added])];
      if (!want.length && Date.now() - rec.saved < WEEK) { rec.checked = Date.now(); await save(); return; }
      const d = await api('offline', { slugs: want.slice(0, 1000) });
      for (const sl of want) { const v = fresh(d.songs || {}, sl); if (v) { rec.songs[sl] = v; delete none[sl]; } else { delete rec.songs[sl]; none[sl] = lyrStamp(sl); } } // não veio: já não está no Cancioneiro nem em folhas
      rec.at = d.at; rec.saved = rec.checked = Date.now();
      await save(); if (want.length) T.track('offline', 'atualizacao', { n: want.length });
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
