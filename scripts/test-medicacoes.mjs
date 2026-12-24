/* Testes da Consulta Medicações do MH Cuidar (motor portado do APROVATEGO).
   Amostra com cabeçalho e linhas reais da base de Dados Abertos da ANVISA
   de 24/12/2026 (recorte); API oficial só com fetch simulado, sem rede.
   Rodar: bun scripts/test-medicacoes.mjs */
import { __med } from '../src/server-medicacoes.ts';

let ok = 0, falhas = 0;
const check = (nome, cond, extra) => {
  if (cond) { ok++; console.log('  ✔ ' + nome); }
  else { falhas++; console.log('  ✘ ' + nome, extra ?? ''); }
};

console.log('1) Tipo de busca e botão oficial');
check('registro detectado', __med.medDetectarTipo('156490003', 'auto') === 'registro');
check('nome detectado', __med.medDetectarTipo('dipirona', 'auto') === 'nome');
check('tipo escolhido respeitado', __med.medDetectarTipo('dipirona', 'principio') === 'principio');
check('botão da bula pelo registro',
  __med.medUrlBula('156490003') === 'https://consultas.anvisa.gov.br/#/bulario/q/?numeroRegistro=156490003');
check('sem registro, sem URL de bula', __med.medUrlBula('') === null);
check('sem acento', __med.medSemAcento('DICLOFENACO SÓDICO') === 'diclofenaco sodico');

console.log('2) Dados Abertos: parse da amostra real (ISO-8859-1, separador ;)');
const amostra = (
  'TIPO_PRODUTO;NOME_PRODUTO;DATA_FINALIZACAO_PROCESSO;CATEGORIA_REGULATORIA;' +
  'NUMERO_REGISTRO_PRODUTO;DATA_VENCIMENTO_REGISTRO;NUMERO_PROCESSO;' +
  'CLASSE_TERAPEUTICA;EMPRESA_DETENTORA_REGISTRO;SITUACAO_REGISTRO;PRINCIPIO_ATIVO\n' +
  '"MEDICAMENTO";"DICLOFENACO SÓDICO";"06/12/2010";"Genérico";172870110;"122015";' +
  '"25351372730200924";"ANTINFLAMATORIOS ANTIREUMATICOS";' +
  '"02932074000191 - HYPERA S.A.";"Inativo";"diclofenaco sódico"\n' +
  '"MEDICAMENTO";"DORFLEX UNO";"02/10/2023";"Similar";186200009;"102027";' +
  '"25351381281202336";"ANALGESICOS NAO NARCOTICOS";' +
  '"38391432000143 - OPELLA HEALTHCARE BRAZIL LTDA";"Ativo";"dipirona monoidratada"\n' +
  '"MEDICAMENTO";"DORFLEX UNO";"02/10/2023";"Similar";186200009;"102027";' +
  '"25351381281202336";"ANALGESICOS NAO NARCOTICOS";' +
  '"38391432000143 - OPELLA HEALTHCARE BRAZIL LTDA";"Ativo";"dipirona monoidratada"\n' +
  '"MEDICAMENTO";"AMOXICILINA";"17/03/2008";"Genérico";156490003;"032028";' +
  '"25351339344200651";"PENICILINA DE AMPLO ESPECTRO";' +
  '"05399786000185 - UNICHEM FARMACÊUTICA DO BRASIL LTDA";"Ativo";"amoxicilina tri-hidratada"\n' +
  '"MEDICAMENTO";"MICOFENOLATO DE SÓDIO";"01/01/2020";"Genérico";102351131;"032036";' +
  '"25351000000202000";"IMUNOSSUPRESSORES";"00000000000100 - LAB TESTE";"Inativo";"micofenolato de sódio"\n' +
  '"MEDICAMENTO";"MICOFENOLATO DE SÓDIO";"01/01/2020";"Genérico";102351131;"032036";' +
  '"25351000000202000";"IMUNOSSUPRESSORES";"00000000000100 - LAB TESTE";"Ativo";"micofenolato de sódio"\n' +
  '"MEDICAMENTO";"SEM REGISTRO";"01/01/2020";"Similar";;"012030";' +
  '"25351000000202001";"OUTROS";"00000000000100 - LAB TESTE";"Ativo";"nada"\n'
);
const itens = __med.medParseBase(new TextEncoder().encode(amostra));
const porRegistro = Object.fromEntries(itens.map(i => [i.numero_registro, i]));
check('dedupe por registro e linha sem registro fora',
  itens.length === 4 && ['172870110', '186200009', '156490003', '102351131'].every(r => porRegistro[r]), itens.length);
