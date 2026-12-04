/* ===== Pré-natal: acompanhamento da gestação (consultas, exames, vacinas e alertas) ===== */
/* Referências clínicas: Caderneta da Gestante (Ministério da Saúde), Manual de Gestação de Alto Risco (MS) e IOM 2009 (ganho de peso).
   As regras abaixo são apoio à decisão: a conduta final é sempre do profissional. */
const PN_RISCO = { habitual: ['ok', 'Risco habitual'], alto: ['bad', 'Alto risco'] };
const PN_FATORES = ['Hipertensão crônica', 'Diabetes prévio', 'Diabetes gestacional', 'Pré-eclâmpsia em gestação anterior', 'Gestação múltipla', 'Idade < 15 ou > 35 anos', 'Obesidade (IMC ≥ 30)', 'Cesárea anterior', 'Aborto de repetição', 'Prematuridade anterior', 'Doença autoimune', 'Cardiopatia', 'Tabagismo', 'Uso de álcool ou drogas', 'Infecção (HIV, sífilis, hepatites)', 'Isoimunização Rh'];
const PN_EDEMA = ['ausente', '+', '++', '+++'];
const PN_APRES = ['', 'Cefálica', 'Pélvica', 'Córmica'];
const PN_DESFECHO = ['Parto normal', 'Cesárea', 'Parto fórceps', 'Aborto', 'Óbito fetal', 'Transferida para outro serviço', 'Outro'];
/* Exames e vacinas por período (chave estável, rótulo, semana inicial, semana final). PN_COND: só se indicado, nunca contam como atrasados. */
const PN_COND = ['t2_toxo', 't3_toxo'];
const PN_EXAMES = [
  ['t1_hemo', 'Hemograma', 0, 13], ['t1_abo', 'Tipagem sanguínea e fator Rh', 0, 13], ['t1_coombs', 'Coombs indireto (se Rh negativo)', 0, 13], ['t1_glic', 'Glicemia de jejum', 0, 13],
  ['t1_eas', 'Urina tipo 1 (EAS)', 0, 13], ['t1_urocult', 'Urocultura com antibiograma', 0, 13], ['t1_hiv', 'Anti-HIV (ou teste rápido)', 0, 13], ['t1_vdrl', 'Sífilis: VDRL ou teste rápido', 0, 13],
  ['t1_hbsag', 'HBsAg (hepatite B)', 0, 13], ['t1_hcv', 'Anti-HCV (hepatite C)', 0, 13], ['t1_toxo', 'Toxoplasmose IgG e IgM', 0, 13], ['t1_rub', 'Rubéola IgG', 0, 13],
  ['t1_usg', 'Ultrassom obstétrico 11–14 sem (translucência nucal)', 11, 14],
  ['t2_totg', 'TOTG 75 g (curva glicêmica)', 24, 28], ['t2_morfo', 'Ultrassom morfológico 2º trimestre', 20, 24], ['t2_coombs', 'Coombs indireto (se Rh negativo)', 24, 28], ['t2_toxo', 'Toxoplasmose (se suscetível)', 14, 27],
  ['t3_hemo', 'Hemograma', 28, 34], ['t3_hiv', 'Anti-HIV (ou teste rápido)', 28, 34], ['t3_vdrl', 'Sífilis: VDRL ou teste rápido', 28, 34], ['t3_hbsag', 'HBsAg (hepatite B)', 28, 34],
  ['t3_urocult', 'Urocultura com antibiograma', 28, 34], ['t3_toxo', 'Toxoplasmose (se suscetível)', 28, 34], ['t3_gbs', 'Cultura para estreptococo do grupo B', 35, 37], ['t3_usg', 'Ultrassom obstétrico (crescimento fetal)', 32, 36],
];
const PN_VACINAS = [
  ['v_dtpa', 'dTpa (a partir de 20 semanas, em toda gestação)', 20, 40], ['v_hepb', 'Hepatite B (completar 3 doses se não vacinada)', 0, 40],
  ['v_flu', 'Influenza (na campanha anual)', 0, 40], ['v_covid', 'Covid-19 (conforme calendário vigente)', 0, 40], ['v_vsr', 'VSR (a partir de 28 semanas, conforme disponibilidade)', 28, 36],
  ['v_antid', 'Imunoglobulina anti-D 28 sem (se Rh negativo e Coombs negativo)', 28, 30],
];

/* ---------- cálculos ---------- */
const DAY = 864e5;
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / DAY);
/* Data de referência: ultrassom (mais confiável quando há) ou DUM. Retorna a "DUM corrigida". */
function pnRefDum(g) {
  if (g.usg_data && g.usg_ig_semanas != null && g.usg_ig_semanas !== '') return ymd(addDays(parseYmd(g.usg_data), -((+g.usg_ig_semanas) * 7 + (+g.usg_ig_dias || 0))));
  return g.dum || null;
}
function pnIG(g, at = ymd(new Date())) {
  const ref = pnRefDum(g); if (!ref) return null;
  const d = daysBetween(ref, at); if (d < 0) return null;
  return { dias: d, sem: Math.floor(d / 7), d: d % 7 };
}
const pnDPP = g => { const ref = pnRefDum(g); return ref ? ymd(addDays(parseYmd(ref), 280)) : null; };
const igTxt = ig => ig ? `${ig.sem}s${ig.d ? ' ' + ig.d + 'd' : ''}` : '—';
const trimestre = ig => !ig ? null : ig.sem < 14 ? 1 : ig.sem < 28 ? 2 : 3;
/* Intervalo entre consultas (MS): mensal até 28 sem, quinzenal até 36, semanal depois */
const pnIntervalo = sem => sem < 28 ? 28 : sem < 36 ? 14 : 7;
function pnProxima(g, visits) {
  const last = visits[0]; if (!last) return null;
  const ig = pnIG(g, last.data); const n = ymd(addDays(parseYmd(last.data), pnIntervalo(ig ? ig.sem : 0)));
  return n;
}
/* Ganho de peso recomendado (IOM 2009) para gestação única, pelo IMC pré-gestacional */
function pnGanho(imc) {
  if (!imc) return null;
  return imc < 18.5 ? [12.5, 18, 'baixo peso'] : imc < 25 ? [11.5, 16, 'peso adequado'] : imc < 30 ? [7, 11.5, 'sobrepeso'] : [5, 9, 'obesidade'];
}
const pnImc = g => g.altura && g.peso_pre ? +g.peso_pre / (+g.altura * +g.altura) : null;

