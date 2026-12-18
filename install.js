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
    else card(); // v305: da 2.ª abertura em diante, um cartão discreto no fundo (fechar esconde 14 dias); o Perfil tem sempre a entrada
  }
  // cartão no fundo do ecrã (ideia da app Árvore Família, adaptada): ícone, uma linha, «Instalar» e «×»
  const CARD_KEY = 'cancioneiro.instalar.cartao';
  function card() {
    if (document.getElementById('inst-card') || Date.now() < store.get(CARD_KEY, 0)) return;
    const el = document.createElement('div'); el.id = 'inst-card'; el.className = 'inst-card'; el.setAttribute('role', 'note');
    el.innerHTML = '<img src="icons/icon-180.png" alt="" width="36" height="36"><p><b>Instale o Cancioneiro no telemóvel</b>Abre com um toque, como uma app, e em ecrã inteiro.</p>'
      + '<button type="button" class="inst-card-ok">Instalar</button><button type="button" class="clr-btn inst-card-x" aria-label="Fechar o aviso">×</button>';
    const close = () => { el.remove(); document.body.classList.remove('inst-card-on'); };
    el.querySelector('.inst-card-ok').onclick = () => installApp('cartao');
    el.querySelector('.inst-card-x').onclick = () => { store.set(CARD_KEY, Date.now() + 14 * 864e5); T.track('install', 'cartao-fechado'); close(); };
    addEventListener('appinstalled', close, { once: true });
    document.body.append(el); document.body.classList.add('inst-card-on');
    T.track('install', 'cartao', { kind: installKind() });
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
  const PAGE_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h6M4 12h16M4 17h11"/><rect class="fill" x="13" y="4" width="7" height="5" rx="1.5"/></svg>';
  const MORE_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle class="fill" cx="5" cy="12" r="1.6"/><circle class="fill" cx="12" cy="12" r="1.6"/><circle class="fill" cx="19" cy="12" r="1.6"/></svg>';
  const HEAD = '<div class="inst-head"><img src="icons/icon-180.png" alt="" width="44" height="44"><span>Três toques, uma vez só.</span></div>';
  function iosGuideHtml(inline) {
    const b = iosBrowser(), ipad = /iPad/.test(UA()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const v = +((UA().match(/Version\/(\d+)/) || [])[1] || 0);
    const add = `Escolha <b>Adicionar ao ecrã principal</b> ${PLUS_IC} (deslize a lista se não a vir).`;
    let steps, note = '', arrow = false;
    if (b === 'safari' && !ipad && v >= 26) {
      // Safari 26, barra compacta: Partilhar está no menu do ícone da página, à esquerda do endereço (ou atrás de ⋯)
      steps = [`Na barra do Safari, em baixo, toque no ícone ${PAGE_IC} <b>à esquerda do endereço</b> (ou em ${MORE_IC}).`,
        `No menu, toque em <b>Partilhar</b> ${SHARE_IC}; depois ${add.charAt(0).toLowerCase() + add.slice(1)}`,
        'Toque em <b>Adicionar</b> (deixe ligado «Abrir como app web»).'];
      note = `Se a sua barra mostrar o botão Partilhar ${SHARE_IC} diretamente, toque nele e siga do passo 2.`;
      arrow = true;
    } else {
      const where = b === 'chrome' ? 'na barra do endereço, à direita'
        : b === 'firefox' || b === 'edge' ? 'no menu do browser (☰ ou ⋯) e depois em Partilhar'
        : ipad ? 'no topo do ecrã, à direita' : 'na barra de baixo, ao centro';
      steps = [`Toque em <b>Partilhar</b> ${SHARE_IC} — ${where}.`, add, 'Toque em <b>Adicionar</b>.'];
      arrow = b === 'safari' && !ipad;
    }
    if (inline) return `<ol class="inst-steps">${steps.map(x => `<li>${x}</li>`).join('')}</ol>` + (note ? `<p class="inst-note">${note}</p>` : '');
    return HEAD + `<ol class="inst-steps">${steps.map(x => `<li>${x}</li>`).join('')}</ol>`
      + `<p class="inst-note">${note ? note + ' ' : ''}O Cancioneiro fica no ecrã principal com o seu ícone e abre em ecrã inteiro.</p>`
      + (arrow ? `<div class="inst-arrow${v >= 26 ? ' left' : ''}" aria-hidden="true">↓</div>` : '');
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
      : '<p class="inst-note">Toque em «Abrir no Safari». Se não abrir (iPhone antigo): no menu desta app (⋯ ou a bússola), escolha «Abrir no Safari», ou copie o endereço e cole-o no Safari.</p>');
  }
  async function inAppGuide(k) {
    T.track('install', 'outra-app', { kind: k });
    const ios = k === 'inapp-ios';
    const r = await appDialog({ title: ios ? 'Abrir no Safari' : 'Abrir no browser', html: inAppHtml(k), ok: ios ? 'Abrir no Safari' : 'Abrir no Chrome', cancel: 'Fechar', extra: ios ? 'Copiar endereço' : '' });
    if (r && r.extra) copyAddr(); else if (r) inAppAction(k);
  }
  // iPhone: x-safari-https://… abre o Safari (iOS 17+; usado na app Árvore Família). Android: intent:// para o Chrome.
  function inAppAction(k) {
    T.track('install', 'abrir-browser', { kind: k });
    if (k === 'inapp-android') { const u = new URL(appUrl()); location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`; return; }
    location.href = 'x-safari-' + appUrl();
  }
  async function copyAddr() {
    appAlert(await copyOk(appUrl()) ? 'Endereço copiado. Abra o Safari, toque na barra do endereço e cole.' : 'Não foi possível copiar. No menu desta app, escolha «Abrir no Safari».');
  }
  // na página de entrada: dentro de outra app o Google recusa a entrada (disallowed_useragent) — avisa e mostra a saída.
  // v307 (norma 6 das webapps do Tiago): no browser do telemóvel, instalar vem ANTES de entrar — no iPhone a app instalada
  // tem sessão própria e entrar primeiro no Safari obrigava a entrar outra vez na app. Passo 1 instalar, passo 2 Google.
  function loginInAppNote() {
    const box = $('login-inapp'), k = installKind();
    if (!box || (k === 'desktop' && !hasPrompt())) return;
    const inapp = k.startsWith('inapp'), btn = $('login-inapp-btn');
    $('login-step1').innerHTML = `<b>1. Primeiro, instale a app neste ${k === 'desktop' ? 'computador' : 'telemóvel'}</b>`;
    const why = '<p class="inst-note">A app instalada tem sessão própria: instale primeiro e entre a partir do ícone no ecrã principal.</p>';
    if (inapp) {
      $('login-inapp-msg').innerHTML = inAppHtml(k);
      btn.textContent = k === 'inapp-android' ? 'Abrir no Chrome' : 'Abrir no Safari';
      btn.onclick = () => inAppAction(k);
    } else if (k === 'ios') {
      $('login-inapp-msg').innerHTML = why + iosGuideHtml(true); // os passos à vista, sem janela
      btn.hidden = true;
    } else {
      $('login-inapp-msg').innerHTML = '<p class="inst-note">Abre com um toque, como uma app, e em ecrã inteiro.</p>'; // no Android a sessão do Chrome passa para a app
      btn.textContent = 'Instalar a app';
      btn.onclick = () => installApp('entrada');
    }
    $('login-step1').hidden = $('login-step2').hidden = false;
    document.getElementById('view-login').classList.add('login-install');
    const cp = $('login-inapp-copy'); if (cp) { cp.hidden = k !== 'inapp-ios'; cp.onclick = copyAddr; }
    if (box.hidden) T.track('install', 'entrada', { kind: k });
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
