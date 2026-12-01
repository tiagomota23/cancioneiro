// Liga a cópia de segurança diária ao OneDrive pessoal do Tiago (conta Microsoft pessoal).
// Só a pasta da app (Files.ReadWrite.AppFolder → OneDrive/Aplicações/<nome da app>): a app não vê o resto do OneDrive.
// O link só funciona com a chave de uso único que a sessão backup grava em drive_state 'oauth_state_onedrive'
// ({ key, at }, válida 24 h): ninguém mais consegue ligar outro OneDrive a esta cópia.
// Segredos no Supabase: MS_CLIENT_ID, MS_CLIENT_SECRET (registo da app em entra.microsoft.com; ver docs/RECONSTRUIR.md).
// O refresh token fica em drive_state 'backup_onedrive'; a função backup (op=onedrive) usa-o e guarda o que a Microsoft devolve.
const SB = Deno.env.get('SUPABASE_URL'); const SK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const MSID = Deno.env.get('MS_CLIENT_ID'); const MSSECRET = Deno.env.get('MS_CLIENT_SECRET');
const SELF = `${SB}/functions/v1/onedrive-auth`, AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const SCOPE = 'openid profile offline_access Files.ReadWrite.AppFolder';
const HDR = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const page = (title, msg) => Response.redirect(`https://tiagomota23.github.io/cancioneiro/drive.html?t=${encodeURIComponent(title)}&m=${encodeURIComponent(msg)}`, 302);
async function setState(key, value) { const r = await fetch(`${SB}/rest/v1/drive_state?on_conflict=key`, { method: 'POST', headers: { ...HDR, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }) }); if (!r.ok) throw new Error('drive_state ' + r.status); }
async function getState(key) { const r = await fetch(`${SB}/rest/v1/drive_state?key=eq.${key}&select=value`, { headers: HDR }); const d = await r.json(); return d[0] ? d[0].value : null; }
Deno.serve(async (req) => {
  try {
    if (!MSID || !MSSECRET) return page('Configuração em falta', 'Faltam os segredos MS_CLIENT_ID / MS_CLIENT_SECRET no Supabase.');
    const u = new URL(req.url), code = u.searchParams.get('code');
    if (u.searchParams.get('error')) return page('Ligação cancelada', 'A autorização não foi dada. Peça um link novo quando quiser.');
    const st = await getState('oauth_state_onedrive');
    const valid = st && Date.now() - st.at < 24 * 3600e3;
    if (!code) { // 1.º passo: o link com a chave de uso único leva ao login da Microsoft
      if (!valid || u.searchParams.get('k') !== st.key) return page('Link inválido ou expirado', 'Peça à sessão backup um link novo para ligar o OneDrive.');
      const state = crypto.randomUUID();
      await setState('oauth_state_onedrive', { ...st, state });
      const q = new URLSearchParams({ client_id: MSID, response_type: 'code', redirect_uri: SELF, response_mode: 'query', scope: SCOPE, state, prompt: 'select_account' });
      return Response.redirect(`${AUTH}/authorize?${q}`, 302);
    }
    if (!valid || !st.state || u.searchParams.get('state') !== st.state) return page('Link expirado', 'Peça à sessão backup um link novo para ligar o OneDrive.');
    const r = await fetch(`${AUTH}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: MSID, client_secret: MSSECRET, code, redirect_uri: SELF, grant_type: 'authorization_code', scope: SCOPE }) });
    const t = await r.json();
    if (!r.ok || !t.refresh_token) return page('Não foi possível ligar', 'A Microsoft não devolveu autorização (' + (t.error || r.status) + ').');
    const claims = t.id_token ? JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) : {};
    const account = String(claims.preferred_username || claims.email || '');
    await setState('backup_onedrive', { refresh_token: t.refresh_token, account, scope: t.scope, at: new Date().toISOString() });
    await setState('oauth_state_onedrive', null);
    return page('OneDrive ligado ✓', `A cópia de segurança diária do Cancioneiro vai para o OneDrive de ${account || 'esta conta'}, pasta Aplicações. A app só vê essa pasta. Pode fechar esta página.`);
  } catch (e) { return page('Erro', String(e.message || e)); }
});
