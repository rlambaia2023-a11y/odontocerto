/* Teste da aprovação do master no cadastro de clínica nova — fluxo simulado, sem conta real.
   Rode: node scripts/test-aprovacao.mjs
   Carrega core.js + shell.js + pages-suporte.js num ambiente falso (DOM, localStorage e
   fetch simulando Auth/REST/RPC do Supabase) e percorre: registro de clínica nova voltando
   para a tela de entrada, login pendente/recusada/aprovada, clínica antiga sem a coluna,
   paciente, equipe por convite, #/register e a tela do master (listar/aprovar/recusar).
   Também confere as âncoras da migração SQL. Não cria usuário nem clínica em produção. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0, failed = 0;
const check = (name, cond, extra = '') => {
  if (cond) { passed++; console.log('ok -', name); }
  else { failed++; console.log('FALHOU -', name, extra); }
};

/* ---------- ambiente falso ---------- */
const elements = new Map();
const mkEl = () => ({
  innerHTML: '', textContent: '', className: '', dataset: {}, style: { setProperty() {}, removeProperty() {} },
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  querySelector: () => null, querySelectorAll: () => [], appendChild() {}, insertAdjacentHTML() {},
  addEventListener() {}, remove() {}, setAttribute() {}, focus() {},
});
const store = new Map();
const fake = { members: [], patients: [], clinics: [], approval: null, pending: [], rpcError: null, calls: [], signupToken: true };
const jsonRes = (data, status = 200) => ({
  ok: status < 300, status,
  json: async () => data, text: async () => JSON.stringify(data),
});
async function fakeFetch(url, opt = {}) {
  const u = String(url); const body = opt.body ? JSON.parse(opt.body) : {};
  fake.calls.push({ url: u, body });
  if (u.includes('/auth/v1/signup')) return jsonRes(fake.signupToken
    ? { access_token: 'tok-novo', refresh_token: 'r', user: { id: 'u-novo', email: body.email } }
    : { id: 'u-novo', email: body.email });
  if (u.includes('/auth/v1/token')) return jsonRes({ access_token: 'tok', refresh_token: 'r', user: { id: 'u1', email: body.email } });
  if (u.includes('/auth/v1/logout')) return jsonRes({});
  if (u.includes('/functions/v1/signup')) return jsonRes({ ok: true, id: 'u1' });
  if (u.includes('/api/suporte/status')) return jsonRes({ ok: true });
  if (u.includes('/rpc/login_guard_ok')) return jsonRes({});
  throw new Error('fetch não simulado: ' + u);
}
const ctx = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, AbortSignal,
  crypto: globalThis.crypto, fetch: fakeFetch,
  localStorage: {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  },
  location: { hash: '#/register', pathname: '/', origin: 'https://mhcuidar.com.br', search: '', reload() { ctx.__reloaded = true; } },
  history: { replaceState: (_s, _t, url) => { ctx.__replaced = url; if (url && url.includes('#')) ctx.location.hash = url.slice(url.indexOf('#')); } },
  navigator: { userAgent: 'node', platform: 'node', maxTouchPoints: 0, onLine: true },
  matchMedia: () => ({ matches: false }),
  MutationObserver: class { observe() {} },
  DOMParser: class { parseFromString() { return { body: { firstChild: { childNodes: [] } } }; } },
  document: {
    addEventListener() {}, createElement: () => mkEl(), querySelector: () => null, querySelectorAll: () => [],
    getElementById: id => { if (!elements.has(id)) elements.set(id, mkEl()); return elements.get(id); },
    body: mkEl(), documentElement: mkEl(), title: '',
  },
  __fake: fake, __elements: elements,
  /* definidos em arquivos não carregados neste teste (pages-portal/faceid/offline) */
  faceIdLoginButton: () => '',
  showDental: () => true,
  patientSignupFields: () => '',
  patientSignupMeta: (d, slug) => ({ full_name: d.full_name, book_slug: slug }),
  Demo: { load: () => ({}), list: async () => [], match: () => false },
  Offline: {
    list: async t => ({ clinic_members: fake.members, patients: fake.patients, clinics: fake.clinics }[t] || []),
    rpc: async (fn, args) => {
      fake.calls.push({ rpc: fn, args });
      if (fake.rpcError && (fn === 'master_pending_clinics' || fn === 'master_set_clinic_approval')) throw fake.rpcError;
      if (fn === 'my_clinic_approval') return fake.approval;
      if (fn === 'master_pending_clinics') return fake.pending;
      if (fn === 'master_set_clinic_approval') return args.p_status;
      if (fn === 'clinic_professionals') return [];
      return null;
    },
  },
};
ctx.window = ctx;
ctx.window.PEPMH_CONFIG = { url: 'https://fake.supabase.co', key: 'anon', suporte: true, master: true };
ctx.window.addEventListener = () => {};
ctx.window.scrollTo = () => {};
vm.createContext(ctx);

