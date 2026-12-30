// Letra do cancioneiro Verbum Dei (https://lisboa.verbumdei.org/cancioneiro/, v323): o site publica todos os cânticos
// em /apps/cancioneiro/?api=all (JSON: slug, titulo, autor, colecao_id, tom_original, cifra_raw, youtube_id…).
// cifra_raw = acordes numa linha por cima da letra (DÓ, RÉm, LÁ7, SIb…); {refrão}…{/refrão} = refrão;
// {opcional}…{/opcional} = estrofes opcionais; [Texto] = indicação (Alternativa, Latim, Capo 1…); linha em branco
// separa estrofes. Aqui passa para o formato do Cancioneiro: acordes dentro da linha ([La-]) e estrofes.
export const MARK = '(letra do cancioneiro Verbum Dei — lisboa.verbumdei.org)';
const ROOT = { DO: 'Do', RE: 'Re', MI: 'Mi', FA: 'Fa', SOL: 'Sol', LA: 'La', SI: 'Si' };
const flat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const RX = /^\(?(DO|RE|MI|FA|SOL|LA|SI)([#b]?)((?:m(?!aj)|7M|maj|dim|°|º|sus|add|aug|M|\+|-|\d)*)(?:\/(DO|RE|MI|FA|SOL|LA|SI)([#b]?))?\)?\*?$/;
const isChord = t => RX.test(flat(t));
// um «7» solto ou «(2x)» numa linha de acordes não a torna letra
const chordLine = l => { const t = l.trim().split(/\s+/).filter(Boolean); return t.length > 0 && t.some(isChord) && t.every(x => isChord(x) || /^\(?\d+x?\)?$|^[|:\-–()]+$/i.test(x)); };
export function chord(t) {
  const m = flat(t).match(RX); if (!m) return t;
  let q = m[3].replace(/7M|maj/g, '7+').replace(/^M(?=\d|$)/, '7+').replace(/º/g, '°');
  if (/^m/.test(q)) q = '-' + q.slice(1);
  return ROOT[m[1]] + m[2] + q + (m[4] ? '/' + ROOT[m[4]] + m[5] : '');
}
function merge(ch, ly) {
  const pos = []; const re = /\S+/g; let m;
  while ((m = re.exec(ch))) { if (/^\d+$/.test(m[0]) && pos.length && isChord(pos[pos.length - 1][1] + m[0])) pos[pos.length - 1][1] += m[0]; else pos.push([m.index, m[0]]); }
  let out = ly.replace(/\s+$/, '');
  if (pos.length && pos[pos.length - 1][0] > out.length) out = out.padEnd(pos[pos.length - 1][0], ' ');
  for (let i = pos.length - 1; i >= 0; i--) {
    const [c, tok] = pos[i];
    const tag = isChord(tok) ? `[${chord(tok.replace(/[()*]/g, ''))}]` : '';
    if (!tag) continue;
    const at = Math.min(c, out.length);
    out = out.slice(0, at) + tag + out.slice(at);
  }
  return out.replace(/\s+$/, '').replace(/ {2,}/g, ' ').replace(/^\s+/, '');
}
const onlyChords = ch => ch.trim().split(/\s+/).map(t => isChord(t) ? `[${chord(t.replace(/[()*]/g, ''))}]` : t).join(' ');
export function parse(raw) {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  const out = []; let cur = null, chorus = false, soft = false, note = null, chords = false;
  const close = () => { if (cur && cur.lines.length) out.push(cur); cur = null; };
  const push = l => { if (!cur) { cur = { type: chorus ? 'chorus' : 'verse', lines: [] }; if (note) { cur.lines.push(`(${note})`); note = null; } } cur.lines.push(l.slice(0, 300)); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/\t/g, '    ').replace(/\s+$/, '');
    const tag = l.trim().match(/^\{\s*(\/?)\s*(refr[aã]o|opcional)\s*\}$/i);
    if (tag) { close(); const on = !tag[1]; if (/refr/i.test(tag[2])) { chorus = on; soft = false; } else note = on ? 'opcional' : null; continue; }
    const br = l.trim().match(/^\[([^\]]{1,60})\]\s*(.*)$/);
    if (br && !isChord(br[1])) { close(); note = br[1].trim(); const rest = br[2].trim(); if (/^refr[aã]o$/i.test(note) && !rest) { note = null; if ((lines[i + 1] || '').trim()) chorus = soft = true; else { out.push({ type: 'verse', lines: ['(Refrão)'] }); } } else if (rest) { push(`(${note})`); note = null; push(chordLine(rest) ? (chords = true, onlyChords(rest)) : rest); } continue; }
    // [Refrão] sem fecho: o refrão acaba na linha em branco
    if (!l.trim()) { close(); if (soft) chorus = soft = false; continue; }
    if (chordLine(l)) {
      chords = true;
      const nx = (lines[i + 1] || '').replace(/\t/g, '    ').replace(/\s+$/, '');
      if (nx.trim() && !chordLine(nx) && !/^\s*[{[]/.test(nx)) { push(merge(l, nx)); i++; } else push(onlyChords(l));
      continue;
    }
    push(l.trim());
  }
  close();
  return { lyrics: out.slice(0, 80).map(s => ({ ...s, lines: s.lines.slice(0, 80) })), chords };
}
