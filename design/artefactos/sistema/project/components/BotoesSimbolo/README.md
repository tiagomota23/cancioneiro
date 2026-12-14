# Botões de símbolo

Botões só com símbolo: área de toque de `--hit` (44 px), pílula, símbolo de `--icon` com traço `--stroke`.

- Ativos na cor `--accent`; inativos (fechar, limpar) em `--text-faint`.
- O «×» de fechar é sempre o símbolo desenhado (M6 6l12 12M18 6L6 18), nunca um carácter. Classes: `.dlg-x`, `.search .clear`. O «×» que apaga o texto dentro das outras caixas é outro elemento (ver Dentro das caixas).
- Na barra de topo da Gestão, o botão do perfil (`#admin-perfil`, `.icon-btn.perfil-btn`) fica no canto direito: símbolo do perfil atual em `--accent` sobre `--surface`; abre o menu de perfis.
- O «i» de informação (`.perfil-i`) é Marcellus 24 px 700 itálico na cor de destaque — o mesmo na barra de topo e na janela Perfil.
- Sobre a cor da marca o símbolo é `--on-brand` (botões do leitor `.mini-btn`).
- Estrela na barra do cântico (todos os perfis): contorno, ou cheia de `--star` quando o cântico está nos Preferidos; tocar abre «Coleções e folhas».

A pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).
