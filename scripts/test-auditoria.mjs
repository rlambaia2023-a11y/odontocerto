// MH Cuidar — auditoria clínica: ajudantes da tela + travas estáticas.
// Rodar da raiz: node scripts/test-auditoria.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let n = 0;
const ok = (nome, cond) => { assert.ok(cond, nome); n++; console.log('ok -', nome); };
const ler = f => readFileSync(f, 'utf8');

const core = ler('src/core.js');
const bloco = core.split('/* auditoria:inicio */')[1].split('/* auditoria:fim */')[0];
const { dispositivoResumido, detalheAuditoriaLimpo, telaAuditoria } =
  new Function(bloco + '; return { dispositivoResumido, detalheAuditoriaLimpo, telaAuditoria };')();

const P = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const d = detalheAuditoriaLimpo({
  paciente_id: P, clinic_id: 'nao-e-uuid', termo: '  dipirona  ', resultados: 172.9,
  nome: 'Paciente Um', cpf: '11122233344', telefone: '71999990000',
  senha: 'segredo', token: 'abc', motivo: 'credenciais; drop table',
});
ok('detalhe: ID válido entra, ID inválido fora', d.paciente_id === P && !('clinic_id' in d));
ok('detalhe: termo cortado/limpo e resultados inteiro', d.termo === 'dipirona' && d.resultados === 172);
ok('detalhe: nome/CPF/telefone/senha/token fora',
  !JSON.stringify(d).includes('Paciente') && !JSON.stringify(d).includes('11122233344')
  && !('senha' in d) && !('token' in d));
ok('detalhe: motivo sem caracteres perigosos', !/[;]/.test(d.motivo || ''));
ok('dispositivo resumido sem UA cru',
  dispositivoResumido('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604.1') === 'celular · Safari · iOS');
ok('tela da equipe reconhecida, paciente fora', telaAuditoria('agenda') === 'agenda' && telaAuditoria('documentos') === null);

const shell = ler('src/shell.js');
ok('menu Auditoria e Uso só master', shell.includes("['auditoria', '#/auditoria', 'chart', 'Auditoria e Uso', 'master']"));
ok('clínica pendente registra falha aguardando aprovação', shell.includes("motivo: ctx === 'recusada' ? 'cadastro_recusado' : 'aguardando_aprovacao'"));
ok('login do cadastro não conta como entrada', core.includes('semAuditoria: true'));
ok('login sucesso/falha e logout registrados',
  core.includes("registrarAuditoria('login_sucesso'") && core.includes("registrarAuditoria('login_falha'")
  && core.includes("registrarAuditoria('logout'"));
ok('prontuário aberto só com ID', ler('src/pages-record.js').includes("registrarAuditoria('prontuario_aberto', { paciente_id: p.id"));
ok('busca de medicações com termo e resultados',
  ler('src/pages-medicacoes.js').includes("registrarAuditoria('busca_medicacoes', { termo: MED.termo, resultados: d.total"));
ok('agenda aberta registrada', ler('src/pages-main.js').includes("registrarAuditoria('agenda_aberta'"));

const tela = ler('src/pages-auditoria.js');
ok('tela chama auditoria_resumo com filtro Hoje/7/30',
  tela.includes("db.rpc('auditoria_resumo', { p_dias: dias })") && tela.includes("[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']"));
ok('tela avisa migração faltando com arquivo exato',
  tela.includes('20261226_auditoria_clinica.sql') && tela.includes('nenhum evento é gravado'));
ok('tela sem nome de paciente', !/paciente_nome|p\.name|patient_name/.test(tela) && tela.includes('nome do paciente não entra'));
ok('tela diz retenção sem limpeza automática', tela.includes('sem limpeza automática'));

const mig = ler('supabase/migrations/20261226_auditoria_clinica.sql');
ok('migração sem limpeza de auditoria', !/delete from public\.eventos_auditoria|auditoria_limpar/.test(mig));
ok('migração sem drop de tabela/coluna', !/drop table|drop column/i.test(mig));
ok('migração: RLS sem política de leitura', mig.includes('enable row level security')
  && !/create policy/i.test(mig));
ok('migração: resumo confere master', mig.includes('if not public._auditoria_eh_master()'));
ok('migração: gatilhos de clínica/paciente/consulta/documento',
  ['auditoria_cadastro_criado', 'auditoria_paciente_criado', 'auditoria_paciente_excluido',
   'auditoria_consulta_marcada', 'auditoria_consulta_cancelada', 'auditoria_documento_gerado']
    .every(t => mig.includes(t)));
ok('migração: autocurativa coluna a coluna',
  (mig.match(/add column if not exists/g) || []).length >= 10);
ok('migração: sem credencial no arquivo', !/service_role|sbp_|eyJ[A-Za-z0-9_-]{20,}/.test(mig));

const dist = ler('dist/index.html');
ok('dist com rota e tela de auditoria', dist.includes('#/auditoria') && dist.includes('Auditoria e Uso')
  && dist.includes('prontuario_aberto') && dist.includes('busca_medicacoes'));

console.log(`\n${n} passaram, 0 falharam`);