const dorflex = porRegistro['186200009'];
check('empresa e CNPJ separados, vencimento do registro em mm/aaaa',
  dorflex.empresa.startsWith('OPELLA') && dorflex.cnpj === '38391432000143' &&
  dorflex.vencimento_registro === '10/2027' && dorflex.situacao_registro === 'Ativo', dorflex);
check('sem data de bula inventada e botão oficial pelo registro',
  dorflex.data_bula === null &&
  dorflex.bula_oficial_url === 'https://consultas.anvisa.gov.br/#/bulario/q/?numeroRegistro=186200009', dorflex);
check('dedupe prefere linha Ativo do mesmo registro',
  porRegistro['102351131'].situacao_registro === 'Ativo');

console.log('3) Dados Abertos: busca local sem acento, só ativo em nome/princípio');
let r = __med.medBuscarLocal(itens, 'dipirona');
check('princípio acha DORFLEX UNO com fonte dados-abertos',
  r.total === 1 && r.itens[0].nome === 'DORFLEX UNO' && r.fonte_ativa === 'dados-abertos', r);
r = __med.medBuscarLocal(itens, 'amoxicilina');
check('nome exato ranqueia primeiro', r.total === 1 && r.itens[0].numero_registro === '156490003', r);
r = __med.medBuscarLocal(itens, 'diclofenaco');
check('inativo não aparece em busca por nome', r.total === 0, r);
r = __med.medBuscarLocal(itens, '172870110');
check('registro exato mostra mesmo inativo, rotulado',
  r.total === 1 && r.itens[0].situacao_registro === 'Inativo', r);
r = __med.medBuscarLocal(itens, 'micofenolato de sodio');
check('princípio sem acento acha com acento na base', r.total === 1, r);
check('campos internos de busca não vazam', !('_nome' in r.itens[0]) && !('_principio' in r.itens[0]));

console.log('4) API oficial simulada: token, junção Bulário+Medicamentos, sem ID protegido');
const chamadas = [];
const fetchMock = async (url, opt = {}) => {
  chamadas.push(String(url));
  const json = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (String(url).includes('/token')) return json({ access_token: 'token-teste', expires_in: 300 });
  if (String(url).includes('/consulta/bulario')) return json({
    totalElements: 1,
    content: [{
      idProduto: 123, numeroRegistro: '156490003', nomeProduto: 'AMOXICILINA',
      razaoSocial: 'UNICHEM FARMACÊUTICA DO BRASIL LTDA', cnpj: '05399786000185',
      expediente: '0274893266', data: '20/03/2026', dataAtualizacao: '20/03/2026',
      idBulaPacienteProtegido: 'segredo-paciente', idBulaProfissionalProtegido: 'segredo-profissional',
    }],
  });
  if (String(url).includes('/medicamento/produtos')) return json({
    content: [{
      numeroRegistro: '156490003', nome: 'AMOXICILINA', principioAtivo: 'amoxicilina tri-hidratada',
      razaoSocial: 'UNICHEM FARMACÊUTICA DO BRASIL LTDA', cnpj: '05399786000185', categoriaDescricao: 'Genérico',
    }],
  });
  return new Response('{}', { status: 404 });
};
r = await __med.medBuscarApi('amoxicilina', 'auto', 1, 20, fetchMock);
check('achou 1 item juntando as duas fontes',
  r.total === 1 && r.itens[0].principio_ativo === 'amoxicilina tri-hidratada' &&
  r.itens[0].categoria === 'Genérico' && r.fonte_ativa === 'api-oficial', r);
