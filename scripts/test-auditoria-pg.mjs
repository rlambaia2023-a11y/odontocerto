// MH Cuidar — migração de auditoria clínica contra Postgres real descartável (PGlite/WASM).
// Rodar da raiz: npm i --no-save @electric-sql/pglite && node scripts/test-auditoria-pg.mjs
// Dois cenários: sem tabela e com tabela parcial antiga; migração rodada 2x em cada um.
// Simula o mínimo do Supabase: schema auth (uid/jwt via settings), papéis
// anon/authenticated, clinics/clinic_members/patients/appointments/documents.
// Não toca produção.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let PGlite;
try { ({ PGlite } = await import('@electric-sql/pglite')); }
catch {
  console.error('Falta o Postgres descartável de teste: npm i --no-save @electric-sql/pglite');
  process.exit(2);
}
const MIG = readFileSync(process.argv[2] || 'supabase/migrations/20261226_auditoria_clinica.sql', 'utf8');
let n = 0;
const ok = (nome, cond) => { assert.ok(cond, nome); n++; console.log('ok -', nome); };

const U = {
  master: '11111111-1111-1111-1111-111111111111',
  ana: '22222222-2222-2222-2222-222222222222',      // owner clínica A
  bia: '33333333-3333-3333-3333-333333333333',      // dentista clínica A
  sec: '44444444-4444-4444-4444-444444444444',      // secretaria clínica A
  caio: '55555555-5555-5555-5555-555555555555',     // owner clínica B (nunca entrou)
  pac: '66666666-6666-6666-6666-666666666666',      // paciente
  pend: '77777777-7777-7777-7777-777777777777',     // owner clínica pendente
};
const C = {
  mh: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  a: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  b: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
  pend: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
};
const P1 = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'; // paciente da clínica A
const P2 = 'ffffffff-ffff-ffff-ffff-ffffffffffff'; // paciente da clínica B

const BASE = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as
$$ select jsonb_build_object('email', nullif(current_setting('test.email', true), '')) $$;
create table public.clinics (
  id uuid primary key, name text, slug text,
  approval_status text not null default 'aprovada',
  created_at timestamptz not null default now());
create table public.clinic_members (
  clinic_id uuid references public.clinics(id), user_id uuid, role text not null,
  full_name text, created_at timestamptz not null default now(),
  primary key (clinic_id, user_id));
create table public.patients (
  id uuid primary key default gen_random_uuid(), clinic_id uuid, user_id uuid,
  name text, cpf text, phone text, email text, active boolean not null default true);
create table public.appointments (
  id uuid primary key default gen_random_uuid(), clinic_id uuid, patient_id uuid,
  status text not null default 'agendado', booked_by_patient boolean not null default false,
  auto_cancelled_at timestamptz, reason text);
create table public.documents (
  id uuid primary key default gen_random_uuid(), clinic_id uuid, patient_id uuid,
  doc_type text, content text, deleted_at timestamptz);
insert into auth.users values
  ('${U.master}','master@mhcuidar.test'), ('${U.ana}','ana@clinica-a.test'),
  ('${U.bia}','bia@clinica-a.test'), ('${U.sec}','recepcao@clinica-a.test'),
  ('${U.caio}','caio@clinica-b.test'), ('${U.pac}','paciente@exemplo.test'),
  ('${U.pend}','novo@clinica-pendente.test');
insert into public.clinics (id,name,slug,approval_status) values
  ('${C.mh}','MH Cuidar','mhcuidar','aprovada'),
  ('${C.a}','Clínica A','clinica-a','aprovada'),
  ('${C.b}','Clínica B','clinica-b','aprovada'),
  ('${C.pend}','Clínica Pendente','clinica-pendente','pendente');
insert into public.clinic_members (clinic_id,user_id,role,full_name) values
  ('${C.mh}','${U.master}','owner','Master'),
  ('${C.a}','${U.ana}','owner','Ana Owner'),
  ('${C.a}','${U.bia}','dentista','Bia Profissional'),
  ('${C.a}','${U.sec}','secretaria','Recepção A'),
  ('${C.b}','${U.caio}','owner','Caio Owner'),
  ('${C.pend}','${U.pend}','owner','Novo Owner');
