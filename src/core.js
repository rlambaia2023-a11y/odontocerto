/* ===== PEPMH core: utilitários, dados, auth, roteador ===== */
'use strict';
const CFG = window.PEPMH_CONFIG || { url: '', key: '' };

/* ---------- HTML seguro ---------- */
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(String(s ?? ''));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fv = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fv).join('') : (v === null || v === undefined || v === false) ? '' : esc(v);
function html(strings, ...vals) { let o = ''; strings.forEach((s, i) => { o += s; if (i < vals.length) o += fv(vals[i]); }); return new Raw(o); }

/* Sanitiza HTML de documentos (receitas, modelos) — só formatação básica */
const SAFE_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'P', 'BR', 'UL', 'OL', 'LI', 'DIV', 'SPAN', 'H3', 'H4']);
function sanitize(input) {
  const doc = new DOMParser().parseFromString('<div>' + String(input || '') + '</div>', 'text/html');
  const walk = node => {
    [...node.childNodes].forEach(ch => {
      if (ch.nodeType === 1) {
        if (!SAFE_TAGS.has(ch.tagName)) {
          if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT'].includes(ch.tagName)) { ch.remove(); return; }
          walk(ch); ch.replaceWith(...ch.childNodes); return;
        }
        [...ch.attributes].forEach(a => ch.removeAttribute(a.name));
        walk(ch);
      } else if (ch.nodeType !== 3) ch.remove();
    });
  };
  const root = doc.body.firstChild; walk(root); return root.innerHTML;
}
function htmlToText(h) {
  const d = document.createElement('div'); d.innerHTML = sanitize(h).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h3|h4)>/gi, '\n').replace(/<li>/gi, '• ');
  return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- ícones ---------- */
const IC = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2', cal: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4', calme: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4M9 15l2 2 4-4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
  money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01', tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
  pill: 'M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7zM8.5 8.5l7 7', building: 'M5 21V3h14v18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M3 21h18',
  file: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', mega: 'M3 11v3l12 5V6L3 11zM15 8a4 4 0 0 1 0 8M6 14l1 5h3',
  crm: 'M17 20v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6', box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  bulb: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3', bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  chat: 'M21 12a8 8 0 0 1-11.8 7L3 21l2-5.6A8 8 0 1 1 21 12z', menu: 'M3 6h18M3 12h12M3 18h18', x: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14',
  back: 'M19 12H5M12 19l-7-7 7-7', chev: 'M9 18l6-6-6-6', chevl: 'M15 18l-6-6 6-6', dots: 'M12 5h.01M12 12h.01M12 19h.01', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', check: 'M20 6 9 17l-5-5', clip: 'M9 4h6v3H9zM8 5H5v16h14V5h-3M9 12h6M9 16h4', tooth: 'M7 3c-2.5 0-4 2-4 4.5 0 2 .8 3.4 1.5 5 .8 2 .9 8.5 3 8.5 1.6 0 1.6-5 4.5-5s2.9 5 4.5 5c2.1 0 2.2-6.5 3-8.5.7-1.6 1.5-3 1.5-5C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3z',
  alarm: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M5 3 2 6M22 6l-3-3', cake: 'M4 21V11h16v10M2 21h20M4 15c2 0 2 1.5 4 1.5s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M12 11V7M12 4.5v.01',
  down: 'M12 3v12M7 10l5 5 5-5M5 21h14', repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3', star: 'M12 2l3 7 7 .6-5.4 4.7 1.7 7L12 17.6 5.7 21.3l1.7-7L2 9.6 9 9z',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20', video: 'M15 10l5-3v10l-5-3zM3 6h12v12H3z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z',
  leaf: 'M11 20A7 7 0 0 1 4 13c0-6 6-9 16-9 0 10-3 16-9 16zM4 21c3-6 7-9 11-11', dumb: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
  calc: 'M5 3h14v18H5zM8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h8', drop: 'M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z',
  baby: 'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 21v-4a4 4 0 0 1 8 0v4M7 13c-1.5 0-3-1-3-3M17 13c1.5 0 3-1 3-3', scale: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9a4 4 0 0 1 8 0zM12 9l1.5-2', receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h3', up: 'M12 19V5M5 12l7-7 7 7', wa: 'M3 21l1.7-5A9 9 0 1 1 8 19.3zM9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2z',
};
const icon = (n, cls = '') => raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n] || IC.file}"/></svg>`);

/* ---------- formatação ---------- */
const BRL = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pad = n => String(n).padStart(2, '0');
const toDate = v => v instanceof Date ? v : new Date(v);
const ymd = d => { d = toDate(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseYmd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const fDate = v => { if (!v) return ''; const d = String(v).length === 10 ? parseYmd(v) : toDate(v); return d.toLocaleDateString('pt-BR'); };
const fTime = v => { const d = toDate(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fDT = v => `${fDate(v)} ${fTime(v)}`;
const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const fLong = d => `${WD[d.getDay()]}, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const age = b => { if (!b) return null; const d = parseYmd(b), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return a; };
const initials = n => String(n || '?').trim().split(/\s+/).filter(w => /^\p{L}/u.test(w) && !/^(dr|dra|de|da|do|das|dos|e)\.?$/i.test(w)).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
const onlyDigits = s => String(s || '').replace(/\D/g, '');
const CONSULT_TYPES = ['Ginecologia', 'Pré-natal (obstetrícia)', 'Emagrecimento', 'Retorno', 'Outro'];
const isGenericMeet = u => /^https?:\/\/meet\.google\.com\/?(new|landing)?\/?(\?.*)?$/i.test((u || '').trim());
// situação do link do Meet criado automaticamente na conta Google da clínica
const meetPill = a => a.modality !== 'online' ? '' : a.meet_status === 'gerando' ? html`<span class="pill warn" title="O script da conta Google da clínica cria a sala em até 5 minutos.">gerando link do Meet…</span>`
  : a.meet_status === 'validado' && a.meeting_url ? html`<span class="pill ok" title="Sala criada e confirmada pelo Google.">Meet validado</span>`
  : a.meet_status === 'erro' ? html`<span class="pill bad" title="${a.meet_error || ''}">Meet não criado</span>` : '';
// e-mail automático com o link (só vai para e-mail validado pelo paciente)
const meetMailPill = a => a.modality !== 'online' || !a.meet_mail_status ? '' : a.meet_mail_status === 'enviado' ? html`<span class="pill ok" title="Enviado ${a.meet_mail_at ? fDT(a.meet_mail_at) : ''}">link enviado por e-mail</span>`
  : a.meet_mail_status === 'enviando' ? html`<span class="pill warn">enviando e-mail…</span>`
  : a.meet_mail_status === 'sem_email' ? html`<span class="pill warn" title="O paciente não confirmou o e-mail. Envie o link pelo WhatsApp.">e-mail não validado</span>`
  : html`<span class="pill bad" title="Falha ao enviar pelo Gmail da clínica. Envie pelo WhatsApp.">e-mail não enviado</span>`;
const MEET_GENERIC_MSG = 'O endereço meet.google.com/new cria uma sala nova a cada clique — você e o paciente cairiam em salas diferentes. Abra "Criar sala nova no Meet", copie o endereço da sala que abriu (ex.: https://meet.google.com/abc-defg-hij) e cole aqui.';
const waLink = (phone, text) => { let p = onlyDigits(phone); if (p && p.length <= 11) p = '55' + p; return `https://wa.me/${p}?text=${encodeURIComponent(text || '')}`; };
const fPhone = p => { const d = onlyDigits(p); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return p || ''; };
const fCPF = c => { const d = onlyDigits(c); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (c || ''); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] = m[k] || []).push(x); return m; }, {});

/* ---------- armazenamento local seguro ---------- */
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};

