/* ===== Casca do app, login/cadastro, dados de demonstração ===== */
const NAV = [
  ['inicio', '#/', 'home', 'Início'], ['agenda', '#/agenda', 'cal', 'Agenda'], ['minha', '#/minha-agenda', 'calme', 'Minha agenda', 'clin'], ['horarios', '#/horarios', 'lock', 'Horários e bloqueios'],
  ['online', '#/solicitacoes', 'globe', 'Agendamentos online'], ['pacientesOnline', '#/pacientes-online', 'video', 'Pacientes online'],
  ['pacientes', '#/pacientes', 'user', 'Pacientes'], ['emagrecimento', '#/emagrecimento', 'scale', 'Emagrecimento'], ['prenatal', '#/pre-natal', 'baby', 'Pré-natal', 'clin'], ['guia', '#/guia', 'leaf', 'Dietas e exercícios'], ['prescrever', '#/prescrever', 'pill', 'Prescrever', 'clin'], ['medicacoes', '#/consulta-medicacoes', 'pill', 'Consulta Medicações', 'clin'], ['odonto', '#/odontologia', 'tooth', 'Ferramentas do dentista', 'dent'],
  ['sep', 'Gestão'], ['financeiro', '#/financeiro', 'money', 'Financeiro'], ['contabil', '#/contabil', 'calc', 'Contábil', 'clin'], ['precificador', '#/precificador', 'tag', 'Precificador'],
  ['convenios', '#/convenios', 'building', 'Convênios'], ['relatorios', '#/relatorios', 'chart', 'Relatórios'], ['estoque', '#/estoque', 'box', 'Estoque'],
  ['sep', 'Relacionamento'], ['marketing', '#/marketing', 'mega', 'Marketing'], ['crm', '#/crm', 'crm', 'CRM'], ['ideias', '#/ideias', 'bulb', 'Central de ideias'],
  ['sep', ''], ['ajuda', '#/ajuda', 'chat', 'Preciso de ajuda', 'ajuda'], ['suporte', '#/suporte-remoto', 'globe', 'Pedidos de suporte', 'sup'], ['aprovacao', '#/aprovacao-clinicas', 'check', 'Clínicas aguardando aprovação', 'master'], ['auditoria', '#/auditoria', 'chart', 'Auditoria e Uso', 'master'], ['config', '#/configuracoes', 'gear', 'Configurações'],
];
const PNAV = [
  ['inicio', '#/', 'home', 'Início'], ['agendar', '#/agendar', 'plus', 'Marcar consulta'], ['consultas', '#/consultas', 'cal', 'Minhas consultas'],
  ['documentos', '#/documentos', 'file', 'Prescrições e documentos'], ['exames', '#/exames', 'clip', 'Meus exames'], ['poscons', '#/pos-consulta', 'send', 'Exames pós-consulta'], ['tratamentos', '#/tratamentos', 'clip', 'Tratamentos e pagamentos'], ['tratamento', '#/meu-tratamento', 'scale', 'Meu emagrecimento'],
  ['guia', '#/guia', 'leaf', 'Dietas e exercícios'],
  ['precons', '#/pre-consulta', 'edit', 'Ficha de saúde'], ['dados', '#/meus-dados', 'user', 'Meus dados'],
];
let NOTIF = { count: 0, items: [] };

function renderShell(active) {
  S.nav = active;
  const app = document.getElementById('app'); const patient = S.mode === 'patient'; const hasLogo = !!safeLogo(S.clinic.logo_url);
  if (!document.getElementById('view')) {
    applyTheme(S.clinic);
    app.innerHTML = fv(html`
    <header class="topbar ${hasLogo ? 'light' : ''}">
      <button class="iconbtn only-m" data-act="toggleMenu" aria-label="Menu">${icon('menu')}</button>
      <a class="logo" href="#/">${hasLogo ? brandLogo(S.clinic) : html`<span class="mark" role="img" aria-label="PEPMH"></span>PEPMH${patient ? html`<span class="small hide-m" style="font-weight:500;opacity:.85;letter-spacing:0"> · ${S.clinic.name}</span>` : ''}`}</a>
      <span class="sp"></span>
      ${!isDemo() ? html`<button class="netpill" id="netpill" data-act="netInfo" hidden></button>` : ''}
      ${!patient ? html`<button class="iconbtn" data-act="globalSearch" aria-label="Buscar paciente">${icon('search')}</button>
      <div class="rel"><button class="iconbtn" data-act="openNotif" aria-label="Notificações" id="bellbtn">${icon('bell')}</button></div>` : S.clinic.phone ? html`<a class="iconbtn" target="_blank" rel="noopener" href="${waLink(S.clinic.phone, 'Olá! Sou paciente e gostaria de falar com a clínica.')}" aria-label="Falar com a clínica">${icon('wa')}</a>` : ''}
      <div class="rel"><button class="iconbtn" data-act="popmenu" data-menu="usermenu" aria-label="Conta" style="width:auto;padding:0 8px;gap:6px;display:inline-flex"><span class="avatar" style="width:30px;height:30px;font-size:.75rem;background:#fff">${initials(S.me.full_name || 'U')}</span></button></div>
    </header>
    <template id="usermenu"><div style="padding:8px 10px 6px"><b>${S.me.full_name || 'Usuário'}</b><div class="tiny muted">${ROLE[S.me.role] || ''} · ${S.clinic.name}${isDemo() ? ' · demonstração' : ''}</div></div>
      ${!patient ? html`<a href="#/configuracoes">${icon('gear')} Configurações</a>` : html`<a href="#/meus-dados">${icon('user')} Meus dados</a>`}${isDemo() ? html`<button data-act="resetDemo">${icon('repeat')} Reiniciar demonstração</button>` : ''}<button data-act="logout">${icon('logout')} Sair</button></template>
    <div class="shell"><nav class="side" id="side"></nav><div class="scrim" data-act="toggleMenu"></div><main id="view"></main></div>`);
    if (hasLogo) document.getElementById('side').classList.add('withfoot');
    if (!isDemo()) Sync.count().then(() => Sync.pending && navigator.onLine && Sync.flush());
    if (!patient) { updateNotif(); checkSuporte(); checkMaster(); clearInterval(window.__notifT); window.__notifT = setInterval(() => { if (!document.hidden && document.getElementById('bellbtn')) updateNotif(); }, 60000); }
  }
  const items = patient ? PNAV : NAV.filter(n => (n[4] !== 'sup' || S.suporte) && (n[4] !== 'master' || S.master) && (n[4] !== 'ajuda' || CFG.suporte) && (n[4] !== 'clin' || isClinical()) && (n[4] !== 'dent' || (isClinical() && showDental())) && (!ADM_NAV.includes(n[0]) || isAdmin())).filter((n, i, a) => !(n[0] === 'sep' && n[1] === 'Gestão' && !isAdmin()));
  document.getElementById('side').innerHTML = fv(html`${items.map(n => n[0] === 'sep' ? html`<div class="sep"></div>${n[1] ? html`<div class="label">${n[1]}</div>` : ''}` : html`<a href="${n[1]}" class="${active === n[0] ? 'on' : ''}">${icon(n[2])}<span>${n[3]}</span>${n[0] === 'online' && NOTIF.pending ? html`<span class="pill accent" style="margin-left:auto">${NOTIF.pending}</span>` : ''}</a>`)}
    ${safeLogo(S.clinic.logo_url) ? html`<div class="sidefoot">${brandLogo(S.clinic)}<span class="tiny muted">${[S.clinic.city, S.clinic.state].filter(Boolean).join('/')}${S.clinic.phone ? ' · ' + fPhone(S.clinic.phone) : ''}</span><span class="tiny muted">sistema PEPMH</span></div>` : ''}`);
}
act('toggleMenu', () => document.body.classList.toggle('menu-open'));
act('logout', () => { LS.del('pepmh_demo_user'); Auth.signOut(); });
act('resetDemo', async () => { if (await confirmBox('Apagar tudo o que foi feito na demonstração e recomeçar com os dados de exemplo?', 'Reiniciar')) { LS.del('pepmh_demo_db_v2'); location.reload(); } });

