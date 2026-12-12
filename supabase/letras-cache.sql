-- v299: a app guarda uma cópia das letras no telemóvel; para saber quando a cópia ficou velha (letra corrigida na base
-- de dados, sincronização), lê a data de alteração de cada cântico na lista. Só a data: a letra continua fechada.
grant select (updated_at) on public.songs to authenticated;