/* ---------- camada de dados ---------- */
/* Remoto: PostgREST do Supabase */
const Remote = {
  async req(path, opt = {}, retry = true) {
    const auth = LS.get('pepmh_auth');
    const headers = { apikey: CFG.key, 'Content-Type': 'application/json', ...(opt.headers || {}) };
    if (auth?.access_token) headers.Authorization = 'Bearer ' + auth.access_token;
    else if (opt.method && opt.method !== 'GET' && !path.startsWith('/auth/') && typeof S !== 'undefined' && S.me && !isDemo()) {
      const err = new Error('Sua sessão foi encerrada neste navegador (alguém saiu da conta em outra aba). Entre de novo para salvar.'); err.status = 401; setTimeout(() => location.reload(), 2500); throw err;
    }
    let res;
    try { res = await fetch(CFG.url + path, { method: opt.method || 'GET', headers, body: opt.body ? JSON.stringify(opt.body) : undefined, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined }); }
    catch (e) { const err = new Error('Sem conexão com a internet.'); err.net = true; throw err; }
    if (res.status === 401 && retry && auth?.refresh_token) { if (await Auth.refresh()) return Remote.req(path, opt, false); }
    const txt = await res.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
    if (!res.ok) { const m = data?.msg || data?.message || data?.error_description || data?.error || ('Erro ' + res.status); const err = new Error(traduzErro(m + (data?.code === '23505' ? ' (23505)' : ''))); err.status = res.status; throw err; }
    return data;
  },
  qs(q = {}) {
    const p = new URLSearchParams(); p.set('select', q.select || '*');
    const add = (op, obj) => Object.entries(obj || {}).forEach(([k, v]) => p.append(k, `${op}.${v}`));
    add('eq', q.eq); add('neq', q.neq); add('gte', q.gte); add('lte', q.lte); add('lt', q.lt); add('gt', q.gt); add('ilike', q.ilike);
    Object.entries(q.in || {}).forEach(([k, v]) => p.append(k, `in.(${v.join(',')})`));
    Object.entries(q.is || {}).forEach(([k, v]) => p.append(k, `is.${v}`));
    if (q.order) p.set('order', q.order); if (q.limit) p.set('limit', q.limit);
    return p.toString().replace(/\+/g, '%20');
  },
  list(t, q) { return Remote.req(`/rest/v1/${t}?${Remote.qs(q)}`); },
  async insert(t, row) {
    let body = row, cols = '';
    if (Array.isArray(row)) { const keys = [...new Set(row.flatMap(Object.keys))]; cols = '?columns=' + keys.join(','); }
    const r = await Remote.req(`/rest/v1/${t}${cols}`, { method: 'POST', body, headers: { Prefer: 'return=representation,missing=default' } });
    return Array.isArray(row) ? r : r[0];
  },
  async updateWhere(t, eq, patch) { const r = await Remote.req(`/rest/v1/${t}?${Remote.qs({ eq })}`, { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } }); return r[0]; },
  removeWhere(t, eq) { return Remote.req(`/rest/v1/${t}?${Remote.qs({ eq })}`, { method: 'DELETE' }); },
  async storageFetch(path, opt = {}, retry = true) {
    const auth = LS.get('pepmh_auth'); const headers = { apikey: CFG.key, ...(opt.headers || {}) }; if (auth?.access_token) headers.Authorization = 'Bearer ' + auth.access_token;
    let res; try { res = await fetch(CFG.url + '/storage/v1/' + path, { ...opt, headers }); } catch { const err = new Error('Sem conexão com a internet. Arquivos precisam de internet para enviar ou abrir.'); err.net = true; throw err; }
    if ((res.status === 401 || res.status === 400 || res.status === 403) && retry && auth?.refresh_token && Date.now() > (auth.expires_at || 0) - 60000) { if (await Auth.refresh()) return Remote.storageFetch(path, opt, false); }
    if (!res.ok) { let m = 'Erro ' + res.status; try { const j = await res.json(); m = j.message || j.error || m; } catch { } throw new Error(m); }
    return res;
  },
  upload(bucket, path, file, upsert = true) { return Remote.storageFetch(`object/${bucket}/${path}`, { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/pdf', 'x-upsert': String(upsert) } }); },
  async download(bucket, path) { return (await Remote.storageFetch(`object/authenticated/${bucket}/${path}`)).blob(); },
  async signedUrl(bucket, path, seconds) { const r = await (await Remote.storageFetch(`object/sign/${bucket}/${path}`, { method: 'POST', body: JSON.stringify({ expiresIn: seconds }), headers: { 'Content-Type': 'application/json' } })).json(); const u = r.signedURL || r.signedUrl; return u.startsWith('http') ? u : CFG.url + '/storage/v1' + u; },
  rpc(fn, args = {}) { return Remote.req(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args }); },
};

/* Demonstração: mesmas operações sobre localStorage, com dados fictícios */
/* valores padrão das colunas (demonstração e registros criados sem internet) */
const DEMO_DEF = () => ({ treatment_items: { status: 'pendente', faces: [], price: 0 }, treatment_plans: { status: 'orcamento', discount: 0, title: 'Plano de tratamento' }, appointments: { status: 'agendado', kind: 'consulta' }, odontogram: { faces: [], status: 'existente' }, documents: { no_date: false, verify_code: Array.from(crypto.getRandomValues(new Uint8Array(10)), b => '0123456789ABCDEF'[b % 16]).join('') }, finance_entries: { due_date: ymd(new Date()) }, stock_items: { quantity: 0, min_quantity: 0, unit_cost: 0, unit: 'un' }, crm_leads: { stage: 'novo', value: 0 }, return_alerts: { done: false }, ideas: { votes: 0, status: 'nova' }, insurances: { active: true, discount_pct: 0 }, procedures: { active: true, duration_min: 30, material_cost: 0, hour_cost: 0, tax_pct: 0, margin_pct: 30, price: 0 }, campaigns: { audience: 'todos' }, appointment_requests: { status: 'pendente', period: 'qualquer', modality: 'presencial' }, weight_treatments: { medication: 'Tirzepatida', frequencia_dias: 7, status_pagamento: 'pendente', ativo: true, lembrete_ativo: true, paciente_remarca: true }, weight_logs: { registrado_pelo_paciente: false }, clinic_invites: { expires_at: new Date(Date.now() + 14 * 864e5).toISOString() } });
const Demo = {
  load() { let d = LS.get('pepmh_demo_db_v2'); if (!d) { d = seedDemo(); LS.set('pepmh_demo_db_v2', d); } return d; },
  save(d) { LS.set('pepmh_demo_db_v2', d); },
  match(r, q = {}) {
    const ok = (o, f) => Object.entries(o || {}).every(([k, v]) => f(r[k], v));
    const cmp = (a, b) => (a ?? '') < b ? -1 : (a ?? '') > b ? 1 : 0;
    return ok(q.eq, (a, b) => String(a) === String(b)) && ok(q.neq, (a, b) => String(a) !== String(b)) && ok(q.gte, (a, b) => a != null && cmp(a, b) >= 0) && ok(q.lte, (a, b) => a != null && cmp(a, b) <= 0)
      && ok(q.lt, (a, b) => a != null && cmp(a, b) < 0) && ok(q.gt, (a, b) => a != null && cmp(a, b) > 0)
      && ok(q.ilike, (a, b) => new RegExp('^' + String(b).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/\*/g, '.*') + '$', 'i').test(String(a ?? '')))
      && ok(q.in, (a, b) => b.map(String).includes(String(a))) && ok(q.is, (a, b) => b === 'null' ? a == null : String(a) === b);
  },
  async list(t, q = {}) {
    let rows = (Demo.load()[t] || []).filter(r => Demo.match(r, q));
    if (q.order) { const parts = q.order.split(','); rows.sort((a, b) => { for (const p of parts) { const [c, dir] = p.split('.'); const x = a[c] ?? '', y = b[c] ?? ''; if (x < y) return dir === 'desc' ? 1 : -1; if (x > y) return dir === 'desc' ? -1 : 1; } return 0; }); }
    if (q.limit) rows = rows.slice(0, q.limit);
    return JSON.parse(JSON.stringify(rows));
  },
  async insert(t, row) {
    const d = Demo.load(); d[t] = d[t] || [];
    const DEF = DEMO_DEF();
    const one = r => {
      const x = { id: uid(), created_at: new Date().toISOString(), ...(DEF[t] || {}), ...r };
      if (t === 'patients') { x.record_number = (Math.max(0, ...d.patients.map(p => p.record_number || 0)) + 1); x.tags = x.tags || []; x.active = x.active ?? true; }
      if (t === 'stock_movements') { const it = d.stock_items.find(i => i.id === x.item_id); if (it) it.quantity = x.kind === 'entrada' ? +it.quantity + +x.quantity : x.kind === 'saida' ? +it.quantity - +x.quantity : +x.quantity; }
      d[t].push(x); return x;
    };
    const out = Array.isArray(row) ? row.map(one) : one(row); Demo.save(d); return JSON.parse(JSON.stringify(out));
  },
  async updateWhere(t, eq, patch) { const d = Demo.load(); let last; (d[t] || []).forEach(r => { if (Demo.match(r, { eq })) { Object.assign(r, patch); last = r; } }); Demo.save(d); return last && { ...last }; },
  async removeWhere(t, eq) {
    const d = Demo.load(); const gone = (d[t] || []).filter(r => Demo.match(r, { eq })).map(r => r.id); d[t] = (d[t] || []).filter(r => !Demo.match(r, { eq }));
    const cascade = { patients: ['appointments', 'anamneses', 'evolutions', 'odontogram', 'treatment_plans', 'documents', 'return_alerts', 'dental_records', 'prenatal_pregnancies', 'prenatal_visits'], prenatal_pregnancies: ['prenatal_visits'], treatment_plans: ['treatment_items'], stock_items: ['stock_movements'] };
    (cascade[t] || []).forEach(ct => { const fk = t === 'patients' ? 'patient_id' : t === 'treatment_plans' ? 'plan_id' : t === 'prenatal_pregnancies' ? 'pregnancy_id' : 'item_id'; d[ct] = (d[ct] || []).filter(r => !gone.includes(r[fk])); });
    Demo.save(d); return null;
  },
};

