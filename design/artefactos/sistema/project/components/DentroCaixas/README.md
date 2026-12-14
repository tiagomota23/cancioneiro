# Dentro das caixas

Botões dentro de uma caixa de texto, encostados à direita (recuo de 6 px; nas caixas de várias linhas, 6 px do topo). Cinzentos e calmos: `--chip-bg` com texto `--text` (cerca de 10:1), raio `--pill`, altura `--h-btn-sm`, área de toque alargada pelo `::after` (≈ 44 px). Iguais no modo escuro: as janelas são sempre claras.

- **Apagar o texto** (`.clr-btn`, v286–v294, pedido do Tiago) — círculo de `--h-btn-sm` com o «×» desenhado em `--icon-sm`, traço `--stroke`. Aparece só na caixa em uso e com texto; um só botão para toda a app, posto pelo JavaScript ao lado da caixa em uso; a caixa ganha `.clr-on` (espaço de 44 px à direita para o texto não passar por baixo). Não aparece na pesquisa, que tem o seu `.search .clear` (Botões de símbolo).
- **Colar** (`.paste-pill`, v292) — pílula com a palavra, espaço 0 12 px, `--fs-small` 600, sem maiúsculas; só com a caixa vazia (hoje na janela «Gerar de URL») e no lugar do «×»; some ao tocar ou ao escrever. A caixa ganha `.paste-on` (espaço de 84 px).
- Nunca os dois ao mesmo tempo: vazia → Colar; com texto → «×».

A pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).
