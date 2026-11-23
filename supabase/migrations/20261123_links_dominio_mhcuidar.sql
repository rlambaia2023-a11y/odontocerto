-- Domínio oficial: os links dos avisos automáticos (e-mails para a clínica) passam a apontar para https://mhcuidar.com.br.
-- Recria cada função a partir da definição atual no banco, trocando só o endereço antigo do Railway
-- (o endereço antigo continua funcionando e redireciona para o novo, então avisos antigos não quebram).
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prosrc like '%pepmh-web-production.up.railway.app%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'https://pepmh-web-production.up.railway.app', 'https://mhcuidar.com.br');
  end loop;
end $$;