const isDemo = () => LS.get('pepmh_mode') === 'demo';
const B = () => isDemo() ? Demo : Offline;
const db = {
  list: (t, q) => B().list(t, q),
  async get(t, id) { const r = await B().list(t, { eq: { id }, limit: 1 }); return r[0] || null; },
  insert: (t, row) => B().insert(t, Array.isArray(row) ? row.map(r => ({ clinic_id: S.clinic.id, ...r })) : { clinic_id: S.clinic.id, ...row }),
  update: (t, id, patch) => B().updateWhere(t, { id }, patch),
  updateWhere: (t, eq, patch) => B().updateWhere(t, eq, patch),
  remove: (t, id) => B().removeWhere(t, { id }),
  rpc: (fn, args) => isDemo() ? DemoRPC[fn](args || {}) : Offline.rpc(fn, args),
};

function traduzErro(m) {
  const map = { 'Invalid login credentials': 'E-mail ou senha incorretos.', 'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).', 'User already registered': 'Já existe uma conta com esse e-mail.', 'Password should be at least 6 characters': 'A senha precisa ter pelo menos 6 caracteres.', 'User is banned': 'Sua conta foi bloqueada depois de 5 senhas erradas. Só o administrador da clínica pode liberar o acesso: fale com a clínica.' };
  for (const k in map) if (String(m).includes(k)) return map[k];
  if (/Database error saving new user/i.test(m)) return 'Não foi possível concluir o cadastro: confira o código de convite/acesso ou o link da clínica.';
  if (/row-level security/i.test(m)) return 'Sua conta não tem permissão para salvar isso. Saia e entre de novo com a conta da clínica (se outra pessoa entrou ou saiu neste navegador, a sessão muda em todas as abas).';
  if (/rate limit/i.test(m)) return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.';
  return m;
}