check('IDs protegidos não vazam para a tela',
  !JSON.stringify(r).includes('segredo-paciente') && !JSON.stringify(r).includes('segredo-profissional') &&
  r.itens[0].tem_bula_paciente === true && r.itens[0].tem_bula_profissional === true);
const antes = chamadas.length;
r = await __med.medBuscarApi('amoxicilina', 'auto', 1, 20, fetchMock);
check('cache: segunda busca igual não chama a ANVISA de novo',
  r.do_cache === true && chamadas.length === antes, chamadas.length);

console.log('5) Erro da ANVISA: indisponível honesto, sem dado falso');
__med.medApi.cache.clear(); __med.medApi.token = ''; __med.medApi.tokenExpiraEm = 0; __med.medApi.ultimaChamada = 0;
const fetchErro = async (url) => String(url).includes('/token')
  ? new Response(JSON.stringify({ access_token: 'token-teste', expires_in: 300 }), { status: 200 })
  : new Response('erro', { status: 500 });
let erro = null;
try { await __med.medBuscarApi('dipirona', 'auto', 1, 20, fetchErro); } catch (e) { erro = e; }
check('erro 500 levanta erro honesto 503', erro instanceof __med.MedErro && erro.status === 503, erro?.message);

console.log('6) Prévia dentro do sistema (Dados Abertos): registro certo, sem inventar');
const resetBase = (cacheDisco = '') => {
  __med.medBase.itens = null; __med.medBase.expiraEm = 0; __med.medBase.baixando = null;
  __med.medBase.pausaAte = 0; __med.medBase.cacheDisco = cacheDisco; __med.medBase.atualizadaEm = null;
};
const dorme = ms => new Promise(r => setTimeout(r, ms));
resetBase();
__med.medBase.itens = itens; __med.medBase.expiraEm = Date.now() + 3600000;
let previa = await __med.medPrevia('186200009');
check('prévia traz nome, princípio, empresa, categoria, classe, situação e vencimento do registro',
  previa.medicamento.nome === 'DORFLEX UNO' && previa.medicamento.principio_ativo === 'dipirona monoidratada' &&
  previa.medicamento.empresa.startsWith('OPELLA') && previa.medicamento.categoria === 'Similar' &&
  previa.medicamento.classe_terapeutica === 'ANALGESICOS NAO NARCOTICOS' &&
  previa.medicamento.situacao_registro === 'Ativo' && previa.medicamento.vencimento_registro === '10/2027', previa);
check('prévia conta apresentações do registro na base (2 linhas da amostra)',
  previa.medicamento.apresentacoes_na_base === 2, previa.medicamento);
check('prévia: PDF não embutido, motivo honesto e externo só secundário',
  previa.bula_completa.pdf_no_sistema === false && /não permite exibir o PDF/.test(previa.bula_completa.motivo) &&
  previa.bula_completa.url_externa === 'https://consultas.anvisa.gov.br/#/bulario/q/?numeroRegistro=186200009' &&
  previa.fonte_ativa === 'dados-abertos' && /mensal/.test(previa.aviso), previa.bula_completa);
check('registro inexistente: prévia null, nada inventado', await __med.medPrevia('999999999') === null);
check('campos internos não vazam na prévia', !('_nome' in previa.medicamento) && !('_apresentacoes' in previa.medicamento));

console.log('7) Anti-504: base lenta vira erro honesto rápido e depois funciona');
resetBase();
let downloads = 0;
const fetchLento = async () => { downloads++; await dorme(300); return new Response(amostra, { status: 200 }); };
let t0 = Date.now(); erro = null;
try { await __med.medGarantirBase(fetchLento, 50); } catch (e) { erro = e; }
check('busca espera só o prazo curto e responde 503 honesto (sem travar)',
  erro instanceof __med.MedErro && erro.status === 503 && /ainda está sendo preparada/.test(erro.message) && Date.now() - t0 < 250,
  { ms: Date.now() - t0, msg: erro?.message });
