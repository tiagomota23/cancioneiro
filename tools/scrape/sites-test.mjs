// node tools/scrape/sites-test.mjs — testa parsePage (supabase/functions/conteudo/index.ts) sem rede.
// Páginas de exemplo com a estrutura típica de vários tipos de sites de letras (feitas de memória, aproximadas; texto
// fictício). Verifica título, autor, número de versos e de estrofes e que o ruído (menus, listas, comentários) fica fora.
import fs from 'fs';
const src = fs.readFileSync(new URL('../../supabase/functions/conteudo/index.ts', import.meta.url), 'utf8');
const grab = (a, b) => { const i = src.indexOf(a); return src.slice(i, src.indexOf(b, i)); };
const parsePage = new Function([grab('const norm =', '\n'), grab('const decodeEnt =', '\nconst htmlText'), grab('const htmlText =', '\nasync function scrape'), grab('function parsePage(', '\n// apagar um ficheiro')].join('\n') + '\nreturn parsePage;')();

const V = (n, s = 0) => Array.from({ length: n }, (_, i) => `Verso de exemplo número ${s + i + 1}`);
const NAV = `<nav><ul>${Array.from({ length: 12 }, (_, i) => `<li><a href="/x${i}">Menu ${i}</a></li>`).join('')}</ul></nav>`;
const RELATED = `<div class="related"><h3>Mais músicas</h3><ol>${Array.from({ length: 15 }, (_, i) => `<li><a href="/madredeus/m${i}/">Outra música ${i}</a></li>`).join('')}</ol></div>`;
const COMMENTS = `<div class="comments">${Array.from({ length: 5 }, (_, i) => `<p>Comentário de um visitante com um texto comprido que é prosa e não letra de uma música, escrito para ocupar espaço e parecer real número ${i}.</p>`).join('')}</div>`;
const FOOT = `<footer><p>© 2026 Site</p><p>Termos</p><p>Privacidade</p><p>Contactos</p></footer>`;
const st = (a, b) => [a, b];