/* ---------- auditoria clínica de acesso e uso (só o master lê; ver #/auditoria) ----------
   Registra no banco (função auditoria_registrar, migração
   20261226_auditoria_clinica.sql) quem entrou, quem tentou e não conseguiu,
   prontuário aberto (só o ID do paciente), busca de medicações e telas da
   equipe. Só metadado: nunca senha, token, nome/CPF/telefone de paciente nem
   conteúdo clínico. Falha ao registrar nunca quebra a tela: sem a migração
   aplicada no Supabase, o registro simplesmente não acontece. */
/* auditoria:inicio */
function dispositivoResumido(ua) {
  const u = String(ua || '');
  if (!u) return null;
  const tipo = /iPhone|Android.*Mobile|Mobile/i.test(u) ? 'celular' : /iPad|Tablet/i.test(u) ? 'tablet' : 'computador';
  const nav = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'navegador';
  const so = /iPhone|iPad|iOS/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Macintosh|Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : '';
  return [tipo, nav, so].filter(Boolean).join(' · ');
}
/* só chaves conhecidas e valor simples: senha/token/nome de paciente não têm como ir */
function detalheAuditoriaLimpo(d) {
  const out = {};
  for (const k of ['clinic_id', 'paciente_id', 'consulta_id', 'documento_id']) {
    const v = d?.[k];
    if (typeof v === 'string' && /^[0-9a-fA-F-]{36}$/.test(v)) out[k] = v.toLowerCase();
  }
  for (const k of ['motivo', 'origem', 'tela', 'status', 'tipo_documento', 'acao']) {
    const v = d?.[k];
    if (typeof v === 'string' && v) out[k] = v.replace(/[^a-zA-Z0-9_ -]/g, '').slice(0, 40);
  }
  if (typeof d?.termo === 'string' && d.termo.trim()) out.termo = d.termo.trim().slice(0, 80);
  if (typeof d?.resultados === 'number' && Number.isFinite(d.resultados)) out.resultados = Math.max(0, Math.floor(d.resultados));
  return out;
}
/* telas principais da equipe que viram evento de uso (paciente não gera) */
function telaAuditoria(nav) {
  return ['inicio', 'agenda', 'minha', 'pacientes', 'prescrever', 'medicacoes',
    'financeiro', 'relatorios', 'config', 'aprovacao', 'auditoria'].includes(nav) ? nav : null;
}
/* auditoria:fim */
const AUD_ULTIMO = {};
function sessaoAuditoria() {
  try {
    let v = sessionStorage.getItem('mh_aud_sess');
    if (!v) { v = uid(); sessionStorage.setItem('mh_aud_sess', v); }
    return v;
  } catch { return null; }
}
function registrarAuditoria(tipo, detalhe = {}, email = null) {
  try {
    if (isDemo() || !(CFG.url && CFG.key)) return Promise.resolve();
    /* tela/agenda/prontuário repetidos em poucos minutos viram um evento só */
    if (['tela_visitada', 'agenda_aberta', 'prontuario_aberto'].includes(tipo)) {
      const k = tipo + ':' + (detalhe.tela || detalhe.paciente_id || '');
      if (Date.now() - (AUD_ULTIMO[k] || 0) < 5 * 60000) return Promise.resolve();
      AUD_ULTIMO[k] = Date.now();
    }
    const auth = LS.get('pepmh_auth');
    return fetch(CFG.url + '/rest/v1/rpc/auditoria_registrar', {
      method: 'POST', keepalive: true,
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + (auth?.access_token || CFG.key), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_tipo: tipo, p_detalhe: detalheAuditoriaLimpo(detalhe),
        p_dispositivo: dispositivoResumido(navigator.userAgent),
        p_sessao: sessaoAuditoria(), p_email: email,
      }),
    }).catch(() => { });
  } catch { return Promise.resolve(); }
}

/* ---------- autenticação ---------- */
const Auth = {
  async call(path, body) {
    const res = await fetch(CFG.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(traduzErro(data.msg || data.error_description || data.message || data.error || 'Falha na autenticação'));
    return data;
  },
  store(d) { LS.set('pepmh_auth', { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: d.user }); },
  async signIn(email, password, opts = {}) {
    let d;
    try { d = await Auth.call('token?grant_type=password', { email, password }); }
    catch (e) {
      if (!opts.semAuditoria) registrarAuditoria('login_falha', {
        motivo: /bloqueada depois de 5 senhas/.test(e.message) ? 'bloqueada'
          : /Confirme seu e-mail/.test(e.message) ? 'sem_confirmacao' : 'credenciais',
        origem: 'entrar',
      }, String(email || '').trim().toLowerCase());
      await Auth.guardFail(email, e); throw e;
    }
    Auth.store(d); LS.set('pepmh_mode', 'remote');
    if (!opts.semAuditoria) registrarAuditoria('login_sucesso', { origem: 'entrar' });
    // login certo zera o contador de senhas erradas (só conta de paciente tem contador)
    fetch(CFG.url + '/rest/v1/rpc/login_guard_ok', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + d.access_token, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => { });
  },
  // Segurança do acesso do paciente: senha errada é contada no banco (login_guard_fail). Na 3ª e na 4ª vem o aviso;
  // na 5ª a conta é bloqueada e só o administrador (responsável) libera, pela ficha do paciente.
  async guardFail(email, e) {
    if (/bloqueada depois de 5 senhas/.test(e.message)) { e.guard = { locked: true }; return; }
    if (e.message !== 'E-mail ou senha incorretos.') return;
    let g; try { const r = await fetch(CFG.url + '/rest/v1/rpc/login_guard_fail', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_email: String(email).trim() }) }); g = r.ok ? await r.json() : null; } catch { g = null; }
    if (!g?.tracked) return;
    if (g.locked) { e.message = 'Sua conta foi bloqueada depois de 5 senhas erradas. Só o administrador da clínica pode liberar o acesso: fale com a clínica.'; e.guard = g; return; }
    if (g.fails >= 3) { e.message = `E-mail ou senha incorretos. Atenção: esta foi a ${g.fails}ª tentativa errada. ${g.remaining === 1 ? 'Resta 1 tentativa' : 'Restam ' + g.remaining + ' tentativas'}: depois disso sua conta será bloqueada e só o administrador da clínica poderá liberar o acesso. Se não lembra a senha, use "Esqueci minha senha".`; e.guard = g; }
  },
  // Paciente (clínica/código) e equipe (convite): cria a conta já confirmada pela função "signup", sem depender do
  // e-mail de confirmação do Supabase (que tem limite de envios por hora e travava o cadastro com "muitas tentativas").
  async signUp(email, password, meta, redirect = '/') {
    if (meta && (meta.invite_code || meta.patient_code || meta.book_slug)) {
      let res; try { res = await fetch(CFG.url + '/functions/v1/signup', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: String(email).trim(), password, data: meta }) }); }
      catch { const e = new Error('Sem conexão com a internet.'); e.net = true; throw e; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(traduzErro(j.message || j.msg || 'Não foi possível criar a conta.'));
      await Auth.signIn(String(email).trim(), password, { semAuditoria: true }); // login do cadastro não conta como entrada
      // paciente recém-cadastrado: o código de confirmação do e-mail sai automaticamente na primeira tela (pages-portal: evAuto)
      if (meta.patient_code || meta.book_slug) LS.set('pepmh_ev_auto', 1);
      return true;
    }
    const d = await Auth.call('signup?redirect_to=' + encodeURIComponent(location.origin + redirect), { email, password, data: meta }); if (d.access_token) { Auth.store(d); LS.set('pepmh_mode', 'remote'); return true; } return false;
  },
  async refresh() { try { const a = LS.get('pepmh_auth'); const d = await Auth.call('token?grant_type=refresh_token', { refresh_token: a.refresh_token }); Auth.store(d); return true; } catch (e) { if (!(e instanceof TypeError) && !e.net) LS.del('pepmh_auth'); return false; } },
  async recover(email) { await Auth.call('recover?redirect_to=' + encodeURIComponent(location.origin + '/'), { email }); },
  signOut() { const a = LS.get('pepmh_auth'); if (a && !isDemo()) { registrarAuditoria('logout', { origem: 'sair' }); fetch(CFG.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + a.access_token } }).catch(() => { }); } LS.del('pepmh_auth'); LS.del('pepmh_mode'); location.hash = '#/'; location.reload(); },
  userId() { return isDemo() ? (LS.get('pepmh_demo_user') || 'demo-user') : LS.get('pepmh_auth')?.user?.id; },
};