async function updateNotif() {
  try {
    const today = ymd(new Date()); const t0 = startOfDay(new Date());
    const [rets, pats, stock, reqs, online] = await Promise.all([
      db.list('return_alerts', { eq: { done: false }, lte: { due_date: ymd(addDays(new Date(), 7)) }, order: 'due_date' }),
      db.list('patients', { eq: { active: true }, select: 'id,name,birth_date,phone' }),
      db.list('stock_items', { select: 'id,name,quantity,min_quantity' }),
      db.list('appointment_requests', { eq: { status: 'pendente' } }),
      db.list('appointments', { eq: { booked_by_patient: true }, gte: { ends_at: new Date().toISOString() } }),
    ]);
    const exs = isClinical() ? await db.list('patient_exams', { eq: { status: 'novo' }, order: 'created_at.desc', limit: 20 }).catch(() => []) : [];
    const rcs = await db.list('payment_receipts', { eq: { status: 'enviado' }, order: 'created_at.desc', limit: 20 }).catch(() => []);
    const cancs = await db.list('appointments', { gte: { auto_cancelled_at: new Date(Date.now() - 86400000).toISOString() } }).catch(() => []);
    const cks = isClinical() ? await db.list('weight_checkins', { is: { reviewed_at: 'null' }, order: 'created_at.desc', limit: 20 }).catch(() => []) : [];
    const md = today.slice(5);
    const bdays = pats.filter(p => p.birth_date && p.birth_date.slice(5, 10) === md);
    const low = stock.filter(s => +s.quantity <= +s.min_quantity);
    const pm = Object.fromEntries(pats.map(p => [p.id, p]));
    const toApprove = online.filter(a => a.approval === 'pendente' && a.status !== 'cancelado');
    NOTIF.pending = reqs.length + toApprove.length;
    NOTIF.items = [
      ...toApprove.map(a => ({ k: 'apr:' + a.id, ic: 'check', t: `Aprovar consulta: ${pm[a.patient_id]?.name || ''}`, s: `${fDT(a.starts_at)} · ${a.modality === 'online' ? 'online' : 'presencial'}`, h: '#/solicitacoes' })),
      ...reqs.map(r => ({ k: 'req:' + r.id, ic: 'globe', t: `Pedido de consulta: ${pm[r.patient_id]?.name || 'paciente'}`, s: r.reason || 'Aguardando resposta', h: '#/solicitacoes' })),
      ...online.filter(a => a.status !== 'cancelado').map(a => ({ k: 'bk:' + a.id, ic: a.modality === 'online' ? 'video' : 'cal', t: `Agendado pelo paciente: ${pm[a.patient_id]?.name || ''}`, s: `${fDT(a.starts_at)} · ${a.modality === 'online' ? 'online' : 'presencial'}`, h: '#/solicitacoes' })),
      ...rcs.map(r => ({ k: 'rc:' + r.id, ic: 'money', t: `Comprovante enviado: ${pm[r.patient_id]?.name || 'paciente'}`, s: `${r.amount ? BRL(r.amount) + ' · ' : ''}${r.appointment_id ? `consulta online · ${r.installment || 1}ª parte · ` : ''}${fDT(r.created_at)}`, h: '#/financeiro' })),
      ...cancs.map(a => ({ k: 'cn:' + a.id, ic: 'x', t: `Cancelada sem pagamento: ${pm[a.patient_id]?.name || 'paciente'}`, s: `Consulta online de ${fDT(a.starts_at)} · comprovante não anexado`, h: '#/agenda' })),
      ...exs.map(x => ({ k: 'ex:' + x.id, ic: 'clip', t: `Exame enviado: ${pm[x.patient_id]?.name || 'paciente'}`, s: `${x.exam_name} · ${fDate(x.created_at)}`, h: `#/paciente/${x.patient_id}?tab=exames` })),
      ...cks.map(c => ({ k: 'ck:' + c.id, ic: 'scale', t: `Acompanhamento semanal: ${pm[c.patient_id]?.name || 'paciente'}`, s: `${fDate(c.data)}${c.sintomas?.length ? ' · ' + c.sintomas.join(', ') : ''}`, h: `#/paciente/${c.patient_id}?tab=emagrecimento` })),
      ...rets.map(r => ({ k: 'rt:' + r.id + ':' + r.due_date, ic: 'alarm', t: `Retorno: ${pm[r.patient_id]?.name || 'paciente'}`, s: `${r.due_date <= today ? 'Vencido/hoje' : 'Em ' + fDate(r.due_date)} · ${r.reason || ''}`, h: `#/paciente/${r.patient_id}?tab=retornos` })),
      ...bdays.map(p => ({ k: 'bd:' + p.id + ':' + today.slice(0, 4), ic: 'cake', t: `Aniversário: ${p.name}`, s: 'Mande uma mensagem hoje', h: `#/marketing` })),
      ...low.map(s => ({ k: 'st:' + s.id + ':' + s.quantity, ic: 'box', t: `Estoque baixo: ${s.name}`, s: `Restam ${s.quantity}`, h: '#/estoque' })),
    ];
    await nsLoad();
    NOTIF.items = NOTIF.items.filter(n => !NS.map[n.k]?.dismissed_at);
    bellDot();
    const on = document.querySelector('.side a[href="#/solicitacoes"]'); if (on && NOTIF.pending && !on.querySelector('.pill')) on.insertAdjacentHTML('beforeend', `<span class="pill accent" style="margin-left:auto">${NOTIF.pending}</span>`);
  } catch (e) { console.warn(e); }
}
/* lido / apagado: guardado por usuário no banco (notif_state); sem a tabela, fica neste aparelho */
const NS = { map: {}, remote: false };
const nsLocal = () => 'pepmh_notif_' + (Auth.userId() || 'x');
async function nsLoad() {
  if (!isDemo()) try { const r = await Remote.list('notif_state', { select: 'key,read_at,dismissed_at' }); NS.map = Object.fromEntries(r.map(x => [x.key, x])); NS.remote = true; return; } catch { }
  NS.map = LS.get(nsLocal(), {}); NS.remote = false;
}
async function nsSet(keys, patch) {
  if (!keys.length) return;
  keys.forEach(k => { NS.map[k] = { ...(NS.map[k] || {}), key: k, ...patch }; });
  if (NS.remote) {
    try { await Remote.req('/rest/v1/notif_state?on_conflict=user_id,key', { method: 'POST', body: keys.map(k => ({ key: k, read_at: NS.map[k].read_at || null, dismissed_at: NS.map[k].dismissed_at || null })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); return; }
    catch { NS.remote = false; }
  }
  LS.set(nsLocal(), NS.map);
}
const nUnread = () => NOTIF.items.filter(n => !NS.map[n.k]?.read_at);
function bellDot() {
  const b = document.getElementById('bellbtn'); if (!b) return;
  b.querySelector('.dot')?.remove(); const n = nUnread().length;
  if (n) b.insertAdjacentHTML('beforeend', `<span class="dot">${n > 9 ? '9+' : n}</span>`);
}
function notifBody(novos) {
  const lidos = NOTIF.items.filter(n => NS.map[n.k]?.read_at).length;
  if (!NOTIF.items.length) return html`<div class="empty small">Nada pendente por aqui.</div>`;
  return html`<div class="row between" style="padding:4px 8px 8px;border-bottom:1px solid var(--line);margin-bottom:4px"><b class="small">Avisos (${NOTIF.items.length})</b>${lidos ? html`<button class="btn sm ghost" style="width:auto;padding:4px 8px" data-act="notifClearRead">${icon('trash', 'small')} Apagar lidos (${lidos})</button>` : ''}</div>
    ${NOTIF.items.map(n => html`<div class="row" style="gap:0;flex-wrap:nowrap;align-items:stretch"><a href="${n.h}" data-k="${n.k}" style="flex:1;min-width:0${novos.has(n.k) ? ';background:var(--brand-50)' : ''}">${icon(n.ic)}<span><b class="small">${n.t}</b>${novos.has(n.k) ? html` <span class="pill accent" style="font-size:.62rem;padding:1px 6px">novo</span>` : ''}<br><span class="tiny muted">${n.s}</span></span></a><button style="width:36px;flex:none;justify-content:center;color:var(--ink-2)" data-act="notifDel" data-k="${n.k}" title="Apagar este aviso" aria-label="Apagar este aviso">${icon('x', 'small')}</button></div>`)}`;
}
act('openNotif', el => {
  const aberto = el.parentElement.querySelector('.menu-pop.float');
  document.querySelectorAll('.menu-pop.float').forEach(m => m.remove());
  if (aberto) return; /* segundo clique no sino fecha */
  const p = document.createElement('div'); p.className = 'menu-pop float'; p.id = 'notifpop'; p.style.minWidth = '320px'; p.style.maxWidth = '92vw';
  const novos = new Set(nUnread().map(n => n.k)); p.dataset.novos = [...novos].join('|');
  p.innerHTML = fv(notifBody(novos));
  p.style.maxHeight = '70vh'; p.style.overflowY = 'auto';
  p.addEventListener('click', e => { if (e.target.closest('a')) p.remove(); });
  el.parentElement.appendChild(p);
  /* abriu e viu: o que estava novo passa a contar como lido (some o número do sino) */
  const now = new Date().toISOString();
  nsSet([...novos], { read_at: now }).then(bellDot);
});
const notifRefresh = () => { const p = document.getElementById('notifpop'); if (p) p.innerHTML = fv(notifBody(new Set((p.dataset.novos || '').split('|').filter(Boolean)))); bellDot(); };
act('notifDel', async el => {
  const k = el.dataset.k; const now = new Date().toISOString();
  NOTIF.items = NOTIF.items.filter(n => n.k !== k); notifRefresh();
  await nsSet([k], { read_at: NS.map[k]?.read_at || now, dismissed_at: now });
});
act('notifClearRead', async () => {
  const ks = NOTIF.items.filter(n => NS.map[n.k]?.read_at).map(n => n.k); if (!ks.length) return;
  NOTIF.items = NOTIF.items.filter(n => !ks.includes(n.k)); notifRefresh();
  await nsSet(ks, { dismissed_at: new Date().toISOString() }); toast(ks.length === 1 ? '1 aviso apagado.' : `${ks.length} avisos apagados.`, 'ok');
});

/* busca global de pacientes */
act('globalSearch', () => {
  modal('Buscar paciente', html`<div class="search">${icon('search')}<input class="in" placeholder="Nome, CPF ou telefone" data-input="gsearch" autocomplete="off"></div><div id="gsres" class="list" style="margin-top:10px"></div>`);
});
let gsT;
onInput('gsearch', el => {
  clearTimeout(gsT); gsT = setTimeout(async () => {
    const q = el.value.trim(); const box = document.getElementById('gsres'); if (!box) return;
    if (q.length < 2) { box.innerHTML = ''; return; }
    const rows = await searchPatients(q);
    box.innerHTML = fv(rows.length ? rows.map(p => html`<a class="li" href="#/paciente/${p.id}" data-act="closeModalNav"><span class="avatar">${initials(p.name)}</span><span class="grow"><span class="t">${p.name}</span><span class="tiny muted">${p.birth_date ? age(p.birth_date) + ' anos · ' : ''}${fPhone(p.phone)}</span></span></a>`) : html`<div class="empty small">Nenhum paciente encontrado.</div>`);
  }, 220);
});
act('closeModalNav', el => { closeModal(); location.hash = el.getAttribute('href'); });
async function searchPatients(q, limit = 12) {
  const d = onlyDigits(q);
  if (d.length >= 4) {
    const [a, b] = await Promise.all([db.list('patients', { ilike: { cpf: `*${d}*` }, limit }), db.list('patients', { ilike: { phone: `*${d}*` }, limit })]);
    const m = new Map([...a, ...b].map(p => [p.id, p])); return [...m.values()];
  }
  return db.list('patients', { ilike: { name: `*${q}*` }, order: 'name', limit });
}

/* ---------- login / cadastro ---------- */
const SU = { type: 'paciente', code: '' };
const SHOW_DEMO = () => /[?&]demo\b/.test(location.search) || !(CFG.url && CFG.key);
function renderAuth(mode = 'login', notice = '') {
  const app = document.getElementById('app');
  const remoteOk = !!(CFG.url && CFG.key);
  const t = SU.type;
  app.innerHTML = fv(html`<div class="auth"><div class="card">
    <div class="brand"><span class="mark" role="img" aria-label="PEPMH"></span><div><h1>PEPMH</h1><div class="small muted">Prontuário, agenda e teleconsulta para dentistas, médicos e pacientes</div></div></div>
    ${notice ? html`<div class="tip" role="status" style="margin-top:14px">${icon('check')}<span>${notice}</span></div>` : ''}
    <div class="seg" style="margin:18px 0 16px;width:100%"><button class="${mode === 'login' ? 'on' : ''}" style="flex:1" data-act="authLogin">Entrar</button><button class="${mode === 'signup' ? 'on' : ''}" style="flex:1" data-act="authSignup">Criar conta</button></div>
    ${mode === 'login' ? html`
      <form data-form="login" class="stack">
        <label class="f"><span>E-mail</span><input class="in" type="email" name="email" required autocomplete="email"></label>
        <label class="f"><span>Senha</span><input class="in" type="password" name="password" required autocomplete="current-password"></label>
        <button class="btn primary block" type="submit">Entrar</button>
        <button class="btn ghost block small" type="button" data-act="forgot">Esqueci minha senha</button>
      </form>${faceIdLoginButton()}` : html`
      <label class="f"><span>Quero…</span><select class="in" data-change="suType">
        <option value="paciente" ${t === 'paciente' ? 'selected' : ''}>Sou paciente</option>
        <option value="clinica" ${t === 'clinica' ? 'selected' : ''}>Sou médico(a) ou dentista</option>
        ${t === 'equipe' ? html`<option value="equipe" selected>Entrar na equipe da clínica (convite)</option>` : ''}</select></label>
      ${t === 'paciente' ? html`<form data-form="ptSignup" class="stack" style="margin-top:12px">
        ${SU.code ? html`<div class="tip">${icon('bulb')}<span>A clínica liberou seu acesso com o código <b>${SU.code}</b>. Confira e complete seus dados abaixo.</span></div><input type="hidden" name="patient_code" value="${SU.code}">`
        : SU.clinics === undefined ? html`<div class="loading">Carregando clínicas…</div>`
        : !SU.clinics.length ? html`<div class="pill warn" style="white-space:normal">Nenhuma clínica está recebendo cadastros online agora. Peça o link de cadastro à sua clínica.</div>`
        : html`<label class="f"><span>Clínica <i>*</i></span><select class="in" name="clinic_slug" required>${SU.clinics.length > 1 ? html`<option value="">Escolha a clínica</option>` : ''}${SU.clinics.map(c => html`<option value="${c.slug}">${c.name}${c.city ? ' · ' + c.city + (c.state ? '/' + c.state : '') : ''}</option>`)}</select></label>`}
        ${patientSignupFields()}
        <button class="btn primary block" type="submit" ${!SU.code && !(SU.clinics || []).length ? 'disabled' : ''}>Criar conta</button>
      </form>` : html`<form data-form="signup" class="stack" style="margin-top:12px"><input type="hidden" name="type" value="${t}">
        <label class="f"><span>Nome completo <i>*</i></span><input class="in" name="full_name" required autocomplete="name"></label>
        ${t === 'clinica' ? html`<label class="f"><span>Área</span><select class="in" name="profession"><option value="odontologia">Odontologia (CRO)</option><option value="medicina">Medicina (CRM)</option><option value="outra">Outra área da saúde</option></select></label>` : ''}
        ${t !== 'paciente' ? html`<div class="grid g2"><label class="f"><span>Nº do conselho</span><input class="in" name="council_number" inputmode="numeric"></label><label class="f"><span>UF</span><input class="in" name="council_uf" maxlength="2" style="text-transform:uppercase"></label></div>` : ''}
        ${t === 'clinica' ? html`<label class="f"><span>Nome do consultório/clínica <i>*</i></span><input class="in" name="clinic_name" required></label>` : ''}
        ${t === 'equipe' ? html`<label class="f"><span>Código do convite <i>*</i></span><input class="in" name="invite_code" required value="${SU.code}" style="text-transform:uppercase"></label>` : ''}
        <label class="f"><span>E-mail <i>*</i></span><input class="in" type="email" name="email" required autocomplete="email"></label>
        <label class="f"><span>Senha (mín. 6 caracteres) <i>*</i></span><input class="in" type="password" name="password" minlength="6" required autocomplete="new-password"></label>
        ${t === 'clinica' ? html`<div class="tip">${icon('bulb')}<span>Ao terminar o registro, você volta para a tela de entrada: a clínica nova fica <b>aguardando a aprovação do administrador master</b> e o acesso é liberado depois da aprovação, com este mesmo e-mail e senha.</span></div>` : ''}
        <button class="btn primary block" type="submit">Criar conta</button>
      </form>`}`}
    ${SHOW_DEMO() ? html`<div class="sep" style="height:1px;background:var(--line);margin:18px 0"></div>
    <div class="grid g2"><button class="btn" data-act="enterDemo" data-u="demo-user">${icon('sparkle')} Demo clínica</button><button class="btn" data-act="enterDemo" data-u="demo-patient">${icon('user')} Demo paciente</button></div>
    <a class="btn ghost block small" style="margin-top:6px" href="#/agendar/demonstracao" data-act="demoBookPage">${icon('globe')} Ver a página pública de agendamento (demo)</a>
    <p class="tiny muted" style="text-align:center;margin:10px 0 0">A demonstração usa pessoas fictícias e fica salva só neste navegador.</p>` : ''}
    ${!remoteOk ? html`<p class="tiny" style="color:var(--bad)">Servidor não configurado: apenas o modo demonstração está disponível.</p>` : ''}
  </div></div>`);
}
act('authLogin', () => renderAuth('login'));
act('authSignup', () => { renderAuth('signup'); if (SU.type === 'paciente' && SU.clinics === undefined) loadSignupClinics(); });
onInput('suType', el => { SU.type = el.value; renderAuth('signup'); if (SU.type === 'paciente' && SU.clinics === undefined) loadSignupClinics(); });
async function loadSignupClinics() {
  try { SU.clinics = isDemo() || !(CFG.url && CFG.key) ? [] : (await db.rpc('public_clinic_list', {})) || []; } catch { SU.clinics = []; }
  if (SU.type === 'paciente' && document.querySelector('[data-form=ptSignup]')) renderAuth('signup');
}
onForm('ptSignup', async d => {
  const slug = d.clinic_slug || null;
  if (!d.patient_code && !slug) throw new Error('Escolha a clínica.');
  const meta = patientSignupMeta(d, slug, 'cadastro');
  if (d.patient_code) { meta.patient_code = d.patient_code.toUpperCase(); delete meta.book_slug; }
  const ok = await Auth.signUp(d.email.trim(), d.password, meta);
  if (ok) { await boot(); return; }
  renderAuth('login'); toast('Conta criada! Abra o e-mail de confirmação que enviamos e depois entre aqui.', 'ok');
});
act('enterDemo', async el => { LS.set('pepmh_mode', 'demo'); LS.set('pepmh_demo_user', el.dataset.u); Demo.load(); location.hash = '#/'; await boot(); });
act('demoBookPage', () => { LS.set('pepmh_mode', 'demo'); LS.del('pepmh_demo_user'); Demo.load(); location.hash = '#/agendar/demonstracao'; });
onForm('login', async d => {
  try { await Auth.signIn(d.email, d.password); }
  catch (e) { if (e.guard) { modal(e.guard.locked ? 'Conta bloqueada' : 'Atenção: sua conta pode ser bloqueada', html`<p style="margin-top:0">${e.message}</p>`); return; } throw e; }
  await boot();
});
/* encerra a sessão neste navegador sem recarregar (registro de clínica nova volta para a tela de entrada) */
function clearSession() {
  const a = LS.get('pepmh_auth');
  if (a && !isDemo()) fetch(CFG.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + a.access_token } }).catch(() => { });
  LS.del('pepmh_auth'); LS.del('pepmh_mode'); LS.del('pepmh_demo_user'); S.clinic = null; S.me = null; S.master = false; S.suporte = false;
}
onForm('signup', async d => {
  const meta = { full_name: d.full_name };
  if (d.type === 'clinica') Object.assign(meta, { profession: d.profession, clinic_name: d.clinic_name, council_number: d.council_number, council_uf: (d.council_uf || '').toUpperCase() });
  if (d.type === 'equipe') Object.assign(meta, { invite_code: d.invite_code.toUpperCase(), council_number: d.council_number, council_uf: (d.council_uf || '').toUpperCase() });
  const ok = await Auth.signUp(d.email, d.password, meta);
  if (d.type === 'clinica') {
    /* clínica nova não entra direto: volta para a tela de entrada aguardando a aprovação do master */
    clearSession(); history.replaceState(null, '', location.pathname + '#/');
    renderAuth('login', 'Cadastro recebido! Sua clínica está aguardando a aprovação do administrador master.' + (ok ? '' : ' Confirme também o seu e-mail pelo link que enviamos.') + ' Assim que for aprovada, entre aqui com o e-mail e a senha que você acabou de criar.');
    return;
  }
  if (ok) { await boot(); return; }
  renderAuth('login'); toast('Conta criada! Abra o e-mail de confirmação que enviamos e depois entre aqui.', 'ok');
});
/* registro de clínica nova pelo link direto (#/register) */
pubRoute('/register', async () => {
  if (LS.get('pepmh_auth') || LS.get('pepmh_demo_user')) {
    return html`<div class="auth"><div class="card stack"><div class="brand"><span class="mark" role="img" aria-label="PEPMH"></span><h1>PEPMH</h1></div>
      <p style="margin:0">Este navegador já está conectado a uma conta. Para cadastrar uma clínica nova, saia primeiro: o registro cria uma conta nova, que volta para a tela de entrada aguardando a aprovação do administrador master.</p>
      <button class="btn primary" data-act="logoutToRegister">Sair e cadastrar clínica nova</button>
      <button class="btn ghost" data-act="stayLogged">Continuar como estou</button></div></div>`;
  }
  SU.type = 'clinica'; SU.code = ''; renderAuth('signup');
});
act('logoutToRegister', () => { clearSession(); SU.type = 'clinica'; SU.code = ''; renderAuth('signup'); });
act('forgot', async () => {
  const email = document.querySelector('[name=email]')?.value.trim();
  if (!email) return toast('Digite seu e-mail no campo acima primeiro.', 'bad');
  await Auth.recover(email); toast('Se o e-mail existir, enviamos um link para redefinir a senha.', 'ok');
});

