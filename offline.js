// Letras para usar sem rede (v308, pedido do Tiago, 18 dez), guardadas neste aparelho (IndexedDB «cancioneiro-offline»).
// v310: só o perfil Cancioneiro descarrega a cópia — os cânticos do Cancioneiro e das folhas, num pedido ao servidor
// (op offline, com limite próprio); depois (v309) só os que mudaram ou entraram no Cancioneiro. Nos perfis Coro e
// Maestro não há descarga: guardam-se as letras que a pessoa já abriu (e as das folhas descarregadas), sem limite.
// Uma cópia por nível de acordes (sem acordes / com acordes). Sem uso há 30 dias (ex.: conta retirada), a cópia é
// apagada. Sair da conta apaga tudo. Um cântico alterado desde que foi guardado vem da rede quando se abre.
export function init(c) {
  const { api, uid, lvl, lyrStamp, T, canc } = c; // canc(): os cânticos do Cancioneiro na lista atual
  const DB = 'cancioneiro-offline', ST = 'letras', WEEK = 7 * 864e5, MAX_AGE = 30 * 864e5;
  // rec: { at, saved, checked, songs: { slug: { lyrics, translation, edited, u } }, none: { slug: u } }
  let rec = null, recKey = null, busy = null;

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
  const chords = () => lvl() >= 2;
  const key = () => 'u.' + uid() + (chords() ? '.c' : '.n');
  async function load() {
    const k = key();
    try { rec = (await tx('readonly', s => s.get(k))) || null; } catch (e) { rec = null; }
    recKey = k;
    if (rec && Date.now() - rec.saved > MAX_AGE) { rec = null; try { await tx('readwrite', s => s.delete(k)); } catch (e) {} }
    try { await tx('readwrite', s => s.delete('u.' + uid())); } catch (e) {} // cópia da v308/v309 (sem nível)
    return rec;
  }
  const ensure = () => recKey === key() ? Promise.resolve(rec) : load();
  async function save() { try { const k = recKey; await tx('readwrite', s => s.put(rec, k)); } catch (e) { /* sem espaço: fica em memória */ } }
  async function clear() { rec = null; recKey = null; try { await tx('readwrite', s => s.clear()); } catch (e) {} }

  // perfil Cancioneiro: renova a cópia ao abrir a app (com rede). Incremental (v309): a lista de cânticos diz quais
  // mudaram desde a cópia (updated_at / edited_at) e quais entraram no Cancioneiro; pede só esses (no máximo de 6 em 6
  // horas). Sem nada a pedir, uma vez por semana um pedido vazio confirma que a conta ainda tem acesso.
  const fresh = (rows, sl) => { const s = rows[sl]; return s ? { lyrics: s[0], translation: s[1], edited: !!s[2], u: lyrStamp(sl) } : null; };
  function sync(force) {
    return busy || (busy = (async () => {
      await ensure();
      if (!navigator.onLine || chords()) return; // Coro e Maestro: só o que já abriram (put)
      if (!rec || !rec.at) {
        const d = await api('offline', {}), songs = {};
        for (const sl of Object.keys(d.songs || {})) songs[sl] = fresh(d.songs, sl);
        // none: cânticos do Cancioneiro que o servidor não deu (ex.: por aprovar) — não se pedem de novo enquanto não mudarem
        const none = {}; for (const sl of canc()) if (!songs[sl]) none[sl] = lyrStamp(sl);
        rec = { at: d.at, saved: Date.now(), checked: Date.now(), songs, none };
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
  // Coro e Maestro: guarda a letra que acabou de vir da rede (v = entrada da cache de letras da app)
  let putTimer = null;
  async function put(slug, v) {
    if (!chords() || !v || v.draft) return;
    await ensure();
    if (!rec) rec = { saved: Date.now(), songs: {} };
    rec.songs[slug] = { lyrics: v.lyrics, translation: v.translation, edited: v.edited, u: v.u };
    rec.saved = Date.now();
    clearTimeout(putTimer); putTimer = setTimeout(save, 800); // várias de seguida (folhas): uma só escrita
  }
  // a letra guardada, no formato da cache de letras da app; fresh: só se o cântico não mudou desde que foi guardado
  function get(slug, fresh) {
    if (recKey !== key()) { load().catch(() => {}); return null; } // mudou de perfil: a outra cópia vem a seguir
    const s = rec && rec.songs[slug];
    if (!s || (fresh && s.u !== lyrStamp(slug))) return null;
    return { lyrics: s.lyrics, translation: s.translation, edited: s.edited, nc: !chords(), m: false, draft: null, u: s.u };
  }
  const count = () => rec && recKey === key() ? Object.keys(rec.songs).length : 0;
  const savedAt = () => rec ? rec.saved : 0;
  return { load, sync, get, put, clear, count, savedAt, chords };
}