// Login/logout em outra aba muda a sessão de todas: recarrega para não mostrar a tela de um usuário com a sessão de outro.
window.addEventListener('storage', e => {
  if (e.key !== 'pepmh_auth') return;
  const id = v => { try { return JSON.parse(v)?.user?.id || null; } catch { return null; } };
  const was = id(e.oldValue), now = id(e.newValue);
  if (was && was !== now) location.reload();
});

/* ---------- estado global ---------- */
const S = { mode: 'staff', clinic: null, me: null, patient: null, members: [], insurances: [], procedures: [], master: false, pendingClinic: null };
/* Aprovação do master: só clínica nova nasce 'pendente'. Sem a coluna (migração ainda não aplicada)
   ou na demonstração, vale 'aprovada' — quem já está ativo nunca é travado. */
const clinicApproval = c => ['pendente', 'recusada'].includes(c?.approval_status) ? c.approval_status : 'aprovada';
async function loadContext() {
  const uidv = Auth.userId(); if (!uidv) return false;
  const mine = await db.list('clinic_members', { eq: { user_id: uidv }, limit: 1 });
  if (!mine.length) {
    const pat = await B().list('patients', { eq: { user_id: uidv }, limit: 1 });
    if (!pat.length) {
      /* equipe de clínica ainda não aprovada: o banco não libera os dados dela (my_clinic_ids),
         então a situação vem da RPC my_clinic_approval — sem ela (migração pendente), segue o fluxo antigo */
      if (!isDemo()) {
        try {
          const ap = await db.rpc('my_clinic_approval', {});
          const row = Array.isArray(ap) ? ap[0] : ap;
          if (row && ['pendente', 'recusada'].includes(row.status)) { S.pendingClinic = { name: row.clinic_name || '', status: row.status }; return row.status; }
        } catch { }
      }
      return 'orphan';
    }
    S.mode = 'patient'; S.patient = pat[0];
    S.clinic = (await B().list('clinics', { eq: { id: S.patient.clinic_id } }))[0];
    S.members = await db.rpc('clinic_professionals');
    S.me = { user_id: uidv, full_name: S.patient.name, role: 'patient' };
    return true;
  }
  S.mode = 'staff';
  S.me = mine[0];
  S.clinic = (await B().list('clinics', { eq: { id: S.me.clinic_id } }))[0];
  const approval = clinicApproval(S.clinic);
  if (approval !== 'aprovada') { S.pendingClinic = { name: S.clinic?.name || '', status: approval }; S.clinic = null; S.me = null; return approval; }
  S.members = await db.list('clinic_members', { eq: { clinic_id: S.clinic.id } });
  await refreshRefs();
  return true;
}
async function refreshRefs() {
  [S.insurances, S.procedures] = await Promise.all([db.list('insurances', { order: 'name' }), db.list('procedures', { order: 'category,name' })]);
}
const proName = id => S.members.find(m => m.user_id === id)?.full_name || '';
const insName = id => S.insurances.find(i => i.id === id)?.name || 'Particular';
const isOwner = () => S.me?.role === 'owner';
const isAdmin = () => ['owner', 'secretaria'].includes(S.me?.role);
const ADM_NAV = ['financeiro', 'precificador', 'convenios', 'relatorios', 'estoque', 'marketing', 'crm'];
const isClinical = () => ['owner', 'dentista'].includes(S.me?.role);
const pros = () => S.members.filter(m => ['owner', 'dentista'].includes(m.role || 'dentista'));
const hasDentists = () => pros().some(m => (m.profession || 'odontologia') === 'odontologia');
const PROF = { odontologia: 'Odontologia', medicina: 'Medicina', outra: 'Outra área da saúde' };
const ROLE = { owner: 'Responsável', dentista: 'Profissional de saúde', secretaria: 'Secretária / recepção', patient: 'Paciente' };
const councilOf = m => m?.council_number ? `${m.council || (m.profession === 'medicina' ? 'CRM' : 'CRO')}-${m.council_uf || ''} ${m.council_number}` : '';

/* ---------- UI: ações delegadas, modal, toast ---------- */
const ACT = {}, FORMS = {}, INPUTS = {};
const act = (n, f) => (ACT[n] = f), onForm = (n, f) => (FORMS[n] = f), onInput = (n, f) => (INPUTS[n] = f);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); const inPop = !!e.target.closest('.menu-pop');
  if (el && ACT[el.dataset.act]) { e.preventDefault(); Promise.resolve(ACT[el.dataset.act](el, e)).catch(err => toast(err.message, 'bad')); }
  if (!inPop && !e.target.closest('[data-act="popmenu"],[data-act="openNotif"]')) document.querySelectorAll('.menu-pop.float').forEach(m => m.remove());
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.dataset.form) return; e.preventDefault();
  const fn = FORMS[f.dataset.form]; if (!fn) return;
  const btn = f.querySelector('[type=submit]'); btn && (btn.disabled = true);
  try { await fn(formData(f), f); } catch (err) { toast(err.message, 'bad'); } finally { btn && (btn.disabled = false); }
});
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el && INPUTS[el.dataset.input]) INPUTS[el.dataset.input](el, e); });
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && INPUTS[el.dataset.change]) INPUTS[el.dataset.change](el, e); });