insert into public.patients (id,clinic_id,user_id,name,cpf,phone,email) values
  ('${P1}','${C.a}','${U.pac}','Paciente Um','11122233344','71999990000','paciente@exemplo.test'),
  ('${P2}','${C.b}',null,'Paciente Dois','55566677788','71988880000',null);
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
`;

async function como(db, uid, email, role, sql, params) {
  await db.exec(`select set_config('test.uid', '${uid || ''}', false), set_config('test.email', '${email || ''}', false); set role ${role};`);
  try { return await db.query(sql, params); }
  finally { await db.exec('reset role;'); }
}
const registrar = (db, uid, email, tipo, detalhe, pEmail = null) =>
  como(db, uid, email, uid ? 'authenticated' : 'anon',
    'select public.auditoria_registrar($1,$2::jsonb,$3,$4,$5)',
    [tipo, JSON.stringify(detalhe), 'computador · Chrome · Linux', 'sessao-teste-1234', pEmail]);
const eventos = async (db, tipo) =>
  (await db.query('select * from public.eventos_auditoria where tipo=$1 order by id', [tipo])).rows;

async function cenario(nome, prepara) {
  console.log('\n== cenário:', nome);
  const db = new PGlite();
  await db.exec(BASE);
  if (prepara) await db.exec(prepara);
  await db.exec(MIG);
  await db.exec(MIG); // idempotente: rodar de novo não quebra nem duplica
  const cols = (await db.query(
    `select column_name from information_schema.columns where table_name='eventos_auditoria' order by 1`)).rows.map(r => r.column_name);
  ok('tabela completa com as 10 colunas', JSON.stringify(cols) === JSON.stringify(
    ['criado_em', 'detalhe', 'dispositivo', 'email', 'id', 'ip_hash', 'papel', 'sessao_id', 'tipo', 'usuario_id']));

  // --- acesso: falha anon, sucesso equipe/paciente/pendente ---
  await registrar(db, null, null, 'login_falha',
    { motivo: 'credenciais', origem: 'entrar', senha: 'segredo123', token: 'abc' }, 'ana@clinica-a.test');
  let ev = await eventos(db, 'login_falha');
  ok('login_falha anon registrada com e-mail', ev.length === 1 && ev[0].email === 'ana@clinica-a.test' && ev[0].papel === 'anonimo');
  ok('senha/token fora do detalhe', !JSON.stringify(ev[0].detalhe).includes('segredo') && !('senha' in ev[0].detalhe) && !('token' in ev[0].detalhe));
  await registrar(db, null, null, 'login_sucesso', { origem: 'entrar' }, 'ana@clinica-a.test');
  ok('anon não forja login_sucesso', (await eventos(db, 'login_sucesso')).length === 0);
  await registrar(db, U.ana, 'ana@clinica-a.test', 'login_sucesso', { origem: 'entrar' });
  await registrar(db, U.pac, 'paciente@exemplo.test', 'login_sucesso', { origem: 'entrar' });
  await registrar(db, U.pend, 'novo@clinica-pendente.test', 'login_sucesso', { origem: 'entrar' });
  ev = await eventos(db, 'login_sucesso');
  ok('login da equipe com papel owner', ev.some(e => e.email === 'ana@clinica-a.test' && e.papel === 'owner'));
  ok('login de paciente sem e-mail nem ID', ev.some(e => e.papel === 'paciente' && e.email === null && e.usuario_id === null));
  ok('clínica pendente não conta como entrada', ev.some(e => e.papel === 'pendente'));

  // --- prontuário e medicações: quem pode, quem não pode ---
  await registrar(db, U.pac, 'paciente@exemplo.test', 'prontuario_aberto', { paciente_id: P1, clinic_id: C.a });
  await registrar(db, U.pac, 'paciente@exemplo.test', 'busca_medicacoes', { termo: 'dipirona', resultados: 172 });
  ok('paciente não gera evento de uso', (await eventos(db, 'prontuario_aberto')).length === 0
    && (await eventos(db, 'busca_medicacoes')).length === 0);
  await registrar(db, U.bia, 'bia@clinica-a.test', 'prontuario_aberto',
    { paciente_id: P2, clinic_id: C.b, nome: 'Paciente Dois', cpf: '55566677788' });
  ok('prontuário de outra clínica não se forja', (await eventos(db, 'prontuario_aberto')).length === 0);
  await registrar(db, U.bia, 'bia@clinica-a.test', 'prontuario_aberto',
    { paciente_id: P1, clinic_id: C.a, nome: 'Paciente Um', cpf: '11122233344', telefone: '71999990000' });
  await registrar(db, U.bia, 'bia@clinica-a.test', 'prontuario_aberto', { paciente_id: P1, clinic_id: C.a });
  ev = await eventos(db, 'prontuario_aberto');
  ok('prontuário aberto 1x (dedupe 5 min), só ID', ev.length === 1 && ev[0].detalhe.paciente_id === P1
    && !JSON.stringify(ev[0].detalhe).includes('Paciente') && !JSON.stringify(ev[0].detalhe).includes('11122233344'));
  await registrar(db, U.sec, 'recepcao@clinica-a.test', 'busca_medicacoes', { termo: 'dipirona', resultados: 172 });
  ok('recepção fora da busca de medicações', (await eventos(db, 'busca_medicacoes')).length === 0);
  await registrar(db, U.bia, 'bia@clinica-a.test', 'busca_medicacoes', { termo: 'dipirona', resultados: 172, clinic_id: C.a });
  await registrar(db, U.bia, 'bia@clinica-a.test', 'busca_medicacoes', { termo: 'xyzsemresultado', resultados: 0, clinic_id: C.a });
  ok('buscas de medicações da equipe clínica', (await eventos(db, 'busca_medicacoes')).length === 2);
  await registrar(db, U.bia, 'bia@clinica-a.test', 'paciente_excluido', { paciente_id: P1 });
  await registrar(db, U.bia, 'bia@clinica-a.test', 'cadastro_aprovado', { clinic_id: C.a });
  ok('tipo de gatilho não se forja pela tela', (await eventos(db, 'paciente_excluido')).length === 0
    && (await eventos(db, 'cadastro_aprovado')).length === 0);

  // --- gatilhos: clínica, paciente, consulta, documento ---
  const nova = (await db.query(
    `insert into public.clinics (id,name,slug,approval_status)
     values (gen_random_uuid(),'Clínica Nova','clinica-nova','pendente') returning id`)).rows[0].id;
  ok('cadastro_criado por gatilho', (await eventos(db, 'cadastro_criado')).some(e => e.detalhe.clinic_id === nova));
  await como(db, U.master, 'master@mhcuidar.test', 'authenticated',
    'update public.clinics set approval_status=$1 where id=$2', ['aprovada', nova]);
  ev = await eventos(db, 'cadastro_aprovado');
  ok('cadastro_aprovado com quem fez (master)', ev.length === 1 && ev[0].papel === 'master' && ev[0].email === 'master@mhcuidar.test');

  const p3 = (await como(db, U.sec, 'recepcao@clinica-a.test', 'authenticated',
    `insert into public.patients (clinic_id,name,cpf) values ($1,'Paciente Tres','99988877766') returning id`, [C.a])).rows[0].id;
  ev = await eventos(db, 'paciente_criado');
  ok('paciente_criado pela recepção, só ID', ev.length === 1 && ev[0].papel === 'secretaria'
    && ev[0].detalhe.paciente_id === p3 && !JSON.stringify(ev[0].detalhe).includes('99988877766'));
  await como(db, U.pac, 'paciente@exemplo.test', 'authenticated',
    'update public.patients set phone=$1 where id=$2', ['71977770000', P1]);
  ok('paciente editando a própria ficha não gera evento', (await eventos(db, 'paciente_editado')).length === 0);
  await como(db, U.bia, 'bia@clinica-a.test', 'authenticated',
    'update public.patients set active=false where id=$1', [p3]);
  ok('paciente_editado pela equipe', (await eventos(db, 'paciente_editado')).length === 1);
  await como(db, U.ana, 'ana@clinica-a.test', 'authenticated',
    'delete from public.patients where id=$1', [p3]);
  ev = await eventos(db, 'paciente_excluido');
  ok('paciente_excluido por gatilho com quem fez', ev.length === 1 && ev[0].papel === 'owner');

  const ap1 = (await como(db, U.pac, 'paciente@exemplo.test', 'authenticated',
    `insert into public.appointments (clinic_id,patient_id,booked_by_patient,reason)
     values ($1,$2,true,'motivo secreto da consulta') returning id`, [C.a, P1])).rows[0].id;
  ev = await eventos(db, 'consulta_marcada');
  ok('consulta do paciente: só IDs e origem, sem motivo/e-mail', ev.length === 1
    && ev[0].papel === 'paciente' && ev[0].email === null && ev[0].detalhe.origem === 'paciente'
    && !JSON.stringify(ev[0].detalhe).includes('secreto'));
  await como(db, U.sec, 'recepcao@clinica-a.test', 'authenticated',
    `update public.appointments set status='cancelado' where id=$1`, [ap1]);
  ev = await eventos(db, 'consulta_cancelada');
  ok('consulta_cancelada pela equipe', ev.length === 1 && ev[0].detalhe.origem === 'equipe');
  const ap2 = (await db.query(
    `insert into public.appointments (clinic_id,patient_id) values ($1,$2) returning id`, [C.a, P1])).rows[0].id;
  await db.exec(`select set_config('test.uid','',false), set_config('test.email','',false);`); // rotina do sistema, sem login
  await db.query(`update public.appointments set status='cancelado', auto_cancelled_at=now() where id=$1`, [ap2]);
  ev = await eventos(db, 'consulta_cancelada');
  ok('cancelamento automático como sistema', ev.length === 2 && ev[1].papel === 'sistema' && ev[1].detalhe.origem === 'automatico');

  await como(db, U.bia, 'bia@clinica-a.test', 'authenticated',
    `insert into public.documents (clinic_id,patient_id,doc_type,content)
     values ($1,$2,'receituario','Dipirona 500mg segredo clinico')`, [C.a, P1]);
  const doc2 = (await como(db, U.bia, 'bia@clinica-a.test', 'authenticated',
    `insert into public.documents (clinic_id,patient_id,doc_type,content)
     values ($1,$2,'atestado','texto do atestado') returning id`, [C.a, P1])).rows[0].id;
  ev = await eventos(db, 'receita_emitida');
  ok('receita_emitida só tipo+IDs, sem conteúdo', ev.length === 1
    && ev[0].detalhe.tipo_documento === 'receituario' && !JSON.stringify(ev[0].detalhe).includes('segredo'));
  ok('documento_gerado para atestado', (await eventos(db, 'documento_gerado')).length === 1);
  await como(db, U.bia, 'bia@clinica-a.test', 'authenticated',
    'update public.documents set deleted_at=now() where id=$1', [doc2]);
  ok('documento_excluido por gatilho', (await eventos(db, 'documento_excluido')).length === 1);

  // --- leitura: só master, tabela fechada ---
  for (const [quem, uid, email, role] of [
    ['dentista', U.bia, 'bia@clinica-a.test', 'authenticated'],
    ['recepção', U.sec, 'recepcao@clinica-a.test', 'authenticated'],
    ['owner de outra clínica', U.caio, 'caio@clinica-b.test', 'authenticated'],
    ['paciente', U.pac, 'paciente@exemplo.test', 'authenticated'],
    ['anon', null, null, 'anon'],
  ]) {
    let barrou = false;
    try { await como(db, uid, email, role, 'select public.auditoria_resumo(1)'); } catch { barrou = true; }
    ok(`resumo barrado para ${quem}`, barrou);
  }
  let barrou = false;
  try { await como(db, U.bia, 'bia@clinica-a.test', 'authenticated', 'select * from public.eventos_auditoria'); } catch { barrou = true; }
  ok('leitura direta da tabela barrada (RLS sem política)', barrou);
  barrou = false;
  try {
    await como(db, U.bia, 'bia@clinica-a.test', 'authenticated',
      `insert into public.eventos_auditoria (tipo) values ('login_sucesso')`);
  } catch { barrou = true; }
  ok('escrita direta na tabela barrada', barrou);

  const r = (await como(db, U.master, 'master@mhcuidar.test', 'authenticated',
    'select public.auditoria_resumo(7) as r')).rows[0].r;
  ok('resumo do master sem avisos', Array.isArray(r.avisos) && r.avisos.length === 0);
  ok('totais: logins da equipe=1, paciente=1, falhas=1',
    r.totais.logins === 1 && r.totais.logins_paciente === 1 && r.totais.falhas === 1);
  ok('totais: prontuários=1, marcadas=2, canceladas=2, receitas=1',
    r.totais.prontuarios === 1 && r.totais.marcadas === 2 && r.totais.canceladas === 2 && r.totais.receitas === 1);
  ok('totais: buscas=2, sem resultado=1', r.totais.buscas_medicacoes === 2 && r.totais.buscas_sem_resultado === 1);
  ok('prontuários recentes sem nome de paciente',
    r.prontuarios_recentes.length === 1 && r.prontuarios_recentes[0].paciente_id === P1
    && !JSON.stringify(r.prontuarios_recentes).includes('Paciente Um'));
  ok('termos de medicação no ranking', r.medicacoes_termos.some(m => m.termo === 'dipirona' && m.buscas === 1));
  ok('termo sem resultado listado', r.medicacoes_sem_resultado.some(m => m.termo === 'xyzsemresultado'));
  ok('nunca entraram: Caio sim, Ana não',
    r.nunca_entraram.some(m => m.email === 'caio@clinica-b.test')
    && !r.nunca_entraram.some(m => m.email === 'ana@clinica-a.test'));
  ok('cadastros recentes com clínica e decisão',
    r.cadastros_recentes.some(m => m.tipo === 'cadastro_aprovado' && m.clinica === 'Clínica Nova'));
  ok('eventos por tipo presente', r.por_tipo.some(m => m.tipo === 'prontuario_aberto' && m.total === 1));
  await db.close();
}

await cenario('sem tabela de auditoria', null);
await cenario('tabela parcial antiga', `
  create table public.eventos_auditoria (
    id bigint generated always as identity primary key,
    criado_em timestamptz not null default now(), tipo text);
  insert into public.eventos_auditoria (tipo) values ('evento_antigo');
`);
console.log(`\n${n} ok, 0 falhas`);
