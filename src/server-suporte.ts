/* ===== Suporte remoto (TeamViewer) =====
   A equipe da clínica pede ajuda e libera a própria máquina; só os IDs em SUPORTE_ADMINS veem os pedidos e o link de técnico.
   O token fica só no servidor. As máquinas da conta TeamViewer nunca são listadas aqui. */
const TV_API = Bun.env.TEAMVIEWER_API || "https://webapi.teamviewer.com/api/v1";
const TV_TOKEN = (Bun.env.TEAMVIEWER_TOKEN || "").trim();
const TV_GRUPO = (Bun.env.TEAMVIEWER_GRUPO || "").trim();
const SUPORTE_ZAP = (Bun.env.SUPORTE_WHATSAPP || "").replace(/\D/g, "");
const SUPORTE_ADMINS = (Bun.env.SUPORTE_ADMINS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const SUP_TAG = "[PEPMH] ", SUP_HORAS = 4;
const supPedidos = new Map<string, { code: string; cliente: string; ate: number }>(), supCriando = new Set<string>();
const sjson = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
class SuporteErro extends Error { constructor(public status: number, msg: string) { super(msg); } }
const supTxt = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

async function supSb(path: string, authorization: string): Promise<any> {
  const r = await fetch(URL_SB + path, { headers: { apikey: KEY_SB, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
  if (r.status === 401 || r.status === 403) throw new SuporteErro(401, "Sessão expirada. Entre novamente.");
  if (!r.ok) throw new SuporteErro(502, "Não foi possível validar o login agora.");
  return r.json();
}
async function tv(path: string, body?: unknown): Promise<any> {
  if (!TV_TOKEN) throw new SuporteErro(503, "O suporte remoto ainda não foi configurado.");
  const r = await fetch(TV_API + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + TV_TOKEN, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  if (r.ok) return r.json();
  console.error("suporte: TeamViewer respondeu", r.status, path.split("?")[0]);
  throw new SuporteErro(502, "O TeamViewer não respondeu como esperado (erro " + r.status + "). Tente de novo em alguns minutos.");
}
async function supPedir(user: string, authorization: string, req: Request) {
  const aberto = supPedidos.get(user);
  if (aberto && aberto.ate > Date.now()) return { code: aberto.code, cliente: aberto.cliente, whatsapp: SUPORTE_ZAP, repetido: true };
  const b: any = await req.json().catch(() => null), problema = supTxt(b?.problema, 200), maquina = supTxt(b?.maquina, 60);
  if (problema.length < 3) throw new SuporteErro(400, "Conte em poucas palavras qual é o problema.");
  if (supCriando.has(user)) throw new SuporteErro(429, "Seu pedido já está sendo criado.");
  supCriando.add(user);
  try {
    const membro = (await supSb("/rest/v1/clinic_members?select=full_name,clinic_id&limit=1&user_id=eq." + encodeURIComponent(user), authorization))[0];
    if (!membro) throw new SuporteErro(403, "O suporte remoto é só para a equipe da clínica.");
    const clinica = (await supSb("/rest/v1/clinics?select=name&id=eq." + encodeURIComponent(membro.clinic_id), authorization))[0];
    const groups = (await tv("/groups")).groups || [], g = TV_GRUPO ? groups.find((x: any) => x.name === TV_GRUPO) : groups[0];
    if (!g) throw new SuporteErro(503, "O grupo do suporte remoto não foi encontrado no TeamViewer.");
    const ate = Date.now() + SUP_HORAS * 3600000, quem = supTxt([membro.full_name, clinica?.name].filter(Boolean).join(" - "), 90);
    const s = await tv("/sessions", { groupid: g.id, description: SUP_TAG + (maquina ? maquina + ": " : "") + problema, end_customer: { name: quem || "Equipe" }, valid_until: new Date(ate).toISOString().slice(0, 19) + "Z" });
    for (const [k, v] of supPedidos) if (v.ate < Date.now()) supPedidos.delete(k);
    supPedidos.set(user, { code: s.code, cliente: s.end_customer_link, ate });
    console.log(JSON.stringify({ evt: "suporte_pedido", at: new Date().toISOString(), user, code: s.code }));
    return { code: s.code, cliente: s.end_customer_link, whatsapp: SUPORTE_ZAP };
  } finally { supCriando.delete(user); }
}
async function supFila() {
  const d = await tv("/sessions?state=open&full_list=true");
  return { pedidos: (d.sessions || []).filter((s: any) => String(s.description || "").startsWith(SUP_TAG) && Date.parse(s.valid_until) > Date.now())
    .map((s: any) => ({ code: s.code, quem: s.end_customer?.name || "", problema: s.description.slice(SUP_TAG.length), pronto: !!s.online, em: s.created_at, tecnico: s.supporter_link }))
    .sort((a: any, b: any) => Number(b.pronto) - Number(a.pronto) || String(a.em).localeCompare(String(b.em))) };
}
async function suporte(req: Request, pathname: string): Promise<Response> {
  try {
    const authorization = req.headers.get("authorization") || "";
    if (!/^Bearer \S+$/.test(authorization) || !URL_SB) throw new SuporteErro(401, "Entre na sua conta para continuar.");
    const user = String((await supSb("/auth/v1/user", authorization))?.id || "").toLowerCase();
    if (!user) throw new SuporteErro(401, "Entre na sua conta para continuar.");
    const rota = req.method + " " + pathname.slice("/api/suporte".length);
    if (rota === "POST /pedir") return sjson(await supPedir(user, authorization, req));
    if (!SUPORTE_ADMINS.includes(user)) throw new SuporteErro(403, "Só o responsável pelo suporte vê os pedidos.");
    if (rota === "GET /status") return sjson({ ok: true });
    if (rota === "GET /fila") return sjson(await supFila());
    return sjson({ error: "Não encontrado." }, 404);
  } catch (e) {
    if (e instanceof SuporteErro) return sjson({ error: e.message }, e.status);
    console.error("suporte: falha", (e as Error)?.name);
    return sjson({ error: "Falha de comunicação. Tente de novo." }, 502);
  }
}
