/* ===== Início, Agenda, Pacientes ===== */
const STATUS = { agendado: ['Agendado', 'gray'], confirmado: ['Confirmado', 'ok'], em_atendimento: ['Em andamento', 'warn'], atendido: ['Consulta finalizada', ''], faltou: ['Faltou', 'bad'], cancelado: ['Cancelado', 'bad'] };
/* consulta com valor (online): antes de começar só fica "Confirmado" depois que a clínica confirma o comprovante dos 50% (ou o master/médico confirma o pagamento integral) */
const AG_PAG = ['Aguardando confirmação de pagamento', 'warn'];
/* master (owner) ou médico confirma a consulta sem os 50%: entende-se que o paciente pagou o valor completo */
const canPayFull = () => isClinical() || isDemo();
async function markPaidFull(a) {
  const recs = await db.list('payment_receipts', { eq: { appointment_id: a.id, status: 'confirmado' } }).catch(() => []);
  const rest = Math.round((+a.fee - sum(recs, r => +r.amount || 0)) * 100) / 100;
  await db.update('appointments', a.id, { paid_full_at: new Date().toISOString(), paid_full_by: isDemo() ? null : Auth.userId(), status: 'confirmado' });
  if (rest > 0) await db.insert('finance_entries', { kind: 'receita', description: `Consulta online – pagamento integral confirmado (${fDate(a.starts_at)} ${fTime(a.starts_at)})`, amount: rest, due_date: ymd(new Date()), paid_at: ymd(new Date()), category: 'Procedimentos', patient_id: a.patient_id });
}
const paidHalfLocal = async a => sum(await db.list('payment_receipts', { eq: { appointment_id: a.id, status: 'confirmado' } }).catch(() => []), r => +r.amount || 0) >= +a.fee / 2 - 0.005;
const apptLabel = a => a && +a.fee > 0 && a.status === 'agendado' ? AG_PAG : STATUS[a?.status] || [a?.status || '', ''];
const START_EARLY_MIN = 30; /* "Em andamento" só quando o atendimento começa: no máximo 30 min antes do horário */
const KINDS = { consulta: 'Consulta', teleconsulta: 'Teleconsulta (online)', avaliacao: 'Avaliação', retorno: 'Retorno', procedimento: 'Procedimento', urgencia: 'Urgência', manutencao: 'Manutenção' };
const statusPill = s => html`<span class="pill ${STATUS[s]?.[1] || ''}">${STATUS[s]?.[0] || s}</span>`;
const apPill = a => { if (a && a.approval === 'pendente' && !['cancelado', 'faltou'].includes(a.status)) return html`<span class="pill warn">aguardando aprovação</span>`; const [l, c] = apptLabel(a); return html`<span class="pill ${c}">${l}</span>`; };
async function patientMap(ids) {
  const u = [...new Set(ids.filter(Boolean))]; if (!u.length) return {};
  const rows = await db.list('patients', { in: { id: u }, select: 'id,name,phone,birth_date,insurance_id' });
  return Object.fromEntries(rows.map(p => [p.id, p]));
}
const confirmMsg = (p, a) => `Olá, ${p.name.split(' ')[0]}! Aqui é do ${S.clinic.name}. Passando para confirmar sua consulta em ${fDate(a.starts_at)} às ${fTime(a.starts_at)}. Podemos confirmar?${a.modality === 'online' && a.meeting_url ? ` A consulta será online, pelo Google Meet: ${a.meeting_url}` : ''}`;

