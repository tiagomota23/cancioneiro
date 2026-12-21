// Letra de uma folha do vivifica.pt (v316): a versão principal do cântico, no estado Angular da página (ng-state).
// O Vivifica guarda os acordes entre chavetas ({Am}), em notação inglesa; aqui passam para a do Cancioneiro
// ([La-]). Estrofes separadas por linhas em branco; «[chorus]» marca o refrão. Só para rascunho: um Maestro revê.
const NOTE = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const one = c => {
  const m = c.match(/^([A-G])([#b]?)(.*)$/);
  if (!m) return c;
  let q = m[3].replace(/△|t(?=\d|$)/g, 'maj').replace(/^maj$/, 'maj7');
  if (/^m(?!aj)/.test(q)) q = '-' + q.slice(1);
  return NOTE[m[1]] + m[2] + q;
};
export const chord = c => c.trim().split('/').map(one).join('/');

export function parse(html, id) {
  const m = html.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Não foi possível ler a folha do Vivifica.');
  let song = null;
  for (const v of Object.values(JSON.parse(m[1]))) { const b = v && v.b; if (b && b.id === id && Array.isArray(b.versions)) { song = b; break; } }
  if (!song || !song.versions.length) throw new Error('A folha do Vivifica não tem letra.');
  const ver = song.versions.find(v => v.id === song.main_version_id) || song.versions[0];
  const text = String(ver.lyrics || '').replace(/\r/g, '');
  const out = [];
  let cur = null;
  const close = () => { if (cur && cur.lines.length) out.push(cur); cur = null; };
  for (const raw of text.split('\n')) {
    const tag = raw.trim().match(/^\[(chorus|verse|refr[aã]o|bridge|intro)\]$/i);
    if (tag) { close(); cur = { type: /chorus|refr/i.test(tag[1]) ? 'chorus' : 'verse', lines: [] }; continue; }
    const line = raw.replace(/\{([^}]{1,12})\}/g, (_, c) => `[${chord(c)}]`).replace(/[ \t]+$/, '').replace(/\] {2,}(?=\[)/g, '] ');
    if (!line.trim()) { close(); continue; }
    if (!cur) cur = { type: 'verse', lines: [] };
    cur.lines.push(line.slice(0, 300));
  }
  close();
  if (!out.length) throw new Error('A folha do Vivifica não tem letra.');
  return out.slice(0, 80).map(s => ({ ...s, lines: s.lines.slice(0, 80) }));
}

export async function vivLyrics(ref) {
  const r = await fetch('https://vivifica.pt/canticos/' + ref, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Mozilla/5.0 (Cancioneiro)', Accept: 'text/html' } }).catch(() => null);
  if (!r || !r.ok) throw new Error('Não foi possível abrir a folha do Vivifica.');
  return parse(await r.text(), +ref.split('/')[0]);
}