/* ---------- Senha: botão mostrar/ocultar em todo campo de senha (equipe e pacientes) ---------- */
const PW_EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const PW_EYE_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>';
function pwEnhance(root) {
  (root.querySelectorAll ? root.querySelectorAll('input[type=password]:not([data-pw])') : []).forEach(inp => {
    inp.dataset.pw = '1';
    const wrap = document.createElement('span'); wrap.className = 'pw';
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pw-tg'; b.tabIndex = 0;
    b.setAttribute('aria-label', 'Mostrar senha'); b.title = 'Mostrar senha'; b.innerHTML = PW_EYE;
    wrap.appendChild(b);
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.pw-tg'); if (!b) return;
  e.preventDefault();
  const inp = b.parentNode.querySelector('input'); if (!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  const lbl = show ? 'Ocultar senha' : 'Mostrar senha';
  b.setAttribute('aria-label', lbl); b.title = lbl; b.innerHTML = show ? PW_EYE_OFF : PW_EYE;
  b.setAttribute('aria-pressed', String(show));
});
// Ao enviar o formulário, volta a ocultar (evita o navegador salvar/mostrar como texto)
document.addEventListener('submit', e => e.target.querySelectorAll?.('input[data-pw]').forEach(i => {
  i.type = 'password';
  const b = i.parentNode.querySelector('.pw-tg');
  if (b) { b.innerHTML = PW_EYE; b.title = 'Mostrar senha'; b.setAttribute('aria-label', 'Mostrar senha'); b.setAttribute('aria-pressed', 'false'); }
}), true);
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && (n.matches?.('input[type=password]') ? pwEnhance(n.parentNode) : pwEnhance(n))))).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => pwEnhance(document));
pwEnhance(document);

/* ---------- CEP: preenche endereço, cidade e UF (ViaCEP, com BrasilAPI de reserva) ---------- */
const fCEP = v => { const d = onlyDigits(v).slice(0, 8); return d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d; };
async function lookupCEP(cep) {
  const get = async (url, map) => { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(r.status === 404 ? 'nf' : 'net'); const j = await r.json(); if (j.erro) throw new Error('nf'); return map(j); };
  try { return await get(`https://viacep.com.br/ws/${cep}/json/`, j => ({ street: j.logradouro, district: j.bairro, city: j.localidade, uf: j.uf })); }
  catch (e) { if (e.message === 'nf') throw e; return get(`https://brasilapi.com.br/api/cep/v1/${cep}`, j => ({ street: j.street, district: j.neighborhood, city: j.city, uf: j.state })); }
}
document.addEventListener('input', async e => {
  const el = e.target; if (!(el instanceof HTMLInputElement) || el.name !== 'zip' || !el.form) return;
  const v = fCEP(el.value); if (v !== el.value) el.value = v;
  const cep = onlyDigits(v); if (cep.length !== 8 || el.dataset.cepDone === cep) return;
  el.dataset.cepDone = cep; const f = el.form;
  try {
    const c = await lookupCEP(cep); if (onlyDigits(el.value) !== cep) return;
    const city = f.elements.city, uf = f.elements.state, addr = f.elements.address;
    if (city) city.value = uf ? c.city : `${c.city}/${c.uf}`;
    if (uf) uf.value = c.uf;
    if (addr && !c.street && addr.dataset.cepFill === addr.value) { addr.value = ''; delete addr.dataset.cepFill; }
    if (addr && c.street && (!addr.value.trim() || addr.dataset.cepFill === addr.value)) {
      addr.value = `${c.street}, ${c.district ? ' – ' + c.district : ''}`; addr.dataset.cepFill = addr.value;
      addr.focus(); addr.setSelectionRange(c.street.length + 2, c.street.length + 2);
    }
    toast(!addr ? 'Cidade preenchida pelo CEP.' : c.street ? 'Endereço preenchido pelo CEP. Complete o número.' : 'Cidade preenchida pelo CEP. Complete o endereço.', 'ok');
  } catch (err) { delete el.dataset.cepDone; toast(err.message === 'nf' ? 'CEP não encontrado. Confira os números.' : 'Não consegui buscar o CEP agora. Preencha o endereço à mão.', 'bad'); }
});
function formData(f) {
  const o = {};
  f.querySelectorAll('[name]').forEach(el => {
    if (el.type === 'checkbox') { if (el.dataset.multi) { o[el.name] = o[el.name] || []; if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value.trim();
  });
  return o;
}
const nz = v => (v === '' || v === undefined ? null : v);

function toast(msg, kind = '') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.innerHTML = fv(html`${kind === 'ok' ? icon('check') : ''}<span>${msg}</span>`);
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}
function modal(title, body, { wide = false, footer = '' } = {}) {
  closeModal();
  const m = document.createElement('div'); m.className = 'modal-bg'; m.id = 'modal';
  // toda janela tem o X fixo no topo e, se não trouxer um botão próprio de fechar/cancelar, ganha um "Fechar" no rodapé
  const hasClose = /data-act="(closeModal|cfNo|closeAfterOpen)"/.test(String(body) + String(footer));
  const foot = footer ? html`${footer}${hasClose ? '' : html`<button class="btn ghost" data-act="closeModal">Fechar</button>`}` : hasClose ? '' : html`<button class="btn ghost" data-act="closeModal">Fechar</button>`;
  m.innerHTML = fv(html`<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><header><h2>${title}</h2><button class="iconbtn modal-x" data-act="closeModal" aria-label="Fechar" title="Fechar">${icon('x')}</button></header><div class="body">${body}</div>${foot ? html`<footer>${foot}</footer>` : ''}</div>`);
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); const f = m.querySelector('input:not([type=hidden]),select,textarea'); f && setTimeout(() => f.focus(), 30);
  return m;
}
function closeModal() { document.getElementById('modal')?.remove(); }
act('closeModal', closeModal);
// Esc fecha a janela de cima (primeiro a barra do PDF, depois o popup)
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (document.getElementById('pdfbar')) return closePdfBar(); if (document.getElementById('modal')) closeModal(); });

