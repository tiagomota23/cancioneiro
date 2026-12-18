// Notificações push (Web Push / VAPID, v304, sessão «notificações»): por aparelho e por adesão. Avisam quando é publicada
// uma folha para os grupos da pessoa (o servidor decide quem: supabase/push.sql e a função push). Carregado só quando é
// preciso, para não pesar no app.js. Recebe da app (app.js) o que usa, em X (ver pushLoad() em app.js).
// No iPhone/iPad só há notificações com a app no ecrã principal (iOS ≥ 16.4); no Safari normal não há PushManager.
export function init(X) {
  const { $, esc, sb, store, CFG, DEMO, PUSH_KEY, toast, appAlert, installApp, installKind, standalone, session } = X;
  const ua = navigator.userAgent;
  const ios = /^(ios|inapp-ios)$/.test(installKind()); // iPhone/iPad (no Safari, noutro browser ou dentro de outra app)
  const phone = ios || /Android/.test(ua);
  const can = () => 'serviceWorker' in navigator && !!window.PushManager && 'Notification' in window && !!CFG.VAPID_PUBLIC_KEY;
  const platform = () => ios ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : 'outro';
  // a subscrição deste browser (serviceWorker.ready nunca resolve sem service worker: desiste ao fim de 3 s)
  const getSub = async () => {
    try { const r = await Promise.race([navigator.serviceWorker.ready, new Promise(res => setTimeout(res, 3000))]); return r && r.pushManager ? await r.pushManager.getSubscription() : null; }
    catch (e) { return null; }
  };
  async function save(sub) {
    const j = sub.toJSON();
    const { error } = await sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_platform: platform() });
    if (error) throw error;
    store.set(PUSH_KEY, { ep: j.endpoint, at: Date.now() });
  }
  // ao abrir a app: grava de novo de 7 em 7 dias, ou se o browser mudou a subscrição
  async function sync() {
    if (DEMO || !can() || Notification.permission !== 'granted') return;
    const sub = await getSub(), mem = store.get(PUSH_KEY, null);
    if (sub && (!mem || mem.ep !== sub.endpoint || Date.now() - mem.at > 7 * 864e5)) await save(sub).catch(() => {});
  }
  async function on() {
    if (DEMO) { store.set(PUSH_KEY, { ep: 'demo', at: Date.now() }); return true; }
    const perm = await Notification.requestPermission(); // só depois de um toque (o iPhone exige-o)
    if (perm !== 'granted') return false;
    const r = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(CFG.VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const sub = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    try { await save(sub); } catch (e) { await sub.unsubscribe().catch(() => {}); throw e; }
    return true;
  }
  async function off() {
    store.set(PUSH_KEY, null);
    if (DEMO || !can()) return;
    const sub = await getSub(); if (!sub) return;
    try { await sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); } catch (e) { /* sem rede: o servidor apaga-a quando o serviço push responder 410 */ }
    await sub.unsubscribe().catch(() => {});
  }
  const where = () => 'nas definições do ' + (phone ? 'telemóvel' : 'browser');
  // secção «Notificações» no Perfil (#perfis-push) e na janela «i» do perfil Cancioneiro (#info-push)
  async function render() {
    const els = [$('perfis-push'), $('info-push')].filter(Boolean);
    if (!CFG.VAPID_PUBLIC_KEY || !session()) { els.forEach(el => { el.innerHTML = ''; }); return; }
    let isOn = false, ok = DEMO || can(), note = '', how = false;
    if (!ok && ios && !standalone()) { note = 'No iPhone e no iPad, as notificações só funcionam com a app no ecrã principal. Adicione-a e abra-a pelo ícone.'; how = true; }
    else if (!ok && ios) note = 'Este iPhone não recebe notificações: precisa do iOS 16.4 ou mais recente.';
    else if (!ok) note = 'Este browser não recebe notificações.';
    else if (!DEMO && Notification.permission === 'denied') { ok = false; note = 'As notificações estão bloqueadas para esta app. Para as receber, permita-as ' + where() + '.'; }
    else isOn = DEMO ? !!store.get(PUSH_KEY, null) : Notification.permission === 'granted' && !!(await getSub());
    for (const el of els) {
      el.innerHTML = `<h3>Notificações</h3><p class="small">Aviso neste aparelho quando é publicada uma folha para os seus grupos.</p>` +
        `<button type="button" class="switch-row pdf-opt push-sw${isOn ? ' on' : ''}" role="switch" aria-checked="${isOn}"${ok ? '' : ' disabled'}><span>Notificações neste aparelho</span><span class="switch"></span></button>` +
        (note ? `<p class="small push-note">${esc(note)}</p>` : '') +
        (how ? `<p><button type="button" class="install-line push-how"><span>Como adicionar ao ecrã principal</span></button></p>` : '');
      const b = el.querySelector('.push-sw'), h = el.querySelector('.push-how');
      if (h) h.onclick = () => installApp('push'); // guia de instalação da v303 (estatísticas: from = push)
      if (ok) b.onclick = async () => {
        b.disabled = true;
        try {
          if (b.classList.contains('on')) { await off(); toast('Notificações desligadas neste aparelho'); }
          else if (await on()) toast('Notificações ligadas neste aparelho');
          else appAlert('Sem licença, a app não pode mostrar notificações. Pode dá-la mais tarde ' + where() + '.', 'Notificações');
        } catch (e) { appAlert('Não foi possível ligar as notificações: ' + (e.message || e)); }
        render();
      };
    }
  }
  return { render, sync, off };
}
