/* ===== Consulta Medicações (bulas oficiais da ANVISA) =====
   Referência de bula para a profissional/equipe clínica antes/durante a
   prescrição. Não substitui a prescrição nem a assinatura dos documentos.
   Paciente não acessa nesta v1: o servidor exige login de equipe clínica
   (clinic_members com papel owner/dentista) em toda chamada.

   Duas fontes oficiais, mesma busca:
   - Com ANVISA_CLIENT_ID/SECRET nas variáveis do servidor: API oficial de
     Consultas Externas (Bulário + Medicamentos), token OAuth2 em cache
     curto, respostas em cache de 1 h e ritmo de 1 chamada/s.
   - Sem credencial (criação do cliente fora do ar no Portal de APIs em
     24/12/2026): base pública de Dados Abertos da ANVISA
     (https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv,
     atualização mensal, sem chave), baixada no máximo 1x por dia e
     guardada em cache na memória do servidor e, quando o servidor permite,
   num arquivo de cache no disco (sobrevive a reinício do processo, não a
   um deploy novo em container sem volume); a busca roda localmente.
   Quando a credencial for configurada e o serviço reiniciar, a fonte volta
   sozinha para a API oficial, sem novo código. A credencial nunca vai ao
   navegador; o status diz apenas a fonte ativa.

   Correção anti-504 (24/12/2026, mesma do Enamed Fácil): a base é
   pré-aquecida na subida do servidor e ao abrir a tela, um download por
   vez compartilhado entre buscas, a busca espera no máximo 25 s e depois
   responde erro honesto rápido (o download continua atrás), cache vencido
   é servido na hora enquanto atualiza e falha entra em pausa de 30 s sem
   enfileirar tentativas. A prévia de cada resultado abre dentro do
   sistema com os dados reais do registro; o PDF da bula não é embutido
   (a ANVISA bloqueia exibição dentro de outro site), o caminho externo
   fica só como botão secundário.

   Limites honestos: a base aberta é de registros, não traz data de bula
   (situação/vencimento são DO REGISTRO). Não há endpoint documentado de PDF
   na API: o botão "Bula oficial na ANVISA" abre o Bulário Eletrônico
   filtrado pelo número de registro, onde ficam os PDFs oficiais; os IDs
   protegidos da API nunca são expostos. Nenhum dado de paciente sai daqui:
   só o termo da medicação, e na base aberta nem isso (download da base
   pública inteira, busca local). Lógica portada do motor já publicado e
   conferido no APROVATEGO em 24/12/2026 (commit 04db61f). */
const medEnv = (k: string, padrao = "") => String((typeof Bun !== "undefined" ? Bun.env[k] : process.env[k]) || padrao);
const MED_URL_ABERTA = medEnv("ANVISA_DADOS_ABERTOS_URL", "https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv");
const MED_API_BASE = medEnv("ANVISA_API_BASE", "https://api-gateway.prd.apps.anvisa.gov.br/consultas-externas-api").replace(/\/$/, "");
const MED_TOKEN_URL = medEnv("ANVISA_TOKEN_URL", "https://acesso.prd.apps.anvisa.gov.br/auth/realms/externo/protocol/openid-connect/token");
const MED_CLIENT_ID = medEnv("ANVISA_CLIENT_ID").trim();
const MED_CLIENT_SECRET = medEnv("ANVISA_CLIENT_SECRET").trim();
const MED_FONTE_API = "Bulário Eletrônico da ANVISA (API de Consultas Externas)";
const MED_FONTE_ABERTA = "Dados Abertos da ANVISA (base de medicamentos)";
const MED_AVISO_ABERTA = "Busca na base de Dados Abertos da ANVISA, de atualização mensal. A prévia de cada resultado mostra os dados do registro aqui no sistema; a bula completa continua no site da ANVISA.";
const MED_TTL_BASE = Number(medEnv("ANVISA_DADOS_ABERTOS_TTL", String(24 * 3600))) * 1000;
/* Teto TOTAL do download em segundo plano (46 MB): passado isso, desiste e
   entra em pausa; nunca segura a busca (ver MED_ESPERA_BUSCA). */
