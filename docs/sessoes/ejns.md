# Sessão EJNS — importar o cancioneiro «EJNS»

Sessão: session_01Qit1XcqztpY79GdYJYi8en (criada a 18 dez 2026).
Papel: importar o livro em PDF «Cancioneiro EJNS» (Equipas de Jovens de Nossa Senhora, 1.ª edição, maio 2021) para a
app, como o Songbook e o CANTI 2024: fonte em `song_sources`, páginas no Storage com recortes por cântico, texto das
páginas em `song_texts` e livro na gaveta «Livros».

## Regras
- O PDF e as letras nunca entram no repositório (é público). Ficheiros de trabalho só no rascunho da sessão.
- Escritas em produção (SQL que muda dados, uploads ao Storage, publicar funções): autorização explícita do Tiago para
  cada comando, com contagens e amostra antes.
- Mudanças em `app.js`/`sw.js`: combinar antes com a sessão webapp (publica as versões) e avisar a sessão notificações.
- Livro novo: avisar a sessão de testes (tests/suites, tests/CATALOGO.md).

## O livro
- 134 páginas A5 (419,5 × 595,3 pt), InDesign. Páginas 1–8: capa, apresentação, índice (4–7). Cânticos nas páginas
  9–124, duas colunas por página, um cântico pode passar de coluna/página. Página 91: capa do «Ordinário da Missa»;
  103 e 115: capas de secção. 125–134: textos, acordes, agradecimentos, hino das EJNS (p. 133, sem número).
- 262 cânticos numerados (01–262; o 66 está fora da ordem alfabética). Secções: 1–178 gerais; Ordinário da Missa:
  Kyrie 179–192, Aclamação/Aleluia/Glória 193–204, Santo 205–211, Pai Nosso 212, Cordeiro de Deus 213–219;
  Músicas a Maria 220–245; Natal 246–262.
- Cabeçalho de cada cântico: `NN | Título` (12 pt), autor por baixo (letra pequena); acordes por cima da letra;
  refrão a negrito.
- Armadilha: várias páginas são PDFs colocados (PlacedPDF) com cópias escondidas do texto fora do recorte. A extração
  tem de respeitar a BBox dos Form XObjects e os recortes `W` (script `vischars.py` no rascunho), senão o texto sai
  duplicado.

## Correspondências (proposta de 18 dez, por confirmar)
Cruzamento por título e primeiras linhas da letra com os 2258 cânticos da base de dados:
- 41 iguais confirmados pela letra (nova fonte EJNS + página);
- 41 iguais só pelo título, cânticos do Coros & Companhia sem letra na base de dados;
- 10 dúvidas (partes da Missa de texto genérico, duplicados já existentes na base de dados, duas «Vuestra soy»);
- 170 novos.
Lista completa no rascunho da sessão (`ejns-correspondencias.md`).

## Decisões (Tiago, 18 dez)
- Livro: código `ejns`, nome «Cancioneiro EJNS»; Storage `livros/ejns/pNNN.pdf` (+ `livros/ejns.pdf`).
- Cânticos novos: com letra e acordes tirados do PDF (estrofes; refrão = linhas a negrito), acordes na notação do
  livro (Do, Re-, Sol/Fa#…), que a app já reconhece.
- Cânticos do Coros & Companhia sem letra («por transcrever»): preencher com a letra do EJNS.
- Secções do livro como etiquetas (`song_tags`, grupo «Cancioneiro EJNS»).
- Hino das EJNS (p. 133) entra como cântico do livro, sem número.

## Por decidir com o Tiago
- As 10 dúvidas da lista de correspondências.
- Como carregar as páginas no Storage sem ler a chave service_role (proposta: função temporária com segredo de
  uso único, apagada no fim).

## Estado
- 18 dez: PDF recebido; índice, páginas, autores, secções e regiões de recorte extraídos; correspondências propostas.
- 18 dez: dúvidas resolvidas como proposto (107→tomai_senhor_e_recebei, 146→faz_o_deus, 175→venho,
  178→vuestra_soy_pues_me_criasteis_teresa_avila_rafael_andreo, 219→cordeiro_de_deus_lento; 203, 204, 211, 212, 213 novos).
  Mais ligações a partes da Missa do C&C encontradas depois: 173, 179, 182, 183, 208, 209.
  Totais: 93 ligados (47 com letra «por transcrever» preenchida; os rascunhos de transcrição desses ficam limpos),
  170 novos (números 2322–2491; o hino é o 2491, ref «000»).
- 18 dez, produção: passo 1 (fonte ejns: restrição + `sources`) aplicado. Passo 2: 135 ficheiros em
  `livros/ejns/` + `livros/ejns.pdf` (17,4 MB), carregados por uma função temporária `carregar-ejns` com segredo de
  uso único `EJNS_UPLOAD_TOKEN`; função e segredo apagados a seguir (a função responde 404).
- 18 dez, passo 3: antes de publicar, o body em produção (GET …/functions/<nome>/body, ESZIP com a fonte em JSON)
  foi comparado com o main: iguais. Ramo enviado para main e perfis-tmp (4558d43, app.js sem subir a versão; a webapp
  publica-o na próxima versão). Publicados `conteudo` v57 (com busca.js) e `pdf-texto` v8, verify_jwt false.
- 18 dez, passo 4 aplicado (dados): 2258→2428 cânticos (170 novos, todos cancioneiro=false), 263 song_sources ejns,
  263 song_files (todas as páginas existem no Storage), 263 song_tags, «por transcrever» 99→52. Os 35 ligados que
  estão no Cancioneiro já lá estavam. O texto das páginas (song_texts) vem da Action «Texto dos PDF» (diária, 07:20 UTC).
- 18 dez: acordes em expoente (Maj7, 4, dim, 6#4, #-) perdidos na 1.ª linha de acordes (ficavam na linha do autor)
  repostos em 19 cânticos (só onde a letra era a gravada pela sessão e sem edição). A extração junta agora os
  expoentes ao acorde à esquerda antes de agrupar as linhas.
- 18 dez: revisão visual dos 263 recortes (4 agentes em paralelo, páginas com os retângulos desenhados) + verificação
  pelo texto: 12 corrigidos em produção — 009 e 047 em largura total (eram duas metades), 026, 030, 085, 091, 092,
  093, 108 com margem alargada ao texto real, 121 e 143 com o diagrama do acorde, hino até 0,93. Atenção em livros
  novos: cânticos em largura total e texto encostado ao meio da página.
- Falta: a webapp publicar a versão com o app.js do livro; avisar os testes que os dados entraram; rever à mão
  recortes/letras que pareçam mal (revisão de recortes da app, edição de letra).
- Antes (proposta) passo 4: dados
  (SQL gerado no rascunho, `passo3.sql`, ensaiado com rollback: +170 cânticos, 263 fontes/recortes/etiquetas,
  «por transcrever» 99→52).

## Mudanças de código previstas
- `supabase/functions/conteudo/index.ts`: `BOOKS` e a expressão dos recortes (só `songbook|canti2024`).
- `supabase/functions/pdf-texto/index.ts`: `BOOKS`.
- `app.js`: `SOURCES`, `BOOKS_LIST`, mapa de livros do modo demo; `TAG_SRC` se houver etiquetas.
- SQL: `song_sources_source_check` com `ejns`; linha em `sources` (kind `livro`).
