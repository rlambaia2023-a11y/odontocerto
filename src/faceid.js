/* ===== Face ID / biometria do aparelho (passkeys, WebAuthn) =====
   Atalho opcional de entrada: a senha continua valendo e as regras de cadastro obrigatório não mudam.
   O rosto/digital nunca sai do aparelho; o PEPMH guarda só a chave pública (tabela user_passkeys).
   Quem usa: login (botão "Entrar com Face ID"), Meus dados / Configurações (ativar e remover aparelhos) e
   o responsável (master) em Editar paciente e na Equipe (ver e remover o Face ID de qualquer pessoa).
   Servidor: função supabase/functions/passkey. */
const FaceID = {
  ok: () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext),
  async call(action, body = {}, withSession = true) {
    const go = () => {
      const tok = withSession ? LS.get('pepmh_auth')?.access_token : null;
      return fetch(CFG.url + '/functions/v1/passkey', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + (tok || CFG.key), 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
    };
    let r; try { r = await go(); } catch { const e = new Error('Sem conexão com a internet. O Face ID precisa de internet.'); e.net = true; throw e; }
    if (r.status === 401 && withSession && await Auth.refresh()) r = await go();
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || 'Não foi possível concluir. Tente de novo.');
    return j;
  },
  dec(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); s += '==='.slice((s.length + 3) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer; },
  enc(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  createOpts(o) { return { ...o, challenge: FaceID.dec(o.challenge), user: { ...o.user, id: FaceID.dec(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: FaceID.dec(c.id) })) }; },
  getOpts(o) { return { ...o, challenge: FaceID.dec(o.challenge), allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: FaceID.dec(c.id) })) }; },
  regJSON(c) {
    const r = c.response;
    return { id: c.id, rawId: FaceID.enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined, clientExtensionResults: c.getClientExtensionResults?.() || {},
      response: { clientDataJSON: FaceID.enc(r.clientDataJSON), attestationObject: FaceID.enc(r.attestationObject), transports: r.getTransports?.() || [] } };
  },
  authJSON(c) {
    const r = c.response;
    return { id: c.id, rawId: FaceID.enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined, clientExtensionResults: c.getClientExtensionResults?.() || {},
      response: { clientDataJSON: FaceID.enc(r.clientDataJSON), authenticatorData: FaceID.enc(r.authenticatorData), signature: FaceID.enc(r.signature), userHandle: r.userHandle ? FaceID.enc(r.userHandle) : undefined } };
  },
  // erros do navegador em português claro
  erro(e) {
    const n = e?.name;
    if (n === 'NotAllowedError' || n === 'AbortError') return new Error('O Face ID foi cancelado ou o tempo acabou. Tente de novo ou entre com e-mail e senha.');
    if (n === 'InvalidStateError') return new Error('Este aparelho já está com o Face ID ativado para a sua conta.');
    if (n === 'SecurityError') return new Error('O navegador bloqueou por segurança. Abra o PEPMH pelo endereço mhcuidar.com.br no Safari ou no Chrome.');
    if (n === 'NotSupportedError') return new Error('Este aparelho ou navegador não tem Face ID, digital ou Windows Hello disponível.');
    return e instanceof Error ? e : new Error('Algo deu errado com o Face ID.');
  },
  quando: d => d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
};

/* ---------- entrar com Face ID (tela de login) ---------- */
function faceIdLoginButton() {
  if (!FaceID.ok() || !(CFG.url && CFG.key)) return '';
  return html`<button class="btn block" type="button" data-act="faceIdLogin" style="margin-top:10px">${icon('lock')} Entrar com Face ID ou digital</button>
    <p class="tiny muted" style="text-align:center;margin:6px 0 0">Só funciona depois de ativar em Meus dados (ou Configurações). A senha continua valendo.</p>`;
}
act('faceIdLogin', async el => {
  el.disabled = true;
  try {
    const o = await FaceID.call('login_options', {}, false);
    let cred; try { cred = await navigator.credentials.get({ publicKey: FaceID.getOpts(o.options) }); } catch (e) { throw FaceID.erro(e); }
    const v = await FaceID.call('login_verify', { flow: o.flow, response: FaceID.authJSON(cred) }, false);
    const d = await Auth.call('verify', { type: 'magiclink', token_hash: v.token_hash });
    Auth.store(d); LS.set('pepmh_mode', 'remote');
    registrarAuditoria('login_sucesso', { origem: 'face_id' });
    await boot();
  } finally { el.disabled = false; }
});