const MED_TIMEOUT_BASE = Number(medEnv("ANVISA_DADOS_ABERTOS_TIMEOUT", "100")) * 1000;
/* Quanto a BUSCA espera a base ficar pronta antes de responder erro honesto
   rápido. Bem abaixo do limite do gateway (504 ao vivo no Enamed). */
const MED_ESPERA_BUSCA = Number(medEnv("ANVISA_DADOS_ABERTOS_ESPERA", "25")) * 1000;
/* Pausa depois de um download falhar: busca nova falha rápido em vez de
   enfileirar outra tentativa de download atrás da anterior. */
const MED_PAUSA_FALHA = Number(medEnv("ANVISA_DADOS_ABERTOS_BACKOFF", "30")) * 1000;
/* Arquivo de cache no disco do servidor (sobrevive a reinício do processo;
   em container sem volume, um deploy novo começa sem ele e o pré-aquecimento
   cobre). Vazio/"off" desliga. */
const MED_CACHE_DISCO = (() => { const v = medEnv("ANVISA_DADOS_ABERTOS_CACHE", "/tmp/anvisa-dados-abertos-medicamentos.csv").trim(); return v && v !== "off" ? v : ""; })();
const MED_TIMEOUT_API = Number(medEnv("ANVISA_TIMEOUT", "15")) * 1000;
const MED_TTL_API = Number(medEnv("ANVISA_CACHE_TTL", "3600")) * 1000;
const MED_INTERVALO = Number(medEnv("ANVISA_INTERVALO_MINIMO", "1")) * 1000;
/* Chaves de filtro da API (melhor esforço a partir dos campos de resposta,
   configuráveis; validar com a credencial real na primeira chamada). */
