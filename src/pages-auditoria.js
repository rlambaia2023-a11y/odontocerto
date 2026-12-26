/* ===== Auditoria e Uso (só o administrador master) =====
   Quem entrou, quem tentou e não conseguiu, quem abriu prontuário (só o ID
   do paciente, nunca o nome), pacientes criados/editados/excluídos,
   consultas, buscas de medicações e cadastros de clínica. Os dados vêm da
   função auditoria_resumo no banco (migração 20261226_auditoria_clinica.sql),
   que só responde para o master de plataforma: nenhuma clínica vê log de
   outra, e nesta versão nem a própria clínica vê. Sem a migração aplicada,
   a tela avisa e mostra o erro real, sem fingir que está registrando.
   Retenção: auditoria de prontuário fica guardada, sem limpeza automática;
   o prazo de guarda é decisão pendente. */
const AUD_TIPO = {
  login_sucesso: 'Entrou', login_falha: 'Falha ao entrar', logout: 'Saiu',
  cadastro_criado: 'Cadastro de clínica recebido', cadastro_aprovado: 'Cadastro aprovado',
  cadastro_recusado: 'Cadastro recusado', prontuario_aberto: 'Prontuário aberto',
  paciente_criado: 'Paciente criado', paciente_editado: 'Paciente editado',
  paciente_excluido: 'Paciente excluído', receita_emitida: 'Receita emitida',
  documento_gerado: 'Documento gerado', documento_excluido: 'Documento excluído',
  consulta_marcada: 'Consulta marcada', consulta_cancelada: 'Consulta cancelada',
  consulta_excluida: 'Consulta excluída', busca_medicacoes: 'Busca de medicações',
  agenda_aberta: 'Agenda aberta', tela_visitada: 'Tela visitada',
};
const AUD_MOTIVO = {
  credenciais: 'e-mail ou senha incorretos', bloqueada: 'conta bloqueada (5 senhas erradas)',
  aguardando_aprovacao: 'clínica aguardando aprovação', cadastro_recusado: 'cadastro recusado',
  sem_confirmacao: 'e-mail não confirmado', sem_conexao: 'sem conexão',
};
const AUD_PAPEL = {
  master: 'Master', owner: 'Responsável', dentista: 'Profissional', secretaria: 'Secretária / recepção',
  paciente: 'Paciente', pendente: 'Clínica pendente', anonimo: 'Sem login', sistema: 'Sistema',
  clinica: 'Clínica', usuario: 'Conta sem clínica',
};
const audLista = (itens, linha, vazio) => itens?.length
  ? html`<div class="list">${itens.map(linha)}</div>`
  : html`<p class="muted small">${vazio}</p>`;
const audId = id => id ? html`<code class="tiny" style="user-select:all;overflow-wrap:anywhere" title="ID interno do paciente (sem nome nesta tela)">${id}</code>` : '';