/* links de convite (equipe) e de acesso (paciente) */
pubRoute('/convite/:code', async ({ code }) => {
  if (LS.get('pepmh_auth') && !isDemo()) return orphanScreen(html`Você recebeu um convite para entrar numa equipe.`, code.toUpperCase(), 'equipe');
  SU.type = 'equipe'; SU.code = code.toUpperCase(); history.replaceState(null, '', location.pathname + '#/'); renderAuth('signup');
});
pubRoute('/acesso/:code', async ({ code }) => {
  code = code.toUpperCase();
  if (LS.get('pepmh_auth') && !isDemo()) {
    // só oferece vincular se a conta aberta ainda não for de ninguém; senão o código seria gasto na conta errada
    let ctx = false; try { ctx = await loadContext(); } catch { }
    S.clinic = null;
    if (ctx === 'orphan') return orphanScreen(html`A clínica liberou seu acesso de paciente.`, code, 'paciente');
    if (ctx) return html`<div class="auth"><div class="card stack"><div class="brand"><span class="mark" role="img" aria-label="PEPMH"></span><h1>PEPMH</h1></div>
      <p style="margin:0">Este navegador está conectado com <b>${S.me?.full_name || 'outra conta'}</b>${S.mode === 'patient' ? ', que já é a conta de um paciente' : ', que é uma conta da equipe da clínica'}.</p>
      <p class="small muted" style="margin:0">O código <b>${code}</b> é para o paciente criar a própria conta. Cada paciente tem o seu login e vê só a própria ficha e as próprias consultas.</p>
      <button class="btn primary" data-act="logoutToCode" data-code="${code}">Sair e criar a conta do paciente</button>
      <button class="btn ghost" data-act="stayLogged">Continuar como estou</button></div></div>`;
    LS.del('pepmh_auth'); LS.del('pepmh_mode');
  }
  SU.type = 'paciente'; SU.code = code; history.replaceState(null, '', location.pathname + '#/'); renderAuth('signup');
});
act('logoutToCode', el => {
  const a = LS.get('pepmh_auth'); if (a) fetch(CFG.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + a.access_token } }).catch(() => { });
  LS.del('pepmh_auth'); LS.del('pepmh_mode'); location.hash = '#/acesso/' + el.dataset.code; location.reload();
});
act('stayLogged', () => { history.replaceState(null, '', location.pathname + '#/'); boot(); });
function orphanScreen(msg = '', code = '', kind = 'equipe') {
  return html`<div class="auth"><div class="card stack"><div class="brand"><span class="mark" role="img" aria-label="PEPMH"></span><h1>PEPMH</h1></div>
    <p style="margin:0">${msg || 'Sua conta ainda não está ligada a nenhuma clínica.'} Informe o código que você recebeu:</p>
    <form data-form="useCode" class="stack"><select class="in" name="kind"><option value="equipe" ${kind === 'equipe' ? 'selected' : ''}>Convite para a equipe</option><option value="paciente" ${kind === 'paciente' ? 'selected' : ''}>Código de acesso de paciente</option></select>
    <input class="in" name="code" required value="${code}" placeholder="Ex.: 7F3A9C21" style="text-transform:uppercase"><button class="btn primary" type="submit">Continuar</button></form>
    <button class="btn ghost" data-act="logout">Sair</button></div></div>`;
}
onForm('useCode', async d => { await db.rpc(d.kind === 'equipe' ? 'accept_invite' : 'link_patient_account', { p_code: d.code.toUpperCase() }); toast('Pronto! Acesso liberado.', 'ok'); location.hash = '#/'; S.clinic = null; await boot(); });

