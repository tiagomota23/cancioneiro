// Back office do Gestor (v272, pedido do Tiago): no perfil Gestor o ecrã inicial é a gestão da app — pendentes, utilizadores,
// grupos, folhas, templates, fontes, estatísticas (e, na fase seguinte, definições). Carregado só quando é preciso,
// para não pesar na app de quem não é Gestor. Recebe da app (app.js) o que usa, em X (ver boCtx() em app.js).
export function init(X) {
  const { $, esc, sb, T, PERFIS, APP_VERSION, DEMO, show, lvl } = X;
  const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const num = n => (+n || 0).toLocaleString('pt-PT');
  const day = x => x ? new Date(x).toLocaleDateString('pt-PT') : '—';
  const pl = (n, one, many) => `${num(n)} ${+n === 1 ? one : many}`;
  // cabeçalho do ecrã (vista branca da Gestão de utilizadores); o botão de voltar leva ao início da gestão
  // e, no início, aos cânticos (perfil Maestro; v285, pedido do Tiago — ver $('admin-back') em app.js)
  const view = title => { $('admin').dataset.home = ''; show('view-admin'); $('admin-title').textContent = title; $('admin-back').style.visibility = ''; $('admin-back').setAttribute('aria-label', title === 'Gestão' ? 'Ver cânticos' : 'Voltar'); const box = $('admin'); box.innerHTML = '<p class="note">A carregar…</p>'; return box; };
  const stillOn = h => location.hash === h || (h === '#/' && (location.hash === '' || location.hash === '#/'));
  // estatísticas (usage_stats) guardadas 2 min por período, para o início, as folhas e os utilizadores não pedirem de novo
  const statsCache = new Map();
  async function getStats(days) {
    const c = statsCache.get(days); if (c && Date.now() - c.at < 120e3) return c.d;
    let d;
    if (DEMO) d = demoStats(days);
    else { const { data, error } = await sb.rpc('usage_stats', { p_days: days }); if (error) throw error; d = data; }
    statsCache.set(days, { at: Date.now(), d }); return d;
  }
  // pendentes: o que espera por uma decisão do Gestor (ou de um Maestro)
  async function pendingData() {
    const out = { requests: [], novos: [], drafts: [], crops: [], folhas: [] };
    const tasks = [
      X.api('users', {}).then(d => { out.requests = d.requests || []; }).catch(() => {}),
      X.api('crops', {}).then(d => { out.crops = d.reviews || []; }).catch(() => {}),
      X.loadDrafts().catch(() => {}),
    ];
    await Promise.all(tasks);
    out.novos = X.allSongs.filter(s => s.approved === false);
    out.drafts = [...X.draftSlugs].map(sl => X.bySlug.get(sl)).filter(Boolean);
    out.folhas = X.cols.filter(c => c.published === false && !X.expired(c) && !X.isRevCol(c));
    return out;
  }
  const row = (href, label, n, sub = '') => `<a class="bo-row" href="${href}"><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="bo-n">${n == null ? '' : esc(String(n))}${chev}</span></a>`;
  const soon = (label, sub) => `<button type="button" class="bo-row" disabled><span>${esc(label)}<small>Em preparação · ${esc(sub)}</small></span></button>`;

  // ---------- Início da gestão ----------
  // Mostra logo o que se viu da última vez (guardado no telemóvel) e atualiza por trás: os pedidos ao servidor (pedidos de
  // acesso, recortes, rascunhos, estatísticas) podem demorar uns segundos e o início não fica em «A carregar…» (v282)
  const HOME_KEY = 'cancioneiro.bo.inicio';
  async function home() {
    const box = view('Gestão');
    let last = X.store.get(HOME_KEY, null), shown = '';
    const paint = (pend, S, fresh) => {
      const key = JSON.stringify([pend, S, X.groups.length, X.cols.length, fresh]);
      if (key === shown) return; shown = key;
      const active = X.cols.filter(c => !X.expired(c) && !X.isRevCol(c)).length;
      box.innerHTML = `<h2>Pendentes</h2>${!pend ? '<p class="small">A verificar…</p>' : pend.length ? pend.map(([n, l, h]) => row(h, l, n)).join('') : '<p class="small">Nada à espera de decisão.</p>'}
      <h2>Gerir</h2>
      ${row('#/gestao', 'Utilizadores', null, 'pedidos, perfis, acessos, grupos de cada pessoa')}
      ${row('#/bo/grupos', 'Grupos', X.groups.length || null, 'acrescentar, mudar nome, retirar')}
      ${row('#/bo/folhas', 'Folhas', active, 'ativas · publicar, prazos, apagar, estatísticas por folha')}
      ${row('#/bo/templates', 'Templates de folha', null, 'secções das folhas novas')}
      ${row('#/bo/fontes', 'Fontes', null, 'Coro, Coros & Companhia, Librone… · sincronização, visibilidade')}
      ${row('#/estatisticas', 'Estatísticas de utilização', null, 'pessoas, cânticos, funcionalidades, erros')}
      <button type="button" class="bo-row" id="bo-perfil"><span>Ver cânticos<small>mudar de perfil (por exemplo para Maestro)</small></span><span class="bo-n">${chev}</span></button>
      ${soon('Definições', 'suspender pessoas, bloquear ações, pausar funcionalidades')}
      <h2>Últimos 7 dias</h2>
      ${S === undefined ? '<p class="small">A carregar…</p>' : S ? `<div class="st-tiles">${[[S.users, 'Utilizadores ativos', `de ${num(S.registered)}`], [S.sessions, 'Sessões'], [S.views, 'Cânticos vistos'], [S.errors, 'Erros']].map(([n, l, sub]) => `<a class="st-tile bo-tile" href="#/estatisticas">${chev}<b>${num(n)}</b><span>${esc(l)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</a>`).join('')}</div>` : '<p class="small">Estatísticas indisponíveis.</p>'}
      <p class="small">Para ver e procurar cânticos, mude para o perfil Maestro em «Ver cânticos».${fresh ? '' : ' <span class="bo-upd">A atualizar…</span>'}</p>`;
      $('bo-perfil').onclick = () => X.openPerfis();
    };
    paint(last ? last.pend : null, last ? last.S : undefined, false);
    const want = X.boHomeY; window.scrollTo(0, want); // volta ao sítio onde estava antes de abrir um ecrã
    const [p, s] = await Promise.all([pendingData(), getStats(7).catch(() => null)]);
    if (!stillOn('#/')) return;
    const pend = [
      [p.requests.length, 'Pedidos de acesso', '#/gestao'], [p.novos.length, 'Cânticos novos por aprovar', '#/bo/pendentes'],
      [p.drafts.length, 'Rascunhos de letra por rever', '#/bo/pendentes'], [p.crops.length, 'Recortes dos livros por rever', '#/bo/pendentes'],
      [p.folhas.length, 'Folhas por publicar', '#/bo/pendentes'],
    ].filter(x => x[0]);
    const S = s ? s.summary || {} : null;
    X.store.set(HOME_KEY, { pend, S });
    paint(pend, S, true);
    if (Math.abs(window.scrollY - want) > 2) window.scrollTo(0, want); // sem cópia guardada, a página só agora tem a altura toda
    box.dataset.home = '1'; // daqui em diante a posição conta (app.js guarda-a ao deslocar)
  }

  // ---------- Pendentes ----------
  async function pending() {
    const box = view('Pendentes');
    const p = await pendingData();
    if (!stillOn('#/bo/pendentes')) return;
    const songLink = (s, extra = '') => `<li><a href="#/cantico/${encodeURIComponent(s.slug)}"><span class="t">${esc(s.title)}${extra ? `<span class="a">${esc(extra)}</span>` : ''}</span>${chev}</a></li>`;
    const sec = (title, n, body, note = '') => `<h2>${esc(title)} (${n})</h2>${note ? `<p class="small">${note}</p>` : ''}${n ? body : '<p class="small">Nenhum.</p>'}`;
    const cropSongs = [...new Map(p.crops.map(r => [r.slug, X.bySlug.get(r.slug)])).values()].filter(Boolean);
    box.innerHTML =
      sec('Pedidos de acesso', p.requests.length, `<ul class="rows bo-list">${p.requests.map(q => `<li><a href="#/gestao"><span class="t">${esc(q.name || '(sem nome)')}<span class="a">${esc(q.email)} · ${day(q.created_at)}</span></span>${chev}</a></li>`).join('')}</ul>`, 'Autorizar (com perfil e grupos) ou recusar em «Utilizadores».') +
      sec('Cânticos novos por aprovar', p.novos.length, `<ul class="adm-list">${p.novos.map(s => `<li data-slug="${esc(s.slug)}"><div class="adm-who"><b><a href="#/cantico/${encodeURIComponent(s.slug)}">${esc(s.title)}</a></b><small>${esc([s.author, s.added_by ? 'acrescentado por ' + s.added_by.split('@')[0] : ''].filter(Boolean).join(' · '))}</small></div><div class="adm-act"><button class="bo-ok">Aprovar</button><button class="adm-del bo-no">Recusar</button></div></li>`).join('')}</ul>`) +
      sec('Rascunhos de letra por rever', p.drafts.length, `<ul class="rows bo-list">${p.drafts.map(s => songLink(s)).join('')}</ul>`, 'Abra o cântico para rever e publicar ou descartar o rascunho.') +
      sec('Recortes dos livros por rever', cropSongs.length, `<ul class="rows bo-list">${cropSongs.map(s => songLink(s, p.crops.filter(r => r.slug === s.slug).length + ' recorte(s)')).join('')}</ul>`, 'Abra o cântico e use «Rever recorte».') +
      sec('Folhas por publicar', p.folhas.length, `<ul class="rows bo-list">${p.folhas.map(c => `<li><a href="#/lista/colecao-${c.id}"><span class="t">${esc(c.title)}<span class="a">${c.audience === 'coro' ? 'Coro' : 'Cancioneiro'} · ${esc(X.colUntil(c))}</span></span>${chev}</a></li>`).join('')}</ul>`, 'Abra a folha e use «Publicar» (escolhe os grupos).');
    box.querySelectorAll('li[data-slug]').forEach(li => {
      const s = X.bySlug.get(li.dataset.slug);
      li.querySelector('.bo-ok').onclick = async e => { await X.decideSong(s, true, e.target); pending(); };
      li.querySelector('.bo-no').onclick = async e => { if (await X.appConfirm(`Recusar e apagar «${s.title}»?`, 'Recusar')) { await X.decideSong(s, false, e.target); pending(); } };
    });
  }

  // ---------- Folhas (a existência, não o conteúdo) ----------
  async function folhas() {
    const box = view('Folhas');
    await X.loadCollections().catch(() => {});
    const st = await getStats(90).catch(() => null);
    if (!stillOn('#/bo/folhas')) return;
    const byId = new Map(((st && st.folhas) || []).map(f => [f.id, f]));
    const state = c => X.expired(c) ? 'expirada' : c.published === false ? 'por publicar' : 'publicada';
    const maxOpens = Math.max(0, ...[...byId.values()].map(f => +f.opens || 0));
    const list = X.cols.filter(c => !X.isRevCol(c)).slice().sort((a, b) => X.expired(a) - X.expired(b) || Date.parse(b.expires_at) - Date.parse(a.expires_at));
    box.innerHTML = `<p class="small">Todas as folhas, também as por publicar e as expiradas (apagadas um mês depois de expirar). Estatísticas dos últimos 90 dias.</p>
      <p class="small">O medidor à direita: aberturas nos últimos 90 dias. Toque numa folha para ver e mudar.</p>
      ${X.boSearch('folhas', 'Procurar folha')}<ul class="adm-list bo-fold">${list.map(c => { const f = byId.get(c.id) || {};
        return `<li data-id="${esc(c.id)}" class="${X.expired(c) ? 'bo-off' : ''}">${X.boFold('folhas', c.id, esc(c.title), esc(`${c.audience === 'coro' ? 'Coro' : 'Cancioneiro'} · ${state(c)} · ${X.colUntil(c)}`),
          X.boAct(f.opens, maxOpens, pl(f.opens, 'abertura', 'aberturas')), `<div class="adm-who"><span><a href="#/lista/colecao-${c.id}">Abrir a folha</a>${c.event_date ? ' · evento ' + day(c.event_date) : ''}</span>
          <small>${pl(X.colSongs(c).length, 'cântico', 'cânticos')} · grupos: ${esc(X.groupsLabel(X.colGroupIds(c)))}</small>
          <small>${pl(f.opens, 'abertura', 'aberturas')} por ${pl(f.users, 'pessoa', 'pessoas')} · ${pl(f.pdf, 'PDF', 'PDF')} · ${pl(f.share, 'partilha', 'partilhas')}${f.last ? ' · último uso ' + day(f.last) : ''}</small></div>
          <div class="adm-act"><button class="grp-ren bo-edit">Editar</button><button class="adm-del bo-del">Apagar</button></div>`)}</li>`; }).join('') || '<li><p class="small">Ainda não há folhas.</p></li>'}</ul>`;
    X.boFoldTrack(box); X.boSearchWire(box);
    box.querySelectorAll('li[data-id]').forEach(li => {
      const c = X.cols.find(x => x.id === li.dataset.id);
      li.querySelector('.bo-edit').onclick = () => { location.hash = '#/lista/colecao-' + c.id; setTimeout(() => X.openColEditor(c), 300); };
      li.querySelector('.bo-del').onclick = async () => {
        if (!(await X.appConfirm(`Apagar a folha «${c.title}»? Não se pode desfazer.`, 'Apagar'))) return;
        try { if (!DEMO) { const { error } = await sb.from('collections').delete().eq('id', c.id); if (error) throw error; } X.setCols(X.cols.filter(x => x !== c)); X.toast('Folha apagada'); }
        catch (e) { X.appAlert('Não foi possível apagar: ' + (e.message || e)); }
        folhas();
      };
    });
  }

  // ---------- Templates de folha ----------
  async function templates() {
    const box = view('Templates');
    try { await X.loadTemplates(); } catch (e) { box.innerHTML = `<p class="note">Não foi possível carregar: ${esc(e.message || e)}</p>`; return; }
    if (!stillOn('#/bo/templates')) return;
    box.innerHTML = `<p class="small">As secções que uma folha nova recebe quando se escolhe o template («+ Nova folha»).</p>
      <ul class="adm-list">${X.tpls.map(t => `<li data-id="${esc(t.id)}"><div class="adm-who"><b>${esc(t.title)}</b><small>${esc(t.sections.join(' · '))}</small></div><div class="adm-act"><button class="grp-ren bo-edit">Editar</button></div></li>`).join('')}</ul>
      <p><button type="button" class="col-pick-new" id="bo-tpl-new">+ Novo template</button></p>`;
    box.querySelectorAll('li[data-id]').forEach(li => { li.querySelector('.bo-edit').onclick = () => X.openTemplateEditor(null, X.tpls.find(t => t.id === li.dataset.id)); });
    $('bo-tpl-new').onclick = () => X.openTemplateEditor(null, null);
  }

  // ---------- Fontes (fase 2, supabase/fontes.sql): de onde vêm os cânticos ----------
  // Por fonte: cânticos, vistas, sincronização (horário, últimas corridas, próxima), visível / suspensa, correr já;
  // no Coro, as pastas do Drive que a drive-sync percorre.
  const KIND = { drive: 'Google Drive', site: 'Site', livro: 'Livro importado', app: 'Acrescentados na app' };
  const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const hm = d => d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
  const when = x => { if (!x) return '—'; const d = new Date(x); return `${d.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' })} ${hm(d)}`; };
  // próxima corrida de um horário pg_cron simples («m h * * d», em UTC); null se não se perceber
  function nextRun(cron) {
    const m = String(cron || '').trim().split(/\s+/); if (m.length !== 5 || !/^\d+$/.test(m[0]) || !/^\d+$/.test(m[1]) || m[2] !== '*' || m[3] !== '*') return null;
    const days = m[4] === '*' ? null : new Set(m[4].split(',').map(Number));
    const t = new Date(); t.setUTCSeconds(0, 0);
    for (let i = 0; i < 8; i++) {
      const c = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + i, +m[1], +m[0]));
      if (c > t && (!days || days.has(c.getUTCDay()) || (days.has(7) && c.getUTCDay() === 0))) return c;
    }
    return null;
  }
  const schedText = cron => { const n = nextRun(cron); if (!n) return cron || '—'; const m = String(cron).split(/\s+/);
    return m[4] === '*' ? `todos os dias às ${hm(n)}` : `${m[4].split(',').map(d => WD[+d % 7]).join(', ')} às ${hm(n)}`; };
  const RUN_LABEL = { added: 'novos', updated: 'atualizados', imported: 'importados', newFolders: 'pastas novas', changed: 'alterados', removed: 'apagados',
    skipped: 'por tratar', newTitles: 'títulos novos', newSongs: 'cânticos novos', lyrics: 'letras', tags: 'etiquetas', gone: 'desaparecidos', links: 'ligações',
    moments: 'momentos', baseline: 'registados' };
  const strip = x => String(x).replace(/<[^>]*>/g, '');
  const runText = r => { if (r.error) return 'Erro: ' + r.error; const sm = r.summary || {};
    const parts = Object.entries(sm).map(([k, v]) => [k, v && typeof v === 'object' ? +v.n || 0 : +v || 0]).filter(([k, n]) => n && RUN_LABEL[k]).map(([k, n]) => `${num(n)} ${RUN_LABEL[k]}`);
    return parts.length ? parts.join(' · ') : 'Sem novidades'; };
  const runItems = r => Object.entries(r.summary || {}).filter(([k, v]) => RUN_LABEL[k] && v && typeof v === 'object' && v.n).flatMap(([k, v]) => (v.first || []).map(x => `${RUN_LABEL[k]}: ${strip(x)}`)).slice(0, 8);
  let srcDays = 30, demoSrc = null;
  function demoSources(days) {
    const H = new Set(X.store.get('cancioneiro.demo.fontes.escondidas', []));
    const ago = (d, h = 6) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
    const count = k => X.allSongs.filter(s => (s.sources || []).some(x => x.source === k)).length;
    if (!demoSrc) demoSrc = [
      { id: 'original', label: 'Cancioneiro', kind: 'site', url: 'https://cancioneiro.marriaga.com', cron: { schedule: '0 5 * * 1', active: true }, runs: [{ at: ago(1), summary: { added: { n: 0 }, updated: { n: 0 } } }, { at: ago(8), summary: { added: { n: 1, first: ['Cântico de exemplo'] }, updated: { n: 0 } } }] },
      { id: 'coro_clu', label: 'Coro', kind: 'drive', cron: { schedule: '15 6 * * 1', active: true }, config: { roots: [{ name: 'missa', id: '1Rd37zBWre5iv03lr89E9b-kxhqUX6o58', songs: true }, { name: 'gestos', id: '1GCfBC-xv0LiuZZnkJobyoQihp33p2Ozy', songs: true }, { name: 'cancioneiros', id: '1K9sQfKoop2nLsCOVy8HOLAbuf-Px0ZH6', songs: false }] },
        runs: [{ at: ago(1), summary: { imported: { n: 2, first: ['Veni Veni Emmanuel — contralto.mp3', 'Veni Veni Emmanuel — tenor.mp3'] }, newFolders: { n: 0 }, skipped: { n: 1, first: ['missa/Avé Maria/Avé Maria.pdf (pasta sem cântico associado)'] } } }, { at: ago(8), summary: {} }] },
      { id: 'songbook', label: 'Songbook', kind: 'livro' }, { id: 'canti2024', label: 'CANTI 2024', kind: 'livro' },
      { id: 'coros_companhia', label: 'Coros & Companhia', kind: 'site', url: 'https://www.coros-e-companhia.pt', cron: { schedule: '30 6 * * 1', active: true }, runs: [{ at: ago(1), summary: { rows: 178, newTitles: { n: 0 } } }] },
      { id: 'librone', label: 'Librone dei canti', kind: 'site', url: 'https://www.libronedeicanti.it', cron: { schedule: '45 6 * * 1', active: true }, runs: [{ at: ago(1), summary: { songs: 1493, newSongs: { n: 1, first: ['<a href="#">Notte di Natale</a>'] } } }, { at: ago(8), error: 'sync-librone: HTTP 502' }] },
      { id: 'novos', label: 'Novos Cânticos', kind: 'app' }];
    return { days, sources: demoSrc.map((x, i) => ({ ...x, visible: !H.has(x.id), suspended: !!(x.cron && !x.cron.active), songs: count(x.id), only: Math.round(count(x.id) * 0.6), views: Math.max(0, 40 - i * 6), viewers: Math.max(0, 7 - i), viewed: Math.max(0, 18 - i * 3), runs: x.runs || [] })) };
  }
  async function getSources(days) {
    if (DEMO) return demoSources(days);
    const { data, error } = await sb.rpc('source_stats', { p_days: days }); if (error) throw error; return data;
  }
  async function fontes() {
    const box = view('Fontes');
    let d; try { d = await getSources(srcDays); } catch (e) { box.innerHTML = `<p class="note">Não foi possível carregar: ${esc(e.message || e)}</p>`; return; }
    if (!stillOn('#/bo/fontes')) return;
    const sw = (k, label, on, sub, dis) => `<button type="button" class="switch-row pdf-opt${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-k="${k}"${dis ? ' disabled' : ''}><span class="pdf-pick-lbl">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="switch"></span></button>`;
    const maxViews = Math.max(0, ...(d.sources || []).map(f => +f.views || 0));
    const card = f => {
      const last = (f.runs || [])[0], next = f.cron && f.cron.active ? nextRun(f.cron.schedule) : null, fixed = f.id === 'original' || f.id === 'novos';
      const sync = !f.cron ? `<p class="small">${f.kind === 'livro' ? 'Livro importado uma vez (PDF e recortes); sem sincronização.' : f.kind === 'app' ? 'Cânticos acrescentados na app (aprovados pelo Gestor); sem sincronização.' : 'Sem sincronização.'}</p>`
        : `<p class="small">Sincronização: ${esc(schedText(f.cron.schedule))}${f.suspended ? ' — <b>suspensa</b>' : next ? ` · próxima ${esc(when(next))}` : ''}${f.pending ? ` · corrida pedida às ${esc(hm(new Date(f.pending)))}` : ''}</p>`;
      const items = last && !last.error ? runItems(last) : [];
      // fechada: nome, tipo · cânticos · estado; medidor = vistas no período
      const flags = [!f.visible && 'escondida', f.suspended && 'suspensa', last && last.error && 'erro na última corrida'].filter(Boolean);
      return `<div class="bo-src-w" data-id="${esc(f.id)}">${X.boFold('fontes', f.id, esc(f.label), `${esc(KIND[f.kind] || f.kind)} · ${pl(f.songs, 'cântico', 'cânticos')}${flags.length ? ` · <b class="bo-flag">${esc(flags.join(' · '))}</b>` : ''}`,
        X.boAct(f.views, maxViews, pl(f.views, 'vista', 'vistas')), `
        <p class="small">${esc(KIND[f.kind] || f.kind)}${f.url ? ` · <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.url.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : ''}${f.visible ? '' : ' · <b>escondida na app</b>'}</p>
        <div class="st-tiles">
          <div class="st-tile"><b>${num(f.songs)}</b><span>Cânticos</span><small>${num(f.only)} só desta fonte</small></div>
          <div class="st-tile"><b>${num(f.views)}</b><span>Vistas (${d.days} dias)</span><small>${pl(f.viewed, 'cântico', 'cânticos')} · ${pl(f.viewers, 'pessoa', 'pessoas')}</small></div>
          ${f.cron ? `<div class="st-tile"><b>${last ? esc(day(last.at)) : '—'}</b><span>Última corrida</span><small>${last ? esc(runText(last)) : 'ainda não correu'}</small></div>` : ''}
        </div>
        ${sync}
        ${items.length ? `<ul class="small bo-run-items">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${sw('visible', 'Visível na app', f.visible, fixed ? 'esta fonte não se esconde' : f.visible ? '' : `${pl(f.only, 'cântico não aparece', 'cânticos não aparecem')} (só vêm desta fonte); o livro sai da gaveta`, fixed)}
        ${f.cron ? sw('suspended', 'Sincronização suspensa', f.suspended, f.suspended ? 'o agendamento semanal está parado' : '') : ''}
        ${f.cron ? `<div class="adm-act bo-src-act"><button type="button" class="grp-ren bo-run"${f.pending ? ' disabled' : ''}>Correr já</button></div>` : ''}
        ${f.id === 'coro_clu' ? roots(f) : ''}
        ${(f.runs || []).length ? `<details class="bo-log"><summary>${chev}Registo das últimas corridas</summary><div class="st-scroll"><table class="st-table"><thead><tr><th>Data</th><th>Resultado</th></tr></thead><tbody>${f.runs.map(r => `<tr${r.error ? ' class="bo-err"' : ''}><td>${esc(when(r.at))}</td><td class="st-msg">${esc(runText(r))}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
        ${f.updated_by ? `<p class="small">Última alteração: ${esc(f.updated_by.split('@')[0])} · ${esc(when(f.updated_at))}</p>` : ''}`, f.visible ? 'bo-src' : 'bo-src bo-off')}</div>`;
    };
    const roots = f => { const rs = (f.config && f.config.roots) || [];
      return `<h3 class="bo-h3">Pastas do Drive</h3><p class="small">Pastas que a sincronização percorre. A conta ligada ao Drive do Coro tem de as conseguir ler.</p>
        <ul class="adm-list bo-roots">${rs.map((r, i) => `<li data-i="${i}"><div class="adm-who"><b>${esc(r.name)}</b><small>${r.songs ? 'cada subpasta é um cântico' : 'ficheiros soltos (sem cântico por subpasta)'} · <a href="https://drive.google.com/drive/folders/${esc(r.id)}" target="_blank" rel="noopener">abrir no Drive</a></small></div><div class="adm-act"><button type="button" class="adm-del bo-root-del"${rs.length < 2 ? ' disabled' : ''}>Retirar</button></div></li>`).join('')}</ul>
        <p><button type="button" class="col-pick-new bo-root-add">+ Acrescentar pasta</button></p>`; };
    box.innerHTML = `<div class="aud-switch st-period" role="group" aria-label="Período das vistas">${[7, 30, 90].map(n => `<button type="button" data-days="${n}" class="${n === d.days ? 'on' : ''}" aria-pressed="${n === d.days}">${n} dias</button>`).join('')}</div>
      <p class="small">De onde vêm os cânticos. Esconder uma fonte tira da app os cânticos que só vêm dela (para todos); suspender para a sincronização semanal. Uma fonte de tipo novo (outro site ou livro) é feita no código. O medidor à direita: vistas no período. Toque numa fonte para ver e mudar.</p>
      ${X.boSearch('fontes', 'Procurar fonte')}<div class="bo-fold">${(d.sources || []).map(card).join('')}</div>`;
    X.boFoldTrack(box); X.boSearchWire(box);
    box.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { srcDays = +b.dataset.days; fontes(); });
    const call = async (fn, args, demo) => { if (DEMO) return demo(); const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
    box.querySelectorAll('.bo-src-w[data-id]').forEach(sec => {
      const f = d.sources.find(x => x.id === sec.dataset.id), dm = () => demoSrc.find(x => x.id === f.id);
      sec.querySelectorAll('.switch-row[data-k]').forEach(b => b.onclick = async () => {
        const k = b.dataset.k, v = !b.classList.contains('on');
        if (k === 'visible' && !v && !(await X.appConfirm(`Esconder «${f.label}» na app? ${pl(f.only, 'cântico deixa', 'cânticos deixam')} de aparecer para todos (os que também estão noutra fonte ficam).`, 'Esconder'))) return;
        if (k === 'suspended' && v && !(await X.appConfirm(`Suspender a sincronização de «${f.label}»? Deixa de correr todas as semanas até a retomar.`, 'Suspender'))) return;
        b.disabled = true;
        try {
          await call('source_set', { p_id: f.id, p_visible: k === 'visible' ? v : null, p_suspended: k === 'suspended' ? v : null }, () => {
            if (k === 'visible') { const H = new Set(X.store.get('cancioneiro.demo.fontes.escondidas', [])); v ? H.delete(f.id) : H.add(f.id); X.store.set('cancioneiro.demo.fontes.escondidas', [...H]); }
            else dm().cron.active = !v;
          });
          if (k === 'visible') await X.reloadSources();
          X.toast(k === 'visible' ? (v ? 'Fonte visível na app' : 'Fonte escondida na app') : (v ? 'Sincronização suspensa' : 'Sincronização retomada'));
        } catch (e) { X.appAlert('Não foi possível mudar: ' + (e.message || e)); }
        fontes();
      });
      const run = sec.querySelector('.bo-run');
      if (run) run.onclick = async () => {
        run.disabled = true;
        try { await call('source_run', { p_id: f.id }, () => { dm().pending = new Date().toISOString(); }); X.toast('Corrida pedida: o resultado aparece no registo dentro de minutos'); }
        catch (e) { X.appAlert('Não foi possível pedir: ' + (e.message || e)); }
        fontes();
      };
      const rs = (f.config && f.config.roots) || [];
      const saveRoots = async list => {
        try { await call('source_roots', { p_roots: list }, () => { dm().config = { roots: list }; }); X.toast('Pastas do Drive guardadas: entram na próxima corrida'); }
        catch (e) { X.appAlert('Não foi possível guardar: ' + (e.message || e)); }
        fontes();
      };
      sec.querySelectorAll('.bo-roots li').forEach(li => li.querySelector('.bo-root-del').onclick = async () => {
        const r = rs[+li.dataset.i];
        if (await X.appConfirm(`Retirar a pasta «${r.name}» da sincronização? Os ficheiros já importados ficam na app.`, 'Retirar')) saveRoots(rs.filter(x => x !== r));
      });
      const add = sec.querySelector('.bo-root-add');
      if (add) add.onclick = async () => {
        const link = await X.appPrompt('Pasta do Drive', '', 'Cole a ligação da pasta (drive.google.com/drive/folders/…) ou o id.');
        if (!link) return;
        const id = (String(link).match(/folders\/([A-Za-z0-9_-]{10,})/) || String(link).trim().match(/^([A-Za-z0-9_-]{10,})$/) || [])[1];
        if (!id) { X.appAlert('Não encontrei o id da pasta nessa ligação.'); return; }
        const name = await X.appPrompt('Nome da pasta', '', 'Nome curto, só letras minúsculas, números e hífen (ex.: natal). É o início dos caminhos no registo.');
        if (!name) return;
        const nm = name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
        if (!nm) return;
        const songs = await X.appChoose('Como está organizada?', [{ label: 'Uma subpasta por cântico', sub: 'como «missa» e «gestos»', value: 'y' }, { label: 'Ficheiros soltos', sub: 'como «cancioneiros»', value: 'n' }]);
        if (!songs) return;
        saveRoots([...rs, { name: nm, id, songs: songs === 'y' }]);
      };
    });
  }

  // ---------- Estatísticas por pessoa (para a lista de utilizadores) ----------
  async function userStats(days = 30) { const d = await getStats(days); return new Map((d.people || []).map(p => [p.email, p])); }

  // ---------- Estatísticas de utilização (perfil Gestor, v269): resumo dos eventos da app (supabase/estatisticas.sql) ----------
  const EV_LABEL = {
    'app.open': 'Aberturas da app', 'song.view': 'Cânticos vistos', search: 'Pesquisas', 'score.open': 'Partituras abertas',
    'audio.play': 'Gravações ouvidas', 'pdf.download': 'PDF descarregados', 'folha.open': 'Folhas abertas', 'folha.pdf': 'PDF de folhas gerados',
    'folha.share': 'Folhas partilhadas', 'song.share': 'Cânticos partilhados', 'fav.add': 'Preferidos acrescentados', 'fav.remove': 'Preferidos retirados',
    'perfil.switch': 'Mudanças de perfil', 'tour.start': 'Tutorial aberto', 'listen.start': 'Identificar pelo som', 'listen.result': 'Resultados de identificar pelo som',
    limit: 'Limites de uso atingidos', 'stats.open': 'Estatísticas abertas',
  };
  const SRV_LABEL = { song: 'Letras pedidas', file: 'Ficheiros (partituras, gravações)', search: 'Pesquisas nas letras', save: 'Edições guardadas', match: 'Identificar pelo som', transcribe: 'Transcrições de voz', share: 'Partilhas' };
  const MODE_LABEL = id => (PERFIS.find(p => p.id === id) || { label: id || '—' }).label;
  const WEEKDAYS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  let statsDays = 30;
  // dados de exemplo para o modo demo (sem base de dados)
  function demoStats(days) {
    // números fixos (semente constante): as capturas do mapa ficam sempre iguais
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const r = (a, b) => a + Math.floor(rnd() * (b - a + 1)), daily = Array.from({ length: days + 1 }, (_, i) => { const d = new Date(Date.now() - (days - i) * 864e5); const sun = d.getDay() === 0; return { d: d.toISOString().slice(0, 10), users: sun ? r(5, 9) : r(0, 4), sessions: sun ? r(6, 12) : r(0, 5), views: sun ? r(20, 45) : r(0, 12) }; });
    return { days, first_event: new Date(Date.now() - 20 * 864e5).toISOString(),
      summary: { users: 11, sessions: 84, views: 412, songs: 96, searches: 58, downloads: 9, scores: 37, audio: 21, errors: 3, registered: 16 },
      sessions_info: { median_min: 6.5, avg_views: 4.9, with_search: 41 }, daily,
      modes: [{ mode: 'coro', users: 5, sessions: 40, events: 380 }, { mode: 'cancioneiro', users: 4, sessions: 25, events: 150 }, { mode: 'maestro', users: 3, sessions: 15, events: 120 }, { mode: 'gestor', users: 1, sessions: 4, events: 30 }],
      features: [{ ev: 'song.view', n: 412, users: 11 }, { ev: 'app.open', n: 84, users: 11 }, { ev: 'search', n: 58, users: 8 }, { ev: 'score.open', n: 37, users: 6 }, { ev: 'audio.play', n: 21, users: 4 }, { ev: 'folha.open', n: 19, users: 7 }, { ev: 'pdf.download', n: 9, users: 3 }, { ev: 'fav.add', n: 6, users: 4 }, { ev: 'listen.start', n: 5, users: 2 }, { ev: 'folha.pdf', n: 3, users: 1 }],
      top_songs: X.allSongs.slice(0, 8).map((s, i) => ({ slug: s.slug, title: s.title, n: 30 - i * 3, users: 8 - i })),
      searches: { total: 58, voice: 7, empty: 6, empty_top: [{ q: 'noite feliz', n: 3 }, { q: 'cantico novo', n: 2 }, { q: 'ave maria schubert', n: 1 }] },
      downloads: [{ what: 'partitura', n: 6, users: 2 }, { what: 'folha', n: 3, users: 1 }],
      hours: Array.from({ length: 24 }, (_, h) => ({ h, n: h >= 9 && h <= 12 ? r(6, 14) : h >= 18 && h <= 22 ? r(3, 9) : r(0, 2) })),
      weekdays: Array.from({ length: 7 }, (_, i) => ({ w: i + 1, n: i === 6 ? 38 : r(3, 10) })),
      devices: [{ dev: 'ios', app: true, n: 6 }, { dev: 'android', app: false, n: 3 }, { dev: 'mac', app: false, n: 2 }],
      versions: [{ ver: APP_VERSION, users: 9, last: new Date().toISOString() }, { ver: '2026-11-15 v254', users: 2, last: new Date(Date.now() - 9 * 864e5).toISOString() }],
      people: [{ email: 'maria@exemplo.pt', name: 'Maria', role: 'maestro', last: new Date().toISOString(), days: 12, sessions: 30, views: 150, searches: 20, downloads: 5, errors: 0, mode: 'maestro', server: 80 },
        { email: 'joao@exemplo.pt', name: 'João', role: 'coro', last: new Date(Date.now() - 2 * 864e5).toISOString(), days: 6, sessions: 12, views: 60, searches: 9, downloads: 0, errors: 1, mode: 'coro', server: 20 },
        { email: 'ana@exemplo.pt', name: 'Ana', role: 'cancioneiro', last: new Date(Date.now() - 45 * 864e5).toISOString(), days: 0, sessions: 0, views: 0, searches: 0, downloads: 0, errors: 0, mode: null, server: 0 },
        { email: 'rui@exemplo.pt', name: 'Rui', role: 'coro', last: null, days: 0, sessions: 0, views: 0, searches: 0, downloads: 0, errors: 0, mode: null, server: 0 }],
      errors: [{ msg: 'conteudo: HTTP 502', n: 2, users: 1, last: new Date().toISOString(), ver: APP_VERSION }, { msg: "Cannot read properties of null (reading 'files')", n: 1, users: 1, last: new Date(Date.now() - 3 * 864e5).toISOString(), ver: APP_VERSION }],
      folhas: X.cols.map((c, i) => ({ id: c.id, opens: 12 - i * 3, users: 6 - i, pdf: 3 - i, share: i, last: new Date(Date.now() - i * 864e5).toISOString() })),
      server: [{ kind: 'song', n: 112, users: 11 }, { kind: 'file', n: 253, users: 3 }, { kind: 'search', n: 136, users: 6 }], server_daily: daily.map(x => ({ d: x.d, users: x.users })) };
  }
  async function showStats() {
    show('view-admin'); $('admin-title').textContent = 'Estatísticas'; $('admin-back').style.visibility = ''; // o início da gestão esconde-o
    const box = $('admin');
    if (lvl() < 4) { box.innerHTML = '<p class="note">Só o perfil Gestor vê as estatísticas de utilização.</p>'; return; }
    box.innerHTML = '<p class="note">A carregar…</p>';
    T.track('stats.open');
    let d;
    try {
      d = await getStats(statsDays);
    } catch (e) { box.innerHTML = `<p class="note">Não foi possível carregar: ${esc(e.message || e)}</p>`; return; }
    if (location.hash !== '#/estatisticas') return;
    box.innerHTML = renderStats(d);
    box.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { statsDays = +b.dataset.days; showStats(); });
  }
  function renderStats(d) {
    const S = d.summary || {}, num = n => (+n || 0).toLocaleString('pt-PT'), day = x => x ? new Date(x).toLocaleDateString('pt-PT') : '—';
    const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    const tile = (n, label, sub = '') => `<div class="st-tile"><b>${n}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    // barras horizontais (uma só série, na cor de destaque): rótulo, barra, valor
    const bars = (rows, label, val, sub) => { const max = Math.max(1, ...rows.map(val)); return rows.length ? `<ul class="st-bars">${rows.map(r => `<li title="${esc(label(r) + ': ' + num(val(r)) + (sub ? ' · ' + sub(r) : ''))}"><span class="st-l">${esc(label(r))}${sub ? `<small>${esc(sub(r))}</small>` : ''}</span><span class="st-b"><i style="width:${Math.max(2, 100 * val(r) / max)}%"></i></span><span class="st-v">${num(val(r))}</span></li>`).join('')}</ul>` : '<p class="small">Sem dados neste período.</p>'; };
    // colunas (por dia, por hora): a altura é o valor; o valor e o rótulo aparecem ao tocar / passar por cima
    const cols = (rows, label, val, every = 1) => { const max = Math.max(1, ...rows.map(val)); return `<div class="st-cols" role="img" aria-label="${esc(rows.map(r => label(r) + ': ' + val(r)).join('; '))}">${rows.map((r, i) => `<span class="st-c" title="${esc(label(r) + ': ' + num(val(r)))}"><i style="height:${val(r) ? Math.max(4, 100 * val(r) / max) : 0}%"></i><small>${i % every ? '' : esc(label(r))}</small></span>`).join('')}</div>`; };
    const sec = (title, body, note = '') => `<h2>${esc(title)}</h2>${note ? `<p class="small">${note}</p>` : ''}${body}`;
    const people = d.people || [], idle = people.filter(p => !+p.sessions), si = d.sessions_info || {};
    const hours = d.hours || [], wd = d.weekdays || [], peakH = hours.reduce((a, b) => (b.n > a.n ? b : a), { n: 0 }), peakW = wd.reduce((a, b) => (b.n > a.n ? b : a), { n: 0 });
    const vers = d.versions || [], old = vers.filter(v => v.ver !== APP_VERSION).reduce((t, v) => t + v.users, 0);
    const since = d.first_event ? `Os registos da app começaram a ${day(d.first_event)}.` : 'Ainda não há registos da app (começam com a versão 269).';
    // padrões: frases curtas calculadas a partir dos números
    const pats = [
      S.registered ? `${num(S.users)} de ${num(S.registered)} pessoas autorizadas usaram a app neste período (${pct(S.users, S.registered)}%).` : '',
      idle.length ? `Sem uso no período: ${idle.slice(0, 8).map(p => esc(p.name)).join(', ')}${idle.length > 8 ? ` e mais ${idle.length - 8}` : ''}.` : '',
      si.median_min != null ? `Uma sessão típica dura ${String(si.median_min).replace('.', ',')} min e abre ${String(si.avg_views ?? 0).replace('.', ',')} cânticos; ${si.with_search ?? 0}% das sessões usam a pesquisa.` : '',
      peakW.n ? `O dia com mais uso é ${WEEKDAYS[peakW.w - 1]}; a hora com mais sessões é das ${peakH.h}h às ${peakH.h + 1}h.` : '',
      d.searches && d.searches.total ? `${pct(d.searches.empty, d.searches.total)}% das pesquisas não encontraram nada${d.searches.empty_top && d.searches.empty_top.length ? ' (ver abaixo: podem ser cânticos que faltam)' : ''}; ${pct(d.searches.voice, d.searches.total)}% foram por voz.` : '',
      old ? `${old} pessoa${old === 1 ? ' ainda usou' : 's ainda usaram'} uma versão antiga da app (fechar e abrir a app atualiza-a).` : '',
      S.errors ? `${num(S.errors)} erro${S.errors === 1 ? '' : 's'} registado${S.errors === 1 ? '' : 's'} (ver «Erros»).` : '',
    ].filter(Boolean);
    const devLabel = { ios: 'iPhone / iPad', android: 'Android', windows: 'Windows', mac: 'Mac', outro: 'Outro' };
    return `<div class="aud-switch st-period" role="group" aria-label="Período">${[7, 30, 90, 365].map(n => `<button type="button" data-days="${n}" class="${n === d.days ? 'on' : ''}" aria-pressed="${n === d.days}">${n === 365 ? '1 ano' : n + ' dias'}</button>`).join('')}</div>
      <p class="small">${since} Sem IP nem localização; guardados 400 dias.</p>
      <div class="st-tiles">${tile(num(S.users), 'Utilizadores ativos', `de ${num(S.registered)} autorizados`)}${tile(num(S.sessions), 'Sessões')}${tile(num(S.views), 'Cânticos vistos', `${num(S.songs)} diferentes`)}${tile(num(S.searches), 'Pesquisas')}${tile(num(S.scores), 'Partituras abertas')}${tile(num(S.audio), 'Gravações ouvidas')}${tile(num(S.downloads), 'PDF descarregados')}${tile(num(S.errors), 'Erros')}</div>
      ${pats.length ? sec('Padrões', `<ul class="st-pats">${pats.map(p => `<li>${p}</li>`).join('')}</ul>`) : ''}
      ${sec('Utilizadores por dia', cols(d.daily || [], r => r.d.slice(8, 10) + '/' + r.d.slice(5, 7), r => r.users, Math.ceil((d.daily || []).length / 8)))}
      ${sec('Perfis em uso', bars(d.modes || [], r => MODE_LABEL(r.mode), r => r.sessions, r => `${r.users} pessoa${r.users === 1 ? '' : 's'}`), 'Sessões por perfil em uso (quem tem um perfil acima pode usar os de baixo).')}
      ${sec('Funcionalidades', bars((d.features || []).filter(f => EV_LABEL[f.ev]), r => EV_LABEL[r.ev], r => r.n, r => `${r.users} pessoa${r.users === 1 ? '' : 's'}`))}
      ${sec('Cânticos mais vistos', bars(d.top_songs || [], r => r.title || r.slug, r => r.n, r => `${r.users} pessoa${r.users === 1 ? '' : 's'}`))}
      ${sec('Pesquisas sem resultados', bars((d.searches || {}).empty_top || [], r => r.q, r => r.n), 'O que se procurou e não existe na app: podem ser cânticos a acrescentar.')}
      ${sec('PDF descarregados', bars(d.downloads || [], r => r.what === 'folha' ? 'Folhas' : r.what === 'partitura' ? 'Partituras' : r.what, r => r.n, r => `${r.users} pessoa${r.users === 1 ? '' : 's'}`))}
      ${sec('Quando', `<p class="small">Sessões por hora do dia (Lisboa)</p>${cols(hours, r => r.h + 'h', r => r.n, 3)}<p class="small">Sessões por dia da semana</p>${bars(wd, r => WEEKDAYS[r.w - 1], r => r.n)}`)}
      ${sec('Dispositivos', bars(d.devices || [], r => (devLabel[r.dev] || r.dev) + (r.app ? ' · app instalada' : ' · no browser'), r => r.n), 'Pessoas por tipo de aparelho.')}
      ${sec('Versões da app', bars(vers, r => r.ver + (r.ver === APP_VERSION ? ' (atual)' : ''), r => r.users, r => 'último uso ' + day(r.last)))}
      ${sec('Pessoas', `<div class="st-scroll"><table class="st-table"><thead><tr><th>Nome</th><th>Perfil</th><th>Último uso</th><th>Dias</th><th>Sessões</th><th>Cânticos</th><th>Pesquisas</th><th>PDF</th><th>Perfil em uso</th><th>Erros</th></tr></thead><tbody>${people.map(p => `<tr class="${+p.sessions ? '' : 'st-idle'}"><td>${esc(p.name)}</td><td>${esc(MODE_LABEL(p.role))}</td><td>${day(p.last)}</td><td>${num(p.days)}</td><td>${num(p.sessions)}</td><td>${num(p.views)}</td><td>${num(p.searches)}</td><td>${num(p.downloads)}</td><td>${p.mode ? esc(MODE_LABEL(p.mode)) : '—'}</td><td>${num(p.errors)}</td></tr>`).join('')}</tbody></table></div>`, 'A cinzento: sem uso no período.')}
      ${sec('Erros', (d.errors || []).length ? `<div class="st-scroll"><table class="st-table"><thead><tr><th>Erro</th><th>Vezes</th><th>Pessoas</th><th>Último</th><th>Versão</th></tr></thead><tbody>${d.errors.map(e => `<tr><td class="st-msg">${esc(e.msg)}</td><td>${num(e.n)}</td><td>${num(e.users)}</td><td>${day(e.last)}</td><td>${esc(String(e.ver || '').replace(/^\S+ /, ''))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Sem erros registados neste período.</p>')}
      ${sec('Pedidos ao servidor', bars(d.server || [], r => SRV_LABEL[r.kind] || r.kind, r => r.n, r => `${r.users} pessoa${r.users === 1 ? '' : 's'}`) + `<p class="small">Pessoas por dia (pedidos ao servidor)</p>${cols(d.server_daily || [], r => r.d.slice(8, 10) + '/' + r.d.slice(5, 7), r => r.users, Math.ceil((d.server_daily || []).length / 8))}`, 'Registo do servidor desde outubro de 2026, anterior a estas estatísticas: letras pedidas pela primeira vez (depois ficam no telemóvel), ficheiros, pesquisas nas letras, edições.')}`;
  }
  return { home, pending, folhas, templates, fontes, stats: showStats, userStats };
}
