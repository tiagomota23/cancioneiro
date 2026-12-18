// Instalar a app no ecrã principal (v303; módulo à parte desde a v304, carregado só quando é preciso, como gestao.js).
// Android/Chrome: a instalação do próprio browser (um toque). iPhone/iPad: guia em 3 passos com o sítio do botão
// Partilhar nesse browser. Dentro do WhatsApp/Instagram/Gmail… (browser da app, que não instala nem deixa entrar com
// Google): abrir no Safari/Chrome. Computador: código QR. Cada passo fica nas estatísticas (evento install).
export function init(c) {
  const { $, T, store, appDialog, appAlert, esc, installKind, takePrompt, hasPrompt } = c;
  const UA = () => navigator.userAgent;

  // 1.ª vez que abre a app no browser do telemóvel: propõe instalar; 2.ª vez (se ainda não instalou): mostra onde se faz,
  // no menu do canto superior direito (Perfil, ou o "i" para quem só tem o perfil Cancioneiro). Depois não volta a insistir.
  function installCoach() {
    // quem já usava a app antes desta proposta também a vê uma vez (recomeça a contagem, só uma vez)
    if (!store.get('cancioneiro.instalar.v2', 0)) { store.set('cancioneiro.instalar.v2', 1); store.set('cancioneiro.aberturas', 0); }
    const n = store.get('cancioneiro.aberturas', 0) + 1;
    store.set('cancioneiro.aberturas', n);
    if (n === 1) setTimeout(async () => {
      if (document.querySelector('dialog[open]')) return;
      const plus = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
      const okIc = '<svg class="btn-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
      T.track('install', 'proposta', { kind: installKind() });
      if (await appDialog({ title: 'Instalar a app', okHtml: okIc + 'Instalar', html: `Pode instalar o Cancioneiro no ecrã principal do telemóvel ou do tablet: passa a abrir como uma app, em ecrã inteiro e mais depressa. Pode fazê-lo também mais tarde, no menu do canto superior direito (${plus} «Adicionar a app ao ecrã principal»).` })) installApp('proposta');
    }, 1500);
    else if (n === 2) setTimeout(() => {
      if (document.querySelector('dialog[open]')) return;
      $('btn-perfil').click(); // abre o Perfil (ou o "i")
      setTimeout(() => {
        const btn = $('perfis').open ? $('perfis-install') : $('info-install'), line = btn && btn.closest('p');
        if (!line || !line.offsetParent) return;
        line.classList.add('coach');
        const hint = document.createElement('p'); hint.className = 'coach-hint';
        hint.textContent = 'Ainda não instalou a app no ecrã principal? Toque aqui. Pode sempre fazê-lo neste menu, que se abre no símbolo do canto superior direito.';
        line.before(hint); line.scrollIntoView({ block: 'center' });
        const dlg = line.closest('dialog');
        dlg.addEventListener('close', () => { hint.remove(); line.classList.remove('coach'); }, { once: true });
      }, 400);
    }, 1500);
  }

  async function browserPrompt(kind) {
    const e = takePrompt(); if (!e) return;
    e.prompt(); const r = await e.userChoice.catch(() => null);
    T.track('install', r && r.outcome === 'accepted' ? 'aceite' : 'recusada', { kind });
  }
  async function installApp(from = 'menu') {
    const k = installKind();
    T.track('install', 'toque', { from, kind: k, prompt: hasPrompt() });
    if (hasPrompt() && k !== 'desktop') return browserPrompt(k);
    if (k === 'inapp-ios' || k === 'inapp-android') return inAppGuide(k);
    if (k === 'ios') { T.track('install', 'guia-ios', { b: iosBrowser() }); return appDialog({ title: 'Adicionar ao ecrã principal', html: iosGuideHtml(), cancel: null, ok: 'Percebi' }); }
    if (k === 'android') { T.track('install', 'guia-android'); return appDialog({ title: 'Adicionar ao ecrã principal', html: `<p class="inst-lead">${esc(androidHow())}</p><p class="inst-note">A app fica com o ícone do Cancioneiro e abre em ecrã inteiro.</p>`, cancel: null, ok: 'Percebi' }); }
    return desktopInstall();
  }

  const iosBrowser = () => /CriOS/.test(UA()) ? 'chrome' : /FxiOS/.test(UA()) ? 'firefox' : /EdgiOS/.test(UA()) ? 'edge' : 'safari';
  const SHARE_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
  const PLUS_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
  function iosGuideHtml() {
    const b = iosBrowser(), ipad = /iPad/.test(UA()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const v = +((UA().match(/Version\/(\d+)/) || [])[1] || 0); // Safari 26 (iOS 26): Partilhar passou para o menu ⋯
    const where = b === 'chrome' ? 'na barra do endereço, à direita'
      : b === 'firefox' || b === 'edge' ? 'no menu do browser (☰ ou ⋯) e depois em Partilhar'
      : ipad ? 'no topo do ecrã, à direita'
      : v >= 26 ? 'no menu ⋯, ao lado do endereço'
      : 'na barra de baixo, ao centro';
    const steps = [
      `Toque em <b>Partilhar</b> ${SHARE_IC} — ${where}.`,
      `Escolha <b>Adicionar ao ecrã principal</b> ${PLUS_IC}. Se não estiver à vista, deslize a lista para cima ou toque em «Ver mais».`,
      `Toque em <b>Adicionar</b>${v >= 26 && b === 'safari' ? ' (deixe ligado «Abrir como app web»)' : ''}.`,
    ];
    return `<ol class="inst-steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol><p class="inst-note">O Cancioneiro fica no ecrã principal com o seu ícone e abre em ecrã inteiro.</p>`;
  }
  function androidHow() {
    const ua = UA();
    if (/SamsungBrowser/.test(ua)) return 'No menu do browser (≡, em baixo), toque em «Adicionar página a» e depois em «Ecrã principal».';
    if (/Firefox\//.test(ua)) return 'No menu do browser (⋮), toque em «Instalar» ou «Adicionar ao ecrã principal».';
    if (/EdgA\//.test(ua)) return 'No menu do browser (⋯, em baixo), toque em «Adicionar ao telefone».';
    return 'No menu do browser (⋮, no canto de cima), toque em «Instalar app» ou «Adicionar ao ecrã principal».';
  }

  // endereço para abrir noutro browser: sem o que vem depois de # (o convite vai em ?convite=)
  const appUrl = () => location.origin + location.pathname + location.search;
  async function copyOk(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* browser de app sem acesso */ }
    try { const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; }
  }
  function inAppHtml(k) {
    const lead = '<p class="inst-lead">Está a ver o Cancioneiro dentro de outra app, onde não se pode instalar nem entrar com o Google.</p>';
    return lead + (k === 'inapp-android'
      ? '<p class="inst-note">Toque em «Abrir no Chrome». Se não abrir: no menu desta app (⋮), escolha «Abrir no browser».</p>'
      : '<p class="inst-note">No menu desta app (⋯ ou o ícone da bússola), escolha «Abrir no Safari». Ou toque em «Copiar endereço» e cole-o no Safari.</p>');
  }
  async function inAppGuide(k) {
    T.track('install', 'outra-app', { kind: k });
    const r = await appDialog({ title: 'Abrir no browser', html: inAppHtml(k), ok: k === 'inapp-android' ? 'Abrir no Chrome' : 'Copiar endereço', cancel: 'Fechar' });
    if (r) inAppAction(k);
  }
  async function inAppAction(k) {
    if (k === 'inapp-android') { const u = new URL(appUrl()); location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`; return; }
    appAlert(await copyOk(appUrl()) ? 'Endereço copiado. Abra o Safari, toque na barra do endereço e cole.' : 'Não foi possível copiar. No menu desta app, escolha «Abrir no Safari».');
  }
  // na página de entrada: dentro de outra app o Google recusa a entrada (disallowed_useragent) — avisa e mostra a saída
  function loginInAppNote() {
    const box = $('login-inapp'), k = installKind();
    if (!box || !k.startsWith('inapp')) return;
    $('login-inapp-msg').innerHTML = inAppHtml(k);
    $('login-inapp-btn').textContent = k === 'inapp-android' ? 'Abrir no Chrome' : 'Copiar endereço';
    $('login-inapp-btn').onclick = () => inAppAction(k);
    box.hidden = false;
  }

  let qrLoad = null;
  const loadQR = () => qrLoad || (qrLoad = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/qrcode/qrcode.js'; s.onload = () => ok(window.qrcode); s.onerror = no; document.head.append(s); }));
  async function desktopInstall() {
    T.track('install', 'qr', { prompt: hasPrompt() });
    const url = location.origin + location.pathname;
    let svg = '';
    try { const q = (await loadQR())(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { /* sem rede: fica o endereço */ }
    const can = hasPrompt();
    const r = await appDialog({ title: 'Instalar no telemóvel', html: `${svg ? `<div class="inst-qr">${svg}</div>` : ''}<p class="inst-lead">Aponte a câmara do telemóvel para o código e abra o endereço; depois escolha «Adicionar ao ecrã principal».</p><p class="inst-note">${esc(url)}</p>`,
      ok: can ? 'Instalar neste computador' : 'Fechar', cancel: can ? 'Fechar' : null });
    if (r && can) browserPrompt('desktop');
  }

  return { installApp, installCoach, loginInAppNote };
}
