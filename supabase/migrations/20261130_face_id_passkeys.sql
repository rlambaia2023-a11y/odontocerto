-- Face ID / biometria do aparelho (passkeys, WebAuthn) como ATALHO de entrada. A senha continua valendo.
-- Guarda só a chave pública de cada aparelho: nenhuma foto, nenhum dado biométrico sai do celular/computador.
-- Gravação e verificação ficam na função "passkey" (service role). Pelo app, cada pessoa só vê e apaga as próprias;
-- o responsável (owner, conta master) vê e remove as de qualquer paciente ou membro da clínica pela função.

create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,             -- base64url (COSE)
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device text,                          -- ex.: "iPhone · Safari"
  synced boolean not null default false, -- chave sincronizada no iCloud/Google
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists user_passkeys_user_idx on public.user_passkeys(user_id);
alter table public.user_passkeys enable row level security;
revoke all on public.user_passkeys from anon;
grant select, delete on public.user_passkeys to authenticated;

drop policy if exists user_passkeys_own_select on public.user_passkeys;
create policy user_passkeys_own_select on public.user_passkeys for select to authenticated using (user_id = auth.uid());
drop policy if exists user_passkeys_own_delete on public.user_passkeys;
create policy user_passkeys_own_delete on public.user_passkeys for delete to authenticated using (user_id = auth.uid());

-- Desafios de uso único (5 min). Só a função mexe aqui.
create table if not exists public.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  purpose text not null check (purpose in ('register', 'login')),
  user_id uuid references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
alter table public.passkey_challenges enable row level security;
revoke all on public.passkey_challenges from public, anon, authenticated;