const cases = [
  ['letras.mus.br', 'https://www.letras.mus.br/madredeus/43521/',
    `<html><head><title>Milagre - Madredeus - LETRAS.MUS.BR</title><meta property="og:site_name" content="Letras.mus.br"><meta property="og:title" content="Milagre - Madredeus - LETRAS.MUS.BR"></head><body>${NAV}
    <div class="cnt-head"><h1 class="textStyle-primary">Milagre</h1><h2 class="textStyle-secondary"><a href="/madredeus/">Madredeus</a></h2></div>
    <div class="lyric"><div class="lyric-original"><p>${V(4).join('<br/>')}</p><p>${V(4, 4).join('<br/>')}</p><p>${V(2, 8).join('<br/>')}</p></div></div>
    <div class="lyric-cnt"><p>Composição: Pedro Ayres Magalhães / Rodrigo Leão.</p></div>${RELATED}${COMMENTS}${FOOT}</body></html>`, { title: 'Milagre', author: 'Madredeus', lines: 10, stanzas: 3 }],
  ['Cifra Club (pre com acordes)', 'https://www.cifraclub.com.br/madredeus/milagre/',
    `<title>MILAGRE - Madredeus (Cifra para Violão) | Cifra Club</title><meta property="og:title" content="Milagre - Madredeus - Cifra Club">${NAV}
    <h1 class="t1">Milagre</h1><h2 class="t3"><a href="/madredeus/">Madredeus</a></h2>
    <div class="cifra_cnt"><pre>[Intro] <b>Am</b>  <b>G</b>  <b>F</b>

<b>Am</b>         <b>G</b>
${V(1)[0]}
<b>F</b>          <b>E</b>
${V(1, 1)[0]}
${V(1, 2)[0]}

<b>Am</b>   <b>G</b>
${V(3, 3).join('\n')}</pre></div>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 6, stanzas: 2 }],
  ['Vagalume', 'https://www.vagalume.com.br/madredeus/milagre.html',
    `<title>Milagre - Madredeus - VAGALUME</title>${NAV}<div id="lyricContent"><h1>Milagre</h1><h2><a href="/madredeus/">Madredeus</a></h2><div id="lyrics">${V(4).join('<br>')}<br><br>${V(4, 4).join('<br>')}</div></div>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
  ['AZLyrics (div sem classe, «Artist - Song Lyrics | Site»)', 'https://www.azlyrics.com/lyrics/madredeus/milagre.html',
    `<title>Madredeus - Milagre Lyrics | AZLyrics.com</title>${NAV}<div class="col-xs-12 text-center"><div class="lyricsh"><h2><b>Madredeus Lyrics</b></h2></div><b>"Milagre"</b><br><br>
    <!-- Usage of azlyrics.com content by any third-party lyrics provider is prohibited. --><div>\n${V(4).map(v => v + '<br>\n').join('')}<br>\n${V(4, 4).map(v => v + '<br>\n').join('')}</div><br><br><div class="smt"><small>Writer(s): Pedro Ayres Magalhães</small></div></div>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
  ['Genius (data-lyrics-container, título «Artist – Song Lyrics | Genius Lyrics»)', 'https://genius.com/Madredeus-milagre-lyrics',
    `<title>Madredeus – Milagre Lyrics | Genius Lyrics</title><meta property="og:title" content="Madredeus – Milagre">${NAV}<h1 class="SongHeader__Title"><span>Milagre</span></h1><a class="StyledLink HeaderArtistAndTracklist__Artist" href="https://genius.com/artists/Madredeus">Madredeus</a>
    <div data-lyrics-container="true" class="Lyrics__Container">[Verso 1]<br/>${V(4).join('<br/>')}<br/><br/>[Refrão]<br/>${V(2, 4).join('<br/>')}</div>${COMMENTS}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 6, stanzas: 2 }],
  ['Lyrics.com (pre#lyric-body-text, artista em ligação /artist/)', 'https://www.lyrics.com/lyric/123456/Madredeus/Milagre',
    `<title>Madredeus - Milagre Lyrics | Lyrics.com</title>${NAV}<h1 id="lyric-title-text" class="lyric-title">Milagre</h1><h3 class="lyric-artist"><a href="artist/Madredeus">Madredeus</a></h3><pre id="lyric-body-text" class="lyric-body">${V(4).join('\n')}\n\n${V(4, 4).join('\n')}</pre>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
  ['blogue WordPress (entry-title «Letra de X – Y», entry-content com <p>)', 'https://blogdocoro.wordpress.com/2020/05/milagre/',
    `<title>Letra de Milagre – Madredeus | Blog do Coro</title><meta property="og:site_name" content="Blog do Coro">${NAV}<article><h1 class="entry-title">Letra de Milagre – Madredeus</h1><div class="entry-meta">Publicado por Ana em 3 de maio</div><div class="entry-content"><p>Partilho a letra desta música que cantámos ontem na missa das onze, a pedido de várias pessoas do coro e da paróquia.</p><p>${V(4).join('<br />\n')}</p><p>${V(4, 4).join('<br />\n')}</p></div></article>${COMMENTS}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
  ['site italiano («Testo Milagre - Madredeus», div.testo)', 'https://www.angolotesti.it/M/testi_canzoni_madredeus_1234/testo_canzone_milagre_5678.html',
    `<title>Testo Milagre - Madredeus - Angolo Testi</title>${NAV}<h1>Testo Milagre</h1><h2>Madredeus</h2><div class="testo">${V(3).join('<br>')}<br><br>${V(3, 3).join('<br>')}</div>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 6, stanzas: 2 }],
  ['site francês («Paroles Milagre par Madredeus»)', 'https://www.paroles.net/madredeus/paroles-milagre',
    `<title>Paroles Milagre par Madredeus - Paroles.net</title>${NAV}<h1>Paroles Milagre</h1><div class="song-text"><p>${V(4).join('<br>')}</p><p>${V(4, 4).join('<br>')}</p></div>${RELATED}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
  ['página de cânticos de uma paróquia (tabela, autor «Autor:»)', 'https://paroquia.exemplo.pt/canticos/entrada/42',
    `<title>Cânticos - Paróquia</title>${NAV}<table><tr><td><h3>Milagre</h3><p><b>Autor:</b> Madredeus</p></td></tr><tr><td>${V(4).join('<br>')}<br><br>R: ${V(2, 4).join('<br>')}</td></tr></table>${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 6, stanzas: 2 }],
  ['JSON-LD MusicRecording com byArtist', 'https://musica.exemplo.com/t/99',
    `<title>Ouvir agora</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"Ouvir"},{"@type":"MusicRecording","name":"Milagre","byArtist":{"@type":"MusicGroup","name":"Madredeus"},"recordingOf":{"@type":"MusicComposition","lyrics":{"@type":"CreativeWork","text":"${V(4).join('\\n')}\\n\\n${V(4, 4).join('\\n')}"}}}]}</script>${NAV}${FOOT}`, { title: 'Milagre', author: 'Madredeus', lines: 8, stanzas: 2 }],
];
let bad = 0;
for (const [name, u, html, e] of cases) {
  let r; try { r = parsePage(html, new URL(u)); } catch (x) { console.log('✗', name, '—', x.message); bad++; continue; }
  const ls = r.text.split('\n').filter(l => l.trim()), sn = r.text.split(/\n\s*\n/).length;
  const noise = /Menu \d|Outra música|Comentário|©|Termos|Composição|Writer|Partilho|\[Intro\]|^Am\b/m.test(r.text);
  const fails = [r.title !== e.title && `título «${r.title}»`, r.author !== e.author && `autor «${r.author}»`, ls.length !== e.lines && `${ls.length} versos (esperado ${e.lines})`, sn !== e.stanzas && `${sn} estrofes (esperado ${e.stanzas})`, noise && 'ruído na letra'].filter(Boolean);
  if (fails.length) { bad++; console.log('✗', name, '—', fails.join('; '), '\n   ', JSON.stringify(r.text.slice(0, 160))); } else console.log('✓', name);
}
console.log(bad ? `${bad} falhas` : 'tudo ok'); process.exit(bad ? 1 : 0);