const MED_FILTROS: Record<string, Record<string, string>> = {
  bulario: { nome: medEnv("ANVISA_FILTRO_BULARIO_NOME", "nomeProduto"), registro: medEnv("ANVISA_FILTRO_BULARIO_REGISTRO", "numeroRegistro"), principio: medEnv("ANVISA_FILTRO_BULARIO_PRINCIPIO", "principioAtivo") },
  medicamentos: { nome: medEnv("ANVISA_FILTRO_MED_NOME", "nome"), registro: medEnv("ANVISA_FILTRO_MED_REGISTRO", "numeroRegistro"), principio: medEnv("ANVISA_FILTRO_MED_PRINCIPIO", "principioAtivo") },
};
class MedErro extends Error { constructor(public status: number, msg: string) { super(msg); } }
const medJson = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const medTxt = (v: unknown): string | null => { const t = String(v ?? "").trim(); return t || null; };
const medSemAcento = (t: unknown) => String(t ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const medUrlBula = (registro: unknown): string | null => {
  const r = String(registro ?? "").replace(/\D/g, "");
  return r ? "https://consultas.anvisa.gov.br/#/bulario/q/?numeroRegistro=" + encodeURIComponent(r) : null;
};
function medDetectarTipo(termo: string, tipo: string): string {
  if (["nome", "principio", "registro"].includes(tipo)) return tipo;
  const digitos = termo.replace(/\D/g, "");
  if (digitos.length >= 9 && digitos === termo.replace(/[\s.\-/]/g, "")) return "registro";
  return "nome";
}

/* ---------- base de Dados Abertos (sem credencial) ---------- */
function medVencimento(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length !== 6) return null;
  const mes = Number(d.slice(0, 2));
  return mes >= 1 && mes <= 12 ? String(mes).padStart(2, "0") + "/" + d.slice(2) : null;
}
function medEmpresa(v: unknown): [string | null, string | null] {
  const t = medTxt(v); if (!t) return [null, null];
  const i = t.indexOf(" - ");
  if (i > 0 && /^\d{14}$/.test(t.slice(0, i).trim())) return [medTxt(t.slice(i + 3)), t.slice(0, i).trim()];
  return [t, null];
}
function medNormalizarLinha(l: Record<string, string>): any | null {
  const registro = String(l.NUMERO_REGISTRO_PRODUTO || "").replace(/\D/g, "");
  if (!registro) return null; // sem registro não há bula para abrir
  const [empresa, cnpj] = medEmpresa(l.EMPRESA_DETENTORA_REGISTRO);
  return {
    id_produto: null, nome: medTxt(l.NOME_PRODUTO), principio_ativo: medTxt(l.PRINCIPIO_ATIVO),
    empresa, cnpj, numero_registro: registro, expediente: null,
    categoria: medTxt(l.CATEGORIA_REGULATORIA), classe_terapeutica: medTxt(l.CLASSE_TERAPEUTICA),
    situacao_registro: medTxt(l.SITUACAO_REGISTRO), vencimento_registro: medVencimento(l.DATA_VENCIMENTO_REGISTRO),
    data_bula: null, data_atualizacao: null, tem_bula_paciente: null, tem_bula_profissional: null,
    bula_oficial_url: medUrlBula(registro), fonte: MED_FONTE_ABERTA,
  };
}
/* CSV com separador ";" e campos entre aspas (aspas escapadas como ""). */
function medParseCsvTexto(texto: string): Record<string, string>[] {
  const linhas: string[][] = []; let campo = "", linha: string[] = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ";") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); campo = ""; if (linha.length > 1 || linha[0]) linhas.push(linha); linha = [];
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  if (!linhas.length) return [];
  const cab = linhas[0].map(h => h.trim());
  return linhas.slice(1).map(cols => Object.fromEntries(cab.map((h, i) => [h, cols[i] ?? ""])));
}
const medChaveVenc = (item: any): number => {
  const v = item.vencimento_registro || "";
  return v.length === 7 ? Number(v.slice(3)) * 100 + Number(v.slice(0, 2)) : 0;
};
function medParseBase(conteudo: Uint8Array | string): any[] {
  let texto: string;
  if (typeof conteudo === "string") texto = conteudo;
  else {
    try { texto = new TextDecoder("utf-8", { fatal: true }).decode(conteudo); }
    catch { texto = new TextDecoder("iso-8859-1").decode(conteudo); } // codificação real da base
  }
  const porRegistro = new Map<string, any>(), principios = new Map<string, Map<string, string>>(), apresentacoes = new Map<string, number>();
  for (const linha of medParseCsvTexto(texto)) {
    const item = medNormalizarLinha(linha); if (!item) continue;
    const reg = item.numero_registro;
    apresentacoes.set(reg, (apresentacoes.get(reg) || 0) + 1); // linhas do registro na base = apresentações
    if (item.principio_ativo) for (const parte of item.principio_ativo.split(",")) {
      const p = parte.trim(); if (!p) continue;
      if (!principios.has(reg)) principios.set(reg, new Map());
      principios.get(reg)!.set(medSemAcento(p), p);
    }
    const atual = porRegistro.get(reg);
    if (!atual) { porRegistro.set(reg, item); continue; }
    const ativoNovo = medSemAcento(item.situacao_registro) === "ativo";
    const ativoAtual = medSemAcento(atual.situacao_registro) === "ativo";
    if ((ativoNovo && !ativoAtual) || (ativoNovo === ativoAtual && medChaveVenc(item) > medChaveVenc(atual))) porRegistro.set(reg, item);
  }
  const itens = [...porRegistro.values()];
  for (const item of itens) {
    const juntos = principios.get(item.numero_registro);
    if (juntos) item.principio_ativo = [...juntos.values()].join(", ");
    item._apresentacoes = apresentacoes.get(item.numero_registro) || 1;
    item._nome = medSemAcento(item.nome);
    item._principio = medSemAcento(item.principio_ativo);
  }
  return itens;
}
function medPontos(termo: string, campo: string): number | null {
  if (!campo) return null;
  if (campo === termo) return 0;
  if (campo.startsWith(termo)) return 1;
  if (campo.split(/[\s\-+/]+/).some(p => p.startsWith(termo))) return 2;
  return campo.includes(termo) ? 3 : null;
}
const medBase: { itens: any[] | null; baixadaEm: string | null; atualizadaEm: string | null; expiraEm: number; baixando: Promise<any[]> | null; pausaAte: number; cacheDisco: string } =
  { itens: null, baixadaEm: null, atualizadaEm: null, expiraEm: 0, baixando: null, pausaAte: 0, cacheDisco: MED_CACHE_DISCO };