/* ===== Download seguro =====
   No iPhone/iPad e no app instalado (tela cheia) o navegador abre o PDF por cima do sistema, sem barra,
   sem voltar e sem fechar: a página fica travada. Nesses aparelhos o arquivo não abre sozinho; aparece
   uma barra com Salvar/compartilhar, Abrir e Fechar (X), e o PEPMH continua na tela. */
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const navTrap = () => isIOS() || (isStandalone() && matchMedia('(pointer:coarse)').matches);
const PB = { blob: null, name: '', url: '' };
function rawDownload(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
function saveBlob(blob, name) {
  if (!navTrap()) return rawDownload(blob, name);
  closePdfBar(); if (PB.url) URL.revokeObjectURL(PB.url);
  Object.assign(PB, { blob, name, url: URL.createObjectURL(blob) });
  const bar = document.createElement('div'); bar.id = 'pdfbar'; bar.className = 'pdfbar'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Arquivo pronto');
  bar.innerHTML = fv(html`<div class="pdfbar-in"><span class="grow"><b>Arquivo pronto</b><span class="tiny muted" style="display:block;word-break:break-all">${name}</span></span>
    <button class="btn primary sm" data-act="pbShare">${icon('down')} Salvar / compartilhar</button><button class="btn sm" data-act="pbOpen">${icon('file')} Abrir</button>
    <button class="iconbtn modal-x" data-act="pbClose" aria-label="Fechar" title="Fechar">${icon('x')}</button></div>`);
  document.body.appendChild(bar);
}
function closePdfBar() { document.getElementById('pdfbar')?.remove(); }
act('pbClose', closePdfBar);
act('pbShare', async () => {
  if (!PB.blob) return;
  const f = new File([PB.blob], PB.name, { type: PB.blob.type || 'application/pdf' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: f.name }); closePdfBar(); } catch (e) { if (e.name !== 'AbortError') toast('Não consegui compartilhar: ' + e.message, 'bad'); } return; }
  rawDownload(PB.blob, PB.name); closePdfBar();
});
// abre numa aba separada (no app instalado vira janela com "OK"/"Concluído"), nunca por cima do PEPMH
act('pbOpen', () => { if (!PB.url) return; const w = window.open(PB.url, '_blank'); if (!w) ACT.pbShare(); });

/* ===== Visualizador de anexos (exames, comprovantes, pós-consulta): abrir, baixar e imprimir ===== */
const FV = { url: '', name: '', type: '', title: '' };
const fvTouch = () => matchMedia('(pointer:coarse)').matches;
async function fileViewer(title, src, { type = '', name = '' } = {}) {
  let blob = src;
  if (typeof src === 'string') { const [h, b64 = ''] = src.split(','), bin = atob(b64); blob = new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: (h.match(/data:([^;]+)/) || [])[1] || '' }); }
  type = type || blob.type || 'application/pdf';
  if (blob.type !== type) blob = new Blob([blob], { type });
  if (FV.url) URL.revokeObjectURL(FV.url);
  const isImg = /^image\//.test(type), ext = isImg ? (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg') : 'pdf';
  let fname = String(name || title || 'arquivo').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 120) || 'arquivo';
  if (!new RegExp('\\.' + ext + '$', 'i').test(fname)) fname = fname.replace(/\.(pdf|jpe?g|png|webp|heic)$/i, '') + '.' + ext;
  Object.assign(FV, { url: URL.createObjectURL(blob), name: fname, type, title });
  const preview = isImg ? html`<img alt="${title}" src="${isImg && typeof src === 'string' ? src : await blobToData(blob)}" style="max-width:100%;border-radius:8px;display:block;margin:0 auto">`
    : fvTouch() ? html`<div class="card empty" style="margin:0">${icon('file')}<div><b>${fname}</b></div><div class="small muted">No celular o PDF abre no leitor do aparelho. Use os botões abaixo.</div></div>`
    : html`<iframe title="${title}" src="${FV.url}" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:8px;background:#f4f6f9"></iframe>`;
  modal(title, preview, { wide: true, footer: html`<button class="btn" data-act="fvOpen">${icon('file')} Abrir em nova aba</button><button class="btn" data-act="fvDown">${icon('down')} Baixar</button><button class="btn primary" data-act="fvPrint">${icon('print')} Imprimir</button>` });
}
act('fvOpen', () => { if (!FV.url) return; const w = window.open(FV.url, '_blank'); if (!w) ACT.fvDown(); });
act('fvDown', async () => {
  if (!FV.url) return; const blob = await (await fetch(FV.url)).blob();
  if (!navTrap()) return rawDownload(blob, FV.name);
  const f = new File([blob], FV.name, { type: FV.type || blob.type });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: f.name }); } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'bad'); } return; }
  rawDownload(blob, FV.name);
});
act('fvPrint', () => {
  if (!FV.url) return;
  if (fvTouch() && !/^image\//.test(FV.type)) { ACT.fvOpen(); return toast('Abrimos o PDF. Para imprimir, use o menu do leitor (⋮ ou compartilhar → Imprimir).'); }
  document.getElementById('fv-print')?.remove();
  const fr = document.createElement('iframe'); fr.id = 'fv-print'; fr.title = 'Impressão';
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  const run = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch { ACT.fvOpen(); } };
  if (/^image\//.test(FV.type)) {
    document.body.appendChild(fr);
    const d = fr.contentDocument; d.open(); d.write('<!doctype html><title></title><style>@page{margin:10mm}html,body{margin:0}img{max-width:100%;max-height:95vh;display:block;margin:0 auto}</style><img>'); d.close();
    const img = d.querySelector('img'); img.onload = () => setTimeout(run, 50); img.src = FV.url;
  } else { fr.onload = () => setTimeout(run, 300); fr.src = FV.url; document.body.appendChild(fr); }
});
function confirmBox(msg, okLabel = 'Confirmar') {
  return new Promise(res => {
    const m = modal('Confirmação', html`<p style="margin:0">${msg}</p>`, { footer: html`<button class="btn" data-act="cfNo">Cancelar</button><button class="btn primary" data-act="cfYes">${okLabel}</button>` });
    ACT.cfYes = () => { closeModal(); res(true); }; ACT.cfNo = () => { closeModal(); res(false); };
  });
}
act('popmenu', (el) => {
  document.querySelectorAll('.menu-pop.float').forEach(m => m.remove());
  const tpl = document.getElementById(el.dataset.menu); if (!tpl) return;
  const p = document.createElement('div'); p.className = 'menu-pop float'; p.innerHTML = tpl.innerHTML;
  el.parentElement.classList.add('rel'); el.parentElement.appendChild(p);
});

