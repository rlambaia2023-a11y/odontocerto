/* ===== Consulta Medicações: bulas oficiais da ANVISA (#/consulta-medicacoes) =====
   Referência para a profissional/equipe clínica antes/durante a prescrição.
   Não substitui a prescrição nem a assinatura dos documentos, e paciente não
   acessa nesta v1 (o menu é da área clínica e o servidor exige equipe).
   Busca no servidor do MH Cuidar (/api/medicacoes): sem credencial da ANVISA
   responde a base pública de Dados Abertos (mensal); com credencial no
   servidor, a API oficial. O botão de cada resultado abre a bula vigente no
   Bulário Eletrônico, pelo número de registro. Nenhum dado de paciente é
   enviado: só o termo da medicação. */
async function medicacoesApi(path, body, retry = true) {
  const auth = LS.get('pepmh_auth');
  const res = await fetch('/api/medicacoes/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + (auth?.access_token || ''), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry && auth?.refresh_token && await Auth.refresh()) return medicacoesApi(path, body, false);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error || 'Erro ' + res.status), { status: res.status });
  return d;
}
const MED = { termo: '', tipo: 'auto', pagina: 1, total: 0, tamanho: 20, fonte: '', aviso: '' };
function medCartao(i) {
  const ativo = (i.situacao_registro || '').toLowerCase() === 'ativo';
  const meta = [
    i.empresa, i.categoria, i.classe_terapeutica,
    i.numero_registro ? 'Registro ' + i.numero_registro : '',
    i.data_bula ? 'Bula de ' + i.data_bula : '',
    i.vencimento_registro ? 'Registro válido até ' + i.vencimento_registro : '',
  ].filter(Boolean).join(' · ');
  return html`<div class="li" style="align-items:flex-start">
    <span class="grow">
      <span class="t" style="white-space:normal">${i.nome || 'Medicamento'}</span>
      ${i.situacao_registro ? html` <span class="pill ${ativo ? 'ok' : 'gray'}">${i.situacao_registro}</span>` : ''}
      ${i.principio_ativo ? html`<br><span class="small">${i.principio_ativo}</span>` : ''}
      <br><span class="tiny muted">${meta}</span>
    </span>
    ${i.bula_oficial_url ? html`<a class="btn primary sm" target="_blank" rel="noopener" href="${i.bula_oficial_url}">${icon('file')} Bula oficial na ANVISA</a>` : ''}
  </div>`;
}
function medResultados(d) {
  MED.total = d.total; MED.pagina = d.pagina; MED.fonte = d.fonte || ''; MED.aviso = d.aviso || '';
  const paginas = Math.max(1, Math.ceil(d.total / d.tamanho));
  if (!d.itens.length) return html`<div class="card empty">${icon('search')}<h2>Nenhuma medicação encontrada</h2>
    <p class="muted">Confira a grafia ou busque pelo princípio ativo ou pelo número de registro da embalagem.</p></div>`;
  return html`<p class="small muted" style="margin:14px 2px 8px">${d.itens.length} de ${d.total} resultado(s) · Fonte: ${d.fonte}</p>
    <div class="list">${d.itens.map(medCartao)}</div>
    ${paginas > 1 ? html`<div class="row between" style="margin-top:12px">
      <button class="btn sm" data-act="medPagina" data-p="${d.pagina - 1}" ${d.pagina <= 1 ? 'disabled' : ''}>Anterior</button>
      <span class="small muted">Página ${d.pagina} de ${paginas}</span>
      <button class="btn sm" data-act="medPagina" data-p="${d.pagina + 1}" ${d.pagina >= paginas ? 'disabled' : ''}>Próxima</button>
    </div>` : ''}`;
}
async function medBuscar(pagina = 1) {
  const box = document.getElementById('med-resultados');
  if (!box) return;
  box.innerHTML = fv(html`<div class="card"><p class="muted" style="margin:0">Buscando na ANVISA… A primeira busca depois que o servidor reinicia pode demorar um pouco, enquanto a base de medicamentos é baixada uma vez.</p></div>`);
  try {
    const d = await medicacoesApi('buscar', { termo: MED.termo, tipo: MED.tipo, pagina, tamanho: MED.tamanho });
    box.innerHTML = fv(medResultados(d));
  } catch (e) {
    box.innerHTML = fv(html`<div class="card empty">${icon('search')}<h2>Não foi possível buscar agora</h2>
      <p class="muted">${e.message}</p>
      <button class="btn primary" data-act="medRepetir">Tentar de novo</button></div>`);
  }
}
act('medPagina', el => { const p = Number(el.dataset.p); if (p >= 1) medBuscar(p); });
act('medRepetir', () => medBuscar(MED.pagina));
onForm('medBuscar', async d => { MED.termo = String(d.termo || '').trim(); MED.tipo = d.tipo || 'auto'; await medBuscar(1); });
route('/consulta-medicacoes', async (params, q) => {
  const head = html`<div class="pagehead"><h1>Consulta Medicações</h1><span class="pill">Bulas oficiais · ANVISA</span></div>`;
  if (!isClinical()) return html`${head}<div class="card empty">${icon('pill')}<h2>Área clínica</h2>
    <p class="muted">A Consulta Medicações é referência de bula para a profissional e a equipe clínica, antes ou durante a prescrição. Paciente não acessa nesta versão.</p>
    <a class="btn" href="#/">Voltar ao início</a></div>`;
  if (isDemo()) return html`${head}<div class="card empty">${icon('pill')}<h2>Demonstração</h2>
    <p class="muted">Na demonstração a busca de bulas não roda, porque ela é feita no servidor com o login da equipe. No sistema real, busque pelo nome, princípio ativo ou número de registro e abra a bula oficial da ANVISA de cada resultado.</p></div>`;
  let status = null;
  try { status = await medicacoesApi('status'); } catch (e) { status = { mensagem: e.message }; }
  const inicial = String(q.get('q') || '').trim();
  if (inicial) { MED.termo = inicial; MED.tipo = 'auto'; after(() => medBuscar(1)); }
  return html`${head}
    <p class="muted" style="margin-top:0;max-width:760px">Confira a bula oficial antes ou durante a prescrição. Esta consulta é só referência: não substitui a prescrição nem a assinatura dos documentos, e nenhum dado da paciente é enviado à ANVISA.</p>
    <div class="card">
      <form class="row" data-form="medBuscar" style="align-items:flex-end">
        <label class="f" style="flex:1;min-width:220px"><span>Medicação</span>
          <input class="in" name="termo" required minlength="2" maxlength="100" value="${MED.termo}" placeholder="Nome, princípio ativo ou número de registro" autocomplete="off"></label>
        <label class="f" style="min-width:170px"><span>Buscar por</span>
          <select class="in" name="tipo">
            <option value="auto" ${MED.tipo === 'auto' ? 'selected' : ''}>Automático</option>
            <option value="nome" ${MED.tipo === 'nome' ? 'selected' : ''}>Nome</option>
            <option value="principio" ${MED.tipo === 'principio' ? 'selected' : ''}>Princípio ativo</option>
            <option value="registro" ${MED.tipo === 'registro' ? 'selected' : ''}>Nº de registro</option>
          </select></label>
        <button class="btn primary" type="submit">${icon('search')} Buscar</button>
      </form>
      <p class="tiny muted" style="margin:10px 0 0">${status?.mensagem || 'Busca na base oficial da ANVISA. A bula vigente é a do botão oficial de cada resultado.'}</p>
    </div>
    <div id="med-resultados">${inicial ? '' : html`<div class="card empty" style="margin-top:14px">${icon('pill')}
      <p class="muted">Digite uma medicação, por exemplo dipirona ou amoxicilina, e abra a bula oficial do resultado.</p></div>`}</div>`;
}, 'medicacoes');