const depois = await __med.medGarantirBase(fetchLento, 2000);
check('download continuou atrás: tentativa seguinte acha a base pronta, 1 download só',
  depois.length === 4 && downloads === 1, { downloads });

console.log('8) Simultâneas: um download só, sem fila');
resetBase(); downloads = 0;
const fetchContado = async () => { downloads++; await dorme(150); return new Response(amostra, { status: 200 }); };
const juntas = await Promise.all(Array.from({ length: 5 }, () => __med.medGarantirBase(fetchContado, 2000)));
check('5 buscas simultâneas compartilham 1 download', downloads === 1 && juntas.every(x => x.length === 4), { downloads });

console.log('9) Falha: pausa de 30 s sem enfileirar nova tentativa');
resetBase(); downloads = 0;
const fetchFalha = async () => { downloads++; return new Response('erro', { status: 500 }); };
erro = null; try { await __med.medGarantirBase(fetchFalha, 1000); } catch (e) { erro = e; }
check('falha do download: 503 honesto', erro?.status === 503 && downloads === 1, erro?.message);
t0 = Date.now(); erro = null;
try { await __med.medGarantirBase(fetchFalha, 1000); } catch (e) { erro = e; }
check('na pausa, busca nova falha rápido sem novo download',
  erro?.status === 503 && downloads === 1 && Date.now() - t0 < 100 && __med.medBase.pausaAte > Date.now() + 20000,
  { downloads, ms: Date.now() - t0 });

console.log('10) Cache vencido servido na hora enquanto atualiza atrás');
resetBase();
__med.medBase.itens = itens; __med.medBase.expiraEm = Date.now() - 1000;
downloads = 0;
const fetchAtualiza = async () => { downloads++; await dorme(200); return new Response(amostra, { status: 200 }); };
t0 = Date.now();
const vencido = await __med.medGarantirBase(fetchAtualiza, 50);
check('vencido volta na hora (não espera a atualização)', vencido === itens && Date.now() - t0 < 100, { ms: Date.now() - t0 });
await dorme(300);
check('atualização rodou atrás uma vez e renovou o cache', downloads === 1 && __med.medBase.expiraEm > Date.now(), { downloads });

console.log('11) Cache em disco: reinício do processo não zera a base');
const fs = await import('node:fs/promises');
const os = await import('node:os');
const dirTmp = await fs.mkdtemp(os.tmpdir() + '/med-teste-');
const caminhoDisco = dirTmp + '/base.csv';
resetBase(caminhoDisco);
await __med.medGarantirBase(async () => new Response(amostra, { status: 200 }), 2000);
check('download gravou o cache em disco', (await fs.stat(caminhoDisco)).size > 100);
resetBase(caminhoDisco); // simula reinício: memória zerada, disco fica
downloads = 0;
const doDisco = await __med.medGarantirBase(async () => { downloads++; throw new Error('sem rede'); }, 2000);
check('após reinício, base vem do disco sem baixar de novo', doDisco.length === 4 && downloads === 0, { downloads });
const velho = new Date(Date.now() - 48 * 3600000);
await fs.utimes(caminhoDisco, velho, velho);
resetBase(caminhoDisco);
t0 = Date.now();
const discoVencido = await __med.medGarantirBase(fetchLento, 2000);
check('cache em disco vencido serve na hora enquanto atualiza', discoVencido.length === 4 && Date.now() - t0 < 250, { ms: Date.now() - t0 });
await dorme(400);
await fs.rm(dirTmp, { recursive: true, force: true });

console.log('12) Timeouts abaixo do gateway');
check('espera da busca 25 s, pausa 30 s, download em segundo plano até 100 s',
  __med.MED_ESPERA_BUSCA === 25000 && __med.MED_PAUSA_FALHA === 30000 && __med.MED_TIMEOUT_BASE === 100000);