/* ---------- impressão ---------- */
function printDoc(title, bodyHtml, extraCss = '') {
  const w = window.open('', '_blank');
  if (!w) { toast('Permita pop-ups para imprimir.', 'bad'); return; }
  w.document.write(docPageHtml(title, bodyHtml, extraCss, true));
  w.document.close();
}
function docPageHtml(title, bodyHtml, extraCss = '', autoPrint = false) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  body{font-family:Georgia,'Times New Roman',serif;color:#111;margin:0;padding:28px 36px;font-size:14px;line-height:1.55}
  .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0b57b3;padding-bottom:10px;margin-bottom:22px}
  .hd b{font-size:18px;color:#0b57b3}.hd small{color:#555;display:block}
  h1{font-size:17px;text-align:center;letter-spacing:.12em;text-transform:uppercase;margin:6px 0 20px}
  .sig{margin-top:60px;text-align:center}.sig .ln{border-top:1px solid #111;width:300px;margin:0 auto 4px}
  .ft{position:fixed;bottom:16px;left:36px;right:36px;border-top:1px solid #ccc;padding-top:6px;font-size:11px;color:#555;text-align:center}
  table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}.r{text-align:right}
  .page{page-break-after:always;min-height:90vh;position:relative}.page:last-child{page-break-after:auto}
  .box{border:1px solid #111;padding:8px;font-size:12px;min-height:90px}
  @media print{body{padding:0 10mm}} ${extraCss}</style></head><body>${bodyHtml}${autoPrint ? '<script>setTimeout(()=>print(),300)<\/script>' : ''}</body></html>`;
}
/* Cores e logo da clínica aplicadas no sistema inteiro */
const hexOk = v => /^#[0-9a-f]{6}$/i.test(v || '');
const hexMix = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
function applyTheme(c) {
  const r = document.documentElement.style;
  if (hexOk(c?.theme_primary)) { const b = c.theme_primary; r.setProperty('--brand', b); r.setProperty('--brand-600', hexMix(b, '#000000', .18)); r.setProperty('--brand-50', hexMix(b, '#ffffff', .93)); r.setProperty('--brand-100', hexMix(b, '#ffffff', .83)); document.querySelector('meta[name=theme-color]')?.setAttribute('content', b); }
  else ['--brand', '--brand-600', '--brand-50', '--brand-100'].forEach(k => r.removeProperty(k));
  if (hexOk(c?.theme_accent)) { r.setProperty('--accent', c.theme_accent); r.setProperty('--accent-50', hexMix(c.theme_accent, '#ffffff', .9)); } else ['--accent', '--accent-50'].forEach(k => r.removeProperty(k));
  document.body.classList.toggle('branded', !!safeLogo(c?.logo_url));
  if (c?.name) document.title = c.name + ' · PEPMH';
}
const brandLogo = (c, cls = '') => html`<img class="brandimg ${cls}" src="${c.logo_url}" alt="${c.name}">`;
const safeLogo = u => /^data:image\/(svg\+xml|png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '') ? u : '';
function docHeader() {
  const c = S.clinic || {};
  return `<div class="hd"><div>${safeLogo(c.logo_url) ? `<img src="${c.logo_url}" alt="${esc(c.name)}" style="height:52px;display:block;margin-bottom:4px">` : `<b>${esc(c.name || 'Consultório')}</b>`}<small>${esc([c.address, c.city && (c.city + (c.state ? '/' + c.state : ''))].filter(Boolean).join(' · '))}</small></div><small style="text-align:right">${esc(fPhone(c.phone))}${c.email ? '<br>' + esc(c.email) : ''}${c.cnpj ? '<br>CNPJ ' + esc(c.cnpj) : ''}</small></div>`;
}
function signature(name, council) { return `<div class="sig"><div class="ln"></div>${esc(name || '')}<br><small>${esc(council || '')}</small></div>`; }

/* ---------- roteador ---------- */
const ROUTES = [], PROUTES = [], PUB = [];
const mkRoute = (pattern, fn, nav) => ({ re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn, nav });
const route = (pattern, fn, nav) => ROUTES.push(mkRoute(pattern, fn, nav));
const proute = (pattern, fn, nav) => PROUTES.push(mkRoute(pattern, fn, nav));
const pubRoute = (pattern, fn) => PUB.push(mkRoute(pattern, fn));
function currentQuery() { const h = location.hash.slice(1); const i = h.indexOf('?'); return new URLSearchParams(i >= 0 ? h.slice(i + 1) : ''); }
async function router() {
  const h = (location.hash.slice(1) || '/').split('?')[0];
  const pub = PUB.find(r => r.re.test(h));
  if (pub) {
    closeModal(); const app = document.getElementById('app'); app.innerHTML = '<div class="loading">Carregando…</div>';
    try { const out = await pub.fn(h.match(pub.re)?.groups || {}, currentQuery()); if (out !== undefined) app.innerHTML = fv(out); window.scrollTo(0, 0); }
    catch (err) { console.error(err); app.innerHTML = fv(html`<div class="auth"><div class="card"><h2>Não foi possível carregar</h2><p class="muted">${err.message}</p></div></div>`); }
    if (typeof AFTER === 'function') { const f = AFTER; AFTER = null; f(); }
    return;
  }
  if (!S.clinic) return renderAuth();
  const list = S.mode === 'patient' ? PROUTES : ROUTES;
  let r = list.find(r => r.re.test(h)) || list[0];
  if (S.mode === 'staff' && ADM_NAV.includes(r.nav) && !isAdmin()) r = { nav: r.nav, fn: async () => html`<div class="card empty">${icon('money')}<h2>Área de gestão</h2><p class="muted">Financeiro, relatórios e demais telas de gestão ficam com o responsável pela clínica e a recepção.</p><a class="btn" href="#/">Voltar ao início</a></div>` };
  const params = h.match(r.re)?.groups || {};
  if (S.mode === 'staff' && telaAuditoria(r.nav)) registrarAuditoria('tela_visitada', { tela: r.nav, clinic_id: S.clinic?.id });
  document.body.classList.remove('menu-open'); closeModal();
  renderShell(r.nav);
  const view = document.getElementById('view'); view.innerHTML = '<div class="loading">Carregando…</div>';
  try { const out = await r.fn(params, currentQuery()); if (out !== undefined) view.innerHTML = fv(out); window.scrollTo(0, 0); r.after && r.after(); }
  catch (err) { console.error(err); view.innerHTML = fv(html`<div class="card"><h2>Não foi possível carregar</h2><p class="muted">${err.message}</p><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`); }
  if (typeof AFTER === 'function') { const f = AFTER; AFTER = null; f(); }
}
let AFTER = null; const after = f => (AFTER = f);
const go = h => { if (location.hash === h) router(); else location.hash = h; };
window.addEventListener('hashchange', router);
