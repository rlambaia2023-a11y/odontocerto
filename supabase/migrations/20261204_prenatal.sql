-- Pré-natal: gestações e consultas de pré-natal.
-- Aplicar no projeto Supabase "pepmh" (SQL editor ou `supabase db push`).
-- Conteúdo clínico: só responsável e profissional de saúde leem e gravam (secretária e paciente não).

create table if not exists public.prenatal_pregnancies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  status text not null default 'ativa' check (status in ('ativa', 'encerrada')),
  dum date,
  usg_data date,
  usg_ig_semanas smallint check (usg_ig_semanas between 4 and 42),
  usg_ig_dias smallint check (usg_ig_dias between 0 and 6),
  gesta smallint check (gesta between 1 and 30),
  para smallint check (para between 0 and 30),
  abortos smallint check (abortos between 0 and 30),
  cesareas smallint check (cesareas between 0 and 30),
  tipo_sanguineo text check (tipo_sanguineo in ('A', 'B', 'AB', 'O')),
  fator_rh text check (fator_rh in ('positivo', 'negativo')),
  peso_pre numeric(5,1) check (peso_pre between 30 and 300),
  altura numeric(3,2) check (altura between 1 and 2.5),
  risco text not null default 'habitual' check (risco in ('habitual', 'alto')),
  fatores_risco text[] not null default '{}',
  checklist jsonb not null default '{}'::jsonb,
  observacoes text,
  desfecho text,
  data_desfecho date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint prenatal_datacao check (dum is not null or (usg_data is not null and usg_ig_semanas is not null)),
  constraint prenatal_desfecho check (status = 'ativa' or desfecho is not null)
);
-- No máximo uma gestação em acompanhamento por paciente
create unique index if not exists prenatal_one_active_idx on public.prenatal_pregnancies(patient_id) where status = 'ativa';
create index if not exists prenatal_pregnancies_clinic_idx on public.prenatal_pregnancies(clinic_id, status);
create index if not exists prenatal_pregnancies_patient_idx on public.prenatal_pregnancies(patient_id, created_at desc);

create table if not exists public.prenatal_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  pregnancy_id uuid not null references public.prenatal_pregnancies(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  data date not null,
  peso numeric(5,1) check (peso between 30 and 300),
  pa_sis smallint check (pa_sis between 50 and 260),
  pa_dia smallint check (pa_dia between 30 and 180),
  altura_uterina numeric(4,1) check (altura_uterina between 5 and 50),
  bcf smallint check (bcf between 50 and 250),
  edema text check (edema in ('ausente', '+', '++', '+++')),
  apresentacao text check (apresentacao in ('Cefálica', 'Pélvica', 'Córmica')),
  mov_fetal boolean,
  queixas text,
  conduta text,
  professional_id uuid default auth.uid(),
  professional_name text,
  created_at timestamptz not null default now(),
  constraint prenatal_visit_pa check ((pa_sis is null) = (pa_dia is null) and (pa_sis is null or pa_sis > pa_dia))
);
create index if not exists prenatal_visits_pregnancy_idx on public.prenatal_visits(pregnancy_id, data desc);
create index if not exists prenatal_visits_clinic_idx on public.prenatal_visits(clinic_id);
create index if not exists prenatal_visits_patient_idx on public.prenatal_visits(patient_id);

alter table public.prenatal_pregnancies enable row level security;
alter table public.prenatal_visits enable row level security;

drop policy if exists "clinic_rw" on public.prenatal_pregnancies;
create policy "clinic_rw" on public.prenatal_pregnancies as permissive for all to authenticated
  using (clinic_id in (select public.my_clinical_clinic_ids()))
  with check (clinic_id in (select public.my_clinical_clinic_ids()));

drop policy if exists "clinic_rw" on public.prenatal_visits;
create policy "clinic_rw" on public.prenatal_visits as permissive for all to authenticated
  using (clinic_id in (select public.my_clinical_clinic_ids()))
  with check (clinic_id in (select public.my_clinical_clinic_ids()));

grant select, insert, update, delete on public.prenatal_pregnancies to authenticated;
grant select, insert, update, delete on public.prenatal_visits to authenticated;
