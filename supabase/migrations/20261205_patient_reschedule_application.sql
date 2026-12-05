-- Paciente pode remarcar a própria "próxima aplicação" no portal (Meu tratamento), quando a clínica permitir.
-- Não há policy de UPDATE para o paciente em weight_treatments: a alteração passa só por esta função,
-- que valida dono, tratamento ativo, permissão da clínica e a janela de datas (hoje até +30 dias).

alter table public.weight_treatments add column if not exists paciente_remarca boolean not null default true;
alter table public.weight_treatments add column if not exists remarcado_pelo_paciente_em timestamptz;

create or replace function public.patient_reschedule_application(p_id uuid, p_data date)
returns public.weight_treatments
language plpgsql security definer set search_path = public as $$
declare t public.weight_treatments; r public.weight_treatments; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into t from public.weight_treatments where id = p_id and patient_id in (select public.my_patient_ids()) for update;
  if not found then raise exception 'Tratamento não encontrado.' using errcode = 'P0001'; end if;
  if not t.ativo then raise exception 'Este tratamento está encerrado.' using errcode = 'P0001'; end if;
  if not t.paciente_remarca then raise exception 'A clínica não liberou a alteração da data. Fale com a clínica.' using errcode = 'P0001'; end if;
  if p_data is null or p_data < hoje then raise exception 'Escolha uma data a partir de hoje.' using errcode = 'P0001'; end if;
  if p_data > hoje + 30 then raise exception 'Escolha uma data em até 30 dias.' using errcode = 'P0001'; end if;

  update public.weight_treatments set proxima_aplicacao = p_data, remarcado_pelo_paciente_em = now()
   where id = t.id returning * into r;
  return r;
end $$;

revoke all on function public.patient_reschedule_application(uuid, date) from public, anon;
grant execute on function public.patient_reschedule_application(uuid, date) to authenticated;