route('/auditoria', async (_, q) => {
  const dias = [1, 7, 30].includes(+q.get('d')) ? +q.get('d') : 1;
  const head = html`<div class="pagehead"><h1>Auditoria e Uso</h1></div>`;
  if (isDemo()) return html`${head}<div class="card empty"><p class="muted">A auditoria não funciona no modo demonstração.</p></div>`;
  const seg = html`<div class="seg" style="margin-bottom:14px">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(([d, l]) => html`<a class="${dias === d ? 'on' : ''}" href="#/auditoria?d=${d}">${l}</a>`)}</div>`;
  let r;
  try {
    r = await db.rpc('auditoria_resumo', { p_dias: dias });
  } catch (e) {
    if (e.net) return html`${head}<div class="card"><h2>Sem internet</h2><p class="muted">A auditoria precisa de internet. Conecte-se e abra esta tela de novo.</p></div>`;
    if (e.status === 404 || /auditoria_resumo|schema cache|could not find the function/i.test(e.message)) return html`${head}<div class="card"><h2>Registro ainda não ligado no banco</h2>
      <p class="muted">A tela já está publicada, mas o banco ainda não tem a auditoria. Aplique a migração <b>supabase/migrations/20261226_auditoria_clinica.sql</b> no SQL Editor do Supabase (projeto pepmh), colando o arquivo inteiro, e abra esta tela de novo. Ela é aditiva e pode ser rodada de novo sem efeito colateral.</p>
      <p class="small muted">Enquanto isso, o sistema funciona normalmente e nenhum evento é gravado. Erro devolvido pelo banco: <code>${e.message}</code></p></div>`;
    return html`${head}<div class="card"><h2>Acesso restrito</h2><p class="muted">Só o administrador master vê a auditoria. Se você é o master e viu esta tela, inclua o seu ID na tabela <b>platform_admins</b> pelo SQL Editor do Supabase.</p><p class="tiny muted">Seu ID: <code style="user-select:all;overflow-wrap:anywhere">${Auth.userId()}</code></p></div>`;
  }
  const t = r.totais || {};
  const kpi = (l, v) => html`<div class="card kpi"><div class="l">${l}</div><div class="v">${v ?? 0}</div></div>`;
  return html`${head}
    <p class="muted" style="margin-top:0;max-width:820px">Só metadado: quem, quando e qual registro pelo ID interno. Nome de paciente não aparece nesta tela, e nada de conteúdo clínico é registrado. A auditoria de prontuário fica guardada, sem limpeza automática — o prazo de guarda ainda será definido.</p>
    ${seg}
    ${(r.avisos || []).length ? html`<div class="card" style="border-color:var(--bad)"><p class="small" style="margin:0">Parte do resumo não carregou: ${r.avisos.map(a => `${a.bloco} (${a.erro})`).join(' · ')}</p></div>` : ''}
    <div class="grid g4" style="margin-bottom:14px">
      ${kpi('Equipe ativa', t.ativos)}${kpi('Entradas da equipe', t.logins)}${kpi('Falhas ao entrar', t.falhas)}
      ${kpi('Prontuários abertos', t.prontuarios)}${kpi('Consultas marcadas', t.marcadas)}${kpi('Consultas canceladas', t.canceladas)}
      ${kpi('Receitas emitidas', t.receitas)}${kpi('Documentos gerados', t.documentos)}
      ${kpi('Pacientes criados', t.pacientes_criados)}${kpi('Pacientes editados', t.pacientes_editados)}${kpi('Pacientes excluídos', t.pacientes_excluidos)}
      ${kpi('Buscas de medicações', t.buscas_medicacoes)}${kpi('Buscas sem resultado', t.buscas_sem_resultado)}
      ${kpi('Cadastros de clínica', t.cadastros)}${kpi('Entradas de paciente', t.logins_paciente)}${kpi('Agenda aberta', t.agenda)}
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Equipe mais ativa</h2>
        ${audLista(r.mais_ativos, m => html`<div class="li"><span class="grow"><span class="t">${m.email}</span><span class="tiny muted">${AUD_PAPEL[m.papel] || m.papel} · ${m.logins} entrada(s) · ${m.prontuarios} prontuário(s) · último uso ${fDT(m.ultimo)}</span></span><span class="pill">${m.eventos} eventos</span></div>`, 'Nenhum uso da equipe no período.')}</div>
      <div class="card"><h2>Entradas recentes da equipe</h2>
        ${audLista(r.logins_recentes, m => html`<div class="li"><span class="grow"><span class="t">${m.email}</span><span class="tiny muted">${AUD_PAPEL[m.papel] || m.papel || ''}${m.dispositivo ? ' · ' + m.dispositivo : ''}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Ninguém da equipe entrou no período.')}</div>
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Falhas ao entrar</h2>
        ${audLista(r.falhas_por_email, m => html`<div class="li"><span class="grow"><span class="t">${m.email}</span><span class="tiny muted">última ${fDT(m.ultima)}</span></span><span class="pill ${m.falhas >= 5 ? 'bad' : 'warn'}">${m.falhas} falha(s)</span></div>`, 'Nenhuma falha no período.')}
        ${r.falhas_recentes?.length ? html`<h3>Últimas tentativas</h3>${audLista(r.falhas_recentes.slice(0, 10), m => html`<div class="li"><span class="grow"><span class="t">${m.email || '—'}</span><span class="tiny muted">${AUD_MOTIVO[m.motivo] || m.motivo || ''}${m.dispositivo ? ' · ' + m.dispositivo : ''}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, '')}` : ''}</div>
      <div class="card"><h2>Prontuários abertos por quem</h2>
        ${audLista(r.prontuarios_por_quem, m => html`<div class="li"><span class="grow"><span class="t">${m.quem}</span><span class="tiny muted">${AUD_PAPEL[m.papel] || m.papel} · ${m.pacientes} paciente(s) · última ${fDT(m.ultima)}</span></span><span class="pill">${m.aberturas} abertura(s)</span></div>`, 'Nenhum prontuário aberto no período.')}</div>
    </div>
    <div class="card"><h2>Prontuários abertos recentes</h2>
      <p class="tiny muted" style="margin-top:0">Quem abriu e o ID interno do paciente. O nome do paciente não entra no registro nem nesta tela.</p>
      ${audLista(r.prontuarios_recentes, m => html`<div class="li"><span class="grow"><span class="t">${m.quem || '—'}</span><span class="tiny muted">${AUD_PAPEL[m.papel] || m.papel || ''}${m.clinica ? ' · ' + m.clinica : ''}</span><br>${audId(m.paciente_id)}</span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Nenhum prontuário aberto no período.')}</div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Pacientes criados, editados e excluídos</h2>
        ${audLista(r.pacientes_recentes, m => html`<div class="li"><span class="grow"><span class="t">${AUD_TIPO[m.tipo] || m.tipo}</span><span class="tiny muted">${m.quem || AUD_PAPEL[m.papel] || m.papel || ''}${m.clinica ? ' · ' + m.clinica : ''}</span><br>${audId(m.paciente_id)}</span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Nenhum paciente criado, editado ou excluído no período.')}</div>
      <div class="card"><h2>Consultas por clínica</h2>
        ${audLista(r.consultas_por_clinica, m => html`<div class="li"><span class="grow"><span class="t">${m.clinica}</span><span class="tiny muted">${m.pelo_paciente} marcada(s) pelo paciente</span></span><span class="pill ok">${m.marcadas} marcada(s)</span><span class="pill ${m.canceladas ? 'warn' : 'gray'}">${m.canceladas} cancelada(s)</span></div>`, 'Nenhuma consulta marcada ou cancelada no período.')}</div>
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Medicações mais buscadas</h2>
        ${audLista(r.medicacoes_termos, m => html`<div class="li"><span class="grow"><span class="t">${m.termo}</span><span class="tiny muted">${m.resultados ?? 0} resultado(s) · última ${fDT(m.ultima)}</span></span><span class="pill">${m.buscas} busca(s)</span></div>`, 'Nenhuma busca de medicações no período.')}</div>
      <div class="card"><h2>Buscas de medicações sem resultado</h2>
        ${audLista(r.medicacoes_sem_resultado, m => html`<div class="li"><span class="grow"><span class="t">${m.termo}</span><span class="tiny muted">última ${fDT(m.ultima)}</span></span><span class="pill warn">${m.buscas} busca(s)</span></div>`, 'Nenhuma busca sem resultado no período.')}</div>
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Cadastros de clínica recentes</h2>
        ${audLista(r.cadastros_recentes, m => html`<div class="li"><span class="grow"><span class="t">${m.clinica || 'Clínica'}</span><span class="tiny muted">${AUD_TIPO[m.tipo] || m.tipo}${m.responsavel ? ' · ' + m.responsavel : ''}${m.responsavel_email ? ' · ' + m.responsavel_email : ''}${m.quem ? ' · por ' + m.quem : ''}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Nenhum cadastro de clínica no período.')}</div>
      <div class="card"><h2>Aprovados que nunca entraram</h2>
        ${audLista(r.nunca_entraram, m => html`<div class="li"><span class="grow"><span class="t">${m.nome || m.email}</span><span class="tiny muted">${m.clinica} · ${AUD_PAPEL[m.papel] || m.papel} · ${m.email} · clínica desde ${fDate(m.criado_em)}</span></span></div>`, 'Todo mundo aprovado já entrou pelo menos uma vez.')}</div>
    </div>
    <div class="card"><h2>Eventos por tipo</h2>
      ${audLista(r.por_tipo, m => html`<div class="li"><span class="grow"><span class="t">${AUD_TIPO[m.tipo] || m.tipo}</span></span><span class="pill">${m.total}</span></div>`, 'Nenhum evento no período.')}</div>`;
}, 'auditoria');
