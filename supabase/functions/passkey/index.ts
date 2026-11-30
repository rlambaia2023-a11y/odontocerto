// PEPMH – Face ID / biometria do aparelho (passkeys, WebAuthn) como atalho de entrada. A senha continua valendo.
// Ações:
//   reg_options / reg_verify  → ativa o Face ID no aparelho (precisa estar logado com senha; conta com senha provisória
//                               ou paciente com cadastro obrigatório incompleto não ativa)
//   login_options / login_verify → entra com Face ID (sem sessão). No fim devolve um token_hash de uso único que o app
//                               troca pela sessão normal do Supabase (/auth/v1/verify, type magiclink)
//   list / remove             → a própria pessoa vê e apaga os aparelhos dela
//   admin_list / admin_remove → o responsável (owner, conta master) vê e remove os de qualquer paciente ou membro da clínica
// Só a chave pública fica no banco (tabela user_passkeys). Nenhuma foto ou dado biométrico sai do aparelho.
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from 'npm:@simplewebauthn/server@13';
import { isoBase64URL } from 'npm:@simplewebauthn/server@13/helpers';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// origem do app → rpID (domínio a que a chave fica presa). O endereço oficial é mhcuidar.com.br.
const ORIGINS: Record<string, string> = {
  'https://mhcuidar.com.br': 'mhcuidar.com.br',
  'https://www.mhcuidar.com.br': 'mhcuidar.com.br',
  'https://pepmh-web-production.up.railway.app': 'pepmh-web-production.up.railway.app',
  'http://localhost:4173': 'localhost',
};
const RP_NAME = 'PEPMH · MH.Cuidar';
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ORIGINS[origin] ? origin : 'https://mhcuidar.com.br',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
});
const admin = (path: string, init: RequestInit = {}) => fetch(`${SB_URL}${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
const rest = async (q: string, init: RequestInit = {}) => {
  const r = await admin(`/rest/v1/${q}`, init);
  if (!r.ok) throw new Error('db ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const t = await r.text(); return t ? JSON.parse(t) : null;
};
const uuid = /^[0-9a-f-]{36}$/i;

function aparelho(ua: string) {
  const so = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : 'Aparelho';
  const nav = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return nav ? `${so} · ${nav}` : so;
}

async function caller(req: Request) {
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${jwt}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u?.id ? u : null;
}

async function newChallenge(challenge: string, purpose: 'register' | 'login', userId: string | null) {
  await admin(`/rest/v1/passkey_challenges?expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, { method: 'DELETE' }).catch(() => { });
  const [c] = await rest('passkey_challenges', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ challenge, purpose, user_id: userId }) });
  return c.id as string;
}
async function takeChallenge(id: unknown, purpose: string, userId: string | null) {
  if (typeof id !== 'string' || !uuid.test(id)) return null;
  const rows = await rest(`passkey_challenges?id=eq.${id}&purpose=eq.${purpose}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
  const c = rows?.[0];
  if (!c || new Date(c.expires_at).getTime() < Date.now()) return null;
  if (userId && c.user_id !== userId) return null;
  return c as { challenge: string; user_id: string | null };
}

// alvo do responsável: paciente (pela ficha) ou membro da equipe, sempre da clínica em que ele é owner
async function ownerTarget(me: string, body: any): Promise<{ userId: string | null } | string> {
  const patientId = typeof body.patient_id === 'string' && uuid.test(body.patient_id) ? body.patient_id : null;
  const memberId = typeof body.member_user_id === 'string' && uuid.test(body.member_user_id) ? body.member_user_id : null;
  if (!patientId && !memberId) return 'Informe o paciente ou o membro da equipe.';
  let clinicId: string, userId: string | null;
  if (patientId) {
    const [p] = await rest(`patients?select=clinic_id,user_id&id=eq.${patientId}`);
    if (!p) return 'Paciente não encontrado.';
    clinicId = p.clinic_id; userId = p.user_id;
  } else {
    const [m] = await rest(`clinic_members?select=clinic_id,user_id&user_id=eq.${memberId}&limit=1`);
    if (!m) return 'Membro não encontrado.';
    clinicId = m.clinic_id; userId = m.user_id;
  }
  const [own] = await rest(`clinic_members?select=role&clinic_id=eq.${clinicId}&user_id=eq.${me}&role=eq.owner`);
  if (!own) return 'Só o responsável pela clínica pode ver ou remover o Face ID de outra pessoa.';
  return { userId };
}

const listOf = (userId: string) => rest(`user_passkeys?select=id,device,synced,created_at,last_used_at&user_id=eq.${userId}&order=created_at.desc`);

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const h = { ...cors(origin), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const ok = (d: unknown) => new Response(JSON.stringify(d), { headers: h });
  const fail = (status: number, message: string) => new Response(JSON.stringify({ message }), { status, headers: h });
  try {
    if (req.method !== 'POST') return fail(405, 'Método não permitido');
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const rpID = origin ? ORIGINS[origin] : undefined;

    // ---------- entrar com Face ID (sem sessão) ----------
    if (action === 'login_options') {
      if (!rpID) return fail(400, 'Abra o PEPMH pelo endereço oficial (mhcuidar.com.br) para usar o Face ID.');
      const opts = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
      return ok({ flow: await newChallenge(opts.challenge, 'login', null), options: opts });
    }
    if (action === 'login_verify') {
      if (!rpID) return fail(400, 'Endereço não autorizado.');
      const ch = await takeChallenge(body.flow, 'login', null);
      if (!ch) return fail(400, 'O tempo para confirmar acabou. Toque de novo em "Entrar com Face ID".');
      const resp = body.response;
      if (!resp?.id || typeof resp.id !== 'string') return fail(400, 'Resposta do aparelho inválida.');
      const [cred] = await rest(`user_passkeys?select=*&credential_id=eq.${encodeURIComponent(resp.id)}`);
      if (!cred) return fail(401, 'Este Face ID não está ativado no PEPMH (ou foi removido). Entre com e-mail e senha e ative de novo em Meus dados.');
      const v = await verifyAuthenticationResponse({
        response: resp, expectedChallenge: ch.challenge, expectedOrigin: origin!, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: cred.credential_id, publicKey: isoBase64URL.toBuffer(cred.public_key), counter: Number(cred.counter), transports: cred.transports },
      });
      if (!v.verified) return fail(401, 'Não foi possível confirmar sua identidade. Use e-mail e senha.');
      const ur = await admin(`/auth/v1/admin/users/${cred.user_id}`);
      if (!ur.ok) return fail(404, 'Conta não encontrada.');
      const user = await ur.json();
      if (user.banned_until && new Date(user.banned_until).getTime() > Date.now()) return fail(403, 'Sua conta está bloqueada. Só o administrador da clínica pode liberar o acesso: fale com a clínica.');
      await rest(`user_passkeys?id=eq.${cred.id}`, { method: 'PATCH', body: JSON.stringify({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }) });
      const gl = await admin('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email: user.email }) });
      const gj = await gl.json().catch(() => ({}));
      const th = gj.hashed_token || gj.properties?.hashed_token;
      if (!gl.ok || !th) return fail(500, 'Face ID confirmado, mas não deu para abrir a sessão. Entre com e-mail e senha.');
      return ok({ token_hash: th, email: user.email });
    }

    // ---------- a partir daqui precisa estar logado ----------
    const me = await caller(req);
    if (!me) return fail(401, 'Sessão expirada. Entre de novo.');

    if (action === 'reg_options') {
      if (!rpID) return fail(400, 'Abra o PEPMH pelo endereço oficial (mhcuidar.com.br) para ativar o Face ID.');
      if (me.user_metadata?.must_change_password) return fail(400, 'Crie sua senha definitiva antes de ativar o Face ID.');
      // paciente: cadastro obrigatório completo (as mesmas regras que liberam a agenda)
      const staff = await rest(`clinic_members?select=user_id&user_id=eq.${me.id}&limit=1`);
      if (!staff.length) {
        const [p] = await rest(`patients?select=name,cpf,birth_date,email,phone&user_id=eq.${me.id}&limit=1`);
        if (p) {
          const falta = [!(p.name || '').trim() && 'nome completo', !p.cpf && 'CPF', !p.birth_date && 'data de nascimento', !p.email && 'e-mail', !p.phone && 'celular com WhatsApp'].filter(Boolean);
          if (falta.length) return fail(400, `Complete seu cadastro antes de ativar o Face ID: falta ${falta.join(', ')}.`);
        }
      }
      const mine = await rest(`user_passkeys?select=credential_id,transports&user_id=eq.${me.id}`);
      const opts = await generateRegistrationOptions({
        rpName: RP_NAME, rpID,
        userName: me.email, userDisplayName: me.user_metadata?.full_name || me.email,
        userID: new TextEncoder().encode(me.id),
        attestationType: 'none',
        excludeCredentials: mine.map((c: any) => ({ id: c.credential_id, transports: c.transports })),
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
      });
      return ok({ flow: await newChallenge(opts.challenge, 'register', me.id), options: opts });
    }
    if (action === 'reg_verify') {
      if (!rpID) return fail(400, 'Endereço não autorizado.');
      const ch = await takeChallenge(body.flow, 'register', me.id);
      if (!ch) return fail(400, 'O tempo para confirmar acabou. Tente de novo.');
      const v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: ch.challenge, expectedOrigin: origin!, expectedRPID: rpID, requireUserVerification: true });
      if (!v.verified || !v.registrationInfo) return fail(400, 'Não deu para confirmar o Face ID. Tente de novo.');
      const i = v.registrationInfo;
      await rest('user_passkeys', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        user_id: me.id, credential_id: i.credential.id, public_key: isoBase64URL.fromBuffer(i.credential.publicKey),
        counter: i.credential.counter, transports: Array.isArray(body.response?.response?.transports) ? body.response.response.transports.slice(0, 6) : [],
        device: aparelho(req.headers.get('user-agent') || ''), synced: !!i.credentialBackedUp,
      }) });
      return ok({ ok: true, synced: !!i.credentialBackedUp, list: await listOf(me.id) });
    }
    if (action === 'list') return ok({ list: await listOf(me.id) });
    if (action === 'remove') {
      if (typeof body.id !== 'string' || !uuid.test(body.id)) return fail(400, 'Aparelho inválido.');
      await rest(`user_passkeys?id=eq.${body.id}&user_id=eq.${me.id}`, { method: 'DELETE' });
      return ok({ list: await listOf(me.id) });
    }
    if (action === 'admin_list' || action === 'admin_remove') {
      const t = await ownerTarget(me.id, body);
      if (typeof t === 'string') return fail(403, t);
      if (!t.userId) return ok({ list: [] });
      if (action === 'admin_remove') {
        const all = body.id === 'all';
        if (!all && (typeof body.id !== 'string' || !uuid.test(body.id))) return fail(400, 'Aparelho inválido.');
        await rest(`user_passkeys?user_id=eq.${t.userId}${all ? '' : `&id=eq.${body.id}`}`, { method: 'DELETE' });
      }
      return ok({ list: await listOf(t.userId) });
    }
    return fail(400, 'Ação desconhecida.');
  } catch (e) {
    console.error(e);
    return fail(500, 'Não foi possível concluir agora. Tente de novo.');
  }
});
