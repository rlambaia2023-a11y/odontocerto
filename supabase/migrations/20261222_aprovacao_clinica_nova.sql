-- Aprovação do master no cadastro de clínica nova (decisão de 22/12/2026).
-- Só clínica nova (registro pelo site, #/register) nasce 'pendente' e volta para a tela de
-- entrada aguardando o administrador master aprovar em #/aprovacao-clinicas.
-- Paciente (código/link da clínica) e equipe (convite) não mudam. Clínica que já existe
-- entra como 'aprovada' (valor padrão da coluna nova): quem já está ativo não é travado.
-- Migração só aditiva e idempotente: pode rodar de novo sem efeito colateral.
-- Como aplicar: SQL Editor do Supabase (projeto pepmh), colar este arquivo inteiro e executar.
begin;

-- 1) Situação da clínica -------------------------------------------------------
alter table public.clinics add column if not exists approval_status text not null default 'aprovada';
alter table public.clinics add column if not exists approved_at timestamptz;
alter table public.clinics add column if not exists approved_by uuid references auth.users(id) on delete set null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clinics_approval_status_check') then
    alter table public.clinics add constraint clinics_approval_status_check
      check (approval_status in ('pendente', 'aprovada', 'recusada'));
  end if;
end $$;

-- 2) Quem é o administrador master ---------------------------------------------
-- Responsável (owner) da clínica da plataforma (slug 'mhcuidar') já é master.
-- A tabela platform_admins guarda masters adicionais (ex.: o ID que está em
-- SUPORTE_ADMINS no Railway, se for outra conta): insert into public.platform_admins(user_id) values ('<id>');
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
-- sem políticas: só as funções security definer abaixo e o SQL Editor leem/escrevem aqui
insert into public.platform_admins (user_id)
  select m.user_id from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where c.slug = 'mhcuidar' and m.role = 'owner'
on conflict (user_id) do nothing;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
    or exists (select 1 from public.clinic_members m join public.clinics c on c.id = m.clinic_id
               where m.user_id = auth.uid() and m.role = 'owner' and c.slug = 'mhcuidar')
  )
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- 3) Ninguém se autoaprova ------------------------------------------------------
-- A política clinic_update deixa o responsável editar a própria clínica; este gatilho
-- barra mexer na aprovação (e em qualquer dado da clínica enquanto ela não é aprovada,
-- para não abrir página pública/agendamento antes da hora). Master, SQL Editor e
-- service_role (auth.uid() nulo) passam.
create or replace function public.protect_clinic_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    if new.approval_status is distinct from old.approval_status
       or new.approved_at is distinct from old.approved_at
       or new.approved_by is distinct from old.approved_by then
      raise exception 'Só o administrador master pode alterar a aprovação da clínica.' using errcode = '42501';
    end if;
    if old.approval_status <> 'aprovada' then
      raise exception 'Sua clínica está aguardando a aprovação do administrador master.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_protect_clinic_approval on public.clinics;
create trigger trg_protect_clinic_approval before update on public.clinics
  for each row execute function public.protect_clinic_approval();

-- 4) Clínica nova nasce pendente -------------------------------------------------
-- Mesmo padrão da migração 20261110_conta_paciente_sem_clinica: ajusta o gatilho de
-- cadastro sem reescrevê-lo. Os caminhos de paciente/convite saem antes e não mudam.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.handle_new_user()'::regprocedure);
  if position('approval_status' in d) = 0 then
    if position('returning id into cid;' in d) = 0 then
      raise exception 'handle_new_user sem a âncora esperada (returning id into cid;): migração interrompida, nada foi alterado.';
    end if;
    d := replace(d, 'returning id into cid;',
      'returning id into cid;' || E'\n  update public.clinics set approval_status = ''pendente'' where id = cid; -- clínica nova aguarda o master');
    execute d;
  end if;
end $$;

-- 5) Banco não libera dados de clínica não aprovada ------------------------------
-- Todas as políticas da equipe passam por estas duas funções. Paciente usa
-- my_patient_clinic_ids/my_patient_ids, que não mudam.
create or replace function public.my_clinic_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.clinic_id from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid() and c.approval_status = 'aprovada'
$$;
revoke all on function public.my_clinic_ids() from public, anon;
grant execute on function public.my_clinic_ids() to authenticated;

