-- Segurança do acesso do paciente: senha errada repetida bloqueia a conta.
-- * 1ª e 2ª senha errada: só "E-mail ou senha incorretos".
-- * 3ª e 4ª: aviso de que a conta será bloqueada e só o administrador poderá liberar.
-- * 5ª: conta bloqueada (auth.users.banned_until), o Supabase recusa o login e a renovação da sessão.
-- O contador zera com um login certo ou depois de 24 h sem erro. Só contas de paciente (a equipe nunca é bloqueada).
-- Quem libera é o responsável (owner) da clínica, pela ficha do paciente (unlock_patient_access).

alter table public.patients add column if not exists access_locked_at timestamptz;

create table if not exists public.login_failures (
  user_id uuid primary key references auth.users(id) on delete cascade,
  fails int not null default 0,
  last_fail_at timestamptz,
  locked_at timestamptz
);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from public, anon, authenticated;

-- Chamado pela tela de login depois de "Invalid login credentials". Sem sessão (anon).
create or replace function public.login_guard_fail(p_email text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare uid uuid; f public.login_failures; c public.clinics; p public.patients; integ public.clinic_integrations; lim constant int := 5;
begin
  select id into uid from auth.users where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  -- e-mail desconhecido ou conta da equipe: não conta nada (a equipe nunca é bloqueada)
  if uid is null or not exists (select 1 from public.patients where user_id = uid)
     or exists (select 1 from public.clinic_members where user_id = uid) then
    return jsonb_build_object('tracked', false);
  end if;
  insert into public.login_failures as l (user_id, fails, last_fail_at) values (uid, 1, now())
  on conflict (user_id) do update set
    fails = case when l.locked_at is not null then l.fails when l.last_fail_at < now() - interval '24 hours' then 1 else l.fails + 1 end,
    last_fail_at = now()
  returning * into f;
  if f.fails >= lim and f.locked_at is null then
    update public.login_failures set locked_at = now() where user_id = uid returning * into f;
    update auth.users set banned_until = now() + interval '100 years' where id = uid;
    update public.patients set access_locked_at = now() where user_id = uid;
    -- aviso por e-mail para a conta Google da clínica (mesma fila dos outros avisos); falha aqui não impede o bloqueio
    begin
      select * into p from public.patients where user_id = uid limit 1;
      select * into c from public.clinics where id = p.clinic_id;
      select * into integ from public.clinic_integrations where clinic_id = p.clinic_id and gas_secret is not null and account_email is not null;
      if integ.clinic_id is not null then
        insert into public.google_jobs (clinic_id, kind, payload, ref_table, ref_id) values (p.clinic_id, 'checkin', jsonb_build_object(
          'to', integ.account_email, 'name', c.name, 'subject', 'Acesso de paciente bloqueado: ' || p.name,
          'html', '<div style="font-family:Arial,sans-serif;font-size:15px;color:#111"><p>O acesso de <b>' || private.html_esc(p.name) || '</b> à área do paciente foi <b>bloqueado</b> após ' || lim || ' senhas erradas seguidas.</p><p>Se foi o próprio paciente, libere em: Pacientes → ' || private.html_esc(p.name) || ' → Acesso do paciente → Desbloquear acesso.</p><p style="color:#777;font-size:12px">Se o paciente não reconhece as tentativas, troque a senha dele antes de liberar.</p></div>',
          'text', 'Acesso de ' || p.name || ' bloqueado após ' || lim || ' senhas erradas. Libere na ficha do paciente → Acesso do paciente.'), 'patient_email', p.id);
      end if;
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('tracked', true, 'fails', f.fails, 'limit', lim, 'remaining', greatest(lim - f.fails, 0), 'locked', f.locked_at is not null);
end $$;

-- Login certo: zera o contador (se a conta não estiver bloqueada).
create or replace function public.login_guard_ok()
returns void language sql security definer set search_path to 'public' as $$
  delete from public.login_failures where user_id = auth.uid() and locked_at is null;
$$;

-- Responsável (owner) da clínica libera o acesso do paciente.
create or replace function public.unlock_patient_access(p_patient uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare p public.patients;
begin
  select * into p from public.patients where id = p_patient;
  if not found then raise exception 'Paciente não encontrado.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.clinic_members where clinic_id = p.clinic_id and user_id = auth.uid() and role = 'owner') then
    raise exception 'Só o administrador (responsável pela clínica) pode desbloquear o acesso.' using errcode = 'P0001';
  end if;
  if p.user_id is null then raise exception 'Este paciente não tem acesso online.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.clinic_members where user_id = p.user_id) then raise exception 'Esta ficha está ligada a uma conta da equipe.' using errcode = 'P0001'; end if;
  delete from public.login_failures where user_id = p.user_id;
  update auth.users set banned_until = null where id = p.user_id;
  update public.patients set access_locked_at = null where user_id = p.user_id;
  return jsonb_build_object('unlocked', true);
end $$;

revoke execute on function public.login_guard_fail(text) from public;
revoke execute on function public.login_guard_ok() from public, anon;
revoke execute on function public.unlock_patient_access(uuid) from public, anon;
grant execute on function public.login_guard_fail(text) to anon, authenticated;
grant execute on function public.login_guard_ok() to authenticated;
grant execute on function public.unlock_patient_access(uuid) to authenticated;
