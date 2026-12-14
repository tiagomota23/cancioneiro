# Listas da gestão

Listas dos ecrãs da Gestão (perfil Gestor): Utilizadores, Grupos, Folhas, Templates, Fontes.

- **Pesquisa** (`.bo-search`, v282) — um campo (ver Campos) a toda a largura por cima da lista; filtra pelo nome, estado e chave (ex.: email). Sem resultados: «Nada encontrado.» em `--fs-small`.
- **Item fechado** (`.bo-item`, v281) — uma linha por item, separador `--line`, altura mínima `--hit`: nome `--fs-ui` 700 em `--text` (desativado: `--text-soft`), por baixo o estado em `--fs-small` `--text-soft`; à direita a atividade e a seta `.chev` em `--accent` (roda 90° aberta). Tocar abre as opções por baixo (`.bo-body`); o que está aberto fica aberto ao voltar.
- **Medidor de atividade** (`.bo-meter`) — 4 barras retas de 4 px (5, 8, 11, 14 px de altura), relativas ao item mais ativo da lista: ligadas `--accent`, desligadas `--border`; por baixo o número em `--fs-small` `--text-soft`.
- As linhas do início da Gestão (`.bo-row`) são Linhas de opção.

A pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).