/* Alertas automáticos a partir da gestação e da última consulta */
function pnAlertas(g, visits) {
  const out = []; const ig = pnIG(g); const v = visits[0];
  if (g.status !== 'ativa') return out;
  if (!pnRefDum(g)) out.push(['warn', 'Sem DUM nem ultrassom: informe para calcular a idade gestacional e a DPP.']);
  if (ig && ig.sem >= 42) out.push(['bad', `Gestação com ${igTxt(ig)}: pós-termo. Encaminhar para avaliação e resolução da gestação.`]);
  else if (ig && ig.sem >= 41) out.push(['warn', `${igTxt(ig)}: avaliar vitalidade fetal e programar indução a partir de 41 semanas.`]);
  if (v) {
    const igv = pnIG(g, v.data);
    if (v.pa_sis >= 160 || v.pa_dia >= 110) out.push(['bad', `PA ${v.pa_sis}/${v.pa_dia} mmHg na última consulta: hipertensão grave. Avaliação imediata (pré-eclâmpsia grave?).`]);
    else if (v.pa_sis >= 140 || v.pa_dia >= 90) out.push(['bad', `PA ${v.pa_sis}/${v.pa_dia} mmHg na última consulta${igv && igv.sem >= 20 ? ' (após 20 semanas): investigar pré-eclâmpsia (proteinúria, sintomas, exames).' : ': confirmar hipertensão.'}`]);
    if (v.bcf && (v.bcf < 110 || v.bcf > 160)) out.push(['bad', `BCF ${v.bcf} bpm fora da faixa normal (110–160).`]);
    if (v.altura_uterina && igv && igv.sem >= 20 && igv.sem <= 34 && Math.abs(v.altura_uterina - igv.sem) > 3) out.push(['warn', `Altura uterina ${num1(v.altura_uterina)} cm com ${igTxt(igv)}: fora do esperado (IG ± 3 cm). Considerar ultrassom.`]);
    if (v.edema === '+++' || (v.edema === '++' && (v.pa_sis >= 140 || v.pa_dia >= 90))) out.push(['warn', `Edema ${v.edema} na última consulta.`]);
    if (v.mov_fetal === false && igv && igv.sem >= 28) out.push(['bad', 'Redução ou ausência de movimentos fetais relatada: avaliar vitalidade fetal.']);
  }
  if (g.fator_rh === 'negativo') {
    const ck = g.checklist || {};
    if (ig && ig.sem >= 28 && !ck.v_antid?.data) out.push(['warn', 'Rh negativo: avaliar imunoglobulina anti-D com 28 semanas (se Coombs indireto negativo).']);
  }
  const prox = pnProxima(g, visits);
  if (prox && prox < ymd(new Date())) out.push(['warn', `Consulta de retorno prevista para ${fDate(prox)} não registrada.`]);
  const pend = pnPendentes(g).filter(([, , , fim]) => ig && ig.sem > fim);
  if (pend.length) out.push(['warn', `${pend.length} exame(s) ou vacina(s) com prazo vencido: ${pend.slice(0, 3).map(x => x[1]).join('; ')}${pend.length > 3 ? '…' : ''}`]);
  return out;
}
/* Itens do checklist ainda não feitos e já liberados para a idade gestacional atual */
function pnPendentes(g) {
  const ig = pnIG(g); const ck = g.checklist || {}; if (!ig) return [];
  const rhNeg = g.fator_rh === 'negativo';
  return [...PN_EXAMES, ...PN_VACINAS].filter(([k, , ini]) => !ck[k]?.data && ig.sem >= ini && !PN_COND.includes(k) && (rhNeg || !['t1_coombs', 't2_coombs', 'v_antid'].includes(k)));
}

/* Gráfico de peso da gestação: reaproveita o gráfico do módulo de emagrecimento */
const pnWeightLogs = visits => visits.filter(v => v.peso != null).map(v => ({ data: v.data, peso: v.peso, created_at: v.created_at }));