/* clínica nova ainda não aprovada tentando entrar: mensagem clara, sem travar (sair ou tentar de novo) */
function pendingClinicScreen(status) {
  const nome = S.pendingClinic?.name;
  const recusada = status === 'recusada';
  return html`<div class="auth"><div class="card stack"><div class="brand"><span class="mark" role="img" aria-label="PEPMH"></span><div><h1>${recusada ? 'Cadastro não aprovado' : 'Clínica aguardando aprovação'}</h1><div class="small muted">PEPMH</div></div></div>
    <p style="margin:0">${recusada
      ? html`O cadastro ${nome ? html`da clínica <b>${nome}</b>` : 'da sua clínica'} não foi aprovado pelo administrador master, por isso o acesso ainda não foi liberado. Se achar que foi engano, fale com o administrador master.`
      : html`O cadastro ${nome ? html`da clínica <b>${nome}</b>` : 'da sua clínica'} foi recebido e está <b>aguardando a aprovação do administrador master</b>. Assim que for aprovado, você entra aqui com o mesmo e-mail e a mesma senha — não precisa se cadastrar de novo.`}</p>
    ${recusada ? '' : html`<button class="btn primary" data-act="retryBoot">Já fui aprovado(a) — tentar entrar</button>`}
    <button class="btn ghost" data-act="logout">Sair</button></div></div>`;
}
act('retryBoot', async () => { S.clinic = null; S.pendingClinic = null; await boot(); });