async function medLerDisco(): Promise<{ conteudo: Uint8Array; idadeMs: number } | null> {
  if (!medBase.cacheDisco) return null;
  try {
    const fs = await import("node:fs/promises");
    const st = await fs.stat(medBase.cacheDisco);
    const conteudo = new Uint8Array(await fs.readFile(medBase.cacheDisco));
    return conteudo.length ? { conteudo, idadeMs: Math.max(0, Date.now() - st.mtimeMs) } : null;
  } catch { return null; }
}
async function medGravarDisco(conteudo: Uint8Array) {
  if (!medBase.cacheDisco) return;
  try {
    const fs = await import("node:fs/promises");
    const dir = medBase.cacheDisco.replace(/\/[^/]*$/, "");
    if (dir) await fs.mkdir(dir, { recursive: true });
    const tmp = medBase.cacheDisco + ".tmp";
    await fs.writeFile(tmp, conteudo);
    await fs.rename(tmp, medBase.cacheDisco);
  } catch { console.error("medicacoes: cache em disco não gravou"); }
}
async function medBaixarBase(fetchFn: typeof fetch = fetch): Promise<any[]> {
  const r = await fetchFn(MED_URL_ABERTA, { signal: AbortSignal.timeout(MED_TIMEOUT_BASE), redirect: "follow" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const conteudo = new Uint8Array(await r.arrayBuffer());
  const itens = medParseBase(conteudo);
  if (!itens.length) throw new Error("base vazia");
  medBase.itens = itens;
  medBase.baixadaEm = new Date().toISOString();
  medBase.atualizadaEm = r.headers.get("last-modified");
  medBase.expiraEm = Date.now() + MED_TTL_BASE;
  medBase.pausaAte = 0;
  console.log(JSON.stringify({ evt: "medicacoes_base", registros: itens.length }));
  await medGravarDisco(conteudo);
  return itens;
}
/* Carrega a base: disco primeiro, depois download. Roda em segundo plano
   (tarefa única compartilhada); a busca só espera um tempo curto por ela. */
async function medCarregarBase(fetchFn: typeof fetch = fetch): Promise<any[]> {
  try {
    if (!medBase.itens) {
      const disco = await medLerDisco();
      if (disco) {
        const itens = medParseBase(disco.conteudo);
        if (itens.length) {
          medBase.itens = itens;
          medBase.baixadaEm = new Date().toISOString();
          medBase.expiraEm = Date.now() + Math.max(0, MED_TTL_BASE - disco.idadeMs);
          console.log(JSON.stringify({ evt: "medicacoes_base_disco", registros: itens.length }));
          if (disco.idadeMs < MED_TTL_BASE) return itens;
          // Cache em disco vencido: já serve para buscar; a atualização
          // abaixo roda atrás, sem segurar ninguém.
        }
      }
    }
    return await medBaixarBase(fetchFn);
  } catch (e) {
    medBase.pausaAte = Date.now() + MED_PAUSA_FALHA;
    console.error("medicacoes: falha no download da base", (e as Error)?.name);
    if (medBase.itens) return medBase.itens; // cache vencido vale mais que erro (base mensal)
    throw new MedErro(503, "A base de Dados Abertos da ANVISA não baixou agora. Tente de novo em instantes.");
  }
}
function medPrepararBase(fetchFn: typeof fetch = fetch) {
  /* Pré-aquece em segundo plano (subida do servidor e abertura da tela),
     um download por vez: chamadas repetidas NÃO enfileiram tentativas. */
  if (medConfigurado()) return;
  if (medBase.itens && Date.now() < medBase.expiraEm) return;
  if (medBase.baixando || Date.now() < medBase.pausaAte) return;
  medBase.baixando = medCarregarBase(fetchFn).finally(() => { medBase.baixando = null; });
  medBase.baixando.catch(() => { }); // quem pré-aqueceu não espera; a busca lê o estado
}
async function medGarantirBase(fetchFn: typeof fetch = fetch, esperaMs: number = MED_ESPERA_BUSCA): Promise<any[]> {
  /* Base pronta para buscar, sem nunca travar a busca:
     - já carregada (mesmo vencida): devolve na hora e atualiza atrás;
     - ainda preparando: espera no máximo esperaMs; se não ficar pronta,
       erro honesto rápido e o download continua para a próxima tentativa;
     - download falhou há pouco (pausa): erro honesto na hora, sem fila. */
  if (medBase.itens) {
    if (Date.now() >= medBase.expiraEm) medPrepararBase(fetchFn);
    return medBase.itens;
  }
  medPrepararBase(fetchFn);
  const tarefa = medBase.baixando;
  if (!tarefa) {
    if (medBase.itens) return medBase.itens;
    throw new MedErro(503, "A base de Dados Abertos da ANVISA não baixou agora. Tente de novo em instantes.");
  }
  let erro: unknown = null, pronta = false;
  tarefa.then(() => { pronta = true; }, e => { erro = e; pronta = true; });
  const limite = Date.now() + Math.max(0, esperaMs);
  while (!pronta && !medBase.itens && Date.now() < limite) {
    await new Promise(r => setTimeout(r, Math.min(50, Math.max(1, limite - Date.now()))));
  }
  if (medBase.itens) return medBase.itens; // inclusive cache em disco vencido, na hora
  if (erro) throw erro;
  throw new MedErro(503, "A base de medicamentos da ANVISA ainda está sendo preparada no servidor (primeira busca depois de reiniciar). Tente de novo em instantes.");
}
function medBuscarLocal(itens: any[], termoBruto: string, tipoBruto = "auto", pagina = 1, tamanho = 20) {
  const termo = String(termoBruto || "").split(/\s+/).filter(Boolean).join(" ").slice(0, 100);
  let tipo = tipoBruto;
  if (!(tipo === "auto" && medDetectarTipo(termo, tipo) !== "registro")) tipo = medDetectarTipo(termo, tipo);
  const achados: [number, number, number, string, any][] = [];
  if (tipo === "registro") {
    const digitos = termo.replace(/\D/g, "");
    for (const item of itens) {
      const reg = item.numero_registro;
      const pontos = reg === digitos ? 0 : reg.startsWith(digitos) ? 1 : null;
      if (pontos === null) continue;
      achados.push([pontos, 0, medSemAcento(item.situacao_registro) === "ativo" ? 0 : 1, item._nome, item]);
    }
  } else {
    const busca = medSemAcento(termo);
    for (const item of itens) {
      if (medSemAcento(item.situacao_registro) !== "ativo") continue; // nome/princípio: só ativo; registro exato mostra qualquer situação, rotulada
      const pn = tipo === "auto" || tipo === "nome" ? medPontos(busca, item._nome) : null;
      const pp = tipo === "auto" || tipo === "principio" ? medPontos(busca, item._principio) : null;
      const validos = [pn, pp].filter((x): x is number => x !== null);
      if (validos.length) achados.push([Math.min(...validos), pn ?? 9, 0, item._nome, item]);
    }
  }
  achados.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].localeCompare(b[3]));
  const total = achados.length, inicio = (pagina - 1) * tamanho;
  return {
    termo, tipo, pagina, tamanho, total,
    itens: achados.slice(inicio, inicio + tamanho).map(a => Object.fromEntries(Object.entries(a[4]).filter(([k]) => !k.startsWith("_")))),
    fonte: MED_FONTE_ABERTA, fonte_ativa: "dados-abertos", base_atualizada_em: medBase.atualizadaEm,
    aviso: MED_AVISO_ABERTA, consultado_em: new Date().toISOString(), do_cache: true,
  };
}

