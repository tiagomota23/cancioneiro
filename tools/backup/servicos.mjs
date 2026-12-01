// Fotografia da configuração do Supabase que não está no código nem no esquema (funções publicadas, nomes dos segredos,
// autenticação, projeto), para reconstruir. Só nomes e definições públicas: nunca valores de segredos.
// Corre numa sessão com SUPABASE_ACCESS_TOKEN (sessão backup, rotina semanal): node tools/backup/servicos.mjs
// Escreve docs/servicos/supabase.json (vai no repositório e, portanto, na cópia diária).
import fs from 'node:fs';
const REF = 'hmfjbyiesghqhwhqgnem', API = `https://api.supabase.com/v1/projects/${REF}`;
const T = process.env.SUPABASE_ACCESS_TOKEN;
if (!T) { console.error('Falta SUPABASE_ACCESS_TOKEN'); process.exit(1); }
const get = async p => { const r = await fetch(API + p, { headers: { Authorization: `Bearer ${T}` } }); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
const SECRETO = /secret|pass|token|_key$|apikey|private/i; // nomes de definições que podem ter valores secretos: ficam de fora
const proj = await get('');
const auth = await get('/config/auth');
const out = {
  nota: 'Gerado por tools/backup/servicos.mjs. Sem valores secretos: os segredos recriam-se (docs/RECONSTRUIR.md).',
  projeto: { ref: REF, nome: proj.name, regiao: proj.region, postgres: proj.database?.version, url: `https://${REF}.supabase.co` },
  funcoes: (await get('/functions')).map(f => ({ slug: f.slug, verify_jwt: f.verify_jwt, versao: f.version })).sort((a, b) => a.slug.localeCompare(b.slug)),
  segredos_das_funcoes: (await get('/secrets')).map(s => s.name).filter(n => !n.startsWith('SUPABASE_')).sort(),
  auth: Object.fromEntries(Object.entries(auth).filter(([k, v]) => v !== null && v !== '' && !SECRETO.test(k)).sort()),
};
fs.mkdirSync('docs/servicos', { recursive: true });
fs.writeFileSync('docs/servicos/supabase.json', JSON.stringify(out, null, 1) + '\n');
console.log(`docs/servicos/supabase.json: ${out.funcoes.length} funções, ${out.segredos_das_funcoes.length} segredos, ${Object.keys(out.auth).length} definições de auth`);