async function boot() {
  const app = document.getElementById('app');
  // retorno do link de confirmação/recuperação do Supabase (#access_token=...)
  if (location.hash.includes('access_token=')) {
    const p = new URLSearchParams(location.hash.slice(1));
    Auth.store({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600, user: null });
    LS.set('pepmh_mode', 'remote');
    try { const u = await Remote.req('/auth/v1/user'); const a = LS.get('pepmh_auth'); a.user = u; LS.set('pepmh_auth', a); } catch { }
    const isRecovery = p.get('type') === 'recovery'; const back = new URLSearchParams(location.search).get('agendar');
    history.replaceState(null, '', location.pathname + (isRecovery ? '#/nova-senha' : back ? '#/agendar/' + back : '#/'));
    if (isRecovery) { await router(); return; }
  }
  const loggedIn = isDemo() ? !!LS.get('pepmh_demo_user') : !!LS.get('pepmh_auth');
  const h = (location.hash.slice(1) || '/').split('?')[0];
  if (!loggedIn) { S.clinic = null; await router(); return; }
  if (PUB.some(r => r.re.test(h)) && !h.startsWith('/agendar/')) { await router(); return; }
  app.innerHTML = '<div class="loading">Abrindo o PEPMH…</div>';
  try {
    const ctx = await loadContext();
    if (ctx === 'pendente' || ctx === 'recusada') {
      registrarAuditoria('login_falha', { motivo: ctx === 'recusada' ? 'cadastro_recusado' : 'aguardando_aprovacao', origem: 'entrar' });
      app.innerHTML = fv(pendingClinicScreen(ctx)); return;
    }
    if (ctx === 'orphan') { app.innerHTML = fv(orphanScreen()); return; }
    if (!ctx) { LS.del('pepmh_auth'); LS.del('pepmh_mode'); S.clinic = null; renderAuth(); return; }
  } catch (e) {
    if (isNetErr(e)) { app.innerHTML = fv(html`<div class="auth"><div class="card"><h2>Sem internet</h2><p class="muted">Este aparelho ainda não tem os dados da clínica guardados. Conecte-se uma vez à internet e abra o PEPMH: depois disso ele funciona mesmo sem conexão.</p><button class="btn primary" onclick="location.reload()">Tentar de novo</button></div></div>`); return; }
    LS.del('pepmh_auth'); S.clinic = null; renderAuth(); toast(e.message, 'bad'); return;
  }
  if (!isDemo() && LS.get('pepmh_auth')?.user?.user_metadata?.must_change_password) { location.hash = '#/nova-senha'; await router(); toast('Crie uma senha sua para continuar.', 'ok'); return; }
  if (S.mode === 'patient') { const pend = LS.get('pepmh_pending_book'); if (pend) { LS.del('pepmh_pending_book'); if (!location.hash.startsWith('#/agendar')) location.hash = '#/agendar'; } }
  document.getElementById('view') || (app.innerHTML = '');
  await router();
}