/* ---------- Página geral ---------- */
route('/pre-natal', async (_, q) => {
  if (!isClinical()) return html`<div class="card empty">${icon('baby')}<div>O pré-natal é conteúdo clínico: disponível só para profissionais de saúde.</div></div>`;
  const f = q.get('f') || 'ativas';
  const [gs, pats, visits] = await Promise.all([
    db.list('prenatal_pregnancies', { order: 'created_at.desc' }),
    db.list('patients', { select: 'id,name,phone,birth_date', order: 'name' }),
    db.list('prenatal_visits', { select: 'id,pregnancy_id,data,pa_sis,pa_dia,bcf,altura_uterina,edema,mov_fetal,peso,created_at', order: 'data.desc,created_at.desc' }),
  ]);
  const P = Object.fromEntries(pats.map(p => [p.id, p])); const VG = groupBy(visits, v => v.pregnancy_id);
  const rows = gs.filter(g => P[g.patient_id]).map(g => { const vs = VG[g.id] || []; return { g, p: P[g.patient_id], vs, ig: pnIG(g), dpp: pnDPP(g), prox: pnProxima(g, vs), al: pnAlertas(g, vs) }; });
  const ativas = rows.filter(r => r.g.status === 'ativa'); const T = ymd(new Date());
  const alto = ativas.filter(r => r.g.risco === 'alto');
  const comAlerta = ativas.filter(r => r.al.some(a => a[0] === 'bad'));
  const dpp30 = ativas.filter(r => r.dpp && r.dpp >= T && r.dpp <= ymd(addDays(new Date(), 30)));
  const list = f === 'alto' ? alto : f === 'alerta' ? ativas.filter(r => r.al.length) : f === 'parto' ? dpp30 : f === 'encerradas' ? rows.filter(r => r.g.status !== 'ativa') : f === 'todas' ? rows : ativas;
  list.sort((a, b) => (b.al.some(x => x[0] === 'bad') - a.al.some(x => x[0] === 'bad')) || String(a.dpp || '9').localeCompare(String(b.dpp || '9')));
  const tri = [1, 2, 3].map(t => ativas.filter(r => trimestre(r.ig) === t).length);
  return html`<div class="pagehead"><div><h1>Pré-natal</h1><div class="muted small">Gestantes em acompanhamento: idade gestacional, consultas, exames, vacinas e alertas.</div></div>
    <div class="row"><button class="btn primary" data-act="pnNew">${icon('plus')} Nova gestação</button></div></div>
  <div class="grid g4">
    <div class="card kpi"><div class="l">Gestantes em acompanhamento</div><div class="v">${ativas.length}</div><div class="tiny muted">1º tri ${tri[0]} · 2º tri ${tri[1]} · 3º tri ${tri[2]}</div></div>
    <div class="card kpi"><div class="l">Alto risco</div><div class="v" style="color:${alto.length ? 'var(--bad)' : 'inherit'}">${alto.length}</div></div>
    <div class="card kpi"><div class="l">Com alerta importante</div><div class="v" style="color:${comAlerta.length ? 'var(--bad)' : 'inherit'}">${comAlerta.length}</div></div>
    <div class="card kpi"><div class="l">Parto previsto em 30 dias</div><div class="v">${dpp30.length}</div></div>
  </div>
  <div class="row between" style="margin:16px 0 10px;gap:10px">
    <div class="seg">${[['ativas', 'Em acompanhamento'], ['alerta', 'Com alerta'], ['alto', 'Alto risco'], ['parto', 'Parto em 30 dias'], ['encerradas', 'Encerradas'], ['todas', 'Todas']].map(([k, l]) => html`<a class="${f === k ? 'on' : ''}" href="#/pre-natal?f=${k}">${l}</a>`)}</div>
    <input class="in" style="max-width:260px" placeholder="Buscar gestante…" data-input="pnFilter" aria-label="Buscar gestante">
  </div>
  ${list.length ? html`<div class="tblwrap"><table class="tbl" id="pntbl"><tr><th>Gestante</th><th>IG</th><th class="hide-m">DPP</th><th>Risco</th><th class="hide-m">Próxima consulta</th><th>Alertas</th></tr>
    ${list.map(({ g, p, ig, dpp, prox, al, vs }) => html`<tr data-n="${p.name.toLowerCase()}"><td><a href="#/paciente/${p.id}?tab=prenatal"><b>${p.name}</b></a><div class="tiny muted">${p.birth_date ? age(p.birth_date) + ' anos · ' : ''}G${g.gesta ?? '?'}P${g.para ?? '?'}A${g.abortos ?? '?'} · ${vs.length} consulta(s)</div></td>
      <td>${g.status === 'ativa' ? html`<b>${igTxt(ig)}</b><div class="tiny muted">${ig ? trimestre(ig) + 'º trimestre' : ''}</div>` : html`<span class="pill gray">${g.desfecho || 'encerrada'}</span>`}</td>
      <td class="hide-m small">${dpp ? fDate(dpp) : '—'}</td>
      <td><span class="pill ${PN_RISCO[g.risco || 'habitual'][0]}">${PN_RISCO[g.risco || 'habitual'][1]}</span></td>
      <td class="hide-m small">${g.status !== 'ativa' ? '—' : prox ? html`<span class="pill ${prox < T ? 'warn' : 'gray'}">${fDate(prox)}</span>` : html`<span class="tiny muted">sem consultas</span>`}</td>
      <td>${al.length ? html`<span class="pill ${al.some(a => a[0] === 'bad') ? 'bad' : 'warn'}" title="${al.map(a => a[1]).join('\n')}">${al.length} alerta(s)</span>` : html`<span class="tiny muted">—</span>`}</td></tr>`)}</table></div>`
    : html`<div class="card empty">${icon('baby')}<div>${f === 'ativas' ? 'Nenhuma gestante em acompanhamento. Clique em "Nova gestação" para começar.' : 'Nenhuma gestante aqui.'}</div></div>`}
  <p class="tiny muted" style="margin-top:12px">Alertas e prazos são apoio à decisão baseados na Caderneta da Gestante (Ministério da Saúde). A conduta é sempre do profissional.</p>`;
}, 'prenatal');
onInput('pnFilter', el => { const v = el.value.trim().toLowerCase(); document.querySelectorAll('#pntbl tr[data-n]').forEach(tr => { tr.style.display = !v || tr.dataset.n.includes(v) ? '' : 'none'; }); });

