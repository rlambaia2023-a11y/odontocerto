/* ===== Suporte remoto: a equipe pede ajuda (#/ajuda); só o responsável pelo suporte vê a fila (#/suporte-remoto) ===== */
async function suporteApi(path, body, retry = true) {
  const auth = LS.get('pepmh_auth');
  const res = await fetch('/api/suporte/' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + (auth?.access_token || ''), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401 && retry && auth?.refresh_token && await Auth.refresh()) return suporteApi(path, body, false);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error || 'Erro ' + res.status), { status: res.status });
  return d;
}
async function checkSuporte() {
  if (isDemo() || !CFG.suporte || !isOwner()) return;
  try { S.suporte = !!(await suporteApi('status')).ok; renderShell(S.nav); } catch { S.suporte = false; }
}
const SUP_LINK = 'https://custom.teamviewer.com/mhcuidar'; // módulo QuickSupport "Suporte MH": link público, o atendimento cai na Fila de serviço do TeamViewer
const httpsUrl = u => /^https:\/\//i.test(u || '') ? u : '';

/* ---------- quem precisa de ajuda ---------- */
route('/ajuda', async () => html`<div class="pagehead"><h1>Preciso de ajuda</h1></div>
  <div class="card" style="max-width:560px">${isDemo() ? html`<p class="muted">O suporte remoto não funciona no modo demonstração.</p>` : html`<form class="stack" data-form="supPedir">
    <p class="muted" style="margin-top:0">Faça o pedido <b>no computador que está com problema</b>. O suporte só entra depois que você abrir o link e autorizar.</p>
    <label class="f"><span>Qual é o problema?</span><textarea class="in" name="problema" rows="3" required minlength="3" maxlength="200" placeholder="Ex.: a impressora não imprime a receita"></textarea></label>
    <label class="f"><span>Nome do computador ou setor (opcional)</span><input class="in" name="maquina" maxlength="60" placeholder="Ex.: Recepção"></label>
    <p class="tiny muted">Não escreva dados de pacientes aqui. Feche os prontuários antes de liberar a tela.</p>
    <button class="btn primary" type="submit">Pedir ajuda</button></form>`}</div>
  ${isDemo() || !CFG.suporte ? '' : html`<div class="card" style="max-width:560px"><h2>Ou use o programa de suporte</h2>
    <p class="muted">Baixe, abra o arquivo, escreva o problema e inicie a sessão. Não precisa instalar. Quando precisar de novo, é só abrir o mesmo programa.</p>
    <a class="btn" target="_blank" rel="noopener" href="${SUP_LINK}">Baixar suporte</a></div>`}`, 'ajuda');
onForm('supPedir', async (d, f) => {
  const r = await suporteApi('pedir', { problema: d.problema, maquina: d.maquina });
  f.outerHTML = fv(html`<div class="stack"><h2>${r.repetido ? 'Você já tem um pedido aberto' : 'Pedido enviado'}</h2><p>Código: <b style="font-size:1.3rem;user-select:all">${r.code}</b></p>
    <p><b>1.</b> Clique em “Liberar este computador”. Se aparecerem opções em inglês, escolha “Download single-use TeamViewer” e abra o arquivo baixado.<br><b>2.</b> Deixe aberto e espere o suporte.<br><b>3.</b> Quando aparecer o pedido de acesso, clique em permitir.</p>
    <a class="btn primary" target="_blank" rel="noopener" href="${httpsUrl(r.cliente)}">Liberar este computador</a>
    <a class="btn" target="_blank" rel="noopener" href="${waLink(r.whatsapp, `Olá! Preciso de suporte remoto no PEPMH.\nCódigo: ${r.code}\nProblema: ${d.problema}\nAtender: ${location.origin}/#/suporte-remoto`)}">${icon('wa')} Avisar o suporte no WhatsApp</a>${r.whatsapp ? '' : html`<p class="tiny muted">Escolha o contato do suporte na lista do WhatsApp.</p>`}</div>`);
});

/* ---------- fila do suporte ---------- */
let SUP_TIMER = null;
route('/suporte-remoto', async () => {
  const head = html`<div class="pagehead"><h1>Pedidos de suporte</h1><span class="tiny muted">atualiza a cada 20 s</span></div>`;
  if (isDemo()) return html`${head}<div class="card empty"><p class="muted">O suporte remoto não funciona no modo demonstração.</p></div>`;
  let d;
  try { d = await suporteApi('fila'); }
  catch (e) {
    if (e.status !== 403) throw e;
    return html`${head}<div class="card"><h2>Acesso restrito</h2><p class="muted">${e.message}</p><a class="btn primary" href="#/ajuda">Preciso de ajuda</a><p class="tiny muted">Seu ID: <code style="user-select:all;overflow-wrap:anywhere">${Auth.userId()}</code></p></div>`;
  }
  after(() => { clearInterval(SUP_TIMER); SUP_TIMER = setInterval(() => { if (!location.hash.startsWith('#/suporte-remoto')) clearInterval(SUP_TIMER); else if (!document.hidden && !document.getElementById('modal')) router(); }, 20000); });
  return html`${head}<div class="card">${d.pedidos.length ? html`<div class="list">${d.pedidos.map(p => html`<div class="li"><span class="grow"><span class="t">${p.quem}</span><span class="small">${p.problema}</span><br><span class="tiny muted">${p.code} · pedido em ${fDT(p.em)}</span></span><span class="pill ${p.pronto ? 'ok' : 'gray'}">${p.pronto ? 'Pronto' : 'Aguardando liberar'}</span>${httpsUrl(p.tecnico) ? html`<a class="btn ${p.pronto ? 'accent' : ''} sm" target="_blank" rel="noopener" href="${p.tecnico}">Atender</a>` : ''}</div>`)}</div>` : html`<div class="empty small">${icon('check')}<div>Nenhum pedido de ajuda agora.</div></div>`}</div>`;
}, 'suporte');
