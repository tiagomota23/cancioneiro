-- Livro «Cancioneiro EJNS» (Equipas de Jovens de Nossa Senhora, 1.ª ed. maio 2021), importado do PDF (sessão EJNS, dez 2026).
-- Fonte ejns em song_sources (ref = número do cântico no livro, «000» para o hino sem número), páginas no Storage em
-- livros/ejns/pNNN.pdf (+ livros/ejns.pdf), song_files com recortes (livros/ejns.pdf#p=N&c=…&s=<slug>, kind score),
-- secções em song_tags (grp «Cancioneiro EJNS»). Os dados (cânticos, letras) não estão aqui: o repositório é público.

-- 1. Fonte
alter table public.song_sources drop constraint if exists song_sources_source_check;
alter table public.song_sources add constraint song_sources_source_check check (source in ('original', 'coro_clu', 'canti2024', 'songbook', 'novos', 'coros_companhia', 'librone', 'ejns'));
insert into public.sources (id, label, kind, sort) values ('ejns', 'Cancioneiro EJNS', 'livro', 8) on conflict (id) do nothing;
