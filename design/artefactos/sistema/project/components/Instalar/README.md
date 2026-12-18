# Instalar a app

Janelas de instalar a app (v303), abertas em Perfil › «Adicionar a app ao ecrã principal». O texto muda com o browser; a forma é sempre a da janela normal (título, texto, rodapé com o botão principal).

- **Passos** (`.inst-steps`, iPhone e iPad) — lista numerada, 10 px entre passos, alinhada à esquerda; o nome do botão a tocar em negrito, seguido do seu símbolo em linha (`.ic`: 1,15 em, traço `--stroke`, cor do texto): Partilhar e «+». No Safari 26 o Partilhar está no menu ⋯; no Chrome, na barra do endereço.
- **Abertura e nota** (`.inst-lead` no texto da janela; `.inst-note` em `--fs-small` `--text-faint`, quebra endereços longos) — a nota diz o que acontece depois («fica no ecrã principal com o seu ícone»).
- **Código QR** (`.inst-qr`, no computador) — 200 px (no máximo 70% da largura), centrado, fundo `--surface` com 8 px de margem branca e raio `--radius`, por cima do texto e do endereço; no computador o botão principal é «Fechar» (ou «Instalar neste computador», se o browser o permitir).
- **Dentro de outra app** (Instagram, WhatsApp, Gmail…: não se pode instalar nem entrar com o Google) — janela «Abrir no browser» com «Copiar endereço» (iPhone) ou «Abrir no Chrome» (Android). Na página de entrada, a mesma mensagem numa caixa sobre a cor da marca (`.login-inapp`): `--surface` a 14% sobre `brand`, raio `--radius-lg`, 14 × 16 px, máximo 340 px, `--fs-small`, texto `--on-brand` (a nota também); o botão é o do Google, branco e a toda a largura.
- No Android com Chrome não há janela: abre a instalação do próprio browser.

A pré-visualização usa as classes e o CSS reais da app (secção COMPONENTES de styles.css).