erro = null; t0 = Date.now();
try { await __med.medComPrazo(dorme(300), 50); } catch (e) { erro = e; }
check('prazo geral corta resposta lenta com 503 honesto rápido',
  erro?.status === 503 && Date.now() - t0 < 250, { ms: Date.now() - t0 });

console.log('13) Privacidade da rota: paciente e recepção fora, equipe dentro');
resetBase();
__med.medBase.itens = itens; __med.medBase.expiraEm = Date.now() + 3600000;
process.env.SUPABASE_URL = 'https://supabase.teste'; process.env.SUPABASE_KEY = 'chave-teste';
if (typeof Bun !== 'undefined') { Bun.env.SUPABASE_URL = 'https://supabase.teste'; Bun.env.SUPABASE_KEY = 'chave-teste'; }
const fetchOriginal = globalThis.fetch;
let papel = 'paciente';
globalThis.fetch = async (url) => String(url).includes('/auth/v1/user')
  ? new Response(JSON.stringify({ id: 'u1' }), { status: 200 })
  : new Response(JSON.stringify([{ role: papel, clinic_id: 'c1' }]), { status: 200 });
const chamarPrevia = (auth) => __med.medicacoes(new Request('https://mhcuidar.teste/api/medicacoes/previa', {
  method: 'POST', headers: auth ? { Authorization: 'Bearer token-teste' } : {}, body: JSON.stringify({ registro: '186200009' }),
}), '/api/medicacoes/previa');
check('sem login: 401', (await chamarPrevia(false)).status === 401);
papel = 'paciente';
check('paciente: 403 na prévia', (await chamarPrevia(true)).status === 403);
papel = 'secretaria';
check('recepção/secretaria: 403 na prévia', (await chamarPrevia(true)).status === 403);
papel = 'owner';
const respEquipe = await chamarPrevia(true);
const corpoEquipe = await respEquipe.json();
check('equipe clínica (owner): prévia 200 com o registro certo',
  respEquipe.status === 200 && corpoEquipe.medicamento.numero_registro === '186200009', corpoEquipe);
papel = 'dentista';
const respInexistente = await __med.medicacoes(new Request('https://mhcuidar.teste/api/medicacoes/previa', {
  method: 'POST', headers: { Authorization: 'Bearer token-teste' }, body: JSON.stringify({ registro: '999999999' }),
}), '/api/medicacoes/previa');
check('equipe, registro inexistente: 404 honesto', respInexistente.status === 404);
globalThis.fetch = fetchOriginal;

console.log('14) Tela: prévia dentro do sistema, externo secundário, fecha e celular');
const tela = await fs.readFile(new URL('../src/pages-medicacoes.js', import.meta.url), 'utf8');
const estilos = await fs.readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const build = await fs.readFile(new URL('../scripts/build.py', import.meta.url), 'utf8');
check('botão principal é a prévia interna e o externo é secundário',
  tela.includes('btn primary sm" data-act="medPrevia"') && tela.includes('Ver prévia da medicação') &&
  tela.includes('Abrir no site da ANVISA') && !tela.includes('Bula oficial na ANVISA</a>'));
check('prévia abre em modal do sistema (×/fora/Esc do modal existente) sem navegar',
  tela.includes("modal('Prévia da medicação'") && tela.includes("medicacoesApi('previa'"));
check('timeout da tela 35 s com erro honesto', tela.includes('MED_TIMEOUT_TELA = 35000') && tela.includes('foi interrompida para não travar a tela'));
check('celular: painel de baixo para cima', estilos.includes('.modal-bg.med-modal-bg{align-items:flex-end'));
check('pré-aquecimento na subida do servidor', build.indexOf('medPrepararBase();') > -1 && build.indexOf('medPrepararBase();') < build.indexOf('Bun.serve({'));
check('Doutora Mayara Miranda por extenso na prévia', tela.includes('Doutora Mayara Miranda'));

console.log(`\n${ok} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