const driver = `
globalThis.__done = (async () => {
  const out = [];
  const t = (name, cond, extra) => out.push([name, !!cond, extra || '']);
  const app = () => __elements.get('app')?.innerHTML || '';
  const reset = () => {
    LS.del('pepmh_auth'); LS.del('pepmh_mode'); LS.del('pepmh_demo_user');
    S.clinic = null; S.me = null; S.mode = 'staff'; S.master = false; S.pendingClinic = null; S.patient = null;
    __fake.members = []; __fake.patients = []; __fake.clinics = []; __fake.approval = null;
    __fake.pending = []; __fake.rpcError = null; __fake.calls = []; __fake.signupToken = true;
    location.hash = '#/'; document.getElementById('app').innerHTML = '';
  };
  toast = () => {}; confirmBox = async () => true;
  const realRouter = router; let routed = 0; router = async () => { routed++; };

  /* 1) #/register deslogado abre o registro de clínica nova com o aviso */
  reset(); location.hash = '#/register';
  await PUB.find(r => r.re.test('/register')).fn({}, new URLSearchParams());
  t('register abre cadastro de clínica', SU.type === 'clinica' && app().includes('Nome do consultório/clínica'));
  t('register avisa da aprovação antes de enviar', app().includes('aguardando a aprovação do administrador master'));

  /* 2) terminou o registro de clínica nova (com token) -> tela de entrada + aviso, sem sessão */
  reset();
  await FORMS.signup({ type: 'clinica', full_name: 'Dra. Nova', profession: 'medicina', clinic_name: 'Clínica Nova', council_number: '123', council_uf: 'ba', email: 'nova@exemplo.com', password: 'segredo1' });
  t('registro de clínica volta para a tela de entrada', app().includes('Entrar') && app().includes('name="password"') && location.hash === '#/');
  t('aviso claro de aguardando aprovação', app().includes('Cadastro recebido!') && app().includes('aguardando a aprovação do administrador master'));
  t('sessão do registro não fica aberta', !LS.get('pepmh_auth') && !S.clinic);

  /* 3) registro sem token (confirmação por e-mail) -> entrada + aprovação + confirmar e-mail */
  reset(); __fake.signupToken = false;
  await FORMS.signup({ type: 'clinica', full_name: 'Dr. Novo', profession: 'odontologia', clinic_name: 'Odonto Nova', email: 'novo@exemplo.com', password: 'segredo1' });
  t('sem token: entrada + aprovação + confirmar e-mail', app().includes('aguardando a aprovação do administrador master') && app().includes('Confirme também o seu e-mail') && !LS.get('pepmh_auth'));

  /* 4) clínica pendente tentando entrar: mensagem clara, sem travar */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u-novo' } }); LS.set('pepmh_mode', 'remote');
  __fake.approval = [{ clinic_id: 'c-nova', clinic_name: 'Clínica Nova', status: 'pendente', role: 'owner' }];
  await boot();
  t('pendente vê tela de aguardando aprovação', app().includes('Clínica aguardando aprovação') && app().includes('Clínica Nova'));
  t('pendente não entra nem cai no código de convite', !S.clinic && !app().includes('Informe o código'));
  t('pendente pode sair ou tentar de novo', app().includes('data-act="logout"') && app().includes('data-act="retryBoot"'));

  /* 5) clínica recusada */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u-novo' } }); LS.set('pepmh_mode', 'remote');
  __fake.approval = [{ clinic_id: 'c-nova', clinic_name: 'Clínica Nova', status: 'recusada', role: 'owner' }];
  await boot();
  t('recusada vê cadastro não aprovado e pode sair', app().includes('Cadastro não aprovado') && app().includes('data-act="logout"') && !S.clinic);

  /* 6) clínica aprovada entra normalmente */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u1' } }); LS.set('pepmh_mode', 'remote');
  __fake.members = [{ user_id: 'u1', clinic_id: 'c1', role: 'owner', full_name: 'Dra. Master' }];
  __fake.clinics = [{ id: 'c1', name: 'Clínica Aprovada', slug: 'aprovada', approval_status: 'aprovada' }];
  router = realRouter; await boot(); router = async () => { routed++; };
  t('aprovada entra normalmente', S.clinic?.name === 'Clínica Aprovada' && S.mode === 'staff');

  /* 7) quem já está ativo, sem a coluna (migração ainda não aplicada), não é travado */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u1' } }); LS.set('pepmh_mode', 'remote');
  __fake.members = [{ user_id: 'u1', clinic_id: 'c1', role: 'owner', full_name: 'Dra. Antiga' }];
  __fake.clinics = [{ id: 'c1', name: 'Clínica Antiga', slug: 'antiga' }];
  t('clínica antiga sem approval_status entra', (await loadContext()) === true && S.clinic?.name === 'Clínica Antiga');

  /* 8) paciente segue como está */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u2' } }); LS.set('pepmh_mode', 'remote');
  __fake.patients = [{ id: 'p1', clinic_id: 'c9', name: 'Paciente Um', user_id: 'u2' }];
  __fake.clinics = [{ id: 'c9', name: 'Clínica do Paciente', slug: 'pac', approval_status: 'aprovada' }];
  t('paciente entra no portal', (await loadContext()) === true && S.mode === 'patient');

  /* 9) equipe por convite segue como está: cadastra e entra, sem aviso de aprovação */
  reset();
  __fake.members = [{ user_id: 'u1', clinic_id: 'c1', role: 'dentista', full_name: 'Dr. Equipe' }];
  __fake.clinics = [{ id: 'c1', name: 'Clínica Aprovada', slug: 'aprovada', approval_status: 'aprovada' }];
  router = realRouter;
  await FORMS.signup({ type: 'equipe', full_name: 'Dr. Equipe', invite_code: 'abc123', council_number: '9', council_uf: 'ba', email: 'equipe@exemplo.com', password: 'segredo1' });
  router = async () => { routed++; };
  t('equipe por convite entra direto', S.clinic?.name === 'Clínica Aprovada' && !!LS.get('pepmh_auth'));
  t('convite vai para a função signup com invite_code', __fake.calls.some(c => c.url?.includes('/functions/v1/signup') && c.body.data.invite_code === 'ABC123'));

  /* 10) #/register já conectado: não troca a sessão, oferece sair */
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u1' } });
  const out10 = String(await PUB.find(r => r.re.test('/register')).fn({}, new URLSearchParams()));
  t('register conectado não cadastra por cima', out10.includes('já está conectado') && out10.includes('logoutToRegister'));
  await ACT.logoutToRegister();
  t('sair e cadastrar abre clínica nova sem sessão', SU.type === 'clinica' && !LS.get('pepmh_auth') && app().includes('Nome do consultório/clínica'));

  /* 11) master: menu só para master e tela lista/aprova/recusa */
  reset(); S.me = { role: 'owner', full_name: 'Master' }; S.clinic = { id: 'c0', name: 'MH.Cuidar', slug: 'mhcuidar', approval_status: 'aprovada' };
  await checkMaster();
  t('responsável da clínica da plataforma é master', S.master === true);
  reset(); S.me = { role: 'owner', full_name: 'Master' }; S.clinic = { id: 'c1', name: 'Outra', slug: 'outra', approval_status: 'aprovada' };
  await checkMaster();
  t('quem está em SUPORTE_ADMINS é master (status do servidor)', S.master === true);
  reset(); S.me = { role: 'secretaria', full_name: 'Recepção' }; S.clinic = { id: 'c0', name: 'MH.Cuidar', slug: 'mhcuidar' };
  await checkMaster();
  t('recepção não é master', S.master === false);

  const routeAprov = ROUTES.find(r => r.nav === 'aprovacao');
  reset(); LS.set('pepmh_auth', { access_token: 'tok', user: { id: 'u-master' } });
  __fake.pending = [{ clinic_id: 'c-nova', clinic_name: 'Clínica Nova', status: 'pendente', created_at: '2026-12-22T11:00:00Z', owner_name: 'Dra. Nova', owner_email: 'nova@exemplo.com', profession: 'medicina', council_number: '123', council_uf: 'BA' }];
  const tela = String(await routeAprov.fn({}, new URLSearchParams()));
  t('tela do master lista a clínica pendente', tela.includes('Clínica Nova') && tela.includes('nova@exemplo.com') && tela.includes('Aprovar') && tela.includes('Recusar'));
  await ACT.approveClinic({ dataset: { id: 'c-nova', name: 'Clínica Nova' }, disabled: false });
  t('aprovar chama a RPC com aprovada', __fake.calls.some(c => c.rpc === 'master_set_clinic_approval' && c.args.p_clinic === 'c-nova' && c.args.p_status === 'aprovada'));
  __fake.calls = [];
  await ACT.rejectClinic({ dataset: { id: 'c-nova', name: 'Clínica Nova' }, disabled: false });
  t('recusar chama a RPC com recusada', __fake.calls.some(c => c.rpc === 'master_set_clinic_approval' && c.args.p_status === 'recusada'));
  __fake.pending = [];
  t('sem pendentes, tela diz que não há nenhuma', String(await routeAprov.fn({}, new URLSearchParams())).includes('Nenhuma clínica aguardando aprovação'));

  /* 12) master sem permissão no banco / migração não aplicada: mensagem clara */
  __fake.rpcError = Object.assign(new Error('Só o administrador master vê as clínicas aguardando aprovação.'), { status: 403 });
  const negado = String(await routeAprov.fn({}, new URLSearchParams()));
  t('sem permissão: acesso restrito com o ID', negado.includes('Acesso restrito') && negado.includes('u-master'));
  __fake.rpcError = Object.assign(new Error('Could not find the function public.master_pending_clinics'), { status: 404 });
  const semMig = String(await routeAprov.fn({}, new URLSearchParams()));
  t('sem migração: tela avisa o que falta aplicar', semMig.includes('Falta aplicar a migração') && semMig.includes('20261222_aprovacao_clinica_nova.sql'));

  return out;
})();`;