act('pnNew', async () => {
  const [pats, gs] = await Promise.all([db.list('patients', { eq: { active: true }, select: 'id,name,sex', order: 'name' }), db.list('prenatal_pregnancies', { eq: { status: 'ativa' }, select: 'patient_id' })]);
  const has = new Set(gs.map(g => g.patient_id)); const free = pats.filter(p => p.sex !== 'M' && !has.has(p.id));
  modal('Nova gestação', html`<form data-form="pnStartPick" class="stack"><label class="f"><span>Paciente <i>*</i></span><select class="in" name="patient_id" required><option value="">Escolha…</option>${free.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select></label><p class="tiny muted" style="margin:0">Paciente nova? Cadastre primeiro em Pacientes e volte aqui. Pacientes com gestação ativa não aparecem na lista.</p><button class="btn primary" type="submit">Continuar</button></form>`);
});
onForm('pnStartPick', async d => { if (!d.patient_id) throw new Error('Escolha a paciente.'); closeModal(); go(`#/paciente/${d.patient_id}?tab=prenatal`); });

/* ---------- Formulário da gestação ---------- */
function pnForm(p, g) {
  g = g || { status: 'ativa', risco: 'habitual', fatores_risco: [], gesta: 1, para: 0, abortos: 0, cesareas: 0 };
  const v = x => x == null ? '' : String(x).replace('.', ',');
  const fr = new Set(g.fatores_risco || []);
  return html`<form data-form="pnSave" class="stack"><input type="hidden" name="id" value="${g.id || ''}"><input type="hidden" name="patient_id" value="${p.id}">
    <h3 style="margin:0">Datação</h3>
    <div class="grid g4"><label class="f"><span>DUM (última menstruação)</span><input class="in" type="date" name="dum" value="${g.dum || ''}" max="${ymd(new Date())}"></label>
      <label class="f"><span>Data do 1º ultrassom</span><input class="in" type="date" name="usg_data" value="${g.usg_data || ''}" max="${ymd(new Date())}"></label>
      <label class="f"><span>IG no ultrassom (semanas)</span><input class="in" name="usg_ig_semanas" inputmode="numeric" value="${g.usg_ig_semanas ?? ''}" placeholder="12"></label>
      <label class="f"><span>+ dias</span><input class="in" name="usg_ig_dias" inputmode="numeric" value="${g.usg_ig_dias ?? ''}" placeholder="3"></label></div>
    <p class="tiny muted" style="margin:-4px 0 0">Com ultrassom informado, a idade gestacional e a DPP são calculadas por ele; sem ultrassom, pela DUM (regra de Naegele, 280 dias).</p>
    <h3 style="margin:6px 0 0">Antecedentes obstétricos</h3>
    <div class="grid g4"><label class="f"><span>Gestações (G)</span><input class="in" name="gesta" inputmode="numeric" value="${g.gesta ?? ''}"></label>
      <label class="f"><span>Partos (P)</span><input class="in" name="para" inputmode="numeric" value="${g.para ?? ''}"></label>
      <label class="f"><span>Abortos (A)</span><input class="in" name="abortos" inputmode="numeric" value="${g.abortos ?? ''}"></label>
      <label class="f"><span>Cesáreas</span><input class="in" name="cesareas" inputmode="numeric" value="${g.cesareas ?? ''}"></label></div>
    <div class="grid g4"><label class="f"><span>Tipo sanguíneo</span><select class="in" name="tipo_sanguineo">${['', 'A', 'B', 'AB', 'O'].map(x => html`<option ${g.tipo_sanguineo === x ? 'selected' : ''}>${x}</option>`)}</select></label>
      <label class="f"><span>Fator Rh</span><select class="in" name="fator_rh">${[['', ''], ['positivo', 'Positivo'], ['negativo', 'Negativo']].map(([k, l]) => html`<option value="${k}" ${g.fator_rh === k ? 'selected' : ''}>${l}</option>`)}</select></label>
      <label class="f"><span>Peso pré-gestacional (kg)</span><input class="in" name="peso_pre" inputmode="decimal" value="${v(g.peso_pre)}"></label>
      <label class="f"><span>Altura (m)</span><input class="in" name="altura" inputmode="decimal" value="${v(g.altura)}" placeholder="1,62"></label></div>
    <h3 style="margin:6px 0 0">Risco gestacional</h3>
    <label class="f"><span>Classificação</span><select class="in" name="risco">${Object.entries(PN_RISCO).map(([k, [, l]]) => html`<option value="${k}" ${g.risco === k ? 'selected' : ''}>${l}</option>`)}</select></label>
    <div class="row" style="gap:6px 14px">${PN_FATORES.map(x => html`<label class="check small"><input type="checkbox" name="fr_${PN_FATORES.indexOf(x)}" ${fr.has(x) ? 'checked' : ''}> ${x}</label>`)}</div>
    <label class="f"><span>Observações</span><textarea class="in" name="observacoes" rows="2">${g.observacoes || ''}</textarea></label>
    ${g.id ? html`<h3 style="margin:6px 0 0">Situação</h3><div class="grid g3"><label class="f"><span>Situação</span><select class="in" name="status">${[['ativa', 'Em acompanhamento'], ['encerrada', 'Encerrada']].map(([k, l]) => html`<option value="${k}" ${g.status === k ? 'selected' : ''}>${l}</option>`)}</select></label>
      <label class="f"><span>Desfecho</span><select class="in" name="desfecho"><option value=""></option>${PN_DESFECHO.map(x => html`<option ${g.desfecho === x ? 'selected' : ''}>${x}</option>`)}</select></label>
      <label class="f"><span>Data do desfecho</span><input class="in" type="date" name="data_desfecho" value="${g.data_desfecho || ''}"></label></div>` : ''}
    <button class="btn primary" type="submit">Salvar</button></form>`;
}
onForm('pnSave', async d => {
  const int = (k, min, max) => { if (d[k] === '' || d[k] == null) return null; const x = +d[k]; if (!Number.isInteger(x) || x < min || x > max) throw new Error('Confira os números de antecedentes e do ultrassom.'); return x; };
  const n = k => { if (d[k] === '' || d[k] == null) return null; const x = parseMoney(d[k]); if (!isFinite(x)) throw new Error('Confira peso e altura.'); return x; };
  let alt = n('altura'); if (alt > 3) alt = alt / 100;
  const row = { patient_id: d.patient_id, dum: nz(d.dum), usg_data: nz(d.usg_data), usg_ig_semanas: int('usg_ig_semanas', 4, 42), usg_ig_dias: int('usg_ig_dias', 0, 6),
    gesta: int('gesta', 1, 30), para: int('para', 0, 30), abortos: int('abortos', 0, 30), cesareas: int('cesareas', 0, 30),
    tipo_sanguineo: nz(d.tipo_sanguineo), fator_rh: nz(d.fator_rh), peso_pre: n('peso_pre'), altura: alt, risco: d.risco || 'habitual',
    fatores_risco: PN_FATORES.filter((_, i) => d['fr_' + i]), observacoes: nz(d.observacoes) };
  if (row.usg_data && row.usg_ig_semanas == null) throw new Error('Informe a idade gestacional do ultrassom.');
  if (!row.dum && !row.usg_data) throw new Error('Informe a DUM ou o ultrassom para calcular a idade gestacional.');
  if (row.peso_pre != null && (row.peso_pre < 30 || row.peso_pre > 300)) throw new Error('Peso pré-gestacional fora do esperado.');
  if (row.dum && daysBetween(row.dum, ymd(new Date())) > 45 * 7) throw new Error('A DUM informada passa de 45 semanas. Confira a data.');
  if (d.id) { Object.assign(row, { status: d.status || 'ativa', desfecho: nz(d.desfecho), data_desfecho: nz(d.data_desfecho) }); if (row.status === 'encerrada' && !row.desfecho) throw new Error('Informe o desfecho para encerrar a gestação.'); await db.update('prenatal_pregnancies', d.id, row); }
  else {
    const [ativa] = await db.list('prenatal_pregnancies', { eq: { patient_id: d.patient_id, status: 'ativa' }, limit: 1 });
    if (ativa) throw new Error('Esta paciente já tem uma gestação em acompanhamento.');
    await db.insert('prenatal_pregnancies', { ...row, status: 'ativa', checklist: {} });
    const pt = await db.get('patients', d.patient_id); if (!(pt.tags || []).includes('gestante')) await db.update('patients', d.patient_id, { tags: [...(pt.tags || []), 'gestante'] });
  }
  closeModal(); toast('Gestação salva.', 'ok'); go(`#/paciente/${d.patient_id}?tab=prenatal`); router();
});