create or replace function public.my_clinical_clinic_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.clinic_id from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid() and m.role in ('owner', 'dentista') and c.approval_status = 'aprovada'
$$;
revoke all on function public.my_clinical_clinic_ids() from public, anon;
grant execute on function public.my_clinical_clinic_ids() to authenticated;

-- 6) Situação da própria clínica (tela de "aguardando aprovação" no login) -------
create or replace function public.my_clinic_approval()
returns table (clinic_id uuid, clinic_name text, status text, role text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.approval_status, m.role
  from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid()
  order by case c.approval_status when 'pendente' then 0 when 'recusada' then 1 else 2 end, m.created_at
  limit 1
$$;
revoke all on function public.my_clinic_approval() from public, anon;
grant execute on function public.my_clinic_approval() to authenticated;

-- 7) Tela do master: listar, aprovar, recusar -----------------------------------
create or replace function public.master_pending_clinics()
returns table (clinic_id uuid, clinic_name text, status text, created_at timestamptz,
               owner_name text, owner_email text, profession text, council_number text, council_uf text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Só o administrador master vê as clínicas aguardando aprovação.' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.approval_status, c.created_at,
           m.full_name, u.email::text, m.profession, m.council_number, m.council_uf
    from public.clinics c
    left join public.clinic_members m on m.clinic_id = c.id and m.role = 'owner'
    left join auth.users u on u.id = m.user_id
    where c.approval_status in ('pendente', 'recusada')
    order by case c.approval_status when 'pendente' then 0 else 1 end, c.created_at;
end $$;
revoke all on function public.master_pending_clinics() from public, anon;
grant execute on function public.master_pending_clinics() to authenticated;

create or replace function public.master_set_clinic_approval(p_clinic uuid, p_status text)
returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_platform_admin() then
    raise exception 'Só o administrador master aprova ou recusa clínicas.' using errcode = '42501';
  end if;
  if p_status not in ('aprovada', 'recusada') then
    raise exception 'Situação inválida: use aprovada ou recusada.' using errcode = '22023';
  end if;
  update public.clinics
     set approval_status = p_status,
         approved_at = case when p_status = 'aprovada' then now() else null end,
         approved_by = case when p_status = 'aprovada' then auth.uid() else null end
   where id = p_clinic;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Clínica não encontrada.' using errcode = 'P0002'; end if;
  return p_status;
end $$;
revoke all on function public.master_set_clinic_approval(uuid, text) from public, anon;
grant execute on function public.master_set_clinic_approval(uuid, text) to authenticated;

-- 8) Página pública só de clínica aprovada ---------------------------------------
create or replace function public.public_clinic_list()
returns table (slug text, name text, city text, state text)
language sql stable security definer set search_path = public as $$
  select c.slug, c.name, c.city, c.state from public.clinics c
  where c.public_booking and c.slug is not null and c.approval_status = 'aprovada'
  order by c.name
$$;
grant execute on function public.public_clinic_list() to anon, authenticated;

do $$
declare f text; d text;
begin
  foreach f in array array['public.public_clinic(text)', 'public.slots_core(text, uuid, date, integer)',
                           'public.book_appointment(text, uuid, timestamp with time zone, text, text, boolean, boolean)'] loop
    begin
      d := pg_get_functiondef(f::regprocedure);
    exception when undefined_function then
      raise notice 'função % não encontrada, pulando', f; continue;
    end;
    if position('approval_status' in d) = 0 then
      if position('and c.public_booking' in d) > 0 then
        execute replace(d, 'and c.public_booking', 'and c.public_booking and c.approval_status = ''aprovada''');
      elsif position('and public_booking;' in d) > 0 then
        execute replace(d, 'and public_booking;', 'and public_booking and approval_status = ''aprovada'';');
      else
        raise notice 'âncora de página pública não encontrada em %, pulando', f;
      end if;
    end if;
  end loop;
end $$;

-- 9) Aviso de novo cadastro já diz que aguarda aprovação --------------------------
do $$
declare d text;
begin
  begin
    d := pg_get_functiondef('public.notify_new_signup()'::regprocedure);
  exception when undefined_function then
    raise notice 'notify_new_signup não encontrada, pulando'; return;
  end;
  if position('aguardando aprovação' in d) = 0 and position('Novo consultório (responsável)' in d) > 0 then
    execute replace(d, 'Novo consultório (responsável)',
      'Novo consultório aguardando aprovação do master (aprovar em https://mhcuidar.com.br/#/aprovacao-clinicas)');
  end if;
end $$;

commit;