const src = ['src/core.js', 'src/shell.js', 'src/pages-suporte.js'].map(read).join('\n');
vm.runInContext(src + '\n' + driver, ctx, { filename: 'pepmh-aprovacao-teste.js' });
for (const [name, cond, extra] of await ctx.__done) check(name, cond, extra);

/* ---------- migração SQL: âncoras e garantias ---------- */
const sql = read('supabase/migrations/20261222_aprovacao_clinica_nova.sql');
check('migração: coluna nova nasce aprovada p/ quem já existe', /approval_status text not null default 'aprovada'/.test(sql));
check('migração: clínica nova nasce pendente no gatilho', sql.includes("update public.clinics set approval_status = ''pendente''"));
check('migração: âncora do handle_new_user com falha alta', sql.includes("position('returning id into cid;' in d)") && sql.includes('raise exception'));
check('migração: ninguém se autoaprova', sql.includes('trg_protect_clinic_approval') && sql.includes('is_platform_admin()'));
check('migração: dados da equipe só de clínica aprovada', (sql.match(/approval_status = 'aprovada'/g) || []).length >= 3 && sql.includes("approval_status = ''aprovada''"));
check('migração: paciente não é mexido', !/my_patient_(clinic_)?ids\(\) returns/.test(sql));
check('migração: RPCs do master conferem o master', (sql.match(/if not public\.is_platform_admin\(\) then/g) || []).length === 2);
check('migração: master semeado da clínica da plataforma', sql.includes("c.slug = 'mhcuidar'") && sql.includes('platform_admins'));
check('migração: só aditiva (sem drop table/column)', !/drop\s+(table|column)/i.test(sql));
check('migração: sem credencial no arquivo', !/sb_secret_|eyJ[A-Za-z0-9_-]{20,}|SUPABASE_SERVICE_ROLE_KEY\s*=/.test(sql));

/* ---------- dist publicado contém o fluxo ---------- */
const dist = read('dist/index.tsx');
check('dist: rota #/register e tela do master no servidor publicado',
  dist.includes('/register') && dist.includes('aprovacao-clinicas') && dist.includes('aguardando a aprovação do administrador master'));

console.log(`\n${passed} passaram, ${failed} falharam`);
process.exit(failed ? 1 : 0);