/* ---------- Aba do prontuário ---------- */
TABRENDER.prenatal = async (p, q) => {
  if (p.sex === 'M') return html`<div class="card empty">${icon('baby')}<div>Pré-natal disponível para pacientes do sexo feminino ou outro. Confira o cadastro se o sexo estiver incorreto.</div></div>`;
  const gs = await db.list('prenatal_pregnancies', { eq: { patient_id: p.id }, order: 'created_at.desc' });
  const sel = q.get('g'); const g = gs.find(x => x.id === sel) || gs.find(x => x.status === 'ativa') || null;
  const historico = gs.filter(x => x !== g);
  if (!g || q.get('novo')) return html`<div class="card"><h2>Pré-natal</h2><p class="muted small">${gs.length ? 'Registrar uma nova gestação para ' : ''}${p.name.split(' ')[0]}${gs.length ? '.' : ' ainda não tem gestação registrada. Preencha para começar.'}</p>${pnForm(p)}</div>${pnHistorico(p, historico)}`;
  const visits = await db.list('prenatal_visits', { eq: { pregnancy_id: g.id }, order: 'data.desc,created_at.desc' });
  const ig = pnIG(g), dpp = pnDPP(g), imc = pnImc(g), faixa = pnGanho(imc), al = pnAlertas(g, visits), prox = pnProxima(g, visits);
  const pesoAtual = visits.find(v => v.peso != null)?.peso; const ganho = pesoAtual != null && g.peso_pre ? pesoAtual - g.peso_pre : null;
  const ativa = g.status === 'ativa'; const ck = g.checklist || {}; const rhNeg = g.fator_rh === 'negativo';
  const ckRow = ([k, l, ini, fim]) => { const it = ck[k] || {}; const cond = PN_COND.includes(k); const late = !cond && ativa && !it.data && ig && ig.sem > fim; const now_ = ativa && !it.data && ig && ig.sem >= ini && ig.sem <= fim;
    return html`<div class="li small"><span class="grow"><span class="${it.data ? '' : 'muted'}">${l}</span><span class="tiny muted"> · ${ini ? ini + '–' + fim + ' sem' : 'até ' + fim + ' sem'}${it.resultado ? ' · ' + it.resultado : ''}</span></span>
      ${it.data ? html`<span class="pill ok">${fDate(it.data)}</span>` : cond && ig && ig.sem > fim ? html`<span class="pill gray">se indicado</span>` : late ? html`<span class="pill warn">atrasado</span>` : now_ ? html`<span class="pill accent">agora</span>` : ''}
      <button class="btn sm ghost" data-act="pnCheck" data-g="${g.id}" data-k="${k}" aria-label="Registrar ${l}">${icon(it.data ? 'edit' : 'check')}</button></div>`; };
  const filt = list => list.filter(([k]) => rhNeg || !['t1_coombs', 't2_coombs', 'v_antid'].includes(k));
  const grupos = [['1º trimestre', filt(PN_EXAMES.filter(x => x[0].startsWith('t1')))], ['2º trimestre', filt(PN_EXAMES.filter(x => x[0].startsWith('t2')))], ['3º trimestre', filt(PN_EXAMES.filter(x => x[0].startsWith('t3')))]];
  return html`${al.length ? html`<div class="card" style="border-color:${al.some(a => a[0] === 'bad') ? 'var(--bad)' : 'var(--warn)'};margin-bottom:14px"><h3 style="margin:0 0 8px">Alertas</h3>${al.map(([c, t]) => html`<div class="pill ${c}" style="display:block;white-space:normal;margin-top:6px">${c === 'bad' ? '⚠ ' : ''}${t}</div>`)}</div>` : ''}
  <div class="grid g4">
    <div class="card kpi"><div class="l">Idade gestacional</div><div class="v">${ativa ? igTxt(ig) : '—'}</div><div class="tiny muted">${ativa ? (ig ? trimestre(ig) + 'º trimestre · por ' + (g.usg_data ? 'ultrassom' : 'DUM') : '') : (g.desfecho || 'encerrada') + (g.data_desfecho ? ' em ' + fDate(g.data_desfecho) : '')}</div></div>
    <div class="card kpi"><div class="l">Data provável do parto</div><div class="v" style="font-size:1.3rem">${dpp ? fDate(dpp) : '—'}</div><div class="tiny muted">${ativa && dpp ? (daysBetween(ymd(new Date()), dpp) >= 0 ? 'faltam ' + daysBetween(ymd(new Date()), dpp) + ' dias' : 'passou ' + -daysBetween(ymd(new Date()), dpp) + ' dias') : ''}</div></div>
    <div class="card kpi"><div class="l">Ganho de peso</div><div class="v">${ganho != null ? (ganho >= 0 ? '+' : '−') + num1(Math.abs(ganho)) + ' kg' : '—'}</div><div class="tiny muted">${faixa ? `meta total ${num1(faixa[0])}–${num1(faixa[1])} kg (IMC ${num1(imc)}, ${faixa[2]})` : 'informe peso pré-gestacional e altura'}</div></div>
    <div class="card kpi"><div class="l">Próxima consulta</div><div class="v" style="font-size:1.3rem">${ativa && prox ? fDate(prox) : '—'}</div><div class="tiny muted">${ativa && ig ? (ig.sem < 28 ? 'mensal até 28 sem' : ig.sem < 36 ? 'quinzenal até 36 sem' : 'semanal até o parto') : ''}</div></div></div>
  <div class="grid g2 collapse" style="margin-top:14px">
    <div class="card"><div class="row between"><h2 style="margin:0">Gestação</h2><button class="btn sm" data-act="pnEdit" data-id="${g.id}" data-p="${p.id}">${icon('edit')} Editar</button></div>
      <div class="list" style="margin-top:10px">
        <div class="li"><span class="grow">Risco</span><span class="pill ${PN_RISCO[g.risco || 'habitual'][0]}">${PN_RISCO[g.risco || 'habitual'][1]}</span></div>
        <div class="li"><span class="grow">Antecedentes</span><b>G${g.gesta ?? '?'} P${g.para ?? '?'} A${g.abortos ?? '?'}</b>${g.cesareas ? html`<span class="tiny muted">${g.cesareas} cesárea(s)</span>` : ''}</div>
        <div class="li"><span class="grow">DUM</span><span>${g.dum ? fDate(g.dum) : '—'}</span></div>
        <div class="li"><span class="grow">1º ultrassom</span><span>${g.usg_data ? `${fDate(g.usg_data)} · ${g.usg_ig_semanas}s${g.usg_ig_dias ? ' ' + g.usg_ig_dias + 'd' : ''}` : '—'}</span></div>
        <div class="li"><span class="grow">Tipo sanguíneo</span><b>${g.tipo_sanguineo || '—'}${g.fator_rh ? (g.fator_rh === 'negativo' ? ' Rh−' : ' Rh+') : ''}</b></div>
        <div class="li"><span class="grow">Peso pré-gestacional</span><span>${g.peso_pre ? kg(g.peso_pre) : '—'}${g.altura ? ' · ' + num1(g.altura) + ' m' : ''}</span></div>
      </div>
      ${(g.fatores_risco || []).length ? html`<div class="row" style="gap:6px;margin-top:10px">${g.fatores_risco.map(x => html`<span class="pill warn">${x}</span>`)}</div>` : ''}
      ${g.observacoes ? html`<p class="small" style="white-space:pre-wrap;margin:10px 0 0">${g.observacoes}</p>` : ''}
      ${ativa ? html`<div class="row" style="margin-top:12px"><button class="btn primary" data-act="pnVisit" data-g="${g.id}">${icon('plus')} Registrar consulta</button>${p.phone && prox ? html`<a class="btn" target="_blank" rel="noopener" href="${waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Aqui é da ${S.clinic.name}. Sua próxima consulta de pré-natal está prevista para ${fDate(prox)}. Responda esta mensagem para confirmarmos o horário. 💚`)}">${icon('wa')} Lembrete</a>` : ''}</div>` : ''}</div>
    <div class="card"><h2 style="margin:0">Evolução do peso</h2><div style="margin-top:10px">${weightChart(pnWeightLogs([...visits].reverse()), null)}</div>
      ${faixa && ig ? html`<p class="tiny muted" style="margin:8px 0 0">No 1º trimestre o ganho esperado é pequeno (0,5–2 kg); depois, cerca de ${faixa[0] >= 11.5 ? '0,4–0,5' : faixa[0] >= 7 ? '0,3' : '0,2–0,3'} kg por semana.</p>` : ''}</div></div>
  <div class="card" style="margin-top:14px"><div class="row between"><h2 style="margin:0">Consultas (${visits.length})</h2>${ativa ? html`<button class="btn sm primary" data-act="pnVisit" data-g="${g.id}">${icon('plus')} Registrar consulta</button>` : ''}</div>
    ${visits.length ? html`<div class="tblwrap" style="margin-top:10px"><table class="tbl"><tr><th>Data</th><th>IG</th><th>Peso</th><th>PA</th><th class="hide-m">AU</th><th class="hide-m">BCF</th><th class="hide-m">Edema</th><th>Conduta</th><th></th></tr>
      ${visits.map(v => { const igv = pnIG(g, v.data); const hip = v.pa_sis >= 140 || v.pa_dia >= 90; return html`<tr><td class="small">${fDate(v.data)}</td><td class="small">${igTxt(igv)}</td><td class="small">${v.peso != null ? kg(v.peso) : '—'}</td>
        <td class="small" style="${hip ? 'color:var(--bad);font-weight:700' : ''}">${v.pa_sis ? v.pa_sis + '/' + v.pa_dia : '—'}</td><td class="hide-m small">${v.altura_uterina ? num1(v.altura_uterina) + ' cm' : '—'}</td>
        <td class="hide-m small" style="${v.bcf && (v.bcf < 110 || v.bcf > 160) ? 'color:var(--bad);font-weight:700' : ''}">${v.bcf || '—'}</td><td class="hide-m small">${v.edema || '—'}</td>
        <td class="small">${[v.queixas ? 'Queixa: ' + v.queixas : '', v.conduta].filter(Boolean).join(' · ') || '—'}${v.apresentacao ? html`<div class="tiny muted">${v.apresentacao}${v.mov_fetal === false ? ' · MF ausentes' : ''}</div>` : ''}<div class="tiny muted">${v.professional_name || ''}</div></td>
        <td class="num" style="white-space:nowrap"><button class="btn sm ghost" data-act="pnVisit" data-g="${g.id}" data-id="${v.id}" aria-label="Editar">${icon('edit')}</button><button class="btn sm ghost danger" data-act="pnDelVisit" data-id="${v.id}" aria-label="Excluir">${icon('x')}</button></td></tr>`; })}</table></div>`
      : html`<p class="small muted">Nenhuma consulta registrada nesta gestação.</p>`}</div>
  <div class="grid g2 collapse" style="margin-top:14px">
    <div class="card"><div class="row between"><h2 style="margin:0">Exames</h2><a class="btn sm" href="#/prescrever?p=${p.id}">${icon('file')} Pedir exames</a></div>
      ${grupos.map(([t, it]) => html`<h3 style="margin:12px 0 4px">${t}</h3><div class="list">${it.map(ckRow)}</div>`)}</div>
    <div class="card"><h2 style="margin:0">Vacinas e imunização</h2><div class="list" style="margin-top:10px">${filt(PN_VACINAS).map(ckRow)}</div>
      <p class="tiny muted" style="margin-bottom:0">Confira sempre o calendário vigente do Programa Nacional de Imunizações. Vacinas de vírus vivo (tríplice viral, febre amarela, varicela) são contraindicadas na gestação.</p></div></div>
  ${pnHistorico(p, historico)}`;
};
function pnHistorico(p, gs) {
  if (!gs.length) return html`<div class="row" style="margin-top:14px"><a class="btn sm ghost" href="#/paciente/${p.id}?tab=prenatal&novo=1">${icon('plus')} Registrar outra gestação</a></div>`;
  return html`<div class="card" style="margin-top:14px"><div class="row between"><h3 style="margin:0">Outras gestações</h3><a class="btn sm" href="#/paciente/${p.id}?tab=prenatal&novo=1">${icon('plus')} Nova gestação</a></div><div class="list" style="margin-top:8px">${gs.map(x => html`<a class="li" href="#/paciente/${p.id}?tab=prenatal&g=${x.id}"><span class="grow"><span class="t">DPP ${pnDPP(x) ? fDate(pnDPP(x)) : '—'}</span><span class="tiny muted">${x.status === 'ativa' ? 'em acompanhamento' : (x.desfecho || 'encerrada') + (x.data_desfecho ? ' · ' + fDate(x.data_desfecho) : '')}</span></span>${icon('chev')}</a>`)}</div></div>`;
}
act('pnEdit', async el => { const [g, p] = await Promise.all([db.get('prenatal_pregnancies', el.dataset.id), db.get('patients', el.dataset.p)]); modal('Editar gestação', pnForm(p, g), { wide: true }); });

/* ---------- Consulta de pré-natal ---------- */
act('pnVisit', async el => {
  const g = await db.get('prenatal_pregnancies', el.dataset.g); const v = el.dataset.id ? await db.get('prenatal_visits', el.dataset.id) : { data: ymd(new Date()), edema: 'ausente', mov_fetal: true };
  const n = x => x == null ? '' : String(x).replace('.', ',');
  const ig = pnIG(g, v.data);
  modal((v.id ? 'Editar' : 'Registrar') + ' consulta de pré-natal', html`<form data-form="pnSaveVisit" class="stack"><input type="hidden" name="id" value="${v.id || ''}"><input type="hidden" name="pregnancy_id" value="${g.id}"><input type="hidden" name="patient_id" value="${g.patient_id}">
    <div class="grid g3"><label class="f"><span>Data <i>*</i></span><input class="in" type="date" name="data" value="${v.data}" max="${ymd(new Date())}" required></label>
      <div class="f"><span>Idade gestacional</span><div class="in" style="background:transparent">${igTxt(ig)}</div></div>
      <label class="f"><span>Peso (kg)</span><input class="in" name="peso" inputmode="decimal" value="${n(v.peso)}"></label></div>
    <div class="grid g4"><label class="f"><span>PA sistólica</span><input class="in" name="pa_sis" inputmode="numeric" value="${v.pa_sis ?? ''}" placeholder="110"></label>
      <label class="f"><span>PA diastólica</span><input class="in" name="pa_dia" inputmode="numeric" value="${v.pa_dia ?? ''}" placeholder="70"></label>
      <label class="f"><span>Altura uterina (cm)</span><input class="in" name="altura_uterina" inputmode="decimal" value="${n(v.altura_uterina)}"></label>
      <label class="f"><span>BCF (bpm)</span><input class="in" name="bcf" inputmode="numeric" value="${v.bcf ?? ''}" placeholder="140"></label></div>
    <div class="grid g3"><label class="f"><span>Edema</span><select class="in" name="edema">${PN_EDEMA.map(x => html`<option ${v.edema === x ? 'selected' : ''}>${x}</option>`)}</select></label>
      <label class="f"><span>Apresentação fetal</span><select class="in" name="apresentacao">${PN_APRES.map(x => html`<option ${v.apresentacao === x ? 'selected' : ''}>${x}</option>`)}</select></label>
      <label class="f"><span>Movimentos fetais</span><select class="in" name="mov_fetal">${[['', 'Não avaliado'], ['sim', 'Presentes'], ['nao', 'Ausentes ou reduzidos']].map(([k, l]) => html`<option value="${k}" ${(v.mov_fetal === true && k === 'sim') || (v.mov_fetal === false && k === 'nao') || (v.mov_fetal == null && k === '') ? 'selected' : ''}>${l}</option>`)}</select></label></div>
    <label class="f"><span>Queixas</span><input class="in" name="queixas" value="${v.queixas || ''}" placeholder="Náuseas, dor, sangramento, perda de líquido…"></label>
    <label class="f"><span>Conduta e orientações</span><textarea class="in" name="conduta" rows="3">${v.conduta || ''}</textarea></label>
    <p class="tiny muted" style="margin:0">PA ≥ 140/90, BCF fora de 110–160 bpm e altura uterina fora do esperado geram alerta na ficha da gestante.</p>
    <button class="btn primary" type="submit">Salvar consulta</button></form>`, { wide: true });
});
onForm('pnSaveVisit', async d => {
  const num = (k, min, max, lbl) => { if (d[k] === '' || d[k] == null) return null; const x = parseMoney(d[k]); if (!isFinite(x) || x < min || x > max) throw new Error(`${lbl} fora do esperado (${min}–${max}).`); return x; };
  const row = { pregnancy_id: d.pregnancy_id, patient_id: d.patient_id, data: d.data, peso: num('peso', 30, 300, 'Peso'), pa_sis: num('pa_sis', 50, 260, 'PA sistólica'), pa_dia: num('pa_dia', 30, 180, 'PA diastólica'),
    altura_uterina: num('altura_uterina', 5, 50, 'Altura uterina'), bcf: num('bcf', 50, 250, 'BCF'), edema: d.edema || null, apresentacao: nz(d.apresentacao),
    mov_fetal: d.mov_fetal === 'sim' ? true : d.mov_fetal === 'nao' ? false : null, queixas: nz(d.queixas), conduta: nz(d.conduta) };
  if ((row.pa_sis == null) !== (row.pa_dia == null)) throw new Error('Informe a PA sistólica e a diastólica.');
  if (row.pa_sis != null && row.pa_sis <= row.pa_dia) throw new Error('A PA sistólica deve ser maior que a diastólica.');
  if (!d.data || d.data > ymd(new Date())) throw new Error('Informe uma data até hoje.');
  if (d.id) await db.update('prenatal_visits', d.id, row);
  else await db.insert('prenatal_visits', { ...row, professional_id: S.me?.user_id || null, professional_name: S.me?.full_name || null });
  closeModal(); toast('Consulta salva.', 'ok'); router();
});
act('pnDelVisit', async el => { if (await confirmBox('Excluir esta consulta de pré-natal?', 'Excluir')) { await db.remove('prenatal_visits', el.dataset.id); router(); } });

/* ---------- Checklist de exames e vacinas ---------- */
act('pnCheck', async el => {
  const g = await db.get('prenatal_pregnancies', el.dataset.g); const k = el.dataset.k; const it = (g.checklist || {})[k] || {};
  const item = [...PN_EXAMES, ...PN_VACINAS].find(x => x[0] === k); if (!item) return;
  modal(item[1], html`<form data-form="pnSaveCheck" class="stack"><input type="hidden" name="g" value="${g.id}"><input type="hidden" name="k" value="${k}">
    <div class="grid g2"><label class="f"><span>Data de realização</span><input class="in" type="date" name="data" value="${it.data || ymd(new Date())}" max="${ymd(new Date())}"></label>
      <label class="f"><span>${k.startsWith('v_') ? 'Dose / lote' : 'Resultado'}</span><input class="in" name="resultado" value="${it.resultado || ''}" placeholder="${k.startsWith('v_') ? 'Dose única' : 'Normal, reagente, valor…'}"></label></div>
    <div class="row"><button class="btn primary" type="submit">Salvar</button>${it.data ? html`<button class="btn danger" type="button" data-act="pnClearCheck" data-g="${g.id}" data-k="${k}">Desmarcar</button>` : ''}</div></form>`);
});
onForm('pnSaveCheck', async d => {
  if (!d.data) throw new Error('Informe a data.');
  const g = await db.get('prenatal_pregnancies', d.g);
  await db.update('prenatal_pregnancies', d.g, { checklist: { ...(g.checklist || {}), [d.k]: { data: d.data, resultado: nz(d.resultado) } } });
  closeModal(); toast('Registrado.', 'ok'); router();
});
act('pnClearCheck', async el => {
  const g = await db.get('prenatal_pregnancies', el.dataset.g); const ck = { ...(g.checklist || {}) }; delete ck[el.dataset.k];
  await db.update('prenatal_pregnancies', el.dataset.g, { checklist: ck });
  closeModal(); toast('Item desmarcado.', 'ok'); router();
});