/* ---------- API oficial de Consultas Externas (com credencial) ---------- */
const medApi = { token: "", tokenExpiraEm: 0, ultimaChamada: 0, cache: new Map<string, [number, any]>() };
const medConfigurado = () => !!(MED_CLIENT_ID && MED_CLIENT_SECRET);
const medDormir = (ms: number) => new Promise(r => setTimeout(r, ms));
async function medRitmo() {
  const espera = medApi.ultimaChamada + MED_INTERVALO - Date.now();
  if (espera > 0) await medDormir(espera);
  medApi.ultimaChamada = Date.now();
}
async function medToken(fetchFn: typeof fetch = fetch): Promise<string> {
  if (medApi.token && Date.now() < medApi.tokenExpiraEm) return medApi.token;
  await medRitmo();
  let dados: any;
  try {
    const r = await fetchFn(MED_TOKEN_URL, {
      method: "POST", signal: AbortSignal.timeout(MED_TIMEOUT_API),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: MED_CLIENT_ID, client_secret: MED_CLIENT_SECRET }),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    dados = await r.json();
  } catch (e) {
    console.error("medicacoes: falha ao obter token", (e as Error)?.name);
    throw new MedErro(503, "A ANVISA não respondeu agora. Tente de novo em instantes.");
  }
  const token = String(dados?.access_token || "");
  if (!token) throw new MedErro(503, "A ANVISA não devolveu o token de acesso. Tente de novo em instantes.");
  const validade = Number(dados?.expires_in || 300) * 1000;
  medApi.token = token;
  medApi.tokenExpiraEm = Date.now() + Math.max(validade - Math.min(30000, validade * 0.1), 5000);
  return token;
}
async function medPost(caminho: string, corpo: unknown, fetchFn: typeof fetch = fetch): Promise<any> {
  const chamar = async () => {
    const token = await medToken(fetchFn);
    await medRitmo();
    return fetchFn(MED_API_BASE + caminho, {
      method: "POST", signal: AbortSignal.timeout(MED_TIMEOUT_API),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
  };
  try {
    let r = await chamar();
    if (r.status === 401) { medApi.token = ""; medApi.tokenExpiraEm = 0; r = await chamar(); }
    if (!r.ok) throw new Error("HTTP " + r.status);
    const dados = await r.json();
    if (!dados || typeof dados !== "object") throw new Error("formato");
    return dados;
  } catch (e) {
    if (e instanceof MedErro) throw e;
    console.error("medicacoes: falha em", caminho, (e as Error)?.name);
    throw new MedErro(503, "A bula oficial está indisponível agora na ANVISA. Tente de novo em instantes.");
  }
}
function medNormalizarBula(i: any) {
  const registro = medTxt(i?.numeroRegistro);
  return {
    id_produto: i?.idProduto ?? null, nome: medTxt(i?.nomeProduto), principio_ativo: null,
    empresa: medTxt(i?.razaoSocial), cnpj: medTxt(i?.cnpj), numero_registro: registro,
    expediente: medTxt(i?.expediente), categoria: null, classe_terapeutica: null,
    situacao_registro: null, vencimento_registro: null,
    data_bula: medTxt(i?.data), data_atualizacao: medTxt(i?.dataAtualizacao),
    tem_bula_paciente: !!i?.idBulaPacienteProtegido, tem_bula_profissional: !!i?.idBulaProfissionalProtegido,
    bula_oficial_url: medUrlBula(registro), fonte: MED_FONTE_API,
  };
}
function medNormalizarMedicamento(i: any) {
  const registro = medTxt(i?.numeroRegistro);
  let categoria = i?.categoriaDescricao ?? i?.categoriaRegulatoria;
  if (categoria && typeof categoria === "object") categoria = categoria.descricao;
  return {
    id_produto: null, nome: medTxt(i?.nome), principio_ativo: medTxt(i?.principioAtivo),
    empresa: medTxt(i?.razaoSocial), cnpj: medTxt(i?.cnpj), numero_registro: registro,
    expediente: null, categoria: medTxt(categoria), classe_terapeutica: medTxt(i?.classeTerapeutica),
    situacao_registro: null, vencimento_registro: null, data_bula: null,
    data_atualizacao: medTxt(i?.dataUltimaAtualizacao ?? i?.dataAtualizacao),
    tem_bula_paciente: null, tem_bula_profissional: null,
    bula_oficial_url: medUrlBula(registro), fonte: MED_FONTE_API,
  };
}
async function medBuscarApi(termoBruto: string, tipoBruto = "auto", pagina = 1, tamanho = 20, fetchFn: typeof fetch = fetch) {
  const termo = String(termoBruto || "").split(/\s+/).filter(Boolean).join(" ").slice(0, 100);
  const tipo = medDetectarTipo(termo, tipoBruto);
  const chave = `busca:${tipo}:${termo.toLowerCase()}:${pagina}:${tamanho}`;
  const emCache = medApi.cache.get(chave);
  if (emCache && Date.now() < emCache[0]) return { ...emCache[1], do_cache: true };
  const dadosBulario = await medPost("/api/v1/consulta/bulario",
    { size: tamanho, page: pagina, order: "ASC", filter: { [MED_FILTROS.bulario[tipo]]: termo } }, fetchFn);
  const itens: any[] = (dadosBulario.content || []).map(medNormalizarBula);
  const porRegistro = new Map(itens.filter(i => i.numero_registro).map(i => [i.numero_registro, i]));
  try {
    const dadosMed = await medPost("/api/v1/medicamento/produtos",
      { size: tamanho, page: pagina, order: "ASC", filter: { [MED_FILTROS.medicamentos[tipo]]: termo } }, fetchFn);
    for (const bruto of dadosMed.content || []) {
      const med = medNormalizarMedicamento(bruto);
      const existente = porRegistro.get(med.numero_registro || "");
      if (existente) {
        existente.principio_ativo = med.principio_ativo;
        existente.categoria = med.categoria;
        existente.nome = existente.nome || med.nome;
        existente.empresa = existente.empresa || med.empresa;
      } else if (tipo === "principio") {
        itens.push(med);
        if (med.numero_registro) porRegistro.set(med.numero_registro, med);
      }
    }
  } catch (e) {
    if (!(e instanceof MedErro)) throw e;
    console.error("medicacoes: Medicamentos indisponível; seguindo só com o Bulário");
  }
  const resultado = {
    termo, tipo, pagina, tamanho, total: dadosBulario.totalElements ?? itens.length, itens,
    fonte: MED_FONTE_API, fonte_ativa: "api-oficial", base_atualizada_em: null, aviso: null,
    consultado_em: new Date().toISOString(), do_cache: false,
  };
  medApi.cache.set(chave, [Date.now() + MED_TTL_API, resultado]);
  return resultado;
}

/* ---------- fachada + rotas (só equipe clínica logada) ---------- */
function medStatus() {
  if (medConfigurado()) return { configurado: true, disponivel: true, fonte_ativa: "api-oficial", fonte: MED_FONTE_API, base_atualizada_em: null, mensagem: null };
  medPrepararBase();
  return {
    configurado: false, disponivel: true, fonte_ativa: "dados-abertos", fonte: MED_FONTE_ABERTA,
    base_atualizada_em: medBase.atualizadaEm, registros_na_base: medBase.itens?.length ?? null,
    base_carregada: !!medBase.itens, base_preparando: !!medBase.baixando, mensagem: MED_AVISO_ABERTA,
  };
}
const medUrlSb = () => (typeof URL_SB !== "undefined" ? URL_SB : medEnv("SUPABASE_URL"));
const medKeySb = () => (typeof KEY_SB !== "undefined" ? KEY_SB : medEnv("SUPABASE_KEY"));
async function medSb(path: string, authorization: string): Promise<any> {
  const r = await fetch(medUrlSb() + path, { headers: { apikey: medKeySb(), Authorization: authorization }, signal: AbortSignal.timeout(10000) });
  if (r.status === 401 || r.status === 403) throw new MedErro(401, "Sessão expirada. Entre novamente.");
  if (!r.ok) throw new MedErro(502, "Não foi possível validar o login agora.");
  return r.json();
}
async function medExigirEquipe(req: Request) {
  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer \S+$/.test(authorization) || !medUrlSb()) throw new MedErro(401, "Entre na sua conta para continuar.");
  const user = String((await medSb("/auth/v1/user", authorization))?.id || "").toLowerCase();
  if (!user) throw new MedErro(401, "Entre na sua conta para continuar.");
  const membro = (await medSb("/rest/v1/clinic_members?select=role,clinic_id&limit=1&user_id=eq." + encodeURIComponent(user), authorization))[0];
  if (!membro || !["owner", "dentista"].includes(membro.role)) {
    throw new MedErro(403, "A Consulta Medicações é para a profissional e a equipe clínica. Paciente não acessa nesta versão.");
  }
  return user;
}
/* Prazo geral da resposta: mesmo na API oficial (token + chamadas), a tela
   nunca espera além disto; passado o prazo, erro honesto rápido. */
async function medComPrazo<T>(promessa: Promise<T>, ms: number = MED_ESPERA_BUSCA): Promise<T> {
  let timer: any;
  try {
    return await Promise.race([promessa, new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new MedErro(503, "A ANVISA demorou demais para responder agora. Tente de novo em instantes.")), ms);
    })]);
  } finally { clearTimeout(timer); }
}
const MED_MOTIVO_PDF = "A ANVISA não permite exibir o PDF da bula dentro de outro site. A prévia mostra os dados oficiais do registro; a bula completa abre no site da ANVISA, se você quiser.";
async function medPrevia(registroBruto: unknown, fetchFn: typeof fetch = fetch, esperaMs: number = MED_ESPERA_BUSCA) {
  /* Prévia dentro do sistema, pelo número de registro: dados reais do
     registro, sem sair da tela e sem inventar. null = não existe na fonte. */
  const digitos = String(registroBruto ?? "").replace(/\D/g, "");
  if (!digitos) return null;
  if (medConfigurado()) {
    const resultado = await medComPrazo(medBuscarApi(digitos, "registro", 1, 20, fetchFn), esperaMs);
    const item = resultado.itens.find((i: any) => String(i.numero_registro || "").replace(/\D/g, "") === digitos);
    if (!item) return null;
    return {
      medicamento: { ...item, apresentacoes_na_base: null },
      fonte_ativa: "api-oficial", fonte: MED_FONTE_API, base_atualizada_em: null, aviso: null,
      bula_completa: { pdf_no_sistema: false, motivo: MED_MOTIVO_PDF, url_externa: item.bula_oficial_url },
      consultado_em: new Date().toISOString(),
    };
  }
  const itens = await medGarantirBase(fetchFn, esperaMs);
  const item = itens.find((i: any) => i.numero_registro === digitos);
  if (!item) return null;
  const { _nome, _principio, _apresentacoes, ...limpo } = item;
  return {
    medicamento: { ...limpo, apresentacoes_na_base: _apresentacoes ?? 1 },
    fonte_ativa: "dados-abertos", fonte: MED_FONTE_ABERTA,
    base_atualizada_em: medBase.atualizadaEm, aviso: MED_AVISO_ABERTA,
    bula_completa: { pdf_no_sistema: false, motivo: MED_MOTIVO_PDF, url_externa: item.bula_oficial_url },
    consultado_em: new Date().toISOString(),
  };
}
async function medicacoes(req: Request, pathname: string): Promise<Response> {
  try {
    await medExigirEquipe(req);
    const rota = req.method + " " + pathname.slice("/api/medicacoes".length);
    if (rota === "GET /status") return medJson(medStatus());
    if (rota === "POST /buscar") {
      const b: any = await req.json().catch(() => null);
      const termo = String(b?.termo || "").trim().slice(0, 100);
      if (termo.length < 2) throw new MedErro(400, "Digite o nome, o princípio ativo ou o número de registro da medicação.");
      const tipo = ["auto", "nome", "principio", "registro"].includes(b?.tipo) ? b.tipo : "auto";
      const pagina = Math.min(Math.max(Number(b?.pagina) || 1, 1), 100);
      const tamanho = Math.min(Math.max(Number(b?.tamanho) || 20, 1), 50);
      if (medConfigurado()) return medJson(await medComPrazo(medBuscarApi(termo, tipo, pagina, tamanho)));
      return medJson(medBuscarLocal(await medGarantirBase(), termo, tipo, pagina, tamanho));
    }
    if (rota === "POST /previa") {
      const b: any = await req.json().catch(() => null);
      const previa = await medPrevia(b?.registro);
      if (!previa) return medJson({ error: "Registro não encontrado na base da ANVISA. Confira o número e tente de novo." }, 404);
      return medJson(previa);
    }
    return medJson({ error: "Não encontrado." }, 404);
  } catch (e) {
    if (e instanceof MedErro) return medJson({ error: e.message }, e.status);
    console.error("medicacoes: falha", (e as Error)?.name);
    return medJson({ error: "Falha de comunicação. Tente de novo." }, 502);
  }
}
/* exportado só para os testes (scripts/test-medicacoes.mjs) */
export const __med = { medSemAcento, medDetectarTipo, medUrlBula, medParseBase, medBuscarLocal, medBuscarApi, medStatus, medBase, medApi, MedErro, medGarantirBase, medPrepararBase, medPrevia, medComPrazo, medicacoes, MED_ESPERA_BUSCA, MED_PAUSA_FALHA, MED_TIMEOUT_BASE };
