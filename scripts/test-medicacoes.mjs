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

console.log(`\n${ok} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
