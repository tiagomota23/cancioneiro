# Segmentado

Segmentado: escolher uma de várias opções que se excluem (ex.: original / tradução, idioma no ecrã de ouvir, Coro / Cancioneiro na folha).

- Altura `--h-btn-sm`, anel interior de 1 px `--accent`, pontas em pílula, `--fs-small` 700 sem maiúsculas; toque ≥ 44 px.
- Escolhido: cheio de `--accent` (texto `--paper` nas páginas dos cânticos, `--on-accent` no ecrã de ouvir).
- No cântico, o seletor de língua tem um botão por versão do mesmo cântico noutra língua (ex.: Francês | Inglês | Latim; tocar abre essa versão); se não couber, desliza na horizontal, sem barra. A tradução para português não está no seletor: é a Secção recolhida no fim da letra (v289).
- Classes: `.lang-switch`, `.listen-langs`, `.aud-switch`.

**Partitura** (`.scores .pdf`): não é etiqueta nem segmentado — é uma ligação com o símbolo de página (`--icon-sm`), `--fs-ui`, `--accent`, altura mínima `--hit`. O mesmo elemento serve as ligações para o libronedeicanti.it e para o lisboa.verbumdei.org («Verbum Dei», v323), ambas com o símbolo de ligação externa, e «Folha Vivifica» (v316). Moldura do Vivifica (`.viv-frame`, v316; v320: um bloco com o iframe a 601 px encolhido à largura, cortado em baixo): a folha do vivifica.pt (modo Foco) dentro da app, fundo `--surface`, sem contorno; na página do cântico sem letra, 78vh; no ecrã da partitura, a altura disponível; cantos `--radius`; por baixo, «Abrir no vivifica.pt» com o mesmo elemento e o símbolo de ligação externa (v317).

A pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).