/* ---------- INÍCIO ---------- */
route('/', async () => {
  const now = new Date(), t0 = startOfDay(now), t1 = addDays(t0, 1), m0 = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
  const [today, fin, newPats, rets] = await Promise.all([
    db.list('appointments', { gte: { starts_at: t0.toISOString() }, lt: { starts_at: t1.toISOString() }, order: 'starts_at' }),
    db.list('finance_entries', { gte: { due_date: m0 }, lte: { due_date: ymd(addDays(now, 60)) } }),
    db.list('patients', { gte: { created_at: new Date(now.getFullYear(), now.getMonth(), 1).toISOString() }, select: 'id' }),
    db.list('return_alerts', { eq: { done: false }, lte: { due_date: ymd(addDays(now, 7)) }, order: 'due_date', limit: 6 }),
  ]);
  const pm = await patientMap([...today.map(a => a.patient_id), ...rets.map(r => r.patient_id)]);
  const active = today.filter(a => !['cancelado', 'faltou', 'atendido'].includes(a.status));
  const next = active.find(a => a.status === 'em_atendimento') || active.find(a => new Date(a.ends_at) >= now);
  const T = ymd(now), monthFin = fin.filter(f => f.due_date <= ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const recebido = sum(monthFin.filter(f => f.kind === 'receita' && f.paid_at), f => f.amount);
  const aReceber = sum(fin.filter(f => f.kind === 'receita' && !f.paid_at), f => f.amount);
  const despesas = sum(monthFin.filter(f => f.kind === 'despesa'), f => f.amount);
  const np = next && pm[next.patient_id];
  const q = [['#/agenda?novo=1', 'cal', 'Agendar paciente'], isClinical() ? ['#/prescrever', 'pill', 'Prescrever'] : ['#/solicitacoes', 'globe', 'Agendamentos online'], ['#/pacientes', 'clip', 'Abrir prontuário'], ...(isAdmin() ? [['#/financeiro?novo=despesa', 'receipt', 'Lançar despesa'], ['#/financeiro?novo=receita', 'money', 'Receber pagamento']] : [['#/minha-agenda', 'calme', 'Minha agenda'], ['#/solicitacoes', 'globe', 'Agendamentos online']]), ['#/marketing', 'chat', 'Falar com paciente']];
  return html`
  <div class="pagehead"><div><h1>Olá, ${(S.me.full_name || '').split(' ').slice(0, 2).join(' ') || 'bem-vindo(a)'}</h1><div class="muted small">${fLong(now)} · ${S.clinic.name}</div></div></div>
  <div class="quick">${q.map(([h, i, l]) => html`<a href="${h}">${icon(i)}<span>${l}</span></a>`)}</div>
  <div class="grid g2 collapse" style="margin-top:14px">
    <div class="card">
      <div class="row between"><h2>Próximo paciente</h2>${next ? apPill(next) : ''}</div>
      ${np ? html`<div class="row" style="margin:14px 0"><span class="avatar lg">${initials(np.name)}</span><div><div style="font-weight:700;font-size:1.05rem">${np.name}</div><div class="muted small">${fTime(next.starts_at)} – ${fTime(next.ends_at)} · ${KINDS[next.kind] || 'Consulta'}${np.birth_date ? ' · ' + age(np.birth_date) + ' anos' : ''}</div></div></div>
        <div class="row">${next.modality === 'online' && next.meeting_url ? (isClinical() ? html`<button class="btn accent" data-act="startTele" data-id="${next.id}">${icon('video')} Iniciar teleconsulta</button>` : html`<a class="btn accent" target="_blank" rel="noopener" href="${next.meeting_url}">${icon('video')} Link da teleconsulta</a>`) : ''}${next.status !== 'em_atendimento' ? html`<button class="btn primary" data-act="startAppt" data-id="${next.id}" data-p="${np.id}">${icon('check')} Iniciar atendimento</button>` : html`<a class="btn primary" href="#/paciente/${np.id}?tab=evolucao">${icon('clip')} Abrir prontuário</a><button class="btn" data-act="finishAppt" data-id="${next.id}">${icon('check')} Finalizar consulta</button>`}
        ${np.phone ? html`<a class="btn" target="_blank" rel="noopener" href="${waLink(np.phone, confirmMsg(np, next))}">${icon('wa')} WhatsApp</a>` : ''}</div>`
      : html`<div class="empty">${icon('user')}<div>Nenhum próximo paciente para hoje.</div><a class="btn sm" style="margin-top:10px" href="#/agenda?novo=1">Agendar</a></div>`}
    </div>
    <div class="grid g2">
      <div class="card kpi"><div class="l">Consultas hoje</div><div class="v">${active.length}</div><div class="tiny muted">${today.filter(a => a.status === 'confirmado').length} confirmadas</div></div>
      ${isAdmin() ? html`<div class="card kpi"><div class="l">Recebido no mês</div><div class="v" style="color:var(--ok)">${BRL(recebido)}</div></div>
      <div class="card kpi"><div class="l">A receber</div><div class="v">${BRL(aReceber)}</div></div>` : ''}
      <div class="card kpi"><div class="l">Novos pacientes</div><div class="v">${newPats.length}</div><div class="tiny muted">neste mês${isAdmin() ? ' · despesas ' + BRL(despesas) : ''}</div></div>
    </div>
  </div>
  <div class="grid g2 collapse" style="margin-top:14px">
    <div class="card"><div class="row between" style="margin-bottom:10px"><h2>Agenda de hoje</h2><a class="small" href="#/agenda">Ver agenda</a></div>
      ${today.length ? html`<div class="list">${today.map(a => html`<a class="li" href="#/paciente/${a.patient_id}"><b style="width:46px" class="small">${fTime(a.starts_at)}</b><span class="grow"><span class="t">${pm[a.patient_id]?.name || a.title || '—'}</span><span class="tiny muted">${KINDS[a.kind] || ''}</span></span>${apPill(a)}</a>`)}</div>` : html`<div class="empty small">Agenda livre hoje.</div>`}
    </div>
    <div class="card"><div class="row between" style="margin-bottom:10px"><h2>Retornos próximos</h2></div>
      ${rets.length ? html`<div class="list">${rets.map(r => html`<a class="li" href="#/paciente/${r.patient_id}?tab=retornos">${icon('alarm')}<span class="grow"><span class="t">${pm[r.patient_id]?.name || ''}</span><span class="tiny muted">${r.reason || 'Retorno'}</span></span><span class="pill ${r.due_date <= T ? 'warn' : 'gray'}">${r.due_date <= T ? 'Hoje/vencido' : fDate(r.due_date)}</span></a>`)}</div>` : html`<div class="empty small">Nenhum retorno nos próximos 7 dias.</div>`}
    </div>
  </div>`;
}, 'inicio');
async function canStartAppt(a) {
  const ini = new Date(a.starts_at);
  if (+ini - Date.now() <= START_EARLY_MIN * 60000) return true;
  return confirmBox(`Esta consulta está marcada para ${fDate(ini)} às ${fTime(ini)}. O status "Em andamento" só deve aparecer quando o atendimento começar de verdade. O paciente já está sendo atendido agora?`, 'Sim, começar agora');
}
act('startAppt', async el => { const a = await db.get('appointments', el.dataset.id); if (!(await canStartAppt(a))) return; await db.update('appointments', a.id, { status: 'em_atendimento' }); go(`#/paciente/${el.dataset.p}?tab=evolucao`); });
act('finishAppt', async el => {
  if (!(await confirmBox('Encerrar esta consulta? Ela passa a aparecer como "Consulta finalizada" e o paciente recebe a pesquisa de atendimento na área dele.', 'Finalizar consulta'))) return;
  await db.update('appointments', el.dataset.id, { status: 'atendido' }); closeModal(); toast('Consulta finalizada.', 'ok'); router();
});

/* ---------- seletor de paciente reutilizável ---------- */
function patientPicker(sel = null, { allowNew = true, required = true } = {}) {
  return html`<div class="rel"><div class="row" style="gap:6px;flex-wrap:nowrap"><input class="in" name="patient_name" placeholder="Digite o nome do paciente" autocomplete="off" data-input="ppick" value="${sel?.name || ''}" ${required ? 'required' : ''}>
  ${allowNew ? html`<span class="pill gray" id="ppnew" title="Será cadastrado como novo paciente" style="${sel ? 'display:none' : ''}">NOVO</span>` : ''}</div>
  <input type="hidden" name="patient_id" value="${sel?.id || ''}"><div class="dropdown hidden" id="ppdrop"></div></div>`;
}
let ppT;
onInput('ppick', el => {
  const form = el.closest('form'); form.querySelector('[name=patient_id]').value = ''; const nw = form.querySelector('#ppnew'); nw && (nw.style.display = '');
  clearTimeout(ppT); ppT = setTimeout(async () => {
    const dd = form.querySelector('#ppdrop'); const q = el.value.trim();
    if (q.length < 2) { dd.classList.add('hidden'); return; }
    const rows = await searchPatients(q, 8);
    dd.innerHTML = fv(rows.map(p => html`<button type="button" data-act="ppickSel" data-id="${p.id}" data-name="${p.name}">${p.name}${p.birth_date ? html` <span class="muted small">[${age(p.birth_date)}]</span>` : ''}</button>`));
    dd.classList.toggle('hidden', !rows.length);
  }, 200);
});
act('ppickSel', el => {
  const form = el.closest('form'); form.querySelector('[name=patient_id]').value = el.dataset.id; form.querySelector('[name=patient_name]').value = el.dataset.name;
  form.querySelector('#ppdrop').classList.add('hidden'); const nw = form.querySelector('#ppnew'); nw && (nw.style.display = 'none');
  if (form.id === 'rxform') db.get('patients', el.dataset.id).then(async p => { await loadAllergy(p); document.getElementById('rxallergy').innerHTML = fv(allergyBanner()); if (p.email && !form.email.value) form.email.value = p.email; if (p.phone && !form.phone.value) form.phone.value = fPhone(p.phone); });
});
async function resolvePatient(d, extra = {}) {
  if (d.patient_id) return d.patient_id;
  if (!d.patient_name || d.patient_name.length < 2) throw new Error('Informe o paciente.');
  const p = await db.insert('patients', { name: d.patient_name, phone: nz(extra.phone), email: nz(extra.email) });
  toast('Paciente novo cadastrado.', 'ok'); return p.id;
}

/* ---------- AGENDA ---------- */
function agendaPage(mine) {
  return async (_, q) => {
    registrarAuditoria('agenda_aberta', { tela: mine ? 'minha_agenda' : 'agenda', clinic_id: S.clinic?.id });
    const d = q.get('d') ? parseYmd(q.get('d')) : startOfDay(new Date()); const view = q.get('v') || (innerWidth > 900 ? 'semana' : 'dia');
    const pro = mine ? Auth.userId() : (q.get('pro') || '');
    const from = view === 'semana' ? addDays(d, -((d.getDay() + 6) % 7)) : d; const to = addDays(from, view === 'semana' ? 7 : 1);
    const qq = { gte: { starts_at: from.toISOString() }, lt: { starts_at: to.toISOString() }, order: 'starts_at' }; if (pro) qq.eq = { professional_id: pro };
    const [appts, evs] = await Promise.all([db.list('appointments', qq), loadEvents(from, to, pro)]); const pm = await patientMap(appts.map(a => a.patient_id));
    if (mine) gsyncMaybe().then(ch => { if (ch && location.hash.startsWith('#/minha-agenda')) router(); });
    const base = mine ? '#/minha-agenda' : '#/agenda'; const link = (dd, v = view) => `${base}?d=${ymd(dd)}&v=${v}${pro && !mine ? '&pro=' + pro : ''}`;
    const step = view === 'semana' ? 7 : 1;
    const card = a => { const p = pm[a.patient_id]; return html`<div class="appt ${a.status}" data-act="editAppt" data-id="${a.id}"><div class="grow" style="min-width:0"><div class="t">${a.modality === 'online' ? icon('video', 'small') : ''}${fTime(a.starts_at)} ${p?.name || a.title || 'Compromisso'}</div><div class="tiny muted">${KINDS[a.kind] || ''} · ${apptLabel(a)[0]}${S.members.length > 1 ? ' · ' + proName(a.professional_id) : ''}</div></div></div>`; };
    let body;
    if (view === 'semana') {
      body = html`<div class="week">${[...Array(7)].map((_, i) => { const day = addDays(from, i), k = ymd(day), list = appts.filter(a => ymd(a.starts_at) === k), el = evs.filter(e => ymd(e.starts_at) === k || (ymd(e.starts_at) < k && ymd(e.ends_at) >= k && fTime(e.ends_at) !== '00:00')); return html`<div class="day ${k === ymd(new Date()) ? 'today' : ''}"><h4 class="row between"><a href="${link(day, 'dia')}">${WD[day.getDay()].slice(0, 3)} ${pad(day.getDate())}/${pad(day.getMonth() + 1)}</a><button class="btn sm ghost" data-act="newAppt" data-date="${k}" data-time="08:00" aria-label="Novo">${icon('plus')}</button></h4>${[...list.map(a => [new Date(a.starts_at), card(a)]), ...el.map(e => [new Date(e.starts_at), evCard(e)])].sort((x, y) => x[0] - y[0]).map(x => x[1])}${!list.length && !el.length ? html`<div class="tiny muted">Livre</div>` : ''}</div>`; })}</div>`;
    } else {
      const slots = []; for (let h = 7; h < 21; h++) for (const m of [0, 30]) slots.push([h, m]); const dayEvs = evs.filter(e => new Date(e.starts_at) < addDays(d, 1) && new Date(e.ends_at) > d);
      body = html`${dayEvs.length ? html`<div class="stack" style="gap:6px;margin-bottom:10px">${dayEvs.map(evCard)}</div>` : ''}<div class="slots">${slots.map(([h, m]) => { const list = appts.filter(a => { const s = new Date(a.starts_at); return s.getHours() === h && (m === 0 ? s.getMinutes() < 30 : s.getMinutes() >= 30); }); return html`<div class="slot"><div class="h">${pad(h)}:${pad(m)}</div><div class="c">${list.map(card)}${!list.length ? html`<button class="add" data-act="newAppt" data-date="${ymd(d)}" data-time="${pad(h)}:${pad(m)}">+ agendar às ${pad(h)}:${pad(m)}</button>` : ''}</div></div>`; })}</div>`;
    }
    if (q.get('novo')) after(() => ACT.newAppt({ dataset: { date: ymd(d), time: '' } }));
    return html`<div class="pagehead"><h1>${mine ? 'Minha agenda' : 'Agenda'}</h1><div class="row"><a class="btn" href="#/horarios">${icon('lock')} Horários e bloqueios</a>${mine ? html`<button class="btn" data-act="managePlaces">${icon('building')} Locais</button><button class="btn" data-act="newEvent" data-date="${ymd(d)}">${icon('plus')} Compromisso externo</button>` : ''}<button class="btn primary" data-act="newAppt" data-date="${ymd(d)}" data-time="">${icon('plus')} Agendar</button></div></div>
    <div class="card" style="padding:10px;margin-bottom:12px"><div class="row between"><div class="row"><a class="btn sm" href="${link(addDays(d, -step))}" aria-label="Anterior">${icon('chevl')}</a><a class="btn sm" href="${link(new Date())}">Hoje</a><a class="btn sm" href="${link(addDays(d, step))}" aria-label="Próximo">${icon('chev')}</a>
      <input type="date" class="in" style="height:32px;width:auto" value="${ymd(d)}" data-change="agDate" data-base="${base}" data-v="${view}"><b class="small">${view === 'semana' ? `${fDate(from)} – ${fDate(addDays(to, -1))}` : fLong(d)}</b></div>
      <div class="row">${!mine && S.members.length > 1 ? html`<select class="in" style="height:32px;width:auto" data-change="agPro" data-d="${ymd(d)}" data-v="${view}"><option value="">Todos os profissionais</option>${S.members.map(m => html`<option value="${m.user_id}" ${pro === m.user_id ? 'selected' : ''}>${m.full_name}</option>`)}</select>` : ''}
      <div class="seg"><a class="${view === 'dia' ? 'on' : ''}" href="${link(d, 'dia')}">Dia</a><a class="${view === 'semana' ? 'on' : ''}" href="${link(d, 'semana')}">Semana</a></div></div></div></div>
    ${body}
    <div class="legend" style="margin-top:10px">${Object.entries(STATUS).map(([k, v]) => html`<span>${statusPill(k)}</span>`)}<span class="pill warn">${AG_PAG[0]}</span><span class="pill" style="background:#7c3aed14;color:#7c3aed">compromisso externo</span><span class="pill bad">agenda bloqueada</span><span class="pill gray">Google Agenda</span>${mine && !isDemo() && isOwner() ? html`<button class="btn sm ghost" data-act="gsyncNow">${icon('repeat')} Atualizar do Google</button>` : ''}</div>`;
  };
}
route('/agenda', agendaPage(false), 'agenda');
route('/minha-agenda', agendaPage(true), 'minha');
onInput('agDate', el => go(`${el.dataset.base}?d=${el.value}&v=${el.dataset.v}`));
onInput('agPro', el => go(`#/agenda?d=${el.dataset.d}&v=${el.dataset.v}${el.value ? '&pro=' + el.value : ''}`));

function apptForm(a = {}, p = null) {
  const s = a.starts_at ? new Date(a.starts_at) : null; const dur = a.starts_at ? Math.round((new Date(a.ends_at) - s) / 60000) : 45;
  return html`<form data-form="saveAppt" class="stack" id="apptform"><input type="hidden" name="id" value="${a.id || ''}"><input type="hidden" name="request_id" value="${a._request || ''}">
    <label class="f"><span>Paciente <i>*</i></span>${patientPicker(p)}</label>
    <div class="grid g3"><label class="f"><span>Data</span><input class="in" type="date" name="date" required value="${s ? ymd(s) : a._date || ymd(new Date())}"></label>
    <label class="f"><span>Início</span><input class="in" type="time" name="time" required step="300" value="${s ? fTime(s) : a._time || '08:00'}"></label>
    <label class="f"><span>Duração</span><select class="in" name="dur">${[15, 20, 30, 40, 45, 60, 90, 120, 180].map(m => html`<option value="${m}" ${m === dur ? 'selected' : ''}>${m} min</option>`)}</select></label></div>
    <div class="grid g3"><label class="f"><span>Tipo</span><select class="in" name="kind">${Object.entries(KINDS).map(([k, v]) => html`<option value="${k}" ${a.kind === k ? 'selected' : ''}>${v}</option>`)}</select></label>
    <label class="f"><span>Status</span><select class="in" name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${(a.status || 'agendado') === k ? 'selected' : ''}>${+a.fee > 0 && k === 'agendado' ? AG_PAG[0] : v[0]}</option>`)}</select>${+a.fee > 0 && ['agendado', 'confirmado'].includes(a.status || 'agendado') ? (a.paid_full_at ? html`<span class="tiny" style="color:var(--ok)">Pagamento integral (${BRL(a.fee)}) confirmado em ${fDT(a.paid_full_at)}${a.paid_full_by ? ' por ' + (proName(a.paid_full_by) || 'master') : ''}.${canPayFull() ? html` <a href="javascript:void 0" data-act="undoPaidFull" data-id="${a.id}">Desfazer</a>` : ''}</span>` : html`<span class="tiny muted">Fica "Confirmado" sozinho quando o comprovante dos 50% é confirmado no Financeiro.${canPayFull() ? ' Se o paciente pagou a consulta inteira, escolha "Confirmado" ou use o botão abaixo: vale como pagamento do valor completo.' : ''}</span>${a.id && canPayFull() ? html`<button type="button" class="btn sm ok" style="margin-top:4px" data-act="paidFull" data-id="${a.id}">${icon('check')} Paciente pagou o valor completo</button>` : ''}`) : ''}</label>
    <label class="f"><span>Profissional</span><select class="in" name="professional_id" data-change="apptPro">${pros().map(m => html`<option value="${m.user_id}" ${(a.professional_id || Auth.userId()) === m.user_id ? 'selected' : ''}>${m.full_name}</option>`)}</select></label></div>
    <div class="grid g2"><label class="f"><span>Modalidade</span><select class="in" name="modality" data-change="apptMod"><option value="presencial">Presencial</option><option value="online" ${a.modality === 'online' ? 'selected' : ''}>Online (Google Meet)</option></select></label>
    <label class="f ${a.modality === 'online' ? '' : 'hidden'}" id="meetbox"><span>Link da chamada</span><input class="in" name="meeting_url" type="url" placeholder="Em branco: o PEPMH cria a sala no Meet" value="${[a.meeting_url, (pros().find(m => m.user_id === (a.professional_id || Auth.userId())) || {}).meet_url].find(u => u && !isGenericMeet(u)) || ''}"><span class="tiny muted">Deixe em branco e o PEPMH cria a sala no Google Meet da conta da clínica (até 5 min), validada pelo Google. Se preferir, cole o endereço de uma sala.</span>${meetPill(a)}${meetMailPill(a)}${a.meet_status === 'erro' && a.meet_error ? html`<span class="tiny" style="color:var(--bad)">${a.meet_error}</span>` : ''}</label></div>
    ${a.id && a.modality === 'online' && a.meeting_url ? html`<div class="row">${isClinical() ? html`<button type="button" class="btn accent" data-act="startTele" data-id="${a.id}">${icon('video')} Iniciar teleconsulta</button>` : html`<a class="btn accent" target="_blank" rel="noopener" href="${a.meeting_url}">${icon('video')} Abrir chamada</a>`}${p ? html`<button type="button" class="btn" data-act="teleSendId" data-id="${a.id}">${icon('send')} Enviar ao paciente</button>` : ''}${a.tele_consent_at ? html`<span class="pill ok">termo aceito ${fDT(a.tele_consent_at)}</span>` : html`<span class="pill warn">sem termo registrado</span>`}</div>` : ''}
    ${a.auto_cancelled_at ? html`<div class="pill bad" style="white-space:normal">Cancelada automaticamente às ${fTime(a.auto_cancelled_at)}: comprovantes de pagamento não anexados até 20 min antes.</div>` : a.fee ? html`<div class="pill warn" style="white-space:normal">Consulta online com regra de pagamento (${BRL(a.fee)}: 50% até 24 h antes e 50% até 30 min antes). Sem comprovantes, cancela sozinha 20 min antes.</div>` : ''}
    ${a.reason ? html`<p class="small" style="margin:0"><b>Motivo informado pelo paciente:</b> ${a.reason}</p>` : ''}
    <label class="f"><span>Telefone (se for paciente novo)</span><input class="in" name="phone" inputmode="tel" placeholder="(11) 90000-0000"></label>
    <label class="f"><span>Observações</span><textarea class="in" name="notes" rows="2">${a.notes || ''}</textarea></label>
    <div class="row between"><div class="row">${a.id ? html`<button type="button" class="btn danger" data-act="delAppt" data-id="${a.id}">${icon('trash')} Excluir</button>` : ''}
    ${a.id && p?.phone ? html`<a class="btn" target="_blank" rel="noopener" href="${waLink(p.phone, confirmMsg(p, a))}">${icon('wa')} Confirmar no WhatsApp</a>` : ''}
    ${a.id && p ? html`<a class="btn" href="#/paciente/${p.id}" data-act="closeModalNav">${icon('clip')} Prontuário</a>` : ''}
    ${a.id && a.status === 'em_atendimento' ? html`<button type="button" class="btn" data-act="finishAppt" data-id="${a.id}">${icon('check')} Finalizar consulta</button>` : ''}</div>
    <button class="btn primary" type="submit">Salvar</button></div></form>`;
}
act('paidFull', async el => {
  const a = await db.get('appointments', el.dataset.id); if (!a) return;
  if (!await confirmBox(`Confirmar que o paciente pagou o valor completo da consulta (${BRL(a.fee)})? A consulta fica "Confirmado" e o valor que falta é lançado como recebido no Financeiro.`, 'Confirmar pagamento')) return;
  await markPaidFull(a); closeModal(); toast('Pagamento integral confirmado. Consulta confirmada.', 'ok'); router();
});
act('undoPaidFull', async el => {
  if (!await confirmBox('Desfazer a confirmação do pagamento integral? A consulta volta a depender dos comprovantes (o lançamento no Financeiro continua lá; exclua por lá se precisar).', 'Desfazer')) return;
  await db.update('appointments', el.dataset.id, { paid_full_at: null, paid_full_by: null, status: 'agendado' }); closeModal(); toast('Confirmação desfeita.', 'ok'); router();
});
act('teleSendId', async el => { const a = await db.get('appointments', el.dataset.id); teleSendModal(a, await db.get('patients', a.patient_id)); });
act('newAppt', el => modal('Novo agendamento', apptForm({ _date: el.dataset.date, _time: el.dataset.time || '08:00' }, null)));
act('editAppt', async el => { const a = await db.get('appointments', el.dataset.id); const p = a.patient_id ? await db.get('patients', a.patient_id) : null; modal('Agendamento', apptForm(a, p)); });
act('delAppt', async el => { if (await confirmBox('Excluir este agendamento?', 'Excluir')) { const old = await db.get('appointments', el.dataset.id); await db.remove('appointments', el.dataset.id); if (old?.google_event_id) gpush('deleteRemote', { google_event_id: old.google_event_id }); closeModal(); toast('Agendamento excluído.'); router(); } });
onForm('saveAppt', async d => {
  const pid = await resolvePatient(d, { phone: d.phone });
  const s = new Date(`${d.date}T${d.time}`); const e = new Date(s.getTime() + (+d.dur) * 60000);
  if (!['cancelado', 'faltou'].includes(d.status)) { const clash = await findConflicts({ pro: d.professional_id, start: s, end: e, online: d.modality === 'online', ignoreAppt: d.id || null }); if (!(await conflictGate(clash))) return; }
  if (d.status === 'em_atendimento' && (!d.id || (await db.get('appointments', d.id))?.status !== 'em_atendimento') && +s - Date.now() > START_EARLY_MIN * 60000)
    throw new Error('"Em andamento" só pode ser marcado quando o atendimento começar. Na hora da consulta, use "Iniciar atendimento".');
  if (d.modality === 'online' && d.meeting_url && !/^https:\/\//.test(d.meeting_url)) throw new Error('O link da chamada precisa começar com https://');
  if (d.modality === 'online' && isGenericMeet(d.meeting_url)) throw new Error(MEET_GENERIC_MSG);
  const row = { patient_id: pid, starts_at: s.toISOString(), ends_at: e.toISOString(), kind: d.modality === 'online' && d.kind === 'consulta' ? 'teleconsulta' : d.kind, status: d.status, professional_id: d.professional_id, notes: nz(d.notes), modality: d.modality, meeting_url: d.modality === 'online' ? nz(d.meeting_url) : null };
  const prev = d.id ? await db.get('appointments', d.id) : null;
  const payFull = prev && +prev.fee > 0 && canPayFull() && d.status === 'confirmado' && prev.status !== 'confirmado' && !prev.paid_full_at && !(await paidHalfLocal(prev));
  const saved = d.id ? (await db.update('appointments', d.id, row) || { id: d.id }) : await db.insert('appointments', row); if (saved?.id) gpush('pushAppt', { id: saved.id });
  if (payFull) await markPaidFull(prev);
  if (d.request_id) { await db.update('appointment_requests', d.request_id, { status: 'agendado', response: `Agendado para ${fDT(s)}` }); updateNotif(); }
  closeModal(); toast('Agendamento salvo.', 'ok'); router();
  if (row.modality === 'online' && row.meeting_url && pid && !['cancelado', 'faltou', 'atendido'].includes(row.status)) teleSendModal({ ...row, id: saved?.id }, await db.get('patients', pid));
  else if (row.modality === 'online' && !row.meeting_url && saved?.id) meetNotice(saved.id);
});
// link do Meet sendo criado na conta Google da clínica: avisa e, quando validado, abre o envio
async function meetNotice(id) {
  const a = await db.get('appointments', id);
  if (a?.meet_status === 'gerando') toast('Gerando o link do Meet na conta Google da clínica (até 5 min). Quando ficar pronto, use "Enviar link" em Pacientes online.', 'ok');
  else if (a?.meet_status === 'erro') toast('Meet não criado: ' + (a.meet_error || ''), 'bad');
  else if (!a?.meeting_url && !isDemo()) toast('Consulta online sem link: conecte o Google da clínica em Configurações ou cole o link do Meet.', 'bad');
}
act('meetRetry', async el => { await db.update('appointments', el.dataset.id, { meet_status: null, meet_error: null }); await meetNotice(el.dataset.id); router(); });

/* ---------- enviar teleconsulta ao paciente (WhatsApp / e-mail) ---------- */
const teleMsg = (a, p) => `Olá, ${p.name.split(' ')[0]}! Sua teleconsulta com ${proName(a.professional_id) || S.clinic.name} está marcada para ${fLong(new Date(a.starts_at))} às ${fTime(a.starts_at)}.