/* ---------- dados fictícios para a demonstração ---------- */
function seedDemo() {
  const C = 'demo-clinic', U = 'demo-user', M = 'demo-medico', now = new Date(), T = ymd(now);
  const id = () => uid(), ts = (d, h, m = 0) => { const x = startOfDay(d); x.setHours(h, m); return x.toISOString(); };
  const D = { clinics: [{ id: C, name: 'Clínica Integrada Bem-Estar', slug: 'demonstracao', public_booking: true, min_lead_hours: 2, booking_note: 'Consultas presenciais na Rua das Acácias, 120 ou online pelo Google Meet.', city: 'Campinas', state: 'SP', phone: '19999990000', address: 'Rua das Acácias, 120 – sala 4', email: 'contato@exemplo.com' }],
    clinic_members: [
      { clinic_id: C, user_id: U, role: 'owner', profession: 'odontologia', full_name: 'Dra. Camila Rezende', council: 'CRO', council_uf: 'SP', council_number: '000000', specialty: 'Clínica geral e estética', bio: 'Cirurgiã-dentista com foco em prevenção e estética.', meet_url: 'https://meet.google.com/abc-defg-hij', accepts_online: true, accepts_presencial: true, slot_min: 30, online_price: 120 },
      { clinic_id: C, user_id: M, role: 'dentista', profession: 'medicina', full_name: 'Dr. Paulo Menezes', council: 'CRM', council_uf: 'SP', council_number: '000000', specialty: 'Clínica médica', bio: 'Clínico geral. Atende adultos e idosos.', meet_url: 'https://meet.google.com/abc-defg-hij', accepts_online: true, accepts_presencial: true, slot_min: 30, online_price: 200 },
      { clinic_id: C, user_id: 'demo-sec', role: 'secretaria', profession: 'outra', full_name: 'Júlia Prates', accepts_online: false, accepts_presencial: false, slot_min: 30 }] };
  const w = (t, rows) => (D[t] = rows.map(r => ({ id: id(), clinic_id: C, created_at: new Date().toISOString(), ...r })));
  w('insurances', [{ name: 'Particular', discount_pct: 0, active: true }, { name: 'OdontoPlus (fictício)', ans_code: '000001', discount_pct: 15, active: true }, { name: 'SaúdeVida (fictício)', ans_code: '000002', discount_pct: 20, active: true }]);
  const ins = D.insurances;
  w('procedures', [['Consulta / Avaliação', 'Clínica geral', 30, 5, 150], ['Teleconsulta odontológica', 'Clínica geral', 30, 0, 120], ['Profilaxia e raspagem supragengival', 'Periodontia', 45, 25, 220], ['Restauração em resina – 1 face', 'Dentística', 40, 35, 250], ['Restauração em resina – 2 faces', 'Dentística', 50, 45, 320], ['Exodontia simples', 'Cirurgia', 40, 30, 280], ['Tratamento endodôntico – unirradicular', 'Endodontia', 60, 60, 750], ['Clareamento de consultório', 'Estética', 90, 180, 900], ['Coroa cerâmica', 'Prótese', 60, 450, 1800], ['Consulta médica', 'Clínica médica', 30, 0, 250], ['Teleconsulta médica', 'Clínica médica', 30, 0, 200], ['Eletrocardiograma', 'Exames', 20, 15, 120]]
    .map(([name, category, duration_min, material_cost, price]) => ({ name, category, duration_min, material_cost, hour_cost: 120, tax_pct: 6, margin_pct: 30, price, active: true })));
  const P = D.procedures;
  const people = [['Mariana Duarte Lopes', '1991-03-14', 'F', '11987650001', ['ortodontia']], ['Carlos Henrique Prado', '1978-11-02', 'M', '11987650002', []], ['Beatriz Nogueira Sá', '2001-07-21', 'F', '11987650003', ['estética']], ['Rafael Antunes Mota', '1985-05-09', 'M', '11987650004', []], ['Luíza Fontes Barreto', '1969-' + T.slice(5), 'F', '11987650005', ['prótese']], ['Tiago Ramalho Costa', '1996-01-30', 'M', '11987650006', []], ['Helena Castro Vidal', '2015-09-12', 'F', '11987650007', ['infantil']], ['Otávio Siqueira Lima', '1958-12-03', 'M', '11987650008', ['hipertenso']]];
  w('patients', people.map(([name, birth_date, sex, phone, tags], i) => ({ record_number: i + 1, name, birth_date, sex, phone, email: i === 0 ? 'mariana@exemplo.com' : '', city: 'Campinas', state: 'SP', insurance_id: ins[i % 3].id, tags, active: true, origin: ['Indicação', 'Instagram', 'Google'][i % 3], alerts: i === 7 ? 'Hipertensão controlada – aferir PA antes de anestesia' : (i === 3 ? 'Alergia a penicilina' : null), guardian_name: i === 6 ? 'Paula Castro (mãe)' : null, user_id: i === 0 ? 'demo-patient' : null })));
  const pt = D.patients;
  const appts = []; const st = ['confirmado', 'agendado', 'atendido'];
  [[0, 8, 0, U], [0, 9, 0, M], [0, 10, 30, U], [0, 14, 0, M], [0, 15, 30, U], [1, 9, 0, U], [1, 11, 0, M], [2, 8, 30, U], [3, 16, 0, M], [-1, 9, 0, U], [-1, 10, 0, U], [-3, 14, 0, M]].forEach(([dd, h, m, pro], i) => {
    const s = new Date(ts(addDays(now, dd), h, m)); const e = new Date(s.getTime() + 30 * 60000); const online = i % 4 === 1;
    appts.push({ patient_id: pt[i % pt.length].id, professional_id: pro, starts_at: s.toISOString(), ends_at: e.toISOString(), status: dd < 0 ? (i === 10 ? 'faltou' : 'atendido') : (dd === 0 && h < 10 ? st[i % 2] : 'agendado'), kind: online ? 'teleconsulta' : ['consulta', 'retorno', 'procedimento'][i % 3], modality: online ? 'online' : 'presencial', meeting_url: online ? 'https://meet.google.com/abc-defg-hij' : null, tele_consent_at: online ? s.toISOString() : null, booked_by_patient: online, title: null, notes: '' });
  });
  appts.push({ patient_id: pt[0].id, professional_id: M, starts_at: ts(addDays(now, 2), 10), ends_at: ts(addDays(now, 2), 10, 30), status: 'agendado', kind: 'teleconsulta', modality: 'online', meeting_url: 'https://meet.google.com/abc-defg-hij', tele_consent_at: new Date().toISOString(), booked_by_patient: true, reason: 'Check-up e renovação de receita' });
  w('appointments', appts);
  w('availability', [U, M].flatMap(pro => [1, 2, 3, 4, 5].flatMap(wd => [{ professional_id: pro, weekday: wd, start_time: '08:00', end_time: '12:00', modality: 'ambos' }, { professional_id: pro, weekday: wd, start_time: '14:00', end_time: '18:00', modality: pro === M ? 'online' : 'presencial' }])).concat([{ professional_id: U, weekday: 6, start_time: '08:00', end_time: '12:00', modality: 'online' }]));
  w('appointment_requests', [{ patient_id: pt[2].id, preferred_date: ymd(addDays(now, 3)), period: 'tarde', reason: 'Sensibilidade nos dentes ao tomar gelado', status: 'pendente' }]);
  w('anamneses', [{ patient_id: pt[7].id, created_by: U, data: { queixa: 'Sensibilidade ao frio no lado direito', hipertensao: true, diabetes: false, cardiopatia: false, alergias: 'Nenhuma conhecida', medicamentos: 'Losartana 50 mg', gestante: false, fumante: false, sangramento: false, anestesia_reacao: false, observacoes: '' } }]);
  w('vitals', [{ patient_id: pt[7].id, measured_at: ts(addDays(now, -3), 14), pa_sis: 138, pa_dia: 86, fc: 74, spo2: 97, temp: 36.4, peso: 82, altura: 1.74, created_by: M }]);
  w('evolutions', [{ patient_id: pt[0].id, professional_id: U, professional_name: 'Dra. Camila Rezende', chief_complaint: 'Avaliação de rotina', content: 'Exame clínico sem alterações em tecidos moles. Biofilme visível em região de molares inferiores. Orientada técnica de escovação e uso de fio dental. Solicitada radiografia panorâmica.', created_at: ts(addDays(now, -20), 9) },
    { patient_id: pt[0].id, professional_id: U, professional_name: 'Dra. Camila Rezende', chief_complaint: 'Restauração', content: 'Restauração em resina composta (A2) no 36, face oclusal, sob isolamento absoluto. Ajuste oclusal realizado. Paciente sem queixas.', created_at: ts(addDays(now, -6), 10) }]);
  w('odontogram', [{ patient_id: pt[0].id, tooth: 36, faces: ['O'], condition: 'Restauração', status: 'realizado' }, { patient_id: pt[0].id, tooth: 46, faces: ['O', 'D'], condition: 'Cárie', status: 'a_realizar' }, { patient_id: pt[0].id, tooth: 18, faces: [], condition: 'Ausente', status: 'existente' }, { patient_id: pt[0].id, tooth: 25, faces: [], condition: 'Canal (endodontia)', status: 'a_realizar' }]);
  const plan = { id: id(), clinic_id: C, patient_id: pt[0].id, title: 'Plano inicial', status: 'aprovado', discount: 50, payment_terms: '3x no cartão', created_at: ts(addDays(now, -20), 9) };
  D.treatment_plans = [plan];
  w('treatment_items', [{ plan_id: plan.id, procedure_id: P[3].id, description: P[3].name, tooth: 36, faces: ['O'], price: 250, status: 'realizado', done_at: ts(addDays(now, -6), 10) }, { plan_id: plan.id, procedure_id: P[4].id, description: P[4].name, tooth: 46, faces: ['O', 'D'], price: 320, status: 'pendente' }, { plan_id: plan.id, procedure_id: P[6].id, description: P[6].name, tooth: 25, faces: [], price: 750, status: 'pendente' }]);
  w('documents', [{ patient_id: pt[0].id, professional_id: U, professional_name: 'Dra. Camila Rezende', doc_type: 'receituario', rx_type: 'simples', content: '<p><b>Uso oral</b></p><p>1. Dipirona sódica 500 mg ———— 12 comprimidos<br>Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias.</p>', no_date: false, created_at: ts(addDays(now, -6), 10, 30), released_at: ts(addDays(now, -6), 10, 35) }]);
  w('document_templates', [{ doc_type: 'receituario', title: 'Analgesia pós-exodontia', content: '<p><b>Uso oral</b></p><p>1. Dipirona sódica 500 mg ———— 12 comprimidos<br>Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias.</p>' }, { doc_type: 'receituario', title: 'Bochecho com clorexidina', content: '<p><b>Uso tópico</b></p><p>1. Digluconato de clorexidina 0,12% ———— 1 frasco<br>Bochechar 15 mL por 1 minuto, de 12 em 12 horas, por 7 dias. Não engolir.</p>' }, { doc_type: 'atestado', title: 'Atestado de comparecimento', content: '<p>Atesto, para os devidos fins, que o(a) paciente <b>{paciente}</b> esteve sob atendimento nesta data, no período das ____ às ____ horas.</p>' }, { doc_type: 'exames', title: 'Exames laboratoriais de rotina', content: '<p>Solicito:</p><ul><li>Hemograma completo</li><li>Glicemia de jejum</li><li>Colesterol total e frações</li><li>Creatinina</li></ul>' }]);
  const fin = []; for (let i = 0; i < 14; i++) { const d = ymd(addDays(now, -i * 2)); fin.push({ kind: 'receita', description: `Atendimento – ${pt[i % pt.length].name.split(' ')[0]}`, category: 'Procedimentos', amount: [150, 250, 320, 220, 750][i % 5], due_date: d, paid_at: i % 4 === 0 && i < 3 ? null : d, method: ['pix', 'cartao_credito', 'dinheiro'][i % 3], patient_id: pt[i % pt.length].id }); }
  fin.push({ kind: 'receita', description: 'Plano de tratamento – parcela 2/3', category: 'Procedimentos', amount: 340, due_date: ymd(addDays(now, 20)), paid_at: null, method: 'cartao_credito', patient_id: pt[0].id, plan_id: plan.id });
  fin.push({ kind: 'despesa', description: 'Aluguel da sala', category: 'Aluguel', amount: 2200, due_date: T.slice(0, 8) + '05', paid_at: T.slice(0, 8) + '05', method: 'boleto' }, { kind: 'despesa', description: 'Dental – resinas e anestésicos', category: 'Materiais', amount: 640, due_date: ymd(addDays(now, -3)), paid_at: ymd(addDays(now, -3)), method: 'pix' }, { kind: 'despesa', description: 'Laboratório de prótese', category: 'Laboratório', amount: 480, due_date: ymd(addDays(now, 5)), paid_at: null, method: 'boleto' }, { kind: 'despesa', description: 'Internet e telefone', category: 'Contas', amount: 160, due_date: ymd(addDays(now, 8)), paid_at: null, method: 'boleto' });
  w('finance_entries', fin);
  w('stock_items', [['Resina composta A2', 'Dentística', 'seringa', 6, 3, 89.9], ['Anestésico lidocaína 2% c/ epinefrina', 'Anestesia', 'tubete', 40, 50, 2.1], ['Luvas de procedimento M', 'EPI', 'caixa', 4, 2, 32], ['Sugador descartável', 'Descartáveis', 'pacote', 1, 2, 14.5], ['Ácido fosfórico 37%', 'Dentística', 'seringa', 5, 2, 12], ['Agulha gengival curta 30G', 'Anestesia', 'caixa', 2, 1, 48]].map(([name, category, unit, quantity, min_quantity, unit_cost]) => ({ name, category, unit, quantity, min_quantity, unit_cost, supplier: 'Dental Exemplo' })));
  w('stock_movements', []);
  w('crm_leads', [{ name: 'Fernanda Lacerda', phone: '11987650101', source: 'Instagram', stage: 'novo', interest: 'Clareamento', value: 900 }, { name: 'Jorge Matias', phone: '11987650102', source: 'Google', stage: 'avaliacao', interest: 'Implante', value: 3500 }, { name: 'Patrícia Moura', phone: '11987650103', source: 'Indicação', stage: 'orcamento', interest: 'Facetas em resina', value: 2400 }, { name: 'Diego Pires', phone: '11987650104', source: 'WhatsApp', stage: 'contato', interest: 'Canal', value: 750 }]);
  w('campaigns', []); w('clinic_invites', []);
  w('return_alerts', [{ patient_id: pt[1].id, due_date: T, reason: 'Profilaxia semestral', done: false }, { patient_id: pt[0].id, due_date: ymd(addDays(now, 5)), reason: 'Controle pós-restauração', done: false }]);
  /* Pré-natal: uma gestação de risco habitual (26 sem) e uma de alto risco (35 sem) com PA elevada */
  const dum1 = ymd(addDays(now, -26 * 7)), dum2 = ymd(addDays(now, -35 * 7 - 2));
  const ck1 = Object.fromEntries(['t1_hemo', 't1_abo', 't1_glic', 't1_eas', 't1_urocult', 't1_hiv', 't1_vdrl', 't1_hbsag', 't1_hcv', 't1_toxo', 't1_rub', 't1_usg', 't2_morfo', 'v_hepb', 'v_flu', 'v_dtpa'].map((k, i) => [k, { data: ymd(addDays(parseYmd(dum1), (k === 't2_morfo' ? 21 : k === 'v_dtpa' ? 22 : k === 't1_usg' ? 12 : 9) * 7 + i)), resultado: k === 't1_abo' ? 'O positivo' : k === 't1_toxo' ? 'IgG reagente, IgM não reagente (imune)' : k.startsWith('v_') ? 'Dose aplicada' : 'Normal' }]));
  const ck2 = Object.fromEntries(['t1_hemo', 't1_abo', 't1_coombs', 't1_glic', 't1_eas', 't1_urocult', 't1_hiv', 't1_vdrl', 't1_hbsag', 't1_toxo', 't1_usg', 't2_totg', 't2_morfo', 't2_coombs', 't3_hemo', 't3_hiv', 't3_vdrl', 'v_dtpa', 'v_antid'].map((k, i) => [k, { data: ymd(addDays(parseYmd(dum2), (k.startsWith('t1') ? 10 : k === 'v_antid' ? 28 : k.startsWith('t2') ? 25 : 30) * 7 + i)), resultado: k === 't1_abo' ? 'A negativo' : k.includes('coombs') ? 'Negativo' : k.startsWith('v_') ? 'Dose aplicada' : 'Normal' }]));
  const g1 = { id: id(), clinic_id: C, patient_id: pt[2].id, dum: dum1, usg_data: ymd(addDays(parseYmd(dum1), 12 * 7 + 3)), usg_ig_semanas: 12, usg_ig_dias: 3, gesta: 1, para: 0, abortos: 0, cesareas: 0, tipo_sanguineo: 'O', fator_rh: 'positivo', peso_pre: 58, altura: 1.64, risco: 'habitual', fatores_risco: [], status: 'ativa', checklist: ck1, created_at: ts(addDays(parseYmd(dum1), 9 * 7), 9) };
  const g2 = { id: id(), clinic_id: C, patient_id: pt[0].id, dum: dum2, gesta: 3, para: 1, abortos: 1, cesareas: 1, tipo_sanguineo: 'A', fator_rh: 'negativo', peso_pre: 74, altura: 1.6, risco: 'alto', fatores_risco: ['Cesárea anterior', 'Pré-eclâmpsia em gestação anterior', 'Isoimunização Rh'], status: 'ativa', checklist: ck2, observacoes: 'Em uso de AAS 100 mg/dia desde 12 semanas e cálcio 1 g/dia (prevenção de pré-eclâmpsia).', created_at: ts(addDays(parseYmd(dum2), 8 * 7), 9) };
  D.prenatal_pregnancies = [g1, g2];
  const pv = (g, sem, peso, pa, au, bcf, extra = {}) => ({ pregnancy_id: g.id, patient_id: g.patient_id, data: ymd(addDays(parseYmd(g.dum), sem * 7 + 1)), peso, pa_sis: pa[0], pa_dia: pa[1], altura_uterina: au, bcf, edema: 'ausente', mov_fetal: sem >= 20 ? true : null, professional_id: M, professional_name: 'Dr. Paulo Menezes', ...extra });
  w('prenatal_visits', [pv(g1, 9, 58.5, [108, 68], null, null, { queixas: 'Náuseas pela manhã', conduta: 'Ácido fólico 0,4 mg/dia. Pedidos exames do 1º trimestre. Orientada alimentação fracionada.' }), pv(g1, 14, 59.4, [110, 70], 14, 152, { conduta: 'Exames do 1º trimestre normais. Translucência nucal normal.' }), pv(g1, 18, 61, [112, 70], 18, 148, { conduta: 'Iniciado sulfato ferroso 40 mg de ferro elementar/dia.' }), pv(g1, 22, 62.8, [110, 72], 22, 144, { apresentacao: '', conduta: 'Morfológico sem alterações. Vacina dTpa aplicada.' }), pv(g1, 25, 64, [114, 74], 25, 140, { conduta: 'Solicitado TOTG 75 g.' }),
    pv(g2, 8, 74.5, [118, 76], null, null, { conduta: 'Gestação de alto risco: encaminhada ao pré-natal de alto risco. AAS 100 mg e cálcio a partir de 12 sem.' }), pv(g2, 16, 76, [120, 78], 16, 150), pv(g2, 24, 78.2, [124, 80], 24, 146), pv(g2, 28, 79.5, [126, 82], 28, 142, { conduta: 'Imunoglobulina anti-D aplicada (Coombs indireto negativo).' }), pv(g2, 32, 81, [130, 84], 32, 140, { apresentacao: 'Cefálica' }),
    pv(g2, 35, 82.6, [142, 92], 34, 138, { edema: '++', apresentacao: 'Cefálica', queixas: 'Inchaço nos pés, sem cefaleia ou alterações visuais', conduta: 'PA elevada: solicitados proteinúria (relação proteína/creatinina), hemograma com plaquetas, TGO/TGP, creatinina e DHL. Reavaliar em 48 h.' })]);
  w('ideas', [{ author_name: 'Dra. Camila Rezende', text: 'Enviar lembrete automático de retorno 6 meses após a profilaxia', votes: 3, status: 'nova' }]);
  return D;
}
