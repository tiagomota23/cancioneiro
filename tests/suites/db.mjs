// Base de dados (Management API): RLS, permissões, funções, integridade, cópias e agendamentos, planos de consulta.
// Só leituras; as provas de escrita correm dentro de begin … rollback (nada fica gravado; pg_net só envia depois de commit).
import fs from 'node:fs';
import path from 'node:path';
import { t, dim, sql, asRole, hasSql, get, reachable, ROOT, emailSql, pinRoleEmails } from '../lib.mjs';

const ROLES = ['anon', 'stranger', 'cancioneiro', 'coro', 'maestro', 'gestor'];
const TMP = 'zz_teste_rls_' + Date.now(); // slug fictício, só existe dentro da transação

// a escrita é aceite? (true = gravou dentro da transação, false = recusada por permissões / RLS)
async function writes(who, stmt) {
  try { await sql(asRole(who, stmt)); return true; }
  catch (e) { if (/permission denied|row-level security|violates row-level|42501/i.test(e.message)) return false; throw e; }
}

export default async function (level) {
  const full = level === 'full';
  if (!hasSql()) {
    dim('Segurança — base de dados', 'crítica');
    await t('DB-00', 'Acesso SQL (SUPABASE_ACCESS_TOKEN)', () => ({ skip: 'SUPABASE_ACCESS_TOKEN em falta: testes de base de dados não correram' }));
    return;
  }

  await pinRoleEmails();
  dim('Segurança — base de dados', 'crítica');
  await t('DB-RLS-01', 'RLS ligada em todas as tabelas do esquema public', async () => {
    const r = await sql(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity`);
    return r.length ? 'sem RLS: ' + r.map(x => x.relname).join(', ') : true;
  });
  await t('DB-RLS-02', 'anon sem nenhuma permissão em tabelas, vistas e sequências de public', async () => {
    const r = await sql(`select table_name, string_agg(privilege_type, ',') p from information_schema.role_table_grants where table_schema='public' and grantee='anon' group by 1`);
    const c = await sql(`select distinct table_name from information_schema.column_privileges where table_schema='public' and grantee='anon'`);
    return r.length || c.length ? 'anon tem: ' + [...r.map(x => x.table_name + ' ' + x.p), ...c.map(x => x.table_name + ' (colunas)')].join('; ') : true;
  });
  await t('DB-RLS-03', 'authenticated: permissões exatamente as esperadas (lista fechada)', async () => {
    const want = {
      collection_sections: 'DELETE,INSERT,SELECT,UPDATE', collection_songs: 'DELETE,INSERT,SELECT,UPDATE', collection_templates: 'DELETE,INSERT,SELECT,UPDATE',
      collections: 'DELETE,INSERT,SELECT,UPDATE', favorites: 'DELETE,INSERT,SELECT', song_files: 'SELECT', song_sources: 'SELECT', song_tags: 'SELECT', sync_log: 'SELECT',
      groups: 'SELECT', user_groups: 'SELECT', collection_groups: 'DELETE,INSERT,SELECT', // v209: grupos
      catalog_version: 'SELECT', // v238: versão do catálogo (só leitura)
    };
    const r = await sql(`select table_name, string_agg(privilege_type, ',' order by privilege_type) p from information_schema.role_table_grants where table_schema='public' and grantee='authenticated' group by 1`);
    const got = Object.fromEntries(r.map(x => [x.table_name, x.p]));
    const diff = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter(k => want[k] !== got[k]).map(k => `${k}: esperado ${want[k] || '—'}, tem ${got[k] || '—'}`);
    return diff.length ? diff.join('; ') : true;
  });
  await t('DB-RLS-04', 'songs: authenticated lê só colunas sem letra (lyrics, lyrics_edit, translation, source_hash nunca)', async () => {
    const r = await sql(`select column_name, privilege_type from information_schema.column_privileges where table_schema='public' and table_name='songs' and grantee='authenticated'`);
    const bad = r.filter(x => x.privilege_type !== 'SELECT' || ['lyrics', 'lyrics_edit', 'translation', 'source_hash', 'lyrics_draft', 'draft_note', 'draft_at'].includes(x.column_name)); // v248: rascunhos
    return bad.length ? 'permissões a mais: ' + bad.map(x => x.column_name + ' ' + x.privilege_type).join(', ') : true;
  });
  await t('DB-RLS-12', 'Todas as colunas que a app pede pela API (fetchSongs e cada .from(…).select(…) em app.js) têm permissão SELECT para authenticated (v195: version_of sem grant partia a lista)', async () => {
    const js = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const pairs = []; // [tabela, coluna]
    const parse = (table, sel) => {
      let depth = 0, cur = '', parts = [];
      for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
      parts.push(cur);
      for (let p of parts.map(x => x.trim()).filter(Boolean)) {
        const m = p.match(/^(?:\w+:)?(\w+)\((.*)\)$/);
        if (m) parse(m[1], m[2]); else pairs.push([table, p.replace(/^\w+:/, '')]);
      }
    };
    const cols = js.match(/(?:const|let) cols = '([^']*)'\s*\+\s*'([^']*)'/); // v299: let (a lista repete sem updated_at se faltar a licença)
    if (!cols) return 'não encontrei const/let cols em fetchSongs (app.js)';
    parse('songs', cols[1] + cols[2]);
    for (const m of js.matchAll(/from\('(\w+)'\)\.select\('([^']*)'/g)) parse(m[1], m[2]);
    const uniq = [...new Set(pairs.map(x => x.join('.')))].map(x => x.split('.'));
    const q = `select t, c, has_column_privilege('authenticated', 'public.' || t, c, 'SELECT') ok from (values ${uniq.map(([t, c]) => `('${t}','${c}')`).join(',')}) v(t, c)`;
    const r = await sql(q);
    const bad = r.filter(x => !x.ok).map(x => `${x.t}.${x.c}`);
    return bad.length ? `sem permissão SELECT para authenticated: ${bad.join(', ')} (a app falha com 42501)` : { pass: `${r.length} colunas em ${new Set(uniq.map(x => x[0])).size} tabelas` };
  }, { sev: 'crítica', where: 'grants por coluna em public.* vs selects de app.js' });
  await t('DB-RLS-05', 'Política «leitura familia» esconde cânticos novos por aprovar a quem não os acrescentou (perfil Coro)', async () => {
    const stmt = `insert into public.songs (slug, number, title, language, lyrics, approved, added_by, cancioneiro) values ('${TMP}', 999999, 'Teste RLS (fictício)', 'pt', '[]', false, 'outra-pessoa@example.invalid', false);`;
    const r = await sql(`begin; ${stmt} select set_config('request.jwt.claims', json_build_object('email',${emailSql('coro')},'role','authenticated')::text, true); set local role authenticated; select count(*)::int n from public.songs where slug='${TMP}'; rollback;`);
    const pol = await sql(`select qual from pg_policies where schemaname='public' and tablename='songs' and policyname='leitura familia'`);
    return r[0].n === 0 || { fail: 'um perfil Coro vê (título, autor, quem acrescentou) um cântico novo por aprovar de outra pessoa. A política em produção não tem o filtro «approved or my_rank() >= 3 or added_by = email» que está em supabase/novos.sql', evidence: pol[0]?.qual };
  }, { sev: 'média', where: 'Supabase: policy «leitura familia» em public.songs (comparar com supabase/novos.sql)' });
  await t('DB-RLS-06', 'Leitura por perfil (contagens): anon/sem acesso 0; Cancioneiro sem ficheiros nem etiquetas; Coro+ tudo', async () => {
    const out = {}, bad = [];
    for (const who of ROLES) {
      try {
        const [r] = await sql(asRole(who, `select (select count(*) from public.songs)::int songs, (select count(*) from public.songs where not cancioneiro)::int extra, (select count(*) from public.song_files)::int files, (select count(*) from public.song_tags)::int tags, (select count(*) from public.collections)::int cols, (select count(*) from public.sync_log)::int sync;`));
        out[who] = r;
      } catch (e) { out[who] = /permission denied/.test(e.message) ? 'negado' : e.message.slice(0, 80); }
    }
    // Coro só vê cânticos novos por aprovar que ele próprio acrescentou (DB-RLS-05); Maestro+ vê tudo
    const [all] = await sql(`select count(*)::int songs, count(*) filter (where approved or lower(added_by) = lower(${emailSql('coro')}))::int coro from public.songs`);
    if (out.anon !== 'negado') bad.push('anon: ' + JSON.stringify(out.anon));
    const s = out.stranger; if (typeof s === 'object' && (s.songs || s.files || s.tags || s.sync)) bad.push('sem acesso vê dados: ' + JSON.stringify(s));
    const c = out.cancioneiro; if (typeof c === 'object' && (c.files || c.tags)) bad.push('Cancioneiro vê ficheiros/etiquetas: ' + JSON.stringify(c));
    for (const w of ['coro', 'maestro', 'gestor']) { const exp = w === 'coro' ? all.coro : all.songs; if (typeof out[w] === 'object' && out[w].songs !== exp) bad.push(`${w} vê ${out[w].songs}/${exp} (total ${all.songs})`); }
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(out) } : { pass: JSON.stringify(out) };
  });
  await t('DB-RLS-07', 'Escrita por perfil (em rollback): coleções só Maestro+; letra/emails/registos nunca pelo browser', async () => {
    const bad = [], m = {};
    const probes = {
      colecao: `insert into public.collections (title, audience, duration, expires_at) values ('teste', 'coro', '24h', now() + interval '1 day');`,
      template: `insert into public.collection_templates (title, sections) values ('teste', '{}');`,
      letra: `update public.songs set lyrics_edit = '[]' where slug = (select slug from public.songs limit 1);`,
      perfil: `update public.allowed_emails set role = 'gestor';`,
      registo: `insert into public.access_log (user_id, kind) values (gen_random_uuid(), 'song');`,
      partilha: `insert into public.song_shares (token, song_slug, created_by, expires_at) values ('${'x'.repeat(24)}', (select slug from public.songs limit 1), 'x', now());`,
      favOutro: `insert into public.favorites (user_id, slug) values ('00000000-0000-0000-0000-000000000000', (select slug from public.songs limit 1));`,
    };
    const expect = { colecao: ['maestro', 'gestor'], template: ['maestro', 'gestor'] };
    for (const who of ['anon', 'stranger', 'cancioneiro', 'coro', 'maestro', 'gestor']) {
      for (const [k, stmt] of Object.entries(probes)) {
        let ok; try { ok = await writes(who, stmt); } catch (e) { ok = 'erro: ' + e.message.slice(0, 60); }
        m[who + ':' + k] = ok;
        const should = (expect[k] || []).includes(who);
        if (ok !== should && !(ok !== true && !should)) bad.push(`${who} ${k}: ${ok} (esperado ${should})`);
      }
    }
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(m) } : true;
  });
  await t('DB-RLS-08', 'Preferidos: cada pessoa só lê / apaga os seus (outro user_id invisível)', async () => {
    const [r] = await sql(asRole('coro', `select count(*)::int n from public.favorites where user_id <> auth.uid();`));
    return r.n === 0 || `vê ${r.n} preferidos de outras pessoas`;
  });
  await t('DB-RLS-09', 'Coleções: Coro não vê coleção expirada; Cancioneiro não vê coleção do Coro; Cancioneiro vê cântico de coleção ativa para o Cancioneiro', async () => {
    const setup = `insert into public.collections (id, title, audience, duration, expires_at) values ('00000000-0000-4000-8000-00000000c0a1','t','coro','24h', now() - interval '1 hour'), ('00000000-0000-4000-8000-00000000c0a2','t','coro','24h', now() + interval '1 day'), ('00000000-0000-4000-8000-00000000c0a3','t','cancioneiro','24h', now() + interval '1 day');
      update public.collections set published = true where id in ('00000000-0000-4000-8000-00000000c0a1','00000000-0000-4000-8000-00000000c0a2','00000000-0000-4000-8000-00000000c0a3');
      insert into public.collection_songs (collection_id, song_slug) values ('00000000-0000-4000-8000-00000000c0a3', (select slug from public.songs where not cancioneiro and approved order by slug limit 1));`;
    const q = who => `begin; ${setup} select set_config('request.jwt.claims', json_build_object('email',${emailSql(who)},'role','authenticated')::text, true); set local role authenticated;
      select (select count(*) from public.collections where id='00000000-0000-4000-8000-00000000c0a1')::int expirada, (select count(*) from public.collections where id='00000000-0000-4000-8000-00000000c0a2')::int coro, (select count(*) from public.collections where id='00000000-0000-4000-8000-00000000c0a3')::int canc,
        (select count(*) from public.songs where slug=(select song_slug from public.collection_songs where collection_id='00000000-0000-4000-8000-00000000c0a3'))::int cantico; rollback;`;
    const [co] = await sql(q('coro')), [ca] = await sql(q('cancioneiro')), [ma] = await sql(q('maestro'));
    const bad = [];
    if (co.expirada) bad.push('Coro vê expirada'); if (!co.coro) bad.push('Coro não vê a sua');
    if (ca.coro) bad.push('Cancioneiro vê coleção do Coro'); if (!ca.canc || !ca.cantico) bad.push('Cancioneiro não vê a coleção / cântico da coleção');
    if (!ma.expirada) bad.push('Maestro não vê expirada (para renovar)');
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify({ co, ca, ma }) } : true;
  });
  await t('DB-RLS-11', 'Folhas por publicar (published=false): invisíveis a Coro e Cancioneiro (e os seus cânticos ao Cancioneiro); visíveis a Maestro/Gestor; novas começam por publicar', async () => {
    const setup = `insert into public.collections (id, title, audience, duration, expires_at) values ('00000000-0000-4000-8000-00000000c0c1','t','cancioneiro','24h', now() + interval '1 day');
      insert into public.collection_songs (collection_id, song_slug) values ('00000000-0000-4000-8000-00000000c0c1', (select slug from public.songs where not cancioneiro and approved order by slug limit 1));`;
    const q = who => `begin; ${setup} select set_config('request.jwt.claims', json_build_object('email',${emailSql(who)},'role','authenticated')::text, true); set local role authenticated;
      select (select published from public.collections where id='00000000-0000-4000-8000-00000000c0c1') pub, (select count(*) from public.collections where id='00000000-0000-4000-8000-00000000c0c1')::int col,
        (select count(*) from public.collection_songs where collection_id='00000000-0000-4000-8000-00000000c0c1')::int cs,
        (select count(*) from public.songs where slug=(select song_slug from public.collection_songs where collection_id='00000000-0000-4000-8000-00000000c0c1'))::int cantico; rollback;`;
    const r = {}; for (const w of ['cancioneiro', 'coro', 'maestro', 'gestor']) [r[w]] = await sql(q(w));
    const bad = [];
    if (r.cancioneiro.col || r.cancioneiro.cantico) bad.push('Cancioneiro vê a folha ou o cântico dela');
    if (r.coro.col || r.coro.cs) bad.push('Coro vê a folha por publicar');
    if (!r.maestro.col || !r.gestor.col) bad.push('Maestro/Gestor não veem a folha por publicar');
    if (r.maestro.pub !== false) bad.push('nova folha não começa por publicar (published=' + r.maestro.pub + ')');
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(r) } : true;
  });
  await t('DB-RLS-13', 'collection_lyrics (v204): RLS ligada; anon sem nada; authenticated só SELECT de collection_id, song_slug, edited_at (nunca lyrics nem edited_by), sem escrita; ler lyrics como Coro/Maestro é recusado; Coro/Cancioneiro só veem linhas de folhas que veem', async () => {
    const bad = [];
    const [t1] = await sql(`select c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='collection_lyrics'`);
    if (!t1) return 'tabela public.collection_lyrics não existe';
    if (!t1.rls) bad.push('RLS desligada');
    const tg = await sql(`select grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='collection_lyrics' and grantee in ('anon','authenticated','PUBLIC')`);
    if (tg.length) bad.push('permissões de tabela: ' + tg.map(x => x.grantee + ' ' + x.privilege_type).join(', '));
    const cp = await sql(`select grantee, column_name, privilege_type from information_schema.column_privileges where table_schema='public' and table_name='collection_lyrics' and grantee in ('anon','authenticated','PUBLIC')`);
    const want = ['authenticated SELECT collection_id', 'authenticated SELECT edited_at', 'authenticated SELECT song_slug'];
    const got = cp.map(x => `${x.grantee} ${x.privilege_type} ${x.column_name}`).sort();
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push('colunas: ' + got.join(', '));
    for (const who of ['coro', 'maestro']) {
      try { await sql(asRole(who, `select lyrics from public.collection_lyrics limit 1;`)); bad.push(`${who} lê lyrics`); } catch (e) { if (!/permission denied/.test(e.message)) bad.push(`${who}: ${e.message.slice(0, 60)}`); }
      try { await sql(asRole(who, `select edited_by from public.collection_lyrics limit 1;`)); bad.push(`${who} lê edited_by`); } catch (e) { if (!/permission denied/.test(e.message)) bad.push(`${who}: ${e.message.slice(0, 60)}`); }
    }
    for (const who of ['anon']) { try { await sql(asRole(who, `select song_slug from public.collection_lyrics limit 1;`)); bad.push('anon lê collection_lyrics'); } catch (e) { if (!/permission denied/.test(e.message)) bad.push('anon: ' + e.message.slice(0, 60)); } }
    // escrita pelo browser: nunca (em rollback)
    for (const who of ['maestro', 'gestor']) {
      let ok; try { ok = await writes(who, `insert into public.collection_lyrics (collection_id, song_slug, lyrics) select collection_id, song_slug, '[]'::jsonb from public.collection_songs limit 1;`); } catch (e) { ok = false; }
      if (ok === true) bad.push(`${who} escreve em collection_lyrics`);
    }
    // linhas visíveis: só de folhas que o papel vê
    const vis = {};
    for (const who of ['cancioneiro', 'coro', 'maestro']) { const [r] = await sql(asRole(who, `select count(*)::int n, count(*) filter (where collection_id not in (select id from public.collections))::int fora from public.collection_lyrics;`)); vis[who] = r.n; if (r.fora) bad.push(`${who} vê ${r.fora} linhas de folhas que não vê`); }
    const [all] = await sql(`select count(*)::int n from public.collection_lyrics`);
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(vis) } : { pass: `${all.n} versões de folha; visíveis ` + JSON.stringify(vis) };
  }, { sev: 'alta', where: 'supabase/folhas-letras.sql' });
  await t('DB-RLS-14', 'collection_songs.no_chords / no_scores (v206): authenticated tem SELECT, INSERT e UPDATE nessas colunas; Coro não as muda (em rollback), Maestro sim', async () => {
    const r = await sql(`select column_name, string_agg(privilege_type, ',' order by privilege_type) p from information_schema.column_privileges where table_schema='public' and table_name='collection_songs' and grantee='authenticated' and column_name in ('no_chords','no_scores') group by 1 order by 1`);
    const bad = [];
    for (const c of ['no_chords', 'no_scores']) { const x = r.find(y => y.column_name === c); if (!x) bad.push(`${c}: coluna sem permissões (ou não existe)`); else if (!['INSERT', 'SELECT', 'UPDATE'].every(p => x.p.split(',').includes(p))) bad.push(`${c}: ${x.p}`); }
    // a RLS de UPDATE não dá erro: só não muda linhas; conta-se com returning (tudo em rollback)
    const changed = async who => { try { const [x] = await sql(asRole(who, `with u as (update public.collection_songs set no_chords = not coalesce(no_chords, false) where (collection_id, song_slug) = (select collection_id, song_slug from public.collection_songs order by collection_id, song_slug limit 1) returning 1) select count(*)::int n from u;`)); return x ? x.n : 0; } catch (e) { return /permission denied|42501/.test(e.message) ? 0 : 'erro ' + e.message.slice(0, 60); } };
    const coro = await changed('coro'), maestro = await changed('maestro');
    if (coro !== 0) bad.push('Coro muda no_chords: ' + coro); if (maestro !== 1) bad.push('Maestro não muda no_chords: ' + maestro);
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'média' });
  // ---- v209: grupos ----
  const claimsOf = who => `json_build_object('email',${emailSql(who)},'role','authenticated')::text`;
  const emailOf = who => `${emailSql(who)}`;
  // corre «setup» como dono (em rollback) e depois «body» como o papel
  // os gatilhos deferred do setup (col_groups_guard) verificam-se ainda como dono, antes de passar ao papel
  const asRoleAfter = (who, setup, body) => `begin; ${setup} set constraints all immediate; set constraints all deferred; select set_config('request.jwt.claims', ${claimsOf(who)}, true); set local role authenticated; ${body} rollback;`;
  const err = async q => { try { await sql(q); return null; } catch (e) { return e.message; } };
  await t('DB-RLS-15', 'Grupos (v209): RLS nas 3 tabelas; anon sem nada; Coro só lê os seus user_groups e não escreve em collection_groups; Maestro lê os de todos; group_save/group_remove só Gestor; set_user_groups só Maestro+; set_my_groups recusa quem não tem acesso (tudo em rollback)', async () => {
    const bad = [];
    const rls = await sql(`select c.relname, c.relrowsecurity r from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('groups','user_groups','collection_groups')`);
    if (rls.length !== 3) bad.push('tabelas de grupos: ' + rls.map(x => x.relname).join(','));
    rls.filter(x => !x.r).forEach(x => bad.push(x.relname + ' sem RLS'));
    const an = await sql(`select table_name, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name in ('groups','user_groups','collection_groups') and grantee in ('anon','PUBLIC')`);
    if (an.length) bad.push('anon: ' + an.map(x => x.table_name + ' ' + x.privilege_type).join(', '));
    const [c1] = await sql(asRole('coro', `select count(*) filter (where email <> lower(coalesce(auth.jwt() ->> 'email','')))::int outros, count(*)::int n from public.user_groups;`));
    if (c1.outros) bad.push(`Coro lê ${c1.outros} user_groups de outras pessoas`);
    const [m1] = await sql(asRole('maestro', `select count(distinct email)::int pessoas from public.user_groups;`));
    if (m1.pessoas < 2) bad.push(`Maestro só vê grupos de ${m1.pessoas} pessoa(s)`);
    // escrita em collection_groups: Coro recusado (RLS)
    // valores literais (o Coro não vê as folhas nem allowed_emails): a RLS recusa antes da chave estrangeira
    const [lit] = await sql(`select (select id from public.groups order by position limit 1) g, ${emailSql('cancioneiro')} e`);
    const ins = `insert into public.collection_groups (collection_id, group_id) values (gen_random_uuid(), '${lit.g}');`;
    if (await writes('coro', ins).catch(() => false) === true) bad.push('Coro escreve em collection_groups');
    // funções
    const g0 = `(select id from public.groups order by position limit 1)`;
    const e1 = await err(asRole('maestro', `select public.group_save(null, 'T' || substr(md5(random()::text), 1, 8));`)); if (!/sem permiss/.test(e1 || '')) bad.push('group_save como Maestro: ' + (e1 || 'aceite'));
    const e2 = await err(asRole('gestor', `select public.group_save(null, 'T' || substr(md5(random()::text), 1, 8));`)); if (e2) bad.push('group_save como Gestor recusado: ' + e2.slice(0, 80));
    const e3 = await err(asRole('gestor', `select public.group_save(null, (select name from public.groups limit 1));`)); if (!/Já existe/.test(e3 || '')) bad.push('group_save com nome repetido: ' + (e3 || 'aceite'));
    const e4 = await err(asRole('gestor', `select public.group_save(null, upper((select name from public.groups limit 1)));`)); if (!/Já existe/.test(e4 || '')) bad.push('group_save com nome repetido em maiúsculas: ' + (e4 || 'aceite'));
    const e5 = await err(asRole('maestro', `select public.group_remove(${g0}, '{}');`)); if (!/sem permiss/.test(e5 || '')) bad.push('group_remove como Maestro: ' + (e5 || 'aceite'));
    const e6 = await err(asRole('coro', `select public.set_user_groups('${lit.e}', array['${lit.g}'::uuid]);`)); if (!/sem permiss/.test(e6 || '')) bad.push('set_user_groups como Coro: ' + (e6 || 'aceite'));
    const e7 = await err(asRole('maestro', `select public.set_user_groups('${lit.e}', array['${lit.g}'::uuid]);`)); if (e7) bad.push('set_user_groups como Maestro recusado: ' + e7.slice(0, 80));
    const e8 = await err(asRole('stranger', `select public.set_my_groups(array[${g0}]);`)); if (!/sem acesso/.test(e8 || '')) bad.push('set_my_groups sem acesso: ' + (e8 || 'aceite'));
    const e9 = await err(`begin; set local role anon; select public.my_groups(); rollback;`); if (!/permission denied/.test(e9 || '')) bad.push('my_groups como anon: ' + (e9 || 'aceite'));
    return bad.length ? bad.join('; ') : { pass: `Coro vê ${c1.n} grupos seus; Maestro vê grupos de ${m1.pessoas} pessoas` };
  }, { sev: 'alta', where: 'supabase/grupos.sql' });
  await t('DB-RLS-16', 'Folhas por grupo (v209, em rollback): Coro sem grupo não vê folhas; folha só de um grupo que o Coro não tem → invisível ao Coro e ao Maestro (v210), visível ao Gestor; com um grupo do Coro → visível; folha sem grupos → visível a quem tem grupo', async () => {
    const bad = [], out = {};
    const mk = `insert into public.collections (id, title, audience, duration, expires_at, published) values ('00000000-0000-4000-8000-0000000000c1', 'Teste grupos', 'coro', '1w', now() + interval '1 day', true);`;
    const newG = `insert into public.groups (id, name, position) values ('00000000-0000-4000-8000-0000000000a1', 'Grupo de teste ' || gen_random_uuid(), 99);`;
    const q = `select count(*)::int n from public.collections where id = '00000000-0000-4000-8000-0000000000c1';`;
    const run = async (who, setup) => { const [r] = await sql(asRoleAfter(who, setup, q)); return r.n; };
    out.semGrupos = await run('coro', mk); // folha para todos
    out.coroSemGrupo = await run('coro', mk + ` delete from public.user_groups where email = ${emailOf('coro')};`);
    out.outroGrupo = await run('coro', mk + newG + ` insert into public.collection_groups values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1');`);
    out.outroGrupoMaestro = await run('maestro', mk + newG + ` insert into public.collection_groups values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1');`); // v210: Maestro só vê os seus grupos
    out.outroGrupoGestor = await run('gestor', mk + newG + ` insert into public.collection_groups values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1');`);
    out.grupoDoCoro = await run('coro', mk + ` insert into public.collection_groups select '00000000-0000-4000-8000-0000000000c1', group_id from public.user_groups where email = ${emailOf('coro')} limit 1;`);
    const want = { semGrupos: 1, coroSemGrupo: 0, outroGrupo: 0, outroGrupoMaestro: 0, outroGrupoGestor: 1, grupoDoCoro: 1 };
    for (const k of Object.keys(want)) if (out[k] !== want[k]) bad.push(`${k}: ${out[k]} (esperado ${want[k]})`);
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(out) } : { pass: JSON.stringify(out) };
  }, { sev: 'alta', where: 'supabase/grupos.sql (col_group_ok, «colecoes ler»)' });
  await t('SEG-52', 'Rascunhos de letra (v248): songs.lyrics_draft, draft_note e draft_at sem nenhum privilégio de coluna para anon e authenticated; como Cancioneiro, Coro, Maestro e Gestor, ler lyrics_draft pela base de dados é recusado (só a função conteudo os lê; em rollback)', async () => {
    const bad = [];
    const [m] = await sql(`begin; select ${['lyrics_draft', 'draft_note', 'draft_at'].flatMap(col => ['anon', 'authenticated'].map(r => `has_column_privilege('${r}', 'public.songs', '${col}', 'select,insert,update,references') "${r}_${col}"`)).join(', ')}; rollback;`);
    for (const [k, v] of Object.entries(m || {})) if (v) bad.push(k.replace('_', ' tem privilégio em '));
    if (!m) bad.push('colunas não encontradas');
    for (const who of ['cancioneiro', 'coro', 'maestro', 'gestor']) {
      try { await sql(asRole(who, 'select count(lyrics_draft)::int n from public.songs;')); bad.push(`${who} leu lyrics_draft`); }
      catch (e) { if (!/permission denied/i.test(e.message)) bad.push(`${who}: erro inesperado ${e.message.slice(0, 80)}`); }
    }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'crítica', where: 'supabase/rascunhos.sql' });
  await t('INT-27', 'Letras do librone (v249/v250): cânticos com 1.ª linha «(letra do librone dei canti…» são do CANTI 2024 ou do Librone (fonte librone); com acordes ([…], desde v251) → has_chords verdadeiro; quantos têm letra e quantos do CANTI continuam só «no livro» (informativo)', async () => {
    const [r] = await sql(`with c as (select s.slug, coalesce(s.lyrics_edit, s.lyrics) l, s.has_chords hc,
        exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'canti2024') canti,
        exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'librone') lib from public.songs s)
      select count(*) filter (where canti)::int canti,
        count(*) filter (where l->0->'lines'->>0 ilike '(letra do librone dei canti%')::int librone,
        count(*) filter (where l->0->'lines'->>0 ilike '(letra do librone dei canti%' and not canti and not lib)::int librone_fora,
        count(*) filter (where l->0->'lines'->>0 ilike '(letra do librone dei canti%' and l::text ~ '\\[[A-G][^\\]]{0,6}\\]')::int com_acordes,
        count(*) filter (where l->0->'lines'->>0 ilike '(letra do librone dei canti%' and l::text ~ '\\[[A-G][^\\]]{0,6}\\]' and not coalesce(hc, false))::int acordes_sem_flag,
        count(*) filter (where canti and l->0->'lines'->>0 ilike '(letra no livro%')::int so_livro
      from c`);
    const bad = [];
    if (r.librone_fora) bad.push(`${r.librone_fora} cânticos sem fonte CANTI nem librone com letra do librone`);
    if (r.acordes_sem_flag) bad.push(`${r.acordes_sem_flag} letras do librone com acordes mas has_chords falso (o botão de acordes não aparece)`);
    if (!r.librone) bad.push('nenhum cântico com letra do librone');
    const info = `CANTI ${r.canti}: ${r.librone} com letra do librone, ${r.so_livro} ainda só no livro`;
    return bad.length ? { fail: bad.join('; ') + ' — ' + info } : { pass: info };
  }, { sev: 'média', where: 'dados (songs.lyrics do CANTI)' });
  await t('INT-28', 'Librone dei canti (v250): song_sources librone com ref só [A-Za-z0-9_-] (vai para o endereço do site); cânticos só do librone fora do Cancioneiro e aprovados; librone_sync_log com RLS e sem privilégios para anon/authenticated; última atualização semanal ≤ 8 dias (aviso se ainda não correu)', async () => {
    const [r] = await sql(`begin; select (select count(*) from public.song_sources where source = 'librone')::int n,
      (select count(*) from public.song_sources where source = 'librone' and coalesce(ref, '') !~ '^[A-Za-z0-9_-]+$')::int ref_mau,
      (select count(*) from public.songs s where exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'librone')
         and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'librone'))::int so_librone,
      (select count(*) from public.songs s where exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'librone')
         and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'librone') and (s.cancioneiro or s.approved is false))::int so_librone_mau,
      (select relrowsecurity from pg_class where oid = 'public.librone_sync_log'::regclass) rls,
      has_table_privilege('anon', 'public.librone_sync_log', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.librone_sync_log', 'select,insert,update,delete') auth_priv,
      (select max(run_at)::text from public.librone_sync_log) ultima,
      (select max(run_at) > now() - interval '8 days' from public.librone_sync_log) recente; rollback;`);
    const bad = [];
    if (!r.n) bad.push('nenhuma fonte librone');
    if (r.ref_mau) bad.push(`${r.ref_mau} refs com caracteres fora de [A-Za-z0-9_-]`);
    if (r.so_librone_mau) bad.push(`${r.so_librone_mau} cânticos só do librone no Cancioneiro ou por aprovar`);
    if (!r.rls) bad.push('librone_sync_log sem RLS'); if (r.anon_priv || r.auth_priv) bad.push('librone_sync_log com privilégios para anon/authenticated');
    const info = `${r.n} ligados ao librone, ${r.so_librone} só do librone; última atualização ${r.ultima || '—'}`;
    if (bad.length) return { fail: bad.join('; ') + ' — ' + info };
    return r.recente ? { pass: info } : { warn: 'a atualização semanal ainda não correu (ou há mais de 8 dias) — ' + info };
  }, { sev: 'média', where: 'supabase/librone.sql, dados' });
  await t('INT-33', 'Verbum Dei (v323): song_sources verbumdei com ref só [a-z0-9-] (vai para o endereço do site); cada um com etiqueta «Verbum Dei» (Principal / Antigo / Internacional); cânticos só do Verbum Dei fora do Cancioneiro e aprovados; verbumdei_sync_log com RLS e sem privilégios para anon/authenticated; linha verbumdei em sources e tarefa semanal no cron; última atualização ≤ 8 dias (aviso se ainda não correu)', async () => {
    const [r] = await sql(`begin; select (select count(*) from public.song_sources where source = 'verbumdei')::int n,
      (select count(*) from public.song_sources where source = 'verbumdei' and coalesce(ref, '') !~ '^[a-z0-9-]+$')::int ref_mau,
      (select count(*) from public.song_sources x where x.source = 'verbumdei' and not exists (select 1 from public.song_tags t where t.song_slug = x.song_slug and t.grp = 'Verbum Dei'))::int sem_tag,
      (select count(*) from public.song_tags where grp = 'Verbum Dei' and tag not in ('Principal', 'Antigo', 'Internacional'))::int tag_estranha,
      (select count(*) from public.songs s where exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'verbumdei')
         and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'verbumdei'))::int so_vd,
      (select count(*) from public.songs s where exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'verbumdei')
         and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'verbumdei') and (s.cancioneiro or s.approved is false))::int so_vd_mau,
      (select relrowsecurity from pg_class where oid = 'public.verbumdei_sync_log'::regclass) rls,
      has_table_privilege('anon', 'public.verbumdei_sync_log', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.verbumdei_sync_log', 'select,insert,update,delete') auth_priv,
      (select count(*) from public.sources where id = 'verbumdei')::int linha,
      (select count(*) from cron.job where jobname = 'cancioneiro-verbumdei-semanal')::int cron,
      (select max(run_at)::text from public.verbumdei_sync_log) ultima,
      (select max(run_at) > now() - interval '8 days' from public.verbumdei_sync_log) recente; rollback;`);
    const bad = [];
    if (!r.n) bad.push('nenhuma fonte verbumdei');
    if (r.ref_mau) bad.push(`${r.ref_mau} refs com caracteres fora de [a-z0-9-]`);
    if (r.sem_tag) bad.push(`${r.sem_tag} sem etiqueta «Verbum Dei»`); if (r.tag_estranha) bad.push(`${r.tag_estranha} etiquetas «Verbum Dei» fora de Principal/Antigo/Internacional`);
    if (r.so_vd_mau) bad.push(`${r.so_vd_mau} cânticos só do Verbum Dei no Cancioneiro ou por aprovar`);
    if (!r.rls) bad.push('verbumdei_sync_log sem RLS'); if (r.anon_priv || r.auth_priv) bad.push('verbumdei_sync_log com privilégios para anon/authenticated');
    if (!r.linha) bad.push('sem a linha verbumdei em sources'); if (!r.cron) bad.push('sem a tarefa cancioneiro-verbumdei-semanal no cron');
    const info = `${r.n} ligados ao Verbum Dei, ${r.so_vd} só do Verbum Dei; última atualização ${r.ultima || '—'}`;
    if (bad.length) return { fail: bad.join('; ') + ' — ' + info };
    return r.recente ? { pass: info } : { warn: 'a atualização semanal ainda não correu (ou há mais de 8 dias) — ' + info };
  }, { sev: 'média', where: 'supabase/verbumdei.sql, dados' });
  await t('INT-26', 'Rascunhos de letra (v248): nenhuma letra pública ainda com «(rascunho…» ou «(texto litúrgico…» na 1.ª linha (migração feita); quem tem rascunho tem draft_at; rascunhos por rever (informativo)', async () => {
    const [r] = await sql(`select count(*) filter (where lyrics_draft is not null)::int rascunhos,
      count(*) filter (where lyrics_draft is not null and draft_at is null)::int sem_data,
      count(*) filter (where coalesce(lyrics_edit, lyrics)->0->'lines'->>0 ~ '^\\((rascunho|texto litúrgico)')::int publicos
      from public.songs`);
    const bad = [];
    if (r.publicos) bad.push(`${r.publicos} cânticos ainda com o rascunho na letra pública`);
    if (r.sem_data) bad.push(`${r.sem_data} rascunhos sem draft_at`);
    return bad.length ? { fail: bad.join('; ') + ` — ${r.rascunhos} rascunhos` } : { pass: `${r.rascunhos} rascunhos por rever` };
  }, { sev: 'média', where: 'supabase/rascunhos.sql' });
  await t('SEG-50', 'catalog_version (v238): RLS ligada; anon sem privilégios; authenticated só SELECT (sem escrita); quem não tem acesso não lê a versão; os 4 perfis leem 1 linha e não a mudam; catalog_bump() não executável por anon/authenticated; gatilhos por instrução em songs, song_sources, song_tags, song_files (em rollback)', async () => {
    const bad = [];
    const [m] = await sql(`begin; select c.relrowsecurity rls,
      has_table_privilege('anon', 'public.catalog_version', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.catalog_version', 'insert,update,delete') auth_write,
      has_table_privilege('authenticated', 'public.catalog_version', 'select') auth_sel,
      has_function_privilege('anon', 'public.catalog_bump()', 'execute') anon_fn, has_function_privilege('authenticated', 'public.catalog_bump()', 'execute') auth_fn,
      (select string_agg(distinct t.event_object_table, ',' order by t.event_object_table) from information_schema.triggers t where t.trigger_schema = 'public' and t.trigger_name = 'catalog_bump' and t.action_orientation = 'STATEMENT') trg
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'catalog_version'; rollback;`); // begin…rollback: a consulta tem as palavras insert/update (sql() recusa-as fora disso)
    if (!m) return 'catalog_version não existe';
    if (!m.rls) bad.push('RLS desligada'); if (m.anon_priv) bad.push('anon com privilégios'); if (m.auth_write) bad.push('authenticated pode escrever'); if (!m.auth_sel) bad.push('authenticated sem SELECT');
    if (m.anon_fn || m.auth_fn) bad.push('catalog_bump() executável por anon/authenticated');
    if (m.trg !== 'song_files,song_sources,song_tags,songs') bad.push('gatilhos: ' + (m.trg || 'nenhum'));
    try { const r = await sql(asRole('anon', 'select count(*)::int n from public.catalog_version;')); bad.push('anon leu (' + r[0].n + ')'); } catch (e) { if (!/permission denied/i.test(e.message)) bad.push('anon: ' + e.message.slice(0, 60)); }
    const [s] = await sql(asRole('stranger', 'select count(*)::int n from public.catalog_version;')); if (s.n) bad.push('sem acesso lê a versão');
    for (const who of ['cancioneiro', 'coro', 'maestro', 'gestor']) {
      const [r] = await sql(asRole(who, 'select count(*)::int n from public.catalog_version;')); if (r.n !== 1) bad.push(`${who} lê ${r.n} linhas`);
      try { await sql(asRole(who, 'update public.catalog_version set v = v + 1;')); bad.push(`${who} mudou a versão`); } catch (e) { if (!/permission denied/i.test(e.message)) bad.push(`${who}: ${e.message.slice(0, 60)}`); }
    }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'alta', where: 'supabase/catalogo-versao.sql' });
  await t('INT-25', 'catalog_version sobe (v238, em rollback): uma instrução que muda 2 cânticos sobe 1 vez; mudar song_tags/song_files também sobe; mudar só collections não sobe (informativo, ver EST-06)', async () => {
    const [r] = await sql(`begin;
      create temp table _v on commit drop as select v from public.catalog_version;
      update public.songs set title = title where slug in (select slug from public.songs order by slug limit 2);
      insert into _v select v from public.catalog_version;
      update public.song_files set path = path where id = (select min(id) from public.song_files);
      insert into _v select v from public.catalog_version;
      update public.collections set title = title where id = (select id from public.collections limit 1);
      insert into _v select v from public.catalog_version;
      select array_agg(v order by ctid)::text vs from _v;
      rollback;`.replace(/\n\s*/g, ' '));
    const vs = String(r && r.vs || '').replace(/[{}]/g, '').split(',').map(Number);
    if (vs.length !== 4) return 'não leu as versões: ' + (r && r.vs);
    const bad = [];
    if (vs[1] - vs[0] !== 1) bad.push(`songs (2 linhas numa instrução): +${vs[1] - vs[0]} (esperado +1)`);
    if (vs[2] - vs[1] !== 1) bad.push(`song_files: +${vs[2] - vs[1]} (esperado +1)`);
    return bad.length ? bad.join('; ') : { pass: `songs +1, song_files +1, collections +${vs[3] - vs[2]}` };
  }, { sev: 'média', where: 'supabase/catalogo-versao.sql' });
  await t('SEG-49', 'crop_reviews (v237): RLS ligada e sem políticas; anon e authenticated sem nenhum privilégio; leitura e escrita recusadas a anon e aos 4 perfis (em rollback)', async () => {
    const bad = [];
    const [m] = await sql(`begin; select c.relrowsecurity rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'crop_reviews')::int pols,
      has_table_privilege('anon', 'public.crop_reviews', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.crop_reviews', 'select,insert,update,delete') auth_priv
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'crop_reviews'; rollback;`); // begin…rollback: a consulta tem as palavras insert/update (sql() recusa-as fora disso)
    if (!m) return 'crop_reviews não existe';
    if (!m.rls) bad.push('RLS desligada'); if (m.pols) bad.push(`${m.pols} políticas`);
    if (m.anon_priv) bad.push('anon com privilégios'); if (m.auth_priv) bad.push('authenticated com privilégios');
    for (const who of ['anon', 'cancioneiro', 'coro', 'maestro', 'gestor']) for (const [k, q] of [['leu', 'select count(*)::int n from public.crop_reviews;'], ['mudou', "update public.crop_reviews set status = 'feito' where false;"]]) {
      try { await sql(asRole(who, q)); bad.push(`${who} ${k} crop_reviews`); }
      catch (e) { if (!/permission denied/i.test(e.message)) bad.push(`${who}: erro inesperado ${e.message.slice(0, 80)}`); }
    }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'crítica', where: 'supabase/recortes.sql' });
  await t('SEG-46', 'song_texts (v233): RLS ligada e sem políticas; anon e authenticated sem nenhum privilégio; como anon, Cancioneiro, Coro, Maestro e Gestor a leitura é recusada (em rollback)', async () => {
    const bad = [];
    const [m] = await sql(`begin; select c.relrowsecurity rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'song_texts')::int pols,
      has_table_privilege('anon', 'public.song_texts', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.song_texts', 'select,insert,update,delete') auth_priv
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'song_texts'; rollback;`); // begin…rollback: a consulta tem as palavras insert/update (sql() recusa-as fora disso)
    if (!m) return 'song_texts não existe';
    if (!m.rls) bad.push('RLS desligada');
    if (m.pols) bad.push(`${m.pols} políticas`);
    if (m.anon_priv) bad.push('anon com privilégios');
    if (m.auth_priv) bad.push('authenticated com privilégios');
    for (const who of ['anon', 'cancioneiro', 'coro', 'maestro', 'gestor']) {
      try { const r = await sql(asRole(who, 'select count(*)::int n from public.song_texts;')); bad.push(`${who} leu song_texts (${r[0] && r[0].n} linhas)`); }
      catch (e) { if (!/permission denied/i.test(e.message)) bad.push(`${who}: erro inesperado ${e.message.slice(0, 80)}`); }
    }
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'crítica', where: 'supabase/texto-pdf.sql' });
  await t('DB-RLS-10','Coleções: máximo de 10 cânticos por folha (gatilho)', async () => {
    try {
      await sql(`begin; insert into public.collections (id, title, audience, duration, expires_at) values ('00000000-0000-4000-8000-00000000c0b1','t','coro','24h', now() + interval '1 day'); insert into public.collection_songs (collection_id, song_slug) select '00000000-0000-4000-8000-00000000c0b1', slug from public.songs order by slug limit 11; rollback;`);
      return 'aceitou 11 cânticos';
    } catch (e) { return /no máximo 10/.test(e.message) || e.message.slice(0, 120); }
  }, { sev: 'baixa' });

  dim('Segurança — funções SQL e armazenamento', 'alta');
  await t('DB-FN-01', 'Funções SECURITY DEFINER com search_path fixo e sem EXECUTE para anon', async () => {
    const r = await sql(`select p.proname, p.prosecdef, p.proconfig, has_function_privilege('anon', p.oid, 'execute') anon from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'`);
    const bad = r.filter(x => x.prosecdef && (!x.proconfig || !x.proconfig.some(c => c.startsWith('search_path')) || x.anon)).map(x => x.proname + (x.anon ? ' (anon executa)' : ' (sem search_path)'));
    return bad.length ? bad.join(', ') : true;
  });
  await t('DB-FN-02', 'my_rank()/my_role(): sem acesso → 0/null; cada perfil → o seu nível', async () => {
    const out = {};
    for (const who of ['stranger', 'cancioneiro', 'coro', 'maestro', 'gestor']) { const [r] = await sql(asRole(who, 'select public.my_rank() r, public.my_role() role;')); out[who] = r.r; }
    const want = { stranger: 0, cancioneiro: 1, coro: 2, maestro: 3, gestor: 4 };
    const bad = Object.keys(want).filter(k => out[k] !== want[k]);
    return bad.length ? 'obtido ' + JSON.stringify(out) : true;
  });
  await t('DB-FN-04', 'can_listen(): anon sem EXECUTE; sem acesso → false; cada perfil → o valor de allowed_emails.can_listen; SECURITY DEFINER com search_path (v201)', async () => {
    const bad = [], out = {};
    const [f] = await sql(`select p.prosecdef d, p.proconfig c, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='can_listen'`);
    if (!f) return 'função public.can_listen() não existe';
    if (!f.d) bad.push('não é SECURITY DEFINER'); if (!(f.c || []).some(x => /^search_path=/.test(x))) bad.push('sem search_path fixo');
    if (f.anon) bad.push('anon pode executar'); if (!f.auth) bad.push('authenticated não pode executar');
    for (const who of ['stranger', 'cancioneiro', 'coro', 'maestro', 'gestor']) {
      const [r] = await sql(asRole(who, `select public.can_listen() got;`));
      // o valor esperado lê-se fora do papel (authenticated não lê allowed_emails, e ainda bem)
      const [w] = who === 'stranger' ? [{ want: false }] : await sql(`select coalesce(can_listen, false) want from public.allowed_emails a where role='${who}' order by not exists (select 1 from public.user_groups ug where ug.email = lower(a.email)), email limit 1`);
      out[who] = r.got; if (r.got !== (w ? w.want : false)) bad.push(`${who}: ${r.got} (esperado ${w && w.want})`);
    }
    if (out.stranger !== false) bad.push('sem acesso: ' + out.stranger);
    const [n] = await sql(`select count(*) filter (where can_listen)::int on_, count(*)::int total from public.allowed_emails`);
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(out) } : { pass: `${n.on_}/${n.total} contas com reconhecimento; ` + JSON.stringify(out) };
  }, { sev: 'média', where: 'supabase/reconhecimento.sql' });
  await t('DB-FN-03', 'Funções de backup e gatilhos não executáveis por authenticated', async () => {
    const r = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('backup_schema','backup_objects','call_notify','set_source_hashes','on_access_request','on_auth_user_signin','on_song_from_original','on_sync_log','song_edit_stamp') and has_function_privilege('authenticated', p.oid, 'execute')`);
    return r.length ? 'authenticated executa: ' + r.map(x => x.proname).join(', ') : true;
  });
  await t('DB-ST-01', 'Bucket «coro» privado, com tipos e tamanho limitados e sem políticas de leitura direta', async () => {
    const [b] = await sql(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='coro'`);
    const pol = await sql(`select policyname from pg_policies where schemaname='storage'`);
    const others = await sql(`select id from storage.buckets where public`);
    if (!b) return 'bucket coro não existe';
    if (b.public) return 'bucket público';
    if (others.length) return 'buckets públicos: ' + others.map(x => x.id).join(', ');
    if (!b.allowed_mime_types || !b.file_size_limit) return 'sem limites de tipo / tamanho';
    return pol.length ? 'políticas em storage: ' + pol.map(x => x.policyname).join(', ') : true;
  });
  await t('DB-ST-02', 'Partilhas: tokens com ≥ 16 caracteres (≥ 96 bits) e validade ≤ 24 h (cânticos)', async () => {
    const [r] = await sql(`select count(*) filter (where length(token) < 16)::int curtos, count(*) filter (where song_slug is not null and expires_at - created_at > interval '25 hours')::int longos, count(*)::int n from public.song_shares`);
    return r.curtos || r.longos ? JSON.stringify(r) : { pass: r.n + ' partilhas' };
  });

  dim('Integridade dos dados', 'alta');
  await t('INT-01', 'Ficheiros dos cânticos existem no armazenamento (song_files → storage.objects)', async () => {
    const r = await sql(`select count(*)::int n, count(*) filter (where f.path not like '%#%' and f.path !~ '^https?:' and not exists (select 1 from storage.objects o where o.bucket_id='coro' and o.name=f.path))::int falta, (array_agg(f.song_slug || ' → ' || f.path) filter (where f.path not like '%#%' and f.path !~ '^https?:' and not exists (select 1 from storage.objects o where o.bucket_id='coro' and o.name=f.path)))[1:5] exemplos from public.song_files f`);
    const books = await sql(`select distinct split_part(path,'#',1) b from public.song_files where path like '%#%'`);
    return r[0].falta ? { fail: `${r[0].falta}/${r[0].n} ficheiros sem objeto`, evidence: (r[0].exemplos || []).join('; ') } : { pass: `${r[0].n} linhas (ligações https externas fora, ver INT-21); livros por página: ${books.map(x => x.b).join(', ')}` };
  });
  await t('INT-02', 'Partituras antigas (songs.pdf_url internas) existem no armazenamento', async () => {
    const [r] = await sql(`select count(*)::int n, count(*) filter (where not exists (select 1 from storage.objects o where o.bucket_id='coro' and o.name=s.pdf_url))::int falta, (select count(*) from public.songs where pdf_url ~ '^https?:')::int externas from public.songs s where pdf_url is not null and pdf_url !~ '^https?:'`);
    return r.falta ? `${r.falta}/${r.n} pdf_url sem objeto` : { pass: `${r.n} internas; ${r.externas} ligações externas (ver INT-12)` };
  });
  if (full) await t('INT-12', 'Partituras externas (pdf_url http/https) ainda respondem', async () => {
    const rows = await sql(`select slug, pdf_url from public.songs where pdf_url ~ '^https?:' order by slug`);
    const bad = [], skipped = new Set();
    for (const x of rows) {
      if (!(await reachable(x.pdf_url))) { skipped.add(new URL(x.pdf_url).host); continue; }
      const r = await get(x.pdf_url, { method: 'HEAD', redirect: 'follow' }).catch(e => ({ status: e.message }));
      if (!(r.status >= 200 && r.status < 400)) bad.push(`${x.slug}: ${r.status}`);
    }
    if (bad.length) return { warn: `${bad.length}/${rows.length} ligações partidas: ${bad.slice(0, 8).join('; ')}` };
    return skipped.size === new Set(rows.map(x => new URL(x.pdf_url).host)).size ? { skip: 'anfitriões inacessíveis daqui: ' + [...skipped].join(', ') } : { pass: `${rows.length} ligações${skipped.size ? '; não verificadas (rede): ' + [...skipped].join(', ') : ''}` };
  }, { sev: 'baixa' });
  await t('INT-03', 'Objetos órfãos no armazenamento (sem cântico nem livro)', async () => {
    const [r] = await sql(`select count(*)::int n, count(*) filter (where o.name not like 'livros/%' and not exists (select 1 from public.song_files f where f.path=o.name) and not exists (select 1 from public.songs s where s.pdf_url=o.name))::int orfaos, coalesce(sum((o.metadata->>'size')::bigint) filter (where o.name not like 'livros/%' and not exists (select 1 from public.song_files f where f.path=o.name) and not exists (select 1 from public.songs s where s.pdf_url=o.name)),0)::bigint bytes from storage.objects o where o.bucket_id='coro'`);
    return r.orfaos ? { warn: `${r.orfaos}/${r.n} objetos órfãos (${Math.round(r.bytes / 1e6)} MB)` } : { pass: r.n + ' objetos' };
  }, { sev: 'baixa' });
  await t('INT-04', 'Cânticos: número único, título e letra presentes (sem letra só com partitura, PDF ou folha do Vivifica — v316), fontes válidas', async () => {
    const [r] = await sql(`select (select count(*) from (select number from public.songs group by 1 having count(*)>1) x)::int dup_num, count(*) filter (where coalesce(trim(title),'')='')::int sem_titulo, count(*) filter (where jsonb_typeof(lyrics)<>'array' or (jsonb_array_length(lyrics)=0 and not exists (select 1 from public.song_files f where f.song_slug=s.slug and f.kind='score') and pdf_url is null and not exists (select 1 from public.song_sources v where v.song_slug=s.slug and v.source='vivifica')))::int sem_letra, count(*) filter (where not exists (select 1 from public.song_sources x where x.song_slug=s.slug))::int sem_fonte, count(*)::int n from public.songs s`);
    const bad = Object.entries(r).filter(([k, v]) => k !== 'n' && v);
    return bad.length ? { fail: bad.map(([k, v]) => `${k}: ${v}`).join(', '), evidence: JSON.stringify(r) } : { pass: r.n + ' cânticos' };
  });
  // INT-13 retirado (2026-12-14): desde a v295 aprovar um cântico novo já não o põe no Coro (coro_clu), por desenho
  await t('INT-14', '«Todos os cânticos»: nenhum cântico sem categoria (consulta de docs/sessoes/webapp.md; tarefa contínua da sessão principal) (v190)', async () => {
    const r = await sql(`select s.slug from public.songs s
      where s.approved is not false and s.language <> 'la' and s.version_of is null
        and not exists (select 1 from public.song_tags t where t.song_slug = s.slug and (
          t.grp = 'Tema' or t.grp = 'Coro CLU — momento'
          or (t.grp = 'Coro CLU' and t.tag in ('Para a Missa', 'Para Gestos', 'Outras'))
          or (t.grp in ('CANTI 2024', 'Librone dei canti') and t.tag in ('Canti per la liturgia', 'Canti della nostra storia', 'Canti per bambini', 'Canti popolari regionali', 'Canti di montagna', 'Canzoni italiane'))
          or t.grp = 'Coros & Companhia' -- regras de TEMAS em app.js (v250: Librone dei canti; v226: Coros & Companhia)
          or t.grp = 'Vivifica' -- todas as categorias do site contam (decisão do Tiago via webapp, 21/12)
          or (t.grp = 'Cancioneiro EJNS' and t.tag in ('Kyrie', 'Aclamação ao Evangelho, Aleluia e Glória', 'Santo', 'Pai Nosso', 'Cordeiro de Deus', 'Músicas a Maria', 'Natal')) -- v306
          or (t.grp = 'Songbook' and t.tag in ('Hymns', 'Latin songs', 'Spirituals', 'Italian folk songs', 'Troubadour-songs', 'African songs', 'Brasilian songs', 'Rock – pop – folk'))))
      order by s.slug`);
    return r.length ? { warn: `${r.length} cânticos sem categoria (a classificar pela sessão principal): ${r.slice(0, 8).map(x => x.slug).join(', ')}` } : true;
  }, { sev: 'baixa' });
  await t('INT-15', 'Etiquetas «Tema» só com os nomes das categorias de «Todos os cânticos» (v191: sem «Infantis e de gestos»)', async () => {
    const r = await sql(`select tag, count(*)::int n from public.song_tags where grp = 'Tema' group by 1 order by 1`);
    const ok = ['Liturgia e Missa', 'Espirituais e gospel', 'Cânticos do Movimento', 'Infantis', 'Gestos', 'Populares e tradicionais', 'Pop, rock e canções de autor', 'Louvor e oração'];
    const bad = r.filter(x => !ok.includes(x.tag));
    return bad.length ? 'etiquetas Tema desconhecidas: ' + bad.map(x => `${x.tag} (${x.n})`).join(', ') : { pass: r.map(x => `${x.tag} ${x.n}`).join(', ') };
  }, { sev: 'baixa' });
  await t('INT-16', 'os_crocodilos / dos_cocodrilos: dos_cocodrilos é versão (es, songbook, fora do Cancioneiro, com a página do Songbook) de os_crocodilos, que só tem a fonte original e não tem tradução (v196)', async () => {
    const [r] = await sql(`select (select row_to_json(x) from (select language, cancioneiro, version_of from public.songs where slug='dos_cocodrilos') x) dos,
      (select string_agg(source, ',' order by source) from public.song_sources where song_slug='dos_cocodrilos') dos_src,
      (select count(*) from public.song_files where song_slug='dos_cocodrilos' and path like 'livros/songbook%')::int dos_page,
      (select string_agg(source, ',' order by source) from public.song_sources where song_slug='os_crocodilos') os_src,
      (select translation is null from public.songs where slug='os_crocodilos') os_sem_trad`);
    const bad = [];
    if (!r.dos) bad.push('dos_cocodrilos não existe');
    else { if (r.dos.version_of !== 'os_crocodilos') bad.push('dos_cocodrilos não é versão de os_crocodilos'); if (r.dos.language !== 'es') bad.push('língua ' + r.dos.language); if (r.dos.cancioneiro) bad.push('dos_cocodrilos no Cancioneiro'); }
    if (!/songbook/.test(r.dos_src || '')) bad.push('dos_cocodrilos sem fonte songbook'); if (!r.dos_page) bad.push('dos_cocodrilos sem página do Songbook');
    if (r.os_src !== 'original') bad.push('fontes de os_crocodilos: ' + r.os_src); if (!r.os_sem_trad) bad.push('os_crocodilos ainda tem tradução');
    return bad.length ? bad.join('; ') : true;
  }, { sev: 'baixa' });
  await t('INT-17', 'Versões (songs.version_of): apontam para um principal que existe e não é ele próprio versão; os cânticos juntados já não existem (v193)', async () => {
    const [r] = await sql(`select (select count(*) from public.songs where version_of is not null)::int n,
      (select count(*) from public.songs v where v.version_of is not null and not exists (select 1 from public.songs p where p.slug = v.version_of))::int orfas,
      (select count(*) from public.songs v join public.songs p on p.slug = v.version_of where p.version_of is not null)::int cadeias,
      (select count(*) from public.songs where version_of = slug)::int propria,
      (select count(*) from public.songs where slug in ('com_e_grande','foggy_dew','parsifal_canzone_dell_ideale'))::int juntados`);
    const bad = [];
    if (r.orfas) bad.push(`${r.orfas} versões sem principal`); if (r.cadeias) bad.push(`${r.cadeias} versões de versões`); if (r.propria) bad.push(`${r.propria} versões de si próprias`); if (r.juntados) bad.push(`${r.juntados} cânticos juntados ainda existem`);
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(r) } : { pass: r.n + ' versões' };
  }, { sev: 'média' });
  await t('INT-18', 'Versões de folha (collection_lyrics, v204): cada uma pertence a um cântico que está na folha; letra é uma lista não vazia de estrofes {type, lines[]}; diferente do original', async () => {
    const [r] = await sql(`select count(*)::int n,
      count(*) filter (where not exists (select 1 from public.collection_songs cs where cs.collection_id=l.collection_id and cs.song_slug=l.song_slug))::int orfas,
      count(*) filter (where jsonb_typeof(l.lyrics) <> 'array' or jsonb_array_length(l.lyrics) = 0)::int vazias,
      count(*) filter (where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(l.lyrics)='array' then l.lyrics else '[]' end) e where jsonb_typeof(e->'lines') <> 'array' or not (e ? 'type')))::int mal,
      count(*) filter (where l.lyrics = coalesce(s.lyrics_edit, s.lyrics))::int iguais
      from public.collection_lyrics l left join public.songs s on s.slug = l.song_slug`);
    const bad = [];
    if (r.orfas) bad.push(`${r.orfas} sem o cântico na folha`); if (r.vazias) bad.push(`${r.vazias} vazias`); if (r.mal) bad.push(`${r.mal} com estrofes mal formadas`);
    if (r.iguais) bad.push(`${r.iguais} iguais ao original (deviam não existir)`);
    return bad.length ? bad.join('; ') : { pass: `${r.n} versões de folha` };
  }, { sev: 'baixa' });
  await t('INT-19', 'Grupos (v209): nomes únicos sem distinguir maiúsculas; collection_groups e user_groups apontam para grupos e folhas que existem; contas abaixo de Maestro sem grupo (não recebem folhas) assinaladas', async () => {
    const [r] = await sql(`select (select count(*) from public.groups)::int g,
      (select count(*) from (select lower(name) from public.groups group by 1 having count(*) > 1) x)::int dup,
      (select count(*) from public.allowed_emails ae where ae.role in ('coro','cancioneiro') and ae.groups_asked and not exists (select 1 from public.user_groups ug where ug.email = ae.email))::int sem,
      (select count(*) from public.allowed_emails ae where not ae.groups_asked)::int porPerguntar`);
    if (!r.g) return 'nenhum grupo';
    if (r.dup) return `${r.dup} nomes de grupo repetidos`;
    return r.sem ? { warn: `${r.sem} conta(s) Coro/Cancioneiro sem grupo: não recebem folhas (escolha delas)` } : { pass: `${r.g} grupos; ${r.porPerguntar} contas ainda por escolher` };
  }, { sev: 'baixa' });
  await t('DB-RLS-17', 'Maestro e grupos (v210, em rollback, Maestro só no 1.º grupo G1): folha só de G2 → 0 visíveis e update 0; G1+G2 → visível, apagar o link G2 = 0 linhas, apagar G1 = 1; o Maestro sem todos os grupos não deixa uma folha publicada sem grupos (col_groups_guard, v211, com set constraints all immediate): nem tirando o último link, nem criando publicada sem grupos; rascunho sem grupos e Maestro em todos os grupos continuam a poder; set_collection_groups (v213) security invoker, só authenticated, [G1] aceite, {} recusado pela guarda, [G2] e Coro recusados; v217: editar uma publicada sem grupos passa, publicar sem grupos recusado; save_collection invoker, atómica, Coro recusado', async () => {
    const bad = [], out = {};
    const C = `'00000000-0000-4000-8000-0000000000c2'`, G1 = `(select id from public.groups order by position limit 1)`, G2 = `(select id from public.groups order by position offset 1 limit 1)`;
    const base = `delete from public.user_groups where email = ${emailOf('maestro')} and group_id <> ${G1}; insert into public.collections (id, title, audience, duration, expires_at, published) values (${C}, 'Teste grupos Maestro', 'coro', '1w', now() + interval '1 day', true);`;
    const one = async (setup, body) => { const r = await sql(asRoleAfter('maestro', base + setup, body)); return r[0] ? Object.values(r[0])[0] : null; };
    out.soG2_ver = await one(`insert into public.collection_groups values (${C}, ${G2});`, `select count(*)::int from public.collections where id = ${C};`);
    out.soG2_update = await one(`insert into public.collection_groups values (${C}, ${G2});`, `with u as (update public.collections set title = 'x' where id = ${C} returning 1) select count(*)::int from u;`);
    out.g1g2_ver = await one(`insert into public.collection_groups values (${C}, ${G1}), (${C}, ${G2});`, `select count(*)::int from public.collections where id = ${C};`);
    out.g1g2_apagaG2 = await one(`insert into public.collection_groups values (${C}, ${G1}), (${C}, ${G2});`, `with d as (delete from public.collection_groups where collection_id = ${C} and group_id = ${G2} returning 1) select count(*)::int from d;`);
    out.g1g2_apagaG1 = await one(`insert into public.collection_groups values (${C}, ${G1}), (${C}, ${G2});`, `with d as (delete from public.collection_groups where collection_id = ${C} and group_id = ${G1} returning 1) select count(*)::int from d;`);
    const want = { soG2_ver: 0, soG2_update: 0, g1g2_ver: 1, g1g2_apagaG2: 0, g1g2_apagaG1: 1 };
    for (const k of Object.keys(want)) if (out[k] !== want[k]) bad.push(`${k}: ${out[k]} (esperado ${want[k]})`);
    // lacuna a confirmar: folha só de G1, o Maestro tira o link G1 → a folha fica sem grupos = para todos os grupos
    // v211: col_groups_guard é um gatilho constraint deferred → forçar a verificação antes do rollback (set constraints all immediate)
    const GUARD = /pelo menos um dos seus grupos/;
    try { out.soG1_tiraUltimo = await one(`insert into public.collection_groups values (${C}, ${G1});`, `with d as (delete from public.collection_groups where collection_id = ${C} returning 1) select count(*)::int from d; set constraints all immediate; select 1;`); }
    catch (e) { out.soG1_tiraUltimo = GUARD.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
    if (out.soG1_tiraUltimo !== 'recusado') bad.push('o Maestro (só em G1) tira o último grupo de uma folha publicada: ' + out.soG1_tiraUltimo);
    // lacuna a confirmar: folha nova sem grupos criada pelo Maestro (só em G1) → para todos os grupos
    const setupM = `delete from public.user_groups where email = ${emailOf('maestro')} and group_id <> ${G1};`;
    const ins = pub => `insert into public.collections (title, audience, duration, expires_at, published) values ('Teste sem grupos', 'coro', '1w', now() + interval '1 day', ${pub}); set constraints all immediate; select 1;`;
    try { await sql(asRoleAfter('maestro', setupM, ins(true))); out.novaSemGrupos = 'aceite'; } catch (e) { out.novaSemGrupos = GUARD.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
    if (out.novaSemGrupos !== 'recusado') bad.push('o Maestro (só em G1) cria uma folha publicada sem grupos: ' + out.novaSemGrupos);
    // o que tem de continuar a passar: rascunho sem grupos; Maestro em todos os grupos a publicar sem grupos
    try { await sql(asRoleAfter('maestro', setupM, ins(false))); out.rascunho = 'aceite'; } catch (e) { out.rascunho = 'erro ' + e.message.slice(0, 60); }
    if (out.rascunho !== 'aceite') bad.push('rascunho sem grupos recusado ao Maestro: ' + out.rascunho);
    try { await sql(asRoleAfter('maestro', `insert into public.user_groups (email, group_id) select ${emailOf('maestro')}, id from public.groups on conflict do nothing;`, ins(true))); out.maestroTodos = 'aceite'; } catch (e) { out.maestroTodos = 'erro ' + e.message.slice(0, 60); }
    if (out.maestroTodos !== 'aceite') bad.push('Maestro em todos os grupos não publica sem grupos: ' + out.maestroTodos);
    // v217: a guarda só verifica um UPDATE de collections que publica; editar uma folha já publicada sem grupos passa
    const pubNoGroups = `insert into public.collections (id, title, audience, duration, expires_at, published) values ('00000000-0000-4000-8000-0000000000c3', 'Teste publicada sem grupos', 'coro', '1w', now() + interval '1 day', true);`;
    try { await sql(asRoleAfter('maestro', setupM + pubNoGroups, `update public.collections set title = 'mudado' where id = '00000000-0000-4000-8000-0000000000c3'; set constraints all immediate; select 1;`)); out.editaPublicadaTodos = 'aceite'; } catch (e) { out.editaPublicadaTodos = 'erro ' + e.message.slice(0, 60); }
    if (out.editaPublicadaTodos !== 'aceite') bad.push('editar uma folha já publicada para todos os grupos recusado ao Maestro (v217 devia passar): ' + out.editaPublicadaTodos);
    const draftNoGroups = `insert into public.collections (id, title, audience, duration, expires_at, published) values ('00000000-0000-4000-8000-0000000000c4', 'Teste rascunho', 'coro', '1w', now() + interval '1 day', false);`;
    try { await sql(asRoleAfter('maestro', setupM + draftNoGroups, `update public.collections set published = true where id = '00000000-0000-4000-8000-0000000000c4'; set constraints all immediate; select 1;`)); out.publicaSemGrupos = 'aceite'; } catch (e) { out.publicaSemGrupos = GUARD.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
    if (out.publicaSemGrupos !== 'recusado') bad.push('o Maestro (só em G1) publica uma folha sem grupos: ' + out.publicaSemGrupos);
    // v217: save_collection (security invoker, atómica)
    const [sc] = await sql(`select p.prosecdef d, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='save_collection'`);
    if (!sc) bad.push('save_collection não existe'); else { if (sc.d) bad.push('save_collection é SECURITY DEFINER (devia ser invoker)'); if (sc.anon) bad.push('anon executa save_collection'); if (!sc.auth) bad.push('authenticated não executa save_collection'); }
    // título + grupo G2 (não é do Maestro) → erro e o título fica igual (bloco com exceção = subtransação)
    const [at] = await sql(asRoleAfter('maestro', base + `insert into public.collection_groups values (${C}, ${G1});`,
      `do $$ begin perform public.save_collection(${C}, jsonb_build_object('meta', jsonb_build_object('title', 'Título atómico'), 'groups', jsonb_build_array(${G2}))); exception when others then null; end $$; select title, (select count(*)::int from public.collection_groups where collection_id = ${C}) n from public.collections where id = ${C};`));
    out.atomica = at; if (!at || at.title !== 'Teste grupos Maestro' || at.n !== 1) bad.push('save_collection não é atómica (título + grupo alheio): ' + JSON.stringify(at));
    try { const r = await sql(asRoleAfter('maestro', base + `insert into public.collection_groups values (${C}, ${G1});`, `select public.save_collection(${C}, jsonb_build_object('meta', jsonb_build_object('title', 'Título novo'))); set constraints all immediate; select title from public.collections where id = ${C};`)); out.saveTitulo = r[0]?.title; } catch (e) { out.saveTitulo = 'erro ' + e.message.slice(0, 60); }
    if (out.saveTitulo !== 'Título novo') bad.push('save_collection do Maestro na sua folha não gravou o título: ' + out.saveTitulo);
    try { await sql(asRoleAfter('coro', base, `select public.save_collection(${C}, jsonb_build_object('meta', jsonb_build_object('title', 'x')));`)); out.saveCoro = 'aceite'; } catch (e) { out.saveCoro = /Sem permissão|Folha não encontrada|row-level|42501/.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
    if (out.saveCoro !== 'recusado') bad.push('save_collection de um Coro: ' + out.saveCoro);
    // v213: set_collection_groups (security invoker; RLS de quem chama) na mesma folha publicada só de G1
    const [fn] = await sql(`select p.prosecdef d, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='set_collection_groups'`);
    if (!fn) bad.push('set_collection_groups não existe'); else { if (fn.d) bad.push('set_collection_groups é SECURITY DEFINER (devia ser invoker)'); if (fn.anon) bad.push('anon executa set_collection_groups'); if (!fn.auth) bad.push('authenticated não executa set_collection_groups'); }
    const scg = async (who, ids, extra = '') => { try { const r = await sql(asRoleAfter(who, base + `insert into public.collection_groups values (${C}, ${G1});` + extra, `select count(*)::int n from public.set_collection_groups(${C}, ${ids}); set constraints all immediate; select 1 ok;`)); return 'aceite'; } catch (e) { return GUARD.test(e.message) ? 'guarda' : /row-level|permission denied|42501/i.test(e.message) ? 'RLS' : 'erro ' + e.message.slice(0, 60); } };
    out.scg_mesmo = await scg('maestro', `array[${G1}]`); if (out.scg_mesmo !== 'aceite') bad.push('set_collection_groups(C,[G1]) do Maestro: ' + out.scg_mesmo);
    out.scg_vazio = await scg('maestro', `'{}'::uuid[]`); if (out.scg_vazio !== 'guarda') bad.push('set_collection_groups(C,{}) do Maestro só em G1: ' + out.scg_vazio);
    out.scg_outro = await scg('maestro', `array[${G2}]`); if (out.scg_outro === 'aceite') bad.push('set_collection_groups(C,[G2]) aceite a um Maestro que não está em G2');
    out.scg_coro = await scg('coro', `array[${G1}]`); if (out.scg_coro === 'aceite') bad.push('set_collection_groups aceite a um Coro');
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(out) } : { pass: JSON.stringify(out) };
  }, { sev: 'média', where: 'supabase/grupos-maestro.sql (políticas «colecoes gerir» e «grupos folha gerir»)' });
  await t('INT-29', 'Data do evento da folha (v256, em rollback, Maestro na sua folha): collections.event_date é date e aceita null; save_collection com meta.event_date grava a data; "" e null limpam (null); meta sem event_date mantém a data', async () => {
    const bad = [], ev = [];
    const [col] = await sql(`select data_type, is_nullable from information_schema.columns where table_schema='public' and table_name='collections' and column_name='event_date'`);
    if (!col) return 'collections.event_date não existe';
    if (col.data_type !== 'date' || col.is_nullable !== 'YES') bad.push('event_date: ' + JSON.stringify(col));
    const C = `'00000000-0000-4000-8000-0000000000d1'`, G1 = `(select id from public.groups order by position limit 1)`;
    const base = `insert into public.collections (id, title, audience, duration, expires_at, published, event_date) values (${C}, 'Teste data do evento', 'coro', '1w', now() + interval '1 day', false, '2026-01-06'); insert into public.collection_groups values (${C}, ${G1});`;
    const run = async meta => { const r = await sql(asRoleAfter('maestro', base, `select public.save_collection(${C}, jsonb_build_object('meta', ${meta})); set constraints all immediate; select coalesce(event_date::text, 'null') d from public.collections where id = ${C};`)); return r[0] ? r[0].d : '(sem linha)'; };
    for (const [k, meta, want] of [['grava', `jsonb_build_object('event_date', '2026-12-25')`, '2026-12-25'], ['vazio limpa', `jsonb_build_object('event_date', '')`, 'null'],
      ['null limpa', `jsonb_build_object('event_date', null)`, 'null'], ['sem a chave mantém', `jsonb_build_object('title', 'Outro título')`, '2026-01-06']]) {
      let got; try { got = await run(meta); } catch (e) { got = 'erro ' + e.message.slice(0, 80); }
      ev.push(`${k}: ${got}`); if (got !== want) bad.push(`${k}: ${got} (esperado ${want})`);
    }
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(', ') } : { pass: ev.join(', ') };
  }, { sev: 'média' });
  await t('INT-20', 'Drive do Coro (regras de 26 out): nada se apaga quando um ficheiro desaparece do Drive — cada drive_files importado/removido com cântico ainda tem o seu song_file (drive_id) e o cântico existe; drive_folders (pasta ou ficheiro) aponta para cânticos que existem; cada pasta nova de missa/ ou gestos/ sem mapeamento já apareceu em newFolders ou em skipped («sem cântico associado») de alguma verificação; nenhum song_file duplicado (mesmo drive_id, ou mesmo cântico + caminho)', async () => {
    const [r] = await sql(`select
      (select count(*) from public.drive_files d where d.status in ('imported','removed') and d.song_slug is not null and not exists (select 1 from public.song_files f where f.drive_id = d.id))::int sem_song_file,
      (select count(*) from public.drive_files d where d.song_slug is not null and not exists (select 1 from public.songs s where s.slug = d.song_slug))::int sem_cantico,
      (select count(*) from public.drive_folders f where f.song_slug is not null and not exists (select 1 from public.songs s where s.slug = f.song_slug))::int mapa_orfao, -- song_slug null = pasta conhecida sem cântico
      (select count(*) from public.drive_files where status = 'removed')::int removidos,
      (select count(*) from public.song_files f join public.drive_files d on d.id = f.drive_id where d.status = 'removed')::int song_files_de_removidos,
      (select count(*) from (select drive_id from public.song_files where drive_id is not null group by 1 having count(*) > 1) x)::int dup_drive,
      (select count(*) from (select song_slug, path from public.song_files group by 1, 2 having count(*) > 1) x)::int dup_path`);
    const unreported = await sql(`with pastas as (
        select distinct split_part(path, '/', 1) || '/' || split_part(path, '/', 2) p from public.drive_files
        where status = 'reported' and split_part(path, '/', 1) in ('missa','gestos') and split_part(path, '/', 3) <> ''),
      sem as (select p from pastas where not exists (select 1 from public.drive_folders f where lower(f.path) = lower(pastas.p))
        and not exists (select 1 from public.drive_folders f where lower(f.path) like lower(pastas.p) || '/%')),
      vistas as (select distinct jsonb_array_elements_text(summary->'newFolders') p from public.drive_sync_log where summary ? 'newFolders'
        union -- também conta como reportado um ficheiro da pasta em «ignorados (pasta sem cântico associado)»
        select distinct split_part(x, '/', 1) || '/' || split_part(x, '/', 2) from public.drive_sync_log, jsonb_array_elements_text(summary->'skipped') x
        where summary ? 'skipped' and x like '%sem cântico associado%')
      select count(*)::int n from sem where not exists (select 1 from vistas v where lower(v.p) = lower(sem.p))`);
    const bad = [];
    if (r.sem_song_file) bad.push(`${r.sem_song_file} ficheiros do Drive importados/removidos sem o song_file (apagado?)`);
    if (r.sem_cantico) bad.push(`${r.sem_cantico} ficheiros do Drive com cântico que já não existe`);
    if (r.mapa_orfao) bad.push(`${r.mapa_orfao} mapeamentos drive_folders para cânticos que não existem`);
    if (r.dup_drive) bad.push(`${r.dup_drive} drive_id com mais de um song_file`);
    if (r.dup_path) bad.push(`${r.dup_path} song_files repetidos (mesmo cântico e caminho)`);
    if (unreported[0].n) bad.push(`${unreported[0].n} pastas de missa/ ou gestos/ sem mapeamento que nunca apareceram em newFolders`);
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(r) } : { pass: `${r.removidos} removidos no Drive; ${r.song_files_de_removidos} song_files mantidos de ficheiros removidos` };
  }, { sev: 'média', where: 'supabase/functions/drive-sync/index.ts; tabelas drive_files, drive_folders, song_files' });
  await t('INT-21', 'Coros & Companhia (v226): cada ref de song_sources coros_companhia é único; song_files kind other só com endereços https; cc_sync_log com uma atualização nos últimos 8 dias e sem erro; cc_sync_log e cc_transcripts (v227) com RLS e sem grants a anon/authenticated', async () => {
    const [r] = await sql(`select
      (select count(*) from (select ref from public.song_sources where source = 'coros_companhia' group by ref having count(*) > 1) x)::int dup_ref,
      (select count(*) from public.song_sources where source = 'coros_companhia')::int cc,
      (select count(*) from public.song_files where kind = 'other' and path !~ '^https://')::int other_nao_https,
      (select count(*) from public.song_files where kind = 'other')::int other,
      (select count(*) from public.cc_sync_log where run_at > now() - interval '8 days')::int runs,
      (select count(*) from public.cc_sync_log where run_at > now() - interval '8 days' and error is not null)::int erros,
      (select relrowsecurity from pg_class where oid = 'public.cc_sync_log'::regclass) rls,
      (select count(*) from information_schema.role_table_grants where table_schema='public' and table_name in ('cc_sync_log','cc_transcripts') and grantee in ('anon','authenticated','PUBLIC'))::int grants,
      (select relrowsecurity from pg_class where oid = 'public.cc_transcripts'::regclass) rls_tr`);
    const bad = [];
    if (r.dup_ref) bad.push(`${r.dup_ref} refs de coros_companhia repetidos`);
    if (r.other_nao_https) bad.push(`${r.other_nao_https} song_files kind other sem https`);
    if (!r.runs) bad.push('sem atualização de Coros & Companhia nos últimos 8 dias');
    if (r.erros) bad.push(`${r.erros} atualizações com erro nos últimos 8 dias`);
    if (!r.rls) bad.push('cc_sync_log sem RLS'); if (!r.rls_tr) bad.push('cc_transcripts sem RLS'); if (r.grants) bad.push('cc_sync_log/cc_transcripts com grants a anon/authenticated');
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(r) } : { pass: `${r.cc} cânticos da fonte, ${r.other} ligações, ${r.runs} atualizações` };
  }, { sev: 'média', where: 'supabase/coros-companhia.sql, supabase/functions/sync-cc' });
  await t('INT-22', 'Templates de folha (v227): existem Missa, Missa completa, Matrimónio, Baptismo e Funeral, cada um com pelo menos uma secção', async () => {
    const r = await sql(`select title, coalesce(cardinality(sections), 0)::int n from public.collection_templates`);
    const want = ['Missa', 'Missa completa', 'Matrimónio', 'Baptismo', 'Funeral'];
    const miss = want.filter(w => !r.some(x => x.title === w)), empty = r.filter(x => want.includes(x.title) && !x.n).map(x => x.title);
    return miss.length || empty.length ? `em falta: ${miss.join(', ') || '—'}; sem secções: ${empty.join(', ') || '—'}` : { pass: r.map(x => `${x.title} (${x.n})`).join(', ') };
  }, { sev: 'baixa' });
  await t('INT-23', 'Texto dos PDF (v233): song_texts só com file_key de song_files kind score e song_slug igual; method em text/ocr/none; chars = length(text); progresso da extração (informativo)', async () => {
    const [r] = await sql(`select count(*)::int n,
      count(*) filter (where not exists (select 1 from public.song_files f where f.kind = 'score' and f.path = t.file_key and f.song_slug = t.song_slug))::int orfaos,
      count(*) filter (where chars <> length(text))::int chars_errados,
      count(*) filter (where method = 'none')::int sem_texto,
      (select count(*) from public.song_files f where f.kind = 'score' and f.path !~ '^https?:')::int partituras,
      max(extracted_at)::text ultima
      from public.song_texts t`);
    const bad = [];
    if (r.orfaos) bad.push(`${r.orfaos} textos sem a partitura correspondente`);
    if (r.chars_errados) bad.push(`${r.chars_errados} com chars ≠ length(text)`);
    const info = `${r.n}/${r.partituras} partituras com texto extraído (${r.sem_texto} sem texto legível); última ${r.ultima || '—'}`;
    return bad.length ? { fail: bad.join('; ') + ' — ' + info } : { pass: info };
  }, { sev: 'baixa', where: 'supabase/texto-pdf.sql, supabase/functions/pdf-texto/index.ts' });
  await t('INT-32', 'Livro Cancioneiro EJNS (18/12, sessão EJNS): cada song_files livros/ejns.pdf# tem o formato do cropset, &s= do próprio cântico, recortes com frações válidas (0 ≤ x1 < x2 ≤ 1, idem y) e páginas que existem no Storage (livros/ejns/pNNN.pdf); cada um tem song_sources ejns e etiqueta «Cancioneiro EJNS»; nenhum cântico só do EJNS no Cancioneiro; livros/ejns.pdf e a linha ejns em sources existem', async () => {
    const [r] = await sql(`with f as (select id, song_slug, kind, regexp_match(path, '^livros/ejns\\.pdf#p=([0-9]+)&c=([0-9.:,|]+)&s=([a-z0-9_]+)$') m from public.song_files where path like 'livros/ejns.pdf#%'),
      seg as (select f.id, regexp_match(x, '^([0-9]+):([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+)$') g from f, regexp_split_to_table(f.m[2], '[|]') x where f.m is not null),
      pg as (select m[1] p from f where m is not null union select g[1] from seg where g is not null)
      select (select count(*) from f)::int n,
        (select count(*) from f where m is null)::int formato,
        (select count(*) from f where m is not null and m[3] <> song_slug)::int slug_errado,
        (select count(*) from f where kind <> 'score')::int tipo,
        (select count(*) from seg where g is null or not (g[2]::numeric >= 0 and g[2]::numeric < g[4]::numeric and g[4]::numeric <= 1 and g[3]::numeric >= 0 and g[3]::numeric < g[5]::numeric and g[5]::numeric <= 1))::int fracoes,
        (select count(*) from pg where not exists (select 1 from storage.objects o where o.bucket_id = 'coro' and o.name = 'livros/ejns/p' || lpad(pg.p, 3, '0') || '.pdf'))::int pagina_falta,
        (select count(*) from f where not exists (select 1 from public.song_sources x where x.song_slug = f.song_slug and x.source = 'ejns'))::int sem_fonte,
        (select count(*) from f where not exists (select 1 from public.song_tags t where t.song_slug = f.song_slug and t.grp = 'Cancioneiro EJNS'))::int sem_etiqueta,
        (select count(*) from public.songs s where s.cancioneiro and exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'ejns') and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'ejns'))::int so_ejns_no_cancioneiro,
        (select count(*) from public.songs s where exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source = 'ejns') and not exists (select 1 from public.song_sources x where x.song_slug = s.slug and x.source <> 'ejns'))::int so_ejns,
        (select count(*) from public.song_sources where source = 'ejns')::int fontes,
        (select count(*) from public.sources where id = 'ejns')::int linha,
        (select count(*) from storage.objects where bucket_id = 'coro' and name = 'livros/ejns.pdf')::int pdf`);
    const ev = `${r.n} ficheiros, ${r.fontes} fontes, ${r.so_ejns} só do EJNS`;
    const bad = ['formato', 'slug_errado', 'tipo', 'fracoes', 'pagina_falta', 'sem_fonte', 'sem_etiqueta', 'so_ejns_no_cancioneiro'].filter(k => r[k]).map(k => `${k} ${r[k]}`);
    if (!r.n) bad.push('nenhum song_files do EJNS'); if (!r.linha) bad.push('sem a linha ejns em sources'); if (!r.pdf) bad.push('sem livros/ejns.pdf no Storage');
    return bad.length ? { fail: bad.join('; '), evidence: ev } : { pass: ev };
  }, { sev: 'média', where: 'song_files/song_sources/song_tags do livro EJNS (supabase/ejns.sql, docs/sessoes/ejns.md)' });
  await t('INT-24', 'Revisão de recortes (v237): cada crop_review aponta para um song_files de livro (livros/songbook.pdf ou canti2024.pdf) do mesmo cântico; proposed/previous do mesmo livro e com &s= do cântico; feitas com decided_by e decided_at; pendentes (informativo)', async () => {
    const [r] = await sql(`select count(*)::int n,
      count(*) filter (where status = 'pendente')::int pendentes,
      count(*) filter (where f.id is null or f.song_slug <> c.song_slug or f.path !~ '^livros/(songbook|canti2024|ejns)\\.pdf')::int ficheiro_errado,
      count(*) filter (where (c.proposed is not null and (split_part(c.proposed, '#', 1) <> split_part(coalesce(f.path, ''), '#', 1) or c.proposed !~ ('&s=' || c.song_slug || '$')))
                         or (c.previous is not null and split_part(c.previous, '#', 1) <> split_part(coalesce(f.path, ''), '#', 1)))::int caminho_errado,
      count(*) filter (where status = 'feito' and (decided_by is null or decided_at is null))::int feito_sem_quem
      from public.crop_reviews c left join public.song_files f on f.id = c.song_file_id`);
    const bad = [];
    if (r.ficheiro_errado) bad.push(`${r.ficheiro_errado} revisões sem o ficheiro de livro do mesmo cântico`);
    if (r.caminho_errado) bad.push(`${r.caminho_errado} com proposto/anterior de outro livro ou sem &s= do cântico`);
    if (r.feito_sem_quem) bad.push(`${r.feito_sem_quem} feitas sem decided_by/decided_at`);
    const info = `${r.n} revisões, ${r.pendentes} pendentes`;
    return bad.length ? { fail: bad.join('; ') + ' — ' + info } : { pass: info };
  }, { sev: 'baixa', where: 'supabase/recortes.sql, conteudo op cropset' });
  await t('INT-30', 'Retirar recorte (v266): crop_reviews.song_file_id → song_files com ON DELETE CASCADE (apagar o ficheiro leva a revisão); revisões pendentes e folhas «Rever recortes dos livros» por publicar (informativo; os testes não decidem revisões)', async () => {
    const [fk] = await sql(`select con.confdeltype d, af.attname col, ft.relname ref from pg_constraint con join pg_class t on t.oid = con.conrelid join pg_namespace n on n.oid = t.relnamespace
      join pg_class ft on ft.oid = con.confrelid join pg_attribute af on af.attrelid = con.conrelid and af.attnum = con.conkey[1]
      where n.nspname = 'public' and t.relname = 'crop_reviews' and con.contype = 'f' and ft.relname = 'song_files'`);
    const [r] = await sql(`select (select count(*)::int from public.crop_reviews where status = 'pendente') pend,
      (select string_agg(id::text, ',' order by id) from public.crop_reviews where status = 'pendente') ids,
      (select count(*)::int from public.collections where title like 'Rever recortes dos livros%' and published = false and created_by is null) folhas`);
    const info = `pendentes ${r.pend}${r.ids ? ' (ids ' + r.ids + ')' : ''}, folhas de revisão por publicar ${r.folhas}`;
    if (!fk) return { fail: 'crop_reviews sem chave estrangeira para song_files — ' + info };
    if (fk.d !== 'c') return { fail: `crop_reviews.${fk.col} → song_files com on delete «${fk.d}» (esperado cascade «c») — ` + info };
    return { pass: `FK ${fk.col} on delete cascade; ` + info };
  }, { sev: 'média', where: 'supabase/recortes.sql' });
  // ---- v269: estatísticas de utilização ----
  const usageAs = (who, body, sub = '00000000-0000-4000-8000-0000000000e1') => `begin; select set_config('request.jwt.claims', json_build_object('sub','${sub}','email',${who === 'nenhum' ? "'ninguem@example.invalid'" : emailSql(who)},'role','authenticated')::text, true); set local role authenticated; ${body} rollback;`;
  await t('SEG-58', 'Estatísticas (v269): usage_events com RLS, sem políticas e sem privilégios para anon/authenticated (Coro não lê); log_usage e usage_stats SECURITY DEFINER com search_path, sem EXECUTE para anon e com EXECUTE para authenticated; usage_stats recusa Maestro e Coro e responde ao Gestor (em rollback); limpeza pg_cron aos 400 dias', async () => {
    const bad = [], ev = [];
    const [m] = await sql(`begin; select c.relrowsecurity rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'usage_events')::int pols,
      has_table_privilege('anon', 'public.usage_events', 'select,insert,update,delete') anon_priv, has_table_privilege('authenticated', 'public.usage_events', 'select,insert,update,delete') auth_priv
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'usage_events'; rollback;`);
    if (!m) return 'usage_events não existe';
    if (!m.rls) bad.push('usage_events sem RLS'); if (m.pols) bad.push(`usage_events com ${m.pols} políticas`); if (m.anon_priv) bad.push('anon com privilégios em usage_events'); if (m.auth_priv) bad.push('authenticated com privilégios em usage_events');
    const fns = await sql(`select p.proname n, p.prosecdef d, coalesce(array_to_string(p.proconfig, ','), '') cfg, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname in ('log_usage', 'usage_stats')`);
    for (const n of ['log_usage', 'usage_stats']) { const f = fns.find(x => x.n === n); if (!f) { bad.push(n + ' não existe'); continue; }
      if (!f.d) bad.push(n + ' não é SECURITY DEFINER'); if (!/search_path=/.test(f.cfg)) bad.push(n + ' sem search_path'); if (f.anon) bad.push('anon executa ' + n); if (!f.auth) bad.push('authenticated não executa ' + n); }
    let coroLe; try { await sql(usageAs('coro', `select count(*) from public.usage_events;`)); coroLe = 'lê'; } catch (e) { coroLe = /permission denied/.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
    ev.push('Coro a ler usage_events: ' + coroLe); if (coroLe !== 'recusado') bad.push('Coro a ler usage_events: ' + coroLe);
    for (const who of ['coro', 'maestro']) { let r; try { await sql(usageAs(who, `select public.usage_stats(7);`)); r = 'aceite'; } catch (e) { r = /Gestor/.test(e.message) ? 'recusado' : 'erro ' + e.message.slice(0, 60); }
      ev.push(`${who} usage_stats: ${r}`); if (r !== 'recusado') bad.push(`${who} usage_stats: ${r}`); }
    try { const [g] = await sql(usageAs('gestor', `select public.usage_stats(1000) s;`)); const s = g && g.s; ev.push('Gestor: days=' + (s && s.days)); if (!s || s.days !== 400 || !s.summary) bad.push('Gestor usage_stats(1000): ' + JSON.stringify(s && { days: s.days, keys: Object.keys(s).length })); }
    catch (e) { bad.push('Gestor usage_stats: ' + e.message.slice(0, 80)); }
    const [cr] = await sql(`select schedule, command from cron.job where jobname = 'cancioneiro-estatisticas-limpeza'`);
    if (!cr) bad.push('sem a tarefa pg_cron cancioneiro-estatisticas-limpeza'); else if (!/usage_events/.test(cr.command) || !/400 days/.test(cr.command)) bad.push('limpeza: ' + cr.command);
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(', ') } : { pass: ev.join(', ') };
  }, { sev: 'alta', where: 'supabase/estatisticas.sql' });
  await t('SEG-60', 'Notificações push (v305, sessão notificações; escritas só em rollback): push_subs e push_outbox com RLS; anon sem nada; authenticated lê em push_subs só id/endpoint/platform/created_at/last_ok_at (nunca p256dh, auth, email) e só as suas (política única SELECT user_id = auth.uid()), sem escrita direta; push_outbox fechada; push_folha_subs e push_on_publish só service_role; push_subscribe/unsubscribe para authenticated e não anon; push_subscribe recusa endpoints fora dos serviços push e chaves mal formadas, e aceita FCM com chaves válidas', async () => {
    const bad = [];
    const [p] = await sql(`begin; select
      (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('push_subs', 'push_outbox'))::boolean rls,
      (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('push_subs', 'push_outbox') and c.relkind = 'r')::int tabelas,
      has_table_privilege('anon', 'public.push_subs', 'select,insert,update,delete') anon_subs, has_table_privilege('anon', 'public.push_outbox', 'select,insert,update,delete') anon_out,
      has_table_privilege('authenticated', 'public.push_subs', 'insert,update,delete') auth_w, has_table_privilege('authenticated', 'public.push_outbox', 'select,insert,update,delete') auth_out,
      (select string_agg(col, ',') from unnest(array['p256dh', 'auth', 'email', 'user_id']) col where has_column_privilege('authenticated', 'public.push_subs', col, 'select')) cols_privadas,
      (select string_agg(col, ',') from unnest(array['id', 'endpoint', 'platform', 'created_at', 'last_ok_at']) col where not has_column_privilege('authenticated', 'public.push_subs', col, 'select')) cols_falta,
      (select json_agg(json_build_object('t', tablename, 'cmd', cmd, 'roles', roles::text, 'qual', qual)) from pg_policies where schemaname = 'public' and tablename in ('push_subs', 'push_outbox')) pol,
      has_function_privilege('authenticated', 'public.push_folha_subs(uuid, text)', 'execute') auth_folha, has_function_privilege('anon', 'public.push_folha_subs(uuid, text)', 'execute') anon_folha,
      has_function_privilege('authenticated', 'public.push_on_publish()', 'execute') auth_trig,
      has_function_privilege('anon', 'public.push_subscribe(text, text, text, text)', 'execute') anon_sub, has_function_privilege('authenticated', 'public.push_subscribe(text, text, text, text)', 'execute') auth_sub,
      has_function_privilege('anon', 'public.push_unsubscribe(text)', 'execute') anon_unsub; rollback`);
    if (p.tabelas !== 2) return { fail: 'tabelas push_subs/push_outbox em falta (supabase/push.sql por aplicar?)', evidence: JSON.stringify(p) };
    if (!p.rls) bad.push('push_subs/push_outbox sem RLS');
    if (p.anon_subs || p.anon_out) bad.push('anon com privilégios nas tabelas push');
    if (p.auth_w) bad.push('authenticated escreve diretamente em push_subs'); if (p.auth_out) bad.push('authenticated com acesso a push_outbox');
    if (p.cols_privadas) bad.push('authenticated lê ' + p.cols_privadas + ' em push_subs'); if (p.cols_falta) bad.push('authenticated sem SELECT em ' + p.cols_falta);
    const pol = p.pol || [];
    if (pol.length !== 1 || pol[0].t !== 'push_subs' || pol[0].cmd !== 'SELECT' || !/user_id\s*=\s*auth\.uid\(\)/.test(pol[0].qual || '')) bad.push('políticas inesperadas: ' + JSON.stringify(pol));
    if (p.auth_folha || p.anon_folha) bad.push('push_folha_subs executável fora do service_role'); if (p.auth_trig) bad.push('push_on_publish executável por authenticated');
    if (p.anon_sub || p.anon_unsub) bad.push('anon executa push_subscribe/unsubscribe'); if (!p.auth_sub) bad.push('authenticated sem push_subscribe');
    try { await sql(asRole('coro', `select public.push_subscribe('https://evil.example.invalid/push/teste', 'x', 'y', 'outro');`)); bad.push('push_subscribe aceitou um endpoint fora dos serviços push'); }
    catch (e) { if (!/serviço push desconhecido/.test(e.message)) bad.push('endpoint mau recusado com outro erro: ' + e.message.slice(0, 80)); }
    const K = 'B' + 'A'.repeat(86), A = 'A'.repeat(22); // chaves fictícias com o formato que a função exige (p256dh 80–100, auth 16–30, base64url)
    try { await sql(asRole('coro', `select public.push_subscribe('https://fcm.googleapis.com/fcm/send/teste-rollback', 'x', 'y', 'outro');`)); bad.push('push_subscribe aceitou chaves inválidas'); }
    catch (e) { if (!/chaves inválidas/.test(e.message)) bad.push('chaves inválidas recusadas com outro erro: ' + e.message.slice(0, 80)); }
    try { await sql(asRole('coro', `select public.push_subscribe('https://fcm.googleapis.com/fcm/send/teste-rollback', '${K}', '${A}', 'outro');`)); }
    catch (e) { bad.push('push_subscribe recusou um endpoint FCM com chaves válidas: ' + e.message.slice(0, 80)); }
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(p).slice(0, 400) } : true;
  }, { sev: 'alta', where: 'supabase/push.sql (push_subs, push_outbox, push_subscribe, push_folha_subs)' });
  await t('SEG-59', 'Fontes (v277, em rollback): sources com RLS; anon sem privilégios; authenticated só SELECT das colunas id/label/kind/visible/sort (sem config, notes, sem escrita); source_stats/set/run/roots SECURITY DEFINER com search_path, sem EXECUTE para anon; Maestro recusado nas 4 (source_run recusado antes de correr); Gestor: esconder o Cancioneiro recusado, source_set visible volta em rollback, source_roots recusa nome/id inválidos e repetidos. Nunca chama source_run como Gestor', async () => {
    const bad = [], ev = [];
    const [m] = await sql(`begin; select c.relrowsecurity rls, has_table_privilege('anon', 'public.sources', 'select,insert,update,delete') anon_priv,
      has_table_privilege('authenticated', 'public.sources', 'insert,update,delete') auth_w, has_column_privilege('authenticated', 'public.sources', 'config', 'select') auth_cfg,
      has_column_privilege('authenticated', 'public.sources', 'visible', 'select') auth_vis from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'sources'; rollback;`);
    if (!m) return 'sources não existe';
    if (!m.rls) bad.push('sources sem RLS'); if (m.anon_priv) bad.push('anon com privilégios em sources'); if (m.auth_w) bad.push('authenticated escreve em sources'); if (m.auth_cfg) bad.push('authenticated lê sources.config'); if (!m.auth_vis) bad.push('authenticated não lê sources.visible');
    const fns = await sql(`select p.proname n, p.prosecdef d, coalesce(array_to_string(p.proconfig, ','), '') cfg, has_function_privilege('anon', p.oid, 'execute') anon from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname in ('source_stats', 'source_set', 'source_run', 'source_roots')`);
    for (const n of ['source_stats', 'source_set', 'source_run', 'source_roots']) { const f = fns.find(x => x.n === n); if (!f) { bad.push(n + ' não existe'); continue; } if (!f.d) bad.push(n + ' não é SECURITY DEFINER'); if (!/search_path=/.test(f.cfg)) bad.push(n + ' sem search_path'); if (f.anon) bad.push('anon executa ' + n); }
    const as = (who, body) => `begin; select set_config('request.jwt.claims', json_build_object('email',${emailSql(who)},'role','authenticated')::text, true); set local role authenticated; ${body} rollback;`;
    const tryq = async q => { try { const r = await sql(q); return { ok: true, r }; } catch (e) { return { ok: false, msg: e.message }; } };
    for (const [n, call] of [['source_stats', `select public.source_stats(7);`], ['source_set', `select public.source_set('songbook', false, null);`], ['source_run', `select public.source_run('coros_companhia');`], ['source_roots', `select public.source_roots('[{"name":"teste","id":"1AbCdEfGhIjKlMnOp"}]'::jsonb);`]]) {
      const r = await tryq(as('maestro', call)); const ok = !r.ok && /Só o perfil Gestor/.test(r.msg); ev.push(`Maestro ${n}: ${ok ? 'recusado' : r.ok ? 'ACEITE' : r.msg.slice(0, 50)}`); if (!ok) bad.push(`Maestro ${n}: ${r.ok ? 'aceite' : r.msg.slice(0, 60)}`); }
    const [before] = await sql(`select visible from public.sources where id = 'songbook'`);
    let r = await tryq(as('gestor', `select public.source_set('original', false, null);`)); if (r.ok || !/não se escondem/.test(r.msg)) bad.push('Gestor esconde o Cancioneiro: ' + (r.ok ? 'aceite' : r.msg.slice(0, 60)));
    r = await tryq(as('gestor', `select public.source_set('songbook', false, null) s;`)); if (!r.ok || !r.r[0] || r.r[0].s.visible !== false) bad.push('Gestor source_set songbook: ' + (r.ok ? JSON.stringify(r.r[0]) : r.msg.slice(0, 60)));
    for (const [k, j, re] of [['nome inválido', `[{"name":"Natal!","id":"1AbCdEfGhIjKlMnOp"}]`, /Nome de pasta inválido/], ['id inválido', `[{"name":"natal","id":"x"}]`, /Id de pasta/], ['repetida', `[{"name":"natal","id":"1AbCdEfGhIjKlMnOp"},{"name":"natal","id":"1AbCdEfGhIjKlMnOq"}]`, /repetida/], ['vazia', `[]`, /pelo menos uma/]]) {
      const q = await tryq(as('gestor', `select public.source_roots('${j}'::jsonb);`)); if (q.ok || !re.test(q.msg)) bad.push(`source_roots ${k}: ${q.ok ? 'aceite' : q.msg.slice(0, 60)}`); }
    const [after] = await sql(`select visible from public.sources where id = 'songbook'`); if (!after || !before || after.visible !== before.visible) bad.push('sources.songbook mudou depois do rollback?! ' + JSON.stringify({ before, after }));
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(', ') } : { pass: ev.join(', ') };
  }, { sev: 'alta', where: 'supabase/fontes.sql' });
  await t('INT-31', 'log_usage (v269, em rollback, Coro com sub de teste): grava só eventos com ev ~ ^[a-z][a-z_.]{0,39}$; no máximo 50 por chamada; meta > 1000 caracteres → null; at limitado a [agora − 2 dias, agora]; guarda email e perfil de allowed_emails; email sem acesso → 0; corpo que não é lista → 0', async () => {
    const bad = [], ev = [];
    const evs = JSON.stringify([{ ev: 'song.view', key: 'salve_regina', mode: 'coro', sess: 'teste', ver: 'teste' }, { ev: 'Mau Evento' }, { ev: 'search', at: '2001-01-01T00:00:00Z', meta: { q: 'x'.repeat(1200) } }, { ev: 'app.open', at: '2999-01-01T00:00:00Z' }]).replace(/'/g, "''");
    // log_usage como o Coro; depois volta ao dono (reset role) para ler o que ficou — o Coro não lê usage_events
    const [a] = await sql(usageAs('coro', `select set_config('t.n', public.log_usage('${evs}'::jsonb)::text, true); reset role; select current_setting('t.n')::int n, (select json_agg(json_build_object('ev', ev, 'meta', meta, 'ok_at', at between now() - interval '2 days 1 minute' and now() + interval '1 minute', 'role', role, 'mail', email is not null) order by id) from public.usage_events where user_id = '00000000-0000-4000-8000-0000000000e1') rows;`));
    ev.push('4 enviados → ' + (a && a.n));
    if (!a || a.n !== 3) bad.push('4 eventos (1 com ev inválido) → ' + JSON.stringify(a && a.n) + ' (esperado 3)');
    const rows = (a && a.rows) || [];
    if (rows.some(r => !r.ok_at)) bad.push('at fora de [agora − 2 dias, agora]: ' + JSON.stringify(rows.map(r => r.ok_at)));
    const se = rows.find(r => r.ev === 'search'); if (se && se.meta !== null) bad.push('meta > 1000 caracteres não ficou null');
    if (rows.some(r => r.role !== 'coro' || !r.mail)) bad.push('perfil/email: ' + JSON.stringify(rows.map(r => r.role + '/' + r.mail)));
    const many = JSON.stringify(Array.from({ length: 60 }, () => ({ ev: 'song.view' })));
    const [b] = await sql(usageAs('coro', `select public.log_usage('${many}'::jsonb) n;`)); ev.push('60 → ' + (b && b.n)); if (!b || b.n !== 50) bad.push('60 eventos → ' + JSON.stringify(b && b.n) + ' (esperado 50)');
    const [c] = await sql(usageAs('nenhum', `select public.log_usage('[{"ev":"song.view"}]'::jsonb) n;`)); if (!c || c.n !== 0) bad.push('email sem acesso → ' + JSON.stringify(c && c.n));
    const [d] = await sql(usageAs('coro', `select public.log_usage('{"ev":"song.view"}'::jsonb) n;`)); if (!d || d.n !== 0) bad.push('corpo objeto (não lista) → ' + JSON.stringify(d && d.n));
    ev.push('sem acesso → ' + (c && c.n) + ', objeto → ' + (d && d.n));
    return bad.length ? { fail: bad.join('; '), evidence: ev.join(', ') } : { pass: ev.join(', ') };
  }, { sev: 'média', where: 'supabase/estatisticas.sql' });
  await t('INT-05','Cancioneiro: cânticos do site original estão todos no Cancioneiro', async () => {
    const [r] = await sql(`select count(*)::int n from public.songs s where not cancioneiro and exists (select 1 from public.song_sources x where x.song_slug=s.slug and x.source='original')`);
    return r.n ? `${r.n} cânticos do original fora do Cancioneiro` : true;
  });
  await t('INT-06', 'Coleções: cânticos e secções apontam para coleções e cânticos existentes; posições sem repetição', async () => {
    const [r] = await sql(`select (select count(*) from (select collection_id, position from (select collection_id, position from public.collection_songs union all select collection_id, position from public.collection_sections) u group by 1,2 having count(*)>1) d)::int pos_dup, (select count(*) from public.collections)::int cols`);
    return r.pos_dup ? { warn: `${r.pos_dup} posições repetidas em folhas` } : { pass: r.cols + ' folhas' };
  }, { sev: 'baixa' });
  await t('INT-07', 'Limpezas automáticas a funcionar (partilhas, coleções, convites, pedidos antigos)', async () => {
    const [r] = await sql(`select (select count(*) from public.song_shares where expires_at < now() - interval '3 days')::int partilhas, (select count(*) from public.collections where expires_at < now() - interval '35 days')::int colecoes, (select count(*) from public.invites where expires_at < now() - interval '3 days')::int convites, (select count(*) from public.job_requests where requested_at < now() - interval '3 days')::int pedidos`);
    const bad = Object.entries(r).filter(([, v]) => v);
    return bad.length ? 'por limpar: ' + bad.map(([k, v]) => `${k} ${v}`).join(', ') : true;
  });
  await t('INT-08', 'Agendamentos pg_cron presentes e ativos (9 tarefas, com cancioneiro-coros-companhia-semanal desde v226 e cancioneiro-librone-semanal desde v250) e sem falhas recentes', async () => {
    const want = ['cancioneiro-colecoes-limpeza', 'cancioneiro-convites-limpeza', 'cancioneiro-drive-semanal', 'cancioneiro-partilhas-limpeza', 'cancioneiro-pedidos-limpeza', 'cancioneiro-saude-semanal', 'cancioneiro-verificacao-semanal', 'cancioneiro-coros-companhia-semanal', 'cancioneiro-librone-semanal'];
    const r = await sql(`select jobname, active from cron.job`);
    const miss = want.filter(w => !r.some(x => x.jobname === w && x.active));
    let fails = [];
    try { fails = await sql(`select j.jobname, d.status, d.start_time, left(d.return_message, 120) msg from cron.job_run_details d join cron.job j on j.jobid=d.jobid where d.start_time > now() - interval '8 days' and d.status <> 'succeeded' order by d.start_time desc limit 5`); } catch (e) { /* sem histórico */ }
    if (miss.length) return 'em falta / inativas: ' + miss.join(', ');
    return fails.length ? { warn: 'execuções falhadas: ' + fails.map(f => `${f.jobname} ${f.status} ${f.msg}`).join('; ') } : true;
  });
  await t('INT-09', 'Verificações semanais recentes: site original (sync_log), Drive do Coro (drive_sync_log), saúde (health_log) — ≤ 8 dias e sem erro', async () => {
    const [r] = await sql(`select (select row_to_json(x) from (select run_at, error from public.sync_log order by run_at desc limit 1) x) sync, (select row_to_json(x) from (select run_at, error from public.drive_sync_log order by run_at desc limit 1) x) drive, (select row_to_json(x) from (select run_at, ok, problems from public.health_log order by run_at desc limit 1) x) health`);
    const old = (x, n) => !x || Date.now() - Date.parse(x.run_at) > n * 864e5;
    const bad = [];
    if (old(r.sync, 8)) bad.push('sync_log antigo: ' + (r.sync?.run_at || 'nunca')); else if (r.sync.error) bad.push('sync_log erro: ' + r.sync.error);
    if (old(r.drive, 8)) bad.push('drive_sync_log antigo: ' + (r.drive?.run_at || 'nunca')); else if (r.drive.error) bad.push('drive_sync_log erro: ' + r.drive.error);
    if (old(r.health, 8)) bad.push('health_log antigo: ' + (r.health?.run_at || 'nunca')); else if (!r.health.ok) bad.push('health_log problemas: ' + JSON.stringify(r.health.problems));
    return bad.length ? { fail: bad.join('; '), evidence: JSON.stringify(r) } : { pass: `sync ${r.sync.run_at.slice(0, 10)}, drive ${r.drive.run_at.slice(0, 10)}, saúde ${r.health.run_at.slice(0, 10)}` };
  });
  await t('INT-10', 'Cópia de segurança diária (GitHub Action copia-diaria.yml, desde 2 dez; antes backup.yml semanal) concluída com sucesso há ≤ 2 dias', async () => {
    const r = await get('https://api.github.com/repos/tiagomota23/cancioneiro/actions/workflows/copia-diaria.yml/runs?per_page=5', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'cancioneiro-tests' } });
    if (r.status !== 200) return { skip: 'API do GitHub: HTTP ' + r.status };
    const runs = r.json().workflow_runs || [];
    const ok = runs.find(x => x.conclusion === 'success');
    const last = runs[0];
    if (!ok) return { fail: 'nenhuma execução com sucesso nas últimas 5', evidence: runs.map(x => `${x.created_at} ${x.conclusion}`).join(', ') };
    if (Date.now() - Date.parse(ok.created_at) > 2 * 864e5) return `última com sucesso em ${ok.created_at} (há mais de 2 dias; a cópia é diária)`;
    return last.conclusion && last.conclusion !== 'success' ? { warn: `última execução ${last.conclusion} (${last.created_at}); última boa ${ok.created_at}` } : { pass: 'última boa ' + ok.created_at.slice(0, 10) };
  });
  await t('INT-11', 'Verificação semanal e conversão de gravações (GitHub Actions) sem falhas recentes', async () => {
    const bad = [], ok = [];
    for (const wf of ['verificacao-semanal.yml', 'converter-gravacoes.yml']) {
      const r = await get(`https://api.github.com/repos/tiagomota23/cancioneiro/actions/workflows/${wf}/runs?per_page=3`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'cancioneiro-tests' } });
      if (r.status !== 200) return { skip: 'API do GitHub: HTTP ' + r.status };
      const last = (r.json().workflow_runs || []).find(x => x.status === 'completed');
      if (!last) bad.push(wf + ': sem execuções'); else if (last.conclusion !== 'success') bad.push(`${wf}: ${last.conclusion} em ${last.created_at}`); else ok.push(`${wf} ${last.created_at.slice(0, 10)}`);
    }
    return bad.length ? bad.join('; ') : { pass: ok.join(', ') };
  }, { sev: 'média' });

  dim('Escalabilidade — base de dados', 'média');
  await t('ESC-01', 'Índices nas chaves estrangeiras usadas pela app (song_files.song_slug, collection_sections.collection_id, song_shares.collection_id, access_log)', async () => {
    const r = await sql(`select c.conrelid::regclass::text tbl, a.attname col from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] join pg_namespace n on n.oid=c.connamespace
      where c.contype='f' and n.nspname='public' and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])`);
    const big = r.filter(x => ['song_files', 'song_tags', 'song_sources', 'collection_songs', 'collection_sections', 'song_shares', 'favorites', 'song_edits'].includes(x.tbl.replace('public.', '')));
    return big.length ? { warn: 'chaves estrangeiras sem índice: ' + big.map(x => x.tbl + '.' + x.col).join(', ') } : true;
  }, { sev: 'baixa' });
  await t('ESC-02', 'Plano da lista de cânticos (perfil Coro, como a app pede) abaixo de 300 ms', async () => {
    const q = `explain (analyze, format json) select s.slug, s.number, s.title, s.author, (select json_agg(x) from public.song_sources x where x.song_slug=s.slug), (select json_agg(x) from public.song_tags x where x.song_slug=s.slug), (select json_agg(json_build_object('kind',f.kind,'path',f.path)) from public.song_files f where f.song_slug=s.slug) from public.songs s order by s.number;`;
    const [r] = await sql(asRole('coro', q));
    const plan = r['QUERY PLAN'][0];
    const ms = plan['Execution Time'];
    return ms < 300 ? { pass: Math.round(ms) + ' ms' } : { warn: `${Math.round(ms)} ms`, evidence: JSON.stringify(plan.Plan).slice(0, 300) };
  });
  await t('ESC-13', 'Tamanho da lista de cânticos (v324): a lista que a app guarda (as colunas de fetchSongs em app.js, com fontes, etiquetas e ficheiros; pior caso = Gestor, vê tudo) cabe no localStorage do iPhone (~5 MB = ~2,5 M caracteres em UTF-16) se o IndexedDB falhar; aviso acima de 80 % desse limite', async () => {
    const m = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/let cols = '([^']+)' \+\s*'sources:song_sources\(([^)]+)\),tags:song_tags\(([^)]+)\),files:song_files\(([^)]+)\)'/);
    if (!m) return 'não encontrei as colunas de fetchSongs em app.js';
    const [, b0, src, tag, fil] = m, base = b0.replace(/,$/, ''), safe = l => l.split(',').every(c => /^[a-z_]+$/.test(c));
    if (![base, src, tag, fil].every(safe)) return 'colunas de fetchSongs com caracteres inesperados';
    const obj = (cols, a) => `jsonb_build_object(${cols.split(',').map(c => `'${c}', ${a}.${c}`).join(', ')})`;
    const agg = (cols, tbl, a) => `(select coalesce(jsonb_agg(${obj(cols, a)}), '[]') from public.${tbl} ${a} where ${a}.song_slug = s.slug)`;
    const [r] = await sql(`begin; select count(*)::int n, coalesce(sum(length(j::text)), 0)::bigint chars from (select ${obj(base.split(',').filter(c => c !== 'number').join(','), 's')} || jsonb_build_object('number', s.number, 'sources', ${agg(src, 'song_sources', 'x')}, 'tags', ${agg(tag, 'song_tags', 't')}, 'files', ${agg(fil, 'song_files', 'f')}) j from public.songs s) q; rollback;`);
    const LIM = 2.5e6, mc = (Number(r.chars) / 1e6).toFixed(2), info = `${r.n} cânticos, lista com ~${mc} M caracteres (~${(Number(r.chars) * 2 / 1e6).toFixed(1)} MB em UTF-16; limite do localStorage do iPhone ~2,5 M caracteres)`;
    if (Number(r.chars) > LIM) return { warn: 'a lista já não cabe no localStorage: se o IndexedDB falhar, a app não guarda a cópia e descarrega a lista sempre — ' + info };
    if (Number(r.chars) > 0.8 * LIM) return { warn: 'a lista passou 80 % do limite do localStorage — ' + info };
    return { pass: info };
  }, { sev: 'baixa', where: 'app.js (saveList, fetchSongs), dados' });
  await t('ESC-03', 'Limites do plano Supabase: base de dados < 400 MB, armazenamento < 800 MB, access_log < 200 mil linhas', async () => {
    const [r] = await sql(`select pg_database_size(current_database())::bigint db, (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects)::bigint st, (select count(*) from public.access_log)::int log`);
    const ev = `BD ${Math.round(r.db / 1e6)} MB, armazenamento ${Math.round(r.st / 1e6)} MB, access_log ${r.log}`;
    return r.db > 400e6 || r.st > 800e6 || r.log > 2e5 ? { warn: ev + ' (perto dos limites do plano gratuito: 500 MB / 1 GB)' } : { pass: ev };
  });
  if (full) {
    await t('ESC-04', 'access_log: consulta de limites por pessoa usa o índice (user_id, kind, at)', async () => {
      const [r] = await sql(`explain (format json) select key, at from public.access_log where user_id='00000000-0000-0000-0000-000000000000' and kind='song' and at >= now() - interval '1 day' order by at desc limit 5000`);
      const s = JSON.stringify(r['QUERY PLAN']);
      return /access_log_user_kind_at/.test(s) || { warn: 'não usa o índice: ' + s.slice(0, 200) };
    });
  }
}