Entre pelo link do Google Meet no horário:
${a.meeting_url}

Antes, teste câmera e microfone e fique em um local reservado.${p.user_id ? `\nNa sua área do paciente (${location.origin}) você encontra o link e o termo de consentimento da teleconsulta.` : ''}

${S.clinic.name}${S.clinic.phone ? ' · ' + fPhone(S.clinic.phone) : ''}`;
function teleSendModal(a, p) {
  modal('Enviar teleconsulta ao paciente', html`<p class="small" style="margin:0"><b>${p.name}</b> · ${fDT(a.starts_at)} · <a href="${a.meeting_url}" target="_blank" rel="noopener">${a.meeting_url}</a></p>
    <label class="f" style="margin-top:10px"><span>Mensagem (pode editar)</span><textarea class="in" id="telemsg" rows="10">${teleMsg(a, p)}</textarea></label>
    ${!p.phone && !p.email ? html`<p class="small" style="color:var(--bad)">O paciente não tem celular nem e-mail no cadastro. Copie a mensagem ou edite o cadastro.</p>` : ''}
    ${p.user_id ? '' : html`<p class="tiny muted">O paciente ainda não tem acesso online. Com o acesso, ele aceita o termo de teleconsulta pelo sistema; sem ele, registre o consentimento verbal na evolução.</p>`}`,
    { wide: true, footer: html`<button class="btn" data-act="teleCopy">Copiar</button>${p.email ? html`<button class="btn" data-act="teleMail" data-to="${p.email}">E-mail</button>` : ''}${p.phone ? html`<button class="btn ok" data-act="teleWa" data-to="${p.phone}">${icon('wa')} Enviar no WhatsApp</button>` : ''}` });
}
const teleText = () => document.getElementById('telemsg').value;
act('teleWa', el => window.open(waLink(el.dataset.to, teleText()), '_blank', 'noopener'));
act('teleMail', el => { location.href = `mailto:${encodeURIComponent(el.dataset.to)}?subject=${encodeURIComponent('Sua teleconsulta – ' + S.clinic.name)}&body=${encodeURIComponent(teleText())}`; });
act('teleCopy', async () => { try { await navigator.clipboard.writeText(teleText()); toast('Mensagem copiada.', 'ok'); } catch { document.getElementById('telemsg').select(); toast('Selecionei a mensagem: use Ctrl+C.'); } });

/* ---------- PACIENTES ---------- */
route('/pacientes', async (_, q) => {
  const term = q.get('q') || '', st = q.get('st') || 'ativos';
  let rows = term ? await searchPatients(term, 200) : await db.list('patients', { order: 'name', limit: 1000 });
  rows = rows.filter(p => st === 'todos' || (st === 'ativos' ? p.active !== false : p.active === false)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (q.get('novo')) after(() => ACT.newPatient());
  return html`<div class="pagehead"><h1>Pacientes <span class="muted small">(${rows.length})</span></h1><div class="row"><button class="btn" data-act="importPatients">${icon('up')} Importar</button><button class="btn" data-act="exportPatients">${icon('down')} Exportar</button><button class="btn primary" data-act="newPatient">${icon('plus')} Novo paciente</button></div></div>
  <div class="row" style="margin-bottom:12px"><form data-form="psearch" class="search" style="flex:1;min-width:220px">${icon('search')}<input class="in" name="q" value="${term}" placeholder="Buscar por nome, CPF ou telefone"></form>
  <div class="seg">${['ativos', 'inativos', 'todos'].map(s => html`<a class="${st === s ? 'on' : ''}" href="#/pacientes?st=${s}${term ? '&q=' + encodeURIComponent(term) : ''}">${s[0].toUpperCase() + s.slice(1)}</a>`)}</div></div>
  ${rows.length ? html`<div class="list">${rows.map(p => html`<div class="li"><a href="#/paciente/${p.id}" class="row grow" style="color:inherit;flex-wrap:nowrap;min-width:0"><span class="avatar">${initials(p.name)}</span><span class="grow" style="min-width:0"><span class="t" style="display:block">${p.name}</span><span class="tiny muted">${p.birth_date ? age(p.birth_date) + ' anos · ' : ''}${insName(p.insurance_id)}${p.phone ? ' · ' + fPhone(p.phone) : ''}</span></span></a>
    <span class="hide-m">${(p.tags || []).map(t => html`<span class="pill gray" style="margin-left:4px">${t}</span>`)}${p.alerts ? html`<span class="pill bad" title="${p.alerts}" style="margin-left:4px">alerta</span>` : ''}</span>
    <div><button class="iconbtn" style="color:var(--ink-2)" data-act="popmenu" data-menu="pm-${p.id}" aria-label="Opções">${icon('dots')}</button>
    <template id="pm-${p.id}">${p.phone ? html`<a target="_blank" rel="noopener" href="${waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Aqui é do ${S.clinic.name}.`)}">${icon('chat')} Contato com paciente</a>` : ''}<button data-act="editPatient" data-id="${p.id}">${icon('edit')} Editar paciente</button><a href="#/paciente/${p.id}">${icon('clip')} Prontuário do paciente</a><a href="#/agenda?novo=1">${icon('cal')} Agendar</a></template></div></div>`)}</div>`
    : html`<div class="card empty">${icon('users')}<div>${term ? 'Nenhum paciente encontrado.' : 'Nenhum paciente cadastrado ainda.'}</div><button class="btn primary sm" style="margin-top:10px" data-act="newPatient">Cadastrar paciente</button></div>`}`;
}, 'pacientes');
onForm('psearch', d => go(`#/pacientes${d.q ? '?q=' + encodeURIComponent(d.q) : ''}`));
act('exportPatients', async () => {
  const rows = await db.list('patients', { order: 'name', limit: 5000 });
  const cols = ['record_number', 'name', 'cpf', 'birth_date', 'sex', 'phone', 'email', 'city', 'state', 'origin'];
  const csv = [['Nº', 'Nome', 'CPF', 'Nascimento', 'Sexo', 'Telefone', 'E-mail', 'Cidade', 'UF', 'Origem', 'Convênio'].join(';'), ...rows.map(r => [...cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`), `"${insName(r.insurance_id)}"`].join(';'))].join('\n');
  await saveOut(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), 'pacientes-pepmh.csv', { kind: 'relatorios' });
});

function patientForm(p = {}) {
  return html`<form data-form="savePatient" class="stack"><input type="hidden" name="id" value="${p.id || ''}">
  <label class="f"><span>Nome completo <i>*</i></span><input class="in" name="name" required value="${p.name || ''}"></label>
  ${p.id ? html`<div class="grid g2"><label class="f"><span>1º atendimento</span><input class="in" type="date" name="first_visit" value="${p.first_visit || ''}" max="${ymd(new Date())}"></label>${S.me?.role === 'owner' ? html`<label class="f"><span>Nº do prontuário</span><input class="in" name="record_number" inputmode="numeric" value="${p.record_number || ''}"></label>` : ''}</div>` : html`<label class="f"><span>1º atendimento</span><input class="in" type="date" name="first_visit" max="${ymd(new Date())}"></label>`}
  <div class="grid g3"><label class="f"><span>Nascimento</span><input class="in" type="date" name="birth_date" value="${p.birth_date || ''}" max="${ymd(new Date())}"></label>
  <label class="f"><span>Sexo</span><select class="in" name="sex"><option value="">—</option>${[['F', 'Feminino'], ['M', 'Masculino'], ['O', 'Outro']].map(([k, v]) => html`<option value="${k}" ${p.sex === k ? 'selected' : ''}>${v}</option>`)}</select></label>
  <label class="f"><span>CPF</span><input class="in" name="cpf" inputmode="numeric" value="${fCPF(p.cpf)}"></label></div>
  <div class="grid g2"><label class="f"><span>Celular (WhatsApp)</span><input class="in" name="phone" inputmode="tel" value="${fPhone(p.phone)}"></label><label class="f"><span>E-mail</span><input class="in" type="email" name="email" value="${p.email || ''}"></label></div>
  ${p.id && 'consult_type' in p ? html`<label class="f"><span>Tipo de consulta</span><select class="in" name="consult_type"><option value="">—</option>${[...new Set([...CONSULT_TYPES, ...(p.consult_type ? [p.consult_type] : [])])].map(t => html`<option ${p.consult_type === t ? 'selected' : ''}>${t}</option>`)}</select></label>` : ''}
  <div class="grid g2"><label class="f"><span>Convênio</span><select class="in" name="insurance_id"><option value="">Particular</option>${S.insurances.filter(i => i.active && i.name !== 'Particular').map(i => html`<option value="${i.id}" ${p.insurance_id === i.id ? 'selected' : ''}>${i.name}</option>`)}</select></label><label class="f"><span>Nº da carteirinha</span><input class="in" name="insurance_card" value="${p.insurance_card || ''}"></label></div>
  <div class="grid g3"><label class="f"><span>CEP</span><input class="in" name="zip" inputmode="numeric" maxlength="9" placeholder="00000-000" value="${fCEP(p.zip || '')}"></label><label class="f"><span>Cidade</span><input class="in" name="city" value="${p.city || ''}"></label><label class="f"><span>UF</span><input class="in" name="state" maxlength="2" value="${p.state || ''}"></label></div>
  <label class="f"><span>Endereço</span><input class="in" name="address" value="${p.address || ''}"></label>
  <div class="grid g3"><label class="f"><span>RG</span><input class="in" name="rg" value="${p.rg || ''}"></label><label class="f"><span>Profissão</span><input class="in" name="occupation" value="${p.occupation || ''}"></label><label class="f"><span>Como conheceu</span><input class="in" name="origin" list="origins" value="${p.origin || ''}"><datalist id="origins"><option>Indicação</option><option>Instagram</option><option>Google</option><option>Convênio</option><option>Passou em frente</option></datalist></label></div>
  <label class="f"><span>Responsável (menor de idade)</span><input class="in" name="guardian_name" value="${p.guardian_name || ''}"></label>
  <label class="f"><span>Alertas clínicos (alergias, condições)</span><input class="in" name="alerts" value="${p.alerts || ''}" placeholder="Ex.: alergia a penicilina"></label>
  <label class="f"><span>Etiquetas (separe por vírgula)</span><input class="in" name="tags" value="${(p.tags || []).join(', ')}"></label>
  <label class="f"><span>Observações</span><textarea class="in" name="notes" rows="2">${p.notes || ''}</textarea></label>
  ${p.id ? html`<label class="check"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}> Paciente ativo</label>` : ''}
  <div class="row between">${p.id ? html`<button type="button" class="btn danger" data-act="delPatient" data-id="${p.id}">${icon('trash')} Excluir</button>` : html`<span></span>`}<button class="btn primary" type="submit">Salvar</button></div></form>`;
}
act('newPatient', () => modal('Novo paciente', patientForm(), { wide: true }));
act('editPatient', async el => { const p = await db.get('patients', el.dataset.id); modal('Editar paciente', html`${patientForm(p)}${patientPassBox(p)}${faceIdAdminBox(p)}`, { wide: true }); });
act('delPatient', async el => { if (await confirmBox('Excluir o paciente e TODO o prontuário dele (consultas, evolução, documentos)? Essa ação não pode ser desfeita. Se quiser só esconder, desmarque "Paciente ativo".', 'Excluir definitivamente')) { await db.remove('patients', el.dataset.id); closeModal(); toast('Paciente excluído.'); go('#/pacientes'); } });
onForm('savePatient', async d => {
  const row = { name: d.name, birth_date: nz(d.birth_date), sex: nz(d.sex), cpf: nz(onlyDigits(d.cpf)), phone: nz(onlyDigits(d.phone)), email: nz(d.email), ...(d.consult_type !== undefined ? { consult_type: nz(d.consult_type) } : {}), insurance_id: nz(d.insurance_id), insurance_card: nz(d.insurance_card), zip: nz(onlyDigits(d.zip)), city: nz(d.city), state: nz((d.state || '').toUpperCase()), address: nz(d.address), rg: nz(d.rg), occupation: nz(d.occupation), origin: nz(d.origin), guardian_name: nz(d.guardian_name), alerts: nz(d.alerts), notes: nz(d.notes), tags: (d.tags || '').split(',').map(s => s.trim()).filter(Boolean) };
  if (row.cpf && row.cpf.length !== 11) throw new Error('CPF precisa ter 11 dígitos.');
  const T = ymd(new Date());
  if (row.birth_date && (row.birth_date > T || row.birth_date < '1900-01-01')) throw new Error('Confira a data de nascimento.');
  row.first_visit = nz(d.first_visit); if (row.first_visit && (row.first_visit > T || row.first_visit < '1900-01-01')) throw new Error('A data do 1º atendimento não pode ser no futuro.');
  if (row.first_visit && row.birth_date && row.first_visit < row.birth_date) throw new Error('O 1º atendimento não pode ser antes do nascimento.');
  if (d.id && S.me?.role === 'owner' && d.record_number !== undefined) {
    const rn = parseInt(onlyDigits(d.record_number), 10); if (!(rn > 0)) throw new Error('Informe o número do prontuário.');
    const dup = (await db.list('patients', { eq: { record_number: rn }, select: 'id,name', limit: 2 })).find(x => x.id !== d.id);
    if (dup) throw new Error(`O prontuário nº ${rn} já é de ${dup.name}.`);
    row.record_number = rn;
  }
  if (d.id) {
    row.active = !!d.active; const before = await db.get('patients', d.id).catch(() => null);
    await db.update('patients', d.id, row); closeModal(); toast('Paciente atualizado.', 'ok');
    // Paciente com acesso online: o login acompanha o e-mail da ficha (é para ele que vão links e senhas).
    if (before?.user_id && row.email && !isDemo() && ['owner', 'secretaria'].includes(S.me?.role) && (row.email || '').toLowerCase() !== (before.email || '').toLowerCase()) {
      try { const j = await resetFn({ patient_id: d.id, mode: 'sync' }); toast(`E-mail de acesso do paciente atualizado para ${j.email}.`, 'ok'); } catch (e) { toast(e.message, 'bad'); }
    }
    router();
  }
  else { const p = await db.insert('patients', row); closeModal(); toast('Paciente cadastrado.', 'ok'); go(`#/paciente/${p.id}`); }
});

onInput('apptMod', el => { document.getElementById('meetbox').classList.toggle('hidden', el.value !== 'online'); });
onInput('apptPro', el => { const m = pros().find(x => x.user_id === el.value); const f = el.form.meeting_url; if (m?.meet_url && !isGenericMeet(m.meet_url) && f) f.value = m.meet_url; });
