// Gera o par de chaves VAPID das notificações push (P-256), sem mostrar a privada:
// - a chave pública vai para config.js (VAPID_PUBLIC_KEY; é pública);
// - a privada (JWK) sai só para a saída padrão, no formato da API de segredos do Supabase, para ser enviada por um pipe:
//   node tools/push/vapid.mjs | curl … /v1/projects/<ref>/secrets --data-binary @-
// Recusa escrever num terminal (a privada nunca aparece no ecrã) e recusa se config.js já tiver uma chave (usar --rodar
// para trocar de chaves: as subscrições antigas deixam de funcionar e cada pessoa tem de voltar a ligar as notificações).
import fs from 'node:fs';
const CFG = new URL('../../config.js', import.meta.url);
if (process.stdout.isTTY) { console.error('Recusado: a saída tem de ir por um pipe para a API de segredos (nunca para o ecrã).'); process.exit(1); }
let cfg = fs.readFileSync(CFG, 'utf8');
if (/VAPID_PUBLIC_KEY/.test(cfg) && !process.argv.includes('--rodar')) { console.error('config.js já tem VAPID_PUBLIC_KEY (use --rodar para trocar).'); process.exit(1); }
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
const pub = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
cfg = cfg.replace(/\n  VAPID_PUBLIC_KEY: '[^']*',/, '');
cfg = cfg.replace(/(SUPABASE_ANON_KEY: '[^']*',)/, `$1\n  VAPID_PUBLIC_KEY: '${pub}', // notificações push (pública; a privada é o segredo VAPID_PRIVATE_KEY da função push)`);
if (!cfg.includes(pub)) { console.error('Não consegui escrever em config.js.'); process.exit(1); }
fs.writeFileSync(CFG, cfg);
process.stdout.write(JSON.stringify([{ name: 'VAPID_PRIVATE_KEY', value: JSON.stringify({ kty: 'EC', crv: 'P-256', d: jwk.d, x: jwk.x, y: jwk.y }) }]));
console.error('Chave pública gravada em config.js.');