/* ---------- a própria pessoa: ativar e remover aparelhos ---------- */
function faceIdCard() {
  if (isDemo() || !(CFG.url && CFG.key)) return '';
  const prev = AFTER; after(() => { if (typeof prev === 'function') prev(); faceIdLoad(); });
  return html`<div class="card" id="faceIdCard"><h3 style="margin-top:0">${icon('lock')} Entrar com Face ID</h3>
    <p class="small muted" style="margin-top:0">Atalho opcional: em vez de digitar a senha, você entra com o rosto, a digital ou o Windows Hello deste aparelho. A senha continua valendo. Sua biometria fica só no aparelho; o PEPMH guarda apenas uma chave de segurança.</p>
    <div id="faceIdList"><div class="small muted">Carregando…</div></div></div>`;
}
function faceIdRender(list) {
  const box = document.getElementById('faceIdList'); if (!box) return;
  const items = list.length ? html`<div class="list" style="margin-bottom:10px">${list.map(k => html`<div class="li small"><span class="grow"><b>${k.device || 'Aparelho'}</b>${k.synced ? ' · sincronizado (iCloud/Google)' : ''}<div class="tiny muted">Ativado em ${FaceID.quando(k.created_at)}${k.last_used_at ? ' · último uso ' + FaceID.quando(k.last_used_at) : ''}</div></span><button class="btn sm ghost danger" data-act="faceIdDel" data-id="${k.id}">${icon('trash')} Remover</button></div>`)}</div>`
    : html`<p class="small" style="margin:0 0 10px">Nenhum aparelho com Face ID ativado.</p>`;
  box.innerHTML = fv(html`${items}${FaceID.ok() ? html`<button class="btn primary" data-act="faceIdAdd">${icon('lock')} Ativar Face ID neste aparelho</button>` : html`<p class="tiny muted" style="margin:0">Este navegador não tem Face ID, digital ou Windows Hello disponível. Abra o PEPMH no Safari (iPhone) ou no Chrome para ativar.</p>`}`);
}
async function faceIdLoad() {
  try { faceIdRender((await FaceID.call('list')).list || []); }
  catch (e) { const box = document.getElementById('faceIdList'); if (box) box.innerHTML = fv(html`<p class="small muted" style="margin:0">${e.message}</p>`); }
}
act('faceIdAdd', async el => {
  el.disabled = true;
  try {
    const o = await FaceID.call('reg_options');
    let cred; try { cred = await navigator.credentials.create({ publicKey: FaceID.createOpts(o.options) }); } catch (e) { throw FaceID.erro(e); }
    const r = await FaceID.call('reg_verify', { flow: o.flow, response: FaceID.regJSON(cred) });
    faceIdRender(r.list || []);
    toast(r.synced ? 'Face ID ativado! Na próxima vez, toque em "Entrar com Face ID".' : 'Face ID ativado neste aparelho! Na próxima vez, toque em "Entrar com Face ID".', 'ok');
  } finally { el.disabled = false; }
});
act('faceIdDel', async el => {
  if (!await confirmBox('Remover o Face ID deste aparelho? Depois disso, para entrar por ele, só com e-mail e senha (ou ativando de novo).', 'Remover')) return;
  const r = await FaceID.call('remove', { id: el.dataset.id }); faceIdRender(r.list || []); toast('Face ID removido.', 'ok');
});

/* ---------- responsável (master): ver e remover o Face ID de qualquer paciente ou membro da equipe ---------- */
function faceIdAdminButton(target) {
  if (S.me?.role !== 'owner' || isDemo()) return '';
  return html`<button type="button" class="btn sm" data-act="faceIdAdmin" ${target.patient ? html`data-patient="${target.patient}"` : html`data-member="${target.member}"`} data-name="${target.name || ''}">${icon('lock')} Face ID</button>`;
}
function faceIdAdminBox(p) {
  if (S.me?.role !== 'owner' || isDemo() || !p?.user_id) return '';
  return html`<div class="card" style="margin-top:14px;background:#fafbfc"><h3 style="margin-top:0">${icon('lock')} Face ID do paciente</h3>
    <p class="small muted" style="margin-top:0">Veja em quais aparelhos ${p.name.split(' ')[0]} ativou o Face ID e remova qualquer um (aparelho perdido, trocado ou acesso indevido). A senha não muda.</p>
    ${faceIdAdminButton({ patient: p.id, name: p.name })}</div>`;
}
function faceIdAdminTarget(el) { return el.dataset.patient ? { patient_id: el.dataset.patient } : { member_user_id: el.dataset.member }; }
function faceIdAdminModal(el, list) {
  const name = el.dataset.name || '';
  const attrs = el.dataset.patient ? html`data-patient="${el.dataset.patient}"` : html`data-member="${el.dataset.member}"`;
  modal('Face ID · ' + name, html`${list.length ? html`<div class="list">${list.map(k => html`<div class="li small"><span class="grow"><b>${k.device || 'Aparelho'}</b>${k.synced ? ' · sincronizado' : ''}<div class="tiny muted">Ativado em ${FaceID.quando(k.created_at)}${k.last_used_at ? ' · último uso ' + FaceID.quando(k.last_used_at) : ' · ainda não usado'}</div></span><button class="btn sm ghost danger" data-act="faceIdAdminDel" ${attrs} data-name="${name}" data-id="${k.id}">${icon('trash')} Remover</button></div>`)}</div>
    <button class="btn danger" style="margin-top:12px" data-act="faceIdAdminDel" ${attrs} data-name="${name}" data-id="all">${icon('trash')} Remover de todos os aparelhos</button>`
    : html`<p style="margin-top:0">${name || 'Esta pessoa'} não tem Face ID ativado em nenhum aparelho.</p>`}
    <p class="tiny muted">Remover o Face ID não muda a senha: a pessoa continua entrando com e-mail e senha e pode ativar de novo depois.</p>`);
}
act('faceIdAdmin', async el => {
  el.disabled = true;
  try { const r = await FaceID.call('admin_list', faceIdAdminTarget(el)); faceIdAdminModal(el, r.list || []); }
  finally { el.disabled = false; }
});
act('faceIdAdminDel', async el => {
  const all = el.dataset.id === 'all'; const name = el.dataset.name || 'esta pessoa';
  if (!await confirmBox(all ? `Remover o Face ID de ${name} em todos os aparelhos?` : `Remover o Face ID de ${name} neste aparelho?`, 'Remover')) return;
  const r = await FaceID.call('admin_remove', { ...faceIdAdminTarget(el), id: el.dataset.id });
  faceIdAdminModal(el, r.list || []); toast('Face ID removido.', 'ok');
});
