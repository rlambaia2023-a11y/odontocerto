-- MH Cuidar · auditoria clínica de acesso e uso (26/12/2026).
-- Migração ADITIVA e idempotente: pode ser rodada de novo sem efeito colateral
-- e completa sozinha uma tabela eventos_auditoria antiga/parcial, coluna a
-- coluna. Nada é apagado, nenhuma tabela/coluna existente é alterada e nenhum
-- registro existente é mexido. Aplicar no Supabase (SQL Editor), projeto pepmh.
-- Sem ela, o sistema continua igual: a tela "Auditoria e Uso" (#/auditoria)
-- avisa que a migração falta e nenhum evento é gravado (a gravação falha em
-- silêncio, nunca quebra login, agenda, prontuário ou prescrição).
--
-- Regra clínica: só metadado (quem, quando, qual registro pelo ID interno).
-- NUNCA entra nome/CPF/telefone/e-mail de paciente, diagnóstico, texto
-- clínico, foto, conteúdo de receita ou motivo de consulta. O detalhe só
-- aceita chaves da lista branca de _auditoria_detalhe_limpo. Senha, token e
-- código nunca entram; IP só como hash (md5), nunca o IP cru.
-- Paciente não gera evento de uso: login/logout de paciente contam sem
-- e-mail nem ID. Consulta marcada/cancelada pelo paciente guarda só os IDs
-- internos e a origem.
--
-- Quem lê: só o administrador master de plataforma, pela função
-- auditoria_resumo (a tabela fica com RLS ligado e sem política de leitura:
-- nenhuma clínica lê log de outra — nesta v1 nem a própria clínica lê).
-- Retenção: auditoria de prontuário fica guardada; NÃO há limpeza automática
-- nem botão de apagar. O prazo de guarda é decisão pendente de Harrison.

-- ---------- tabela (autocurativa: completa o que faltar, sem FK) ----------
create table if not exists public.eventos_auditoria (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  usuario_id uuid,
  email text,
  papel text,
  tipo text not null,
  detalhe jsonb not null default '{}'::jsonb,
  ip_hash text,
  dispositivo text,
  sessao_id text
);
alter table public.eventos_auditoria add column if not exists criado_em timestamptz not null default now();
alter table public.eventos_auditoria add column if not exists usuario_id uuid;
alter table public.eventos_auditoria add column if not exists email text;
alter table public.eventos_auditoria add column if not exists papel text;
alter table public.eventos_auditoria add column if not exists tipo text;
alter table public.eventos_auditoria add column if not exists detalhe jsonb not null default '{}'::jsonb;
alter table public.eventos_auditoria add column if not exists ip_hash text;
alter table public.eventos_auditoria add column if not exists dispositivo text;
alter table public.eventos_auditoria add column if not exists sessao_id text;
create index if not exists eventos_auditoria_criado_idx on public.eventos_auditoria (criado_em desc);
create index if not exists eventos_auditoria_tipo_idx on public.eventos_auditoria (tipo, criado_em desc);
create index if not exists eventos_auditoria_email_idx on public.eventos_auditoria (email, criado_em desc);

alter table public.eventos_auditoria enable row level security;
revoke all on table public.eventos_auditoria from public, anon, authenticated;
-- sem política de select/insert/update/delete: leitura e escrita só pelas
-- funções security definer abaixo.

-- colunas que os gatilhos leem (já existem pelas migrações anteriores; aqui só
-- por segurança, no mesmo formato, para esta migração não quebrar sozinha)
alter table public.clinics add column if not exists approval_status text not null default 'aprovada';
alter table public.appointments add column if not exists booked_by_patient boolean not null default false;
alter table public.appointments add column if not exists auto_cancelled_at timestamptz;
alter table public.documents add column if not exists deleted_at timestamptz;
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;

-- ---------- ajudantes internos ----------
-- e-mail de quem chama (do token), nunca vindo do corpo do pedido
create or replace function public._auditoria_email_token() returns text
language sql stable set search_path = public as
$$ select nullif(lower(coalesce(auth.jwt()->>'email', '')), '') $$;

-- IP de origem só transformado (hash), nunca o IP cru
create or replace function public._auditoria_ip_hash() returns text
language plpgsql stable set search_path = public as $$
declare v text;
begin
  begin
    v := split_part(coalesce(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', ''), ',', 1);
  exception when others then v := '';
  end;
  v := trim(coalesce(v, ''));
  if v = '' then return null; end if;
  return md5('mhcuidar-auditoria:' || v);
end $$;

-- master de plataforma: mesma regra da migração de aprovação de clínicas
-- (platform_admins ou responsável pela clínica da plataforma, slug mhcuidar)
create or replace function public._auditoria_eh_master() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
    or exists (select 1 from public.clinic_members m join public.clinics c on c.id = m.clinic_id
               where m.user_id = auth.uid() and m.role = 'owner' and c.slug = 'mhcuidar')
  )
$$;

-- detalhe limpo: só chaves conhecidas, só valor simples, texto cortado e ID
-- só se tiver formato de UUID. Nome/CPF/telefone de paciente, senha, token,
-- código, diagnóstico e texto clínico não têm como entrar.
create or replace function public._auditoria_detalhe_limpo(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  v_out jsonb := '{}'::jsonb;
  k text; v jsonb; s text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return v_out; end if;
  foreach k in array array['clinic_id','paciente_id','consulta_id','documento_id'] loop
    v := p->k;
    if v is not null and jsonb_typeof(v) = 'string' then
      s := v#>>'{}';
      if s ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        v_out := v_out || jsonb_build_object(k, lower(s));
      end if;
    end if;
  end loop;
  foreach k in array array['motivo','origem','tela','status','tipo_documento','acao'] loop
    v := p->k;
    if v is not null and jsonb_typeof(v) = 'string' then
      s := left(regexp_replace(v#>>'{}', '[^a-zA-Z0-9_ -]', '', 'g'), 40);
      if s <> '' then v_out := v_out || jsonb_build_object(k, s); end if;
    end if;
  end loop;
  v := p->'termo';
  if v is not null and jsonb_typeof(v) = 'string' then
    s := left(trim(v#>>'{}'), 80);
    if s <> '' then v_out := v_out || jsonb_build_object('termo', s); end if;
  end if;
  v := p->'resultados';
  if v is not null and jsonb_typeof(v) = 'number' then
    v_out := v_out || jsonb_build_object('resultados', greatest(0, least(1000000, floor((v#>>'{}')::numeric)::int)));
  end if;
  return v_out;
end $$;

-- quem está agindo, resolvido no banco (o cliente não declara o próprio papel).
-- Paciente nunca tem e-mail/id gravados: só o papel. Equipe de clínica ainda
-- não aprovada entra como 'pendente' (não conta como entrada de verdade).
create or replace function public._auditoria_ator(p_clinic uuid default null)
returns table (usuario_id uuid, email text, papel text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := public._auditoria_email_token();
  v_role text; v_aprov text;
begin
  if v_uid is null then
    return query select null::uuid, null::text, 'anonimo'::text; return;
  end if;
  if public._auditoria_eh_master() then
    return query select v_uid, v_email, 'master'::text; return;
  end if;
  select m.role, c.approval_status into v_role, v_aprov
    from public.clinic_members m join public.clinics c on c.id = m.clinic_id
   where m.user_id = v_uid and (p_clinic is null or m.clinic_id = p_clinic)
   order by (c.approval_status = 'aprovada') desc, (m.clinic_id = p_clinic) desc
   limit 1;
  if v_role is not null then
    if v_aprov is distinct from 'aprovada' then
      return query select v_uid, v_email, 'pendente'::text; return;
    end if;
    return query select v_uid, v_email, v_role; return;
  end if;
  if exists (select 1 from public.patients pt where pt.user_id = v_uid) then
    return query select null::uuid, null::text, 'paciente'::text; return;
  end if;
  return query select v_uid, v_email, 'usuario'::text;
end $$;

-- gravação interna (gatilhos): falha aqui NUNCA quebra a operação de verdade
create or replace function public._auditoria_gravar(
  p_tipo text, p_usuario_id uuid, p_email text, p_papel text,
  p_detalhe jsonb default '{}'::jsonb, p_dispositivo text default null,
  p_sessao text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.eventos_auditoria (usuario_id, email, papel, tipo, detalhe, ip_hash, dispositivo, sessao_id)
  values (p_usuario_id, nullif(left(lower(coalesce(p_email, '')), 254), ''), p_papel, p_tipo,
          public._auditoria_detalhe_limpo(p_detalhe), public._auditoria_ip_hash(),
          nullif(left(coalesce(p_dispositivo, ''), 80), ''),
          case when coalesce(p_sessao, '') ~ '^[A-Za-z0-9-]{8,64}$' then p_sessao end);
exception when others then
  return; -- auditoria nunca derruba login, agenda, prontuário ou prescrição
end $$;

-- ---------- registro chamado pela tela ----------
-- Tipos aceitos por aqui são só os de acesso/uso da própria pessoa; cadastro
-- de clínica, paciente, consulta e documento entram por gatilho no banco
-- (não dá para forjar pela tela). Sem login (anon) só entra login_falha, com
-- teto por e-mail contra abuso. Prontuário aberto só registra se o paciente
-- for de uma clínica da equipe de quem abriu (ou do master).
create or replace function public.auditoria_registrar(
  p_tipo text, p_detalhe jsonb default '{}'::jsonb,
  p_dispositivo text default null, p_sessao text default null,
  p_email text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ator record;
  v_email text := nullif(left(lower(trim(coalesce(p_email, ''))), 254), '');
  v_det jsonb := public._auditoria_detalhe_limpo(p_detalhe);
  v_paciente uuid;
begin
  if p_tipo is null or p_tipo not in
     ('login_sucesso','login_falha','logout','prontuario_aberto',
      'busca_medicacoes','agenda_aberta','tela_visitada') then
    return;
  end if;
  -- motivo de falha só de lista conhecida (nunca texto livre da tela)
  if p_tipo = 'login_falha' then
    v_det := v_det || jsonb_build_object('motivo',
      case when v_det->>'motivo' in ('credenciais','bloqueada','aguardando_aprovacao',
                                     'cadastro_recusado','sem_confirmacao','sem_conexao')
           then v_det->>'motivo' else 'credenciais' end);
  end if;
  select * into v_ator from public._auditoria_ator(
    case when v_det->>'clinic_id' is not null then (v_det->>'clinic_id')::uuid end);
  if v_ator.papel = 'anonimo' then
    if p_tipo <> 'login_falha' then return; end if;
    if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
    if (select count(*) from public.eventos_auditoria
         where tipo = 'login_falha' and email = v_email
           and criado_em > now() - interval '1 hour') >= 60 then
      return; -- teto contra enxurrada de falhas forjadas
    end if;
    perform public._auditoria_gravar('login_falha', null, v_email, 'anonimo',
                                     v_det, p_dispositivo, p_sessao);
    return;
  end if;
  -- paciente, clínica pendente e conta sem clínica: só acesso, sem uso
  if v_ator.papel not in ('master','owner','dentista','secretaria')
     and p_tipo not in ('login_sucesso','login_falha','logout') then
    return;
  end if;
  -- Consulta Medicações é só da equipe clínica (recepção fora, como na tela)
  if p_tipo = 'busca_medicacoes' and v_ator.papel not in ('master','owner','dentista') then
    return;
  end if;
  if p_tipo = 'prontuario_aberto' then
    if v_det->>'paciente_id' is null then return; end if;
    v_paciente := (v_det->>'paciente_id')::uuid;
    if v_ator.papel <> 'master' and not exists (
      select 1 from public.patients pt
        join public.clinic_members m on m.clinic_id = pt.clinic_id
       where pt.id = v_paciente and m.user_id = v_ator.usuario_id) then
      return; -- prontuário de outra clínica não se forja pela tela
    end if;
    -- reabrir o mesmo prontuário em poucos minutos é um evento só
    if exists (select 1 from public.eventos_auditoria e
                where e.tipo = 'prontuario_aberto' and e.usuario_id = v_ator.usuario_id
                  and e.detalhe->>'paciente_id' = v_det->>'paciente_id'
                  and e.criado_em > now() - interval '5 minutes') then
      return;
    end if;
  end if;
  perform public._auditoria_gravar(p_tipo, v_ator.usuario_id, v_ator.email, v_ator.papel,
                                   v_det, p_dispositivo, p_sessao);
exception when others then
  return;
end $$;
revoke all on function public.auditoria_registrar(text, jsonb, text, text, text) from public;
grant execute on function public.auditoria_registrar(text, jsonb, text, text, text) to anon, authenticated;

-- ---------- gatilhos (valem venha de onde vier, não forjáveis pela tela) ----------
-- cadastro de clínica nova (nasce pendente, aguardando o master)
create or replace function public._auditoria_clinic_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._auditoria_gravar('cadastro_criado', null, null, 'clinica',
    jsonb_build_object('clinic_id', new.id::text, 'origem', 'cadastro'));
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_cadastro_criado on public.clinics;
create trigger auditoria_cadastro_criado after insert on public.clinics
  for each row execute function public._auditoria_clinic_insert();

create or replace function public._auditoria_clinic_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  if new.approval_status is distinct from old.approval_status
     and new.approval_status in ('aprovada','recusada') then
    select * into v_ator from public._auditoria_ator(new.id);
    perform public._auditoria_gravar(
      case when new.approval_status = 'aprovada' then 'cadastro_aprovado' else 'cadastro_recusado' end,
      v_ator.usuario_id, v_ator.email,
      case when v_ator.papel = 'anonimo' then 'sistema' else v_ator.papel end,
      jsonb_build_object('clinic_id', new.id::text, 'origem', 'painel_master'));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_cadastro_decisao on public.clinics;
create trigger auditoria_cadastro_decisao after update of approval_status on public.clinics
  for each row execute function public._auditoria_clinic_update();

-- paciente: só o ID interno e a clínica. Criado pela equipe, pelo cadastro
-- online do próprio paciente (sistema) ou importação — nunca com nome.
create or replace function public._auditoria_patient_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(new.clinic_id);
  if v_ator.papel in ('master','owner','dentista','secretaria') then
    perform public._auditoria_gravar('paciente_criado', v_ator.usuario_id, v_ator.email, v_ator.papel,
      jsonb_build_object('clinic_id', new.clinic_id::text, 'paciente_id', new.id::text, 'origem', 'equipe'));
  else
    perform public._auditoria_gravar('paciente_criado', null, null, 'sistema',
      jsonb_build_object('clinic_id', new.clinic_id::text, 'paciente_id', new.id::text, 'origem', 'cadastro'));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_paciente_criado on public.patients;
create trigger auditoria_paciente_criado after insert on public.patients
  for each row execute function public._auditoria_patient_insert();

-- edição só conta quando é a equipe/master (paciente editando a própria
-- ficha e rotinas do sistema não geram evento); rajada da mesma pessoa no
-- mesmo paciente em 1 minuto vira um evento só (sincronização offline).
create or replace function public._auditoria_patient_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(new.clinic_id);
  if v_ator.papel in ('master','owner','dentista','secretaria')
     and not exists (select 1 from public.eventos_auditoria e
                      where e.tipo = 'paciente_editado' and e.usuario_id = v_ator.usuario_id
                        and e.detalhe->>'paciente_id' = new.id::text
                        and e.criado_em > now() - interval '1 minute') then
    perform public._auditoria_gravar('paciente_editado', v_ator.usuario_id, v_ator.email, v_ator.papel,
      jsonb_build_object('clinic_id', new.clinic_id::text, 'paciente_id', new.id::text, 'origem', 'equipe'));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_paciente_editado on public.patients;
create trigger auditoria_paciente_editado after update on public.patients
  for each row execute function public._auditoria_patient_update();

create or replace function public._auditoria_patient_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(old.clinic_id);
  if v_ator.papel in ('master','owner','dentista','secretaria') then
    perform public._auditoria_gravar('paciente_excluido', v_ator.usuario_id, v_ator.email, v_ator.papel,
      jsonb_build_object('clinic_id', old.clinic_id::text, 'paciente_id', old.id::text, 'origem', 'equipe'));
  else
    perform public._auditoria_gravar('paciente_excluido', null, null, 'sistema',
      jsonb_build_object('clinic_id', old.clinic_id::text, 'paciente_id', old.id::text, 'origem', 'sistema'));
  end if;
  return old;
exception when others then return old;
end $$;
drop trigger if exists auditoria_paciente_excluido on public.patients;
create trigger auditoria_paciente_excluido after delete on public.patients
  for each row execute function public._auditoria_patient_delete();

-- consulta: só IDs internos, situação e origem (paciente/equipe/automático)
create or replace function public._auditoria_appt_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(new.clinic_id);
  perform public._auditoria_gravar('consulta_marcada', v_ator.usuario_id, v_ator.email,
    case when coalesce(new.booked_by_patient, false) and v_ator.papel in ('anonimo','paciente')
         then 'paciente' else v_ator.papel end,
    jsonb_build_object('clinic_id', new.clinic_id::text, 'consulta_id', new.id::text,
                       'paciente_id', new.patient_id::text, 'status', new.status,
                       'origem', case when coalesce(new.booked_by_patient, false) then 'paciente' else 'equipe' end));
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_consulta_marcada on public.appointments;
create trigger auditoria_consulta_marcada after insert on public.appointments
  for each row execute function public._auditoria_appt_insert();

create or replace function public._auditoria_appt_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record; v_auto boolean := new.auto_cancelled_at is not null and old.auto_cancelled_at is null;
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    select * into v_ator from public._auditoria_ator(new.clinic_id);
    perform public._auditoria_gravar('consulta_cancelada', v_ator.usuario_id, v_ator.email,
      case when v_auto and v_ator.papel = 'anonimo' then 'sistema' else v_ator.papel end,
      jsonb_build_object('clinic_id', new.clinic_id::text, 'consulta_id', new.id::text,
                         'paciente_id', new.patient_id::text, 'status', new.status,
                         'origem', case when v_auto then 'automatico'
                                        when v_ator.papel = 'paciente' then 'paciente'
                                        else 'equipe' end));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_consulta_cancelada on public.appointments;
create trigger auditoria_consulta_cancelada after update of status, auto_cancelled_at on public.appointments
  for each row execute function public._auditoria_appt_update();

create or replace function public._auditoria_appt_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(old.clinic_id);
  perform public._auditoria_gravar('consulta_excluida', v_ator.usuario_id, v_ator.email, v_ator.papel,
    jsonb_build_object('clinic_id', old.clinic_id::text, 'consulta_id', old.id::text,
                       'paciente_id', old.patient_id::text, 'status', old.status, 'origem', 'equipe'));
  return old;
exception when others then return old;
end $$;
drop trigger if exists auditoria_consulta_excluida on public.appointments;
create trigger auditoria_consulta_excluida after delete on public.appointments
  for each row execute function public._auditoria_appt_delete();

-- documento/receita: só o tipo e os IDs internos, nunca o conteúdo
create or replace function public._auditoria_doc_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(new.clinic_id);
  perform public._auditoria_gravar(
    case when new.doc_type in ('receituario','manipulado','medicacao')
         then 'receita_emitida' else 'documento_gerado' end,
    case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.usuario_id end,
    case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.email end,
    case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.papel else 'sistema' end,
    jsonb_build_object('clinic_id', new.clinic_id::text, 'documento_id', new.id::text,
                       'paciente_id', new.patient_id::text, 'tipo_documento', new.doc_type));
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_documento_gerado on public.documents;
create trigger auditoria_documento_gerado after insert on public.documents
  for each row execute function public._auditoria_doc_insert();

create or replace function public._auditoria_doc_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    select * into v_ator from public._auditoria_ator(new.clinic_id);
    perform public._auditoria_gravar('documento_excluido',
      case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.usuario_id end,
      case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.email end,
      case when v_ator.papel in ('master','owner','dentista','secretaria') then v_ator.papel else 'sistema' end,
      jsonb_build_object('clinic_id', new.clinic_id::text, 'documento_id', new.id::text,
                         'paciente_id', new.patient_id::text, 'tipo_documento', new.doc_type));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_documento_excluido on public.documents;
create trigger auditoria_documento_excluido after update of deleted_at on public.documents
  for each row execute function public._auditoria_doc_update();

-- ---------- resumo só do master ----------
-- Cada bloco é isolado: um bloco que falhar volta vazio e o erro aparece em
-- "avisos" (só o master lê), sem zerar o painel inteiro. Nome de paciente
-- não aparece em bloco nenhum: prontuário/paciente só pelo ID interno.
create or replace function public.auditoria_resumo(p_dias int default 1) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_dias int := case when p_dias in (1, 7, 30) then p_dias else 1 end;
  v_desde timestamptz;
  v_out jsonb := '{}'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
  v_bloco jsonb;
begin
  if not public._auditoria_eh_master() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  v_desde := case when v_dias = 1
    then date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
    else now() - make_interval(days => v_dias) end;
  v_out := jsonb_build_object('dias', v_dias, 'desde', v_desde);

  begin
    select jsonb_build_object(
      'eventos', count(*),
      'logins', count(*) filter (where tipo = 'login_sucesso' and papel in ('master','owner','dentista','secretaria')),
      'logins_paciente', count(*) filter (where tipo = 'login_sucesso' and papel = 'paciente'),
      'falhas', count(*) filter (where tipo = 'login_falha'),
      'ativos', count(distinct email) filter (where email is not null and papel in ('master','owner','dentista','secretaria')
        and tipo in ('login_sucesso','logout','prontuario_aberto','busca_medicacoes','agenda_aberta','tela_visitada')),
      'prontuarios', count(*) filter (where tipo = 'prontuario_aberto'),
      'pacientes_criados', count(*) filter (where tipo = 'paciente_criado'),
      'pacientes_editados', count(*) filter (where tipo = 'paciente_editado'),
      'pacientes_excluidos', count(*) filter (where tipo = 'paciente_excluido'),
      'marcadas', count(*) filter (where tipo = 'consulta_marcada'),
      'canceladas', count(*) filter (where tipo = 'consulta_cancelada'),
      'receitas', count(*) filter (where tipo = 'receita_emitida'),
      'documentos', count(*) filter (where tipo = 'documento_gerado'),
      'buscas_medicacoes', count(*) filter (where tipo = 'busca_medicacoes'),
      'buscas_sem_resultado', count(*) filter (where tipo = 'busca_medicacoes'
        and coalesce((detalhe->>'resultados')::int, -1) = 0),
      'cadastros', count(*) filter (where tipo = 'cadastro_criado'),
      'aprovados', count(*) filter (where tipo = 'cadastro_aprovado'),
      'recusados', count(*) filter (where tipo = 'cadastro_recusado'),
      'agenda', count(*) filter (where tipo = 'agenda_aberta'))
      into v_bloco from public.eventos_auditoria where criado_em >= v_desde;
    v_out := v_out || jsonb_build_object('totais', coalesce(v_bloco, '{}'::jsonb));
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'totais', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select criado_em, email, papel, dispositivo from public.eventos_auditoria
       where tipo = 'login_sucesso' and papel in ('master','owner','dentista','secretaria')
         and criado_em >= v_desde
       order by criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('logins_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'logins_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select criado_em, email, papel, detalhe->>'motivo' as motivo, dispositivo
        from public.eventos_auditoria
       where tipo = 'login_falha' and criado_em >= v_desde
       order by criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('falhas_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'falhas_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.falhas desc), '[]'::jsonb) into v_bloco from (
      select email, count(*) as falhas, max(criado_em) as ultima
        from public.eventos_auditoria
       where tipo = 'login_falha' and criado_em >= v_desde and email is not null
       group by email order by count(*) desc limit 10) y;
    v_out := v_out || jsonb_build_object('falhas_por_email', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'falhas_por_email', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.eventos desc), '[]'::jsonb) into v_bloco from (
      select email, max(papel) as papel, count(*) as eventos,
             count(*) filter (where tipo = 'login_sucesso') as logins,
             count(*) filter (where tipo = 'prontuario_aberto') as prontuarios,
             max(criado_em) as ultimo
        from public.eventos_auditoria
       where criado_em >= v_desde and email is not null
         and papel in ('master','owner','dentista','secretaria')
       group by email order by count(*) desc limit 15) y;
    v_out := v_out || jsonb_build_object('mais_ativos', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'mais_ativos', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select e.criado_em, e.email as quem, e.papel,
             e.detalhe->>'paciente_id' as paciente_id, c.name as clinica
        from public.eventos_auditoria e
        left join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
       where e.tipo = 'prontuario_aberto' and e.criado_em >= v_desde
       order by e.criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('prontuarios_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'prontuarios_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.aberturas desc), '[]'::jsonb) into v_bloco from (
      select email as quem, max(papel) as papel, count(*) as aberturas,
             count(distinct detalhe->>'paciente_id') as pacientes,
             max(criado_em) as ultima
        from public.eventos_auditoria
       where tipo = 'prontuario_aberto' and criado_em >= v_desde and email is not null
       group by email order by count(*) desc limit 15) y;
    v_out := v_out || jsonb_build_object('prontuarios_por_quem', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'prontuarios_por_quem', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select e.criado_em, e.tipo, e.email as quem, e.papel,
             e.detalhe->>'paciente_id' as paciente_id, c.name as clinica
        from public.eventos_auditoria e
        left join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
       where e.tipo in ('paciente_criado','paciente_editado','paciente_excluido')
         and e.criado_em >= v_desde
       order by e.criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('pacientes_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'pacientes_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.marcadas desc), '[]'::jsonb) into v_bloco from (
      select c.name as clinica,
             count(*) filter (where e.tipo = 'consulta_marcada') as marcadas,
             count(*) filter (where e.tipo = 'consulta_cancelada') as canceladas,
             count(*) filter (where e.tipo = 'consulta_marcada' and e.detalhe->>'origem' = 'paciente') as pelo_paciente
        from public.eventos_auditoria e
        join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
       where e.criado_em >= v_desde and e.tipo in ('consulta_marcada','consulta_cancelada')
       group by c.name
       order by count(*) filter (where e.tipo = 'consulta_marcada') desc limit 15) y;
    v_out := v_out || jsonb_build_object('consultas_por_clinica', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'consultas_por_clinica', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.buscas desc), '[]'::jsonb) into v_bloco from (
      select lower(detalhe->>'termo') as termo, count(*) as buscas,
             max((detalhe->>'resultados')::int) as resultados, max(criado_em) as ultima
        from public.eventos_auditoria
       where tipo = 'busca_medicacoes' and criado_em >= v_desde
         and coalesce(detalhe->>'termo', '') <> ''
       group by lower(detalhe->>'termo') order by count(*) desc limit 15) y;
    v_out := v_out || jsonb_build_object('medicacoes_termos', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'medicacoes_termos', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.buscas desc), '[]'::jsonb) into v_bloco from (
      select lower(detalhe->>'termo') as termo, count(*) as buscas, max(criado_em) as ultima
        from public.eventos_auditoria
       where tipo = 'busca_medicacoes' and criado_em >= v_desde
         and coalesce((detalhe->>'resultados')::int, -1) = 0
         and coalesce(detalhe->>'termo', '') <> ''
       group by lower(detalhe->>'termo') order by count(*) desc limit 15) y;
    v_out := v_out || jsonb_build_object('medicacoes_sem_resultado', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'medicacoes_sem_resultado', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select e.criado_em, e.tipo, e.email as quem, c.name as clinica,
             m.full_name as responsavel, u.email::text as responsavel_email
        from public.eventos_auditoria e
        left join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
        left join public.clinic_members m on m.clinic_id = c.id and m.role = 'owner'
        left join auth.users u on u.id = m.user_id
       where e.tipo in ('cadastro_criado','cadastro_aprovado','cadastro_recusado')
         and e.criado_em >= v_desde
       order by e.criado_em desc limit 20) x;
    v_out := v_out || jsonb_build_object('cadastros_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'cadastros_recentes', 'erro', sqlerrm);
  end;

  begin
    -- clínica aprovada cujo responsável/profissional nunca entrou de verdade
    -- (login do cadastro, com a clínica pendente, não conta)
    select coalesce(jsonb_agg(x order by x.criado_em), '[]'::jsonb) into v_bloco from (
      select c.created_at as criado_em, c.name as clinica, m.full_name as nome,
             m.role as papel, lower(u.email::text) as email
        from public.clinics c
        join public.clinic_members m on m.clinic_id = c.id and m.role in ('owner','dentista')
        join auth.users u on u.id = m.user_id
       where c.approval_status = 'aprovada'
         and not exists (select 1 from public.platform_admins pa where pa.user_id = m.user_id)
         and not (m.role = 'owner' and c.slug = 'mhcuidar')
         and not exists (select 1 from public.eventos_auditoria e
                          where e.tipo = 'login_sucesso'
                            and e.papel in ('master','owner','dentista','secretaria')
                            and e.email = lower(u.email::text))
       order by c.created_at limit 50) x;
    v_out := v_out || jsonb_build_object('nunca_entraram', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'nunca_entraram', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.total desc), '[]'::jsonb) into v_bloco from (
      select tipo, count(*) as total from public.eventos_auditoria
       where criado_em >= v_desde group by tipo order by count(*) desc) y;
    v_out := v_out || jsonb_build_object('por_tipo', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'por_tipo', 'erro', sqlerrm);
  end;

  return v_out || jsonb_build_object('avisos', v_avisos);
end $$;
revoke all on function public.auditoria_resumo(int) from public, anon;
grant execute on function public.auditoria_resumo(int) to authenticated;

-- Retenção: sem função de limpeza de propósito. Auditoria de prontuário fica
-- guardada; prazo de guarda é decisão pendente de Harrison (nada apaga sozinho).

revoke all on function public._auditoria_email_token() from public, anon, authenticated;
revoke all on function public._auditoria_ip_hash() from public, anon, authenticated;
revoke all on function public._auditoria_eh_master() from public, anon, authenticated;
revoke all on function public._auditoria_detalhe_limpo(jsonb) from public, anon, authenticated;
revoke all on function public._auditoria_ator(uuid) from public, anon, authenticated;
revoke all on function public._auditoria_gravar(text, uuid, text, text, jsonb, text, text) from public, anon, authenticated;
