-- Paciente pode corrigir o próprio acompanhamento semanal (data, dose, peso, sintomas, queixas e foto).
-- Não há policy de UPDATE para o paciente: a edição passa só por esta função, que valida dono,
-- data, limite mensal e semana repetida, e mantém o peso em weight_logs igual ao do acompanhamento.

alter table public.weight_checkins add column if not exists edited_at timestamptz;

create or replace function public.patient_update_checkin(
  p_id uuid, p_data date, p_dose text, p_peso numeric, p_queixas text, p_sintomas text[], p_photo_path text default null
) returns public.weight_checkins
language plpgsql security definer set search_path = public as $$
declare c public.weight_checkins; r public.weight_checkins; lg uuid;
begin
  select * into c from public.weight_checkins where id = p_id and patient_id in (select public.my_patient_ids()) for update;
  if not found then raise exception 'Acompanhamento não encontrado.' using errcode = 'P0001'; end if;
  if p_data is null or p_data > current_date then raise exception 'A data não pode ser no futuro.' using errcode = 'P0001'; end if;
  if p_peso is not null and not (p_peso between 20 and 400) then raise exception 'Confira o peso (entre 20 e 400 kg).' using errcode = 'P0001'; end if;
  if date_trunc('week', p_data::timestamp) <> date_trunc('week', c.data::timestamp)
     and exists (select 1 from public.weight_checkins x where x.patient_id = c.patient_id and x.id <> c.id
                 and date_trunc('week', x.data::timestamp) = date_trunc('week', p_data::timestamp)) then
    raise exception 'Já existe um acompanhamento nessa semana. Escolha outra data.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.weight_checkins x where x.patient_id = c.patient_id and x.id <> c.id
      and date_trunc('month', x.data) = date_trunc('month', p_data)) >= 4 then
    raise exception 'Esse mês já tem 4 acompanhamentos. Escolha outra data.' using errcode = 'P0001';
  end if;
  if p_photo_path is not null and (split_part(p_photo_path, '/', 1) <> c.clinic_id::text or split_part(p_photo_path, '/', 2) <> c.patient_id::text) then
    raise exception 'Foto inválida.' using errcode = 'P0001';
  end if;

  update public.weight_checkins set
    data = p_data, dose = nullif(btrim(p_dose), ''), peso = p_peso, queixas = nullif(btrim(p_queixas), ''),
    sintomas = coalesce(p_sintomas, '{}'), photo_path = coalesce(p_photo_path, photo_path),
    edited_at = now(), reviewed_at = null, reviewed_by = null  -- volta como "novo" para a clínica ver a correção
  where id = c.id returning * into r;

  -- pesagem criada junto com o acompanhamento
  select id into lg from public.weight_logs
   where patient_id = c.patient_id and data = c.data and registrado_pelo_paciente and observacao = 'Acompanhamento semanal'
   order by created_at desc limit 1;
  if lg is not null and p_peso is null then delete from public.weight_logs where id = lg;
  elsif lg is not null then update public.weight_logs set data = p_data, peso = p_peso where id = lg;
  elsif p_peso is not null then
    insert into public.weight_logs (clinic_id, patient_id, data, peso, observacao, registrado_pelo_paciente)
    values (c.clinic_id, c.patient_id, p_data, p_peso, 'Acompanhamento semanal', true);
  end if;
  return r;
end $$;

revoke all on function public.patient_update_checkin(uuid, date, text, numeric, text, text[], text) from public, anon;
grant execute on function public.patient_update_checkin(uuid, date, text, numeric, text, text[], text) to authenticated;
