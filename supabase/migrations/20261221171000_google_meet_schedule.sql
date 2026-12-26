-- Sem o segredo do Vault não há envio. Ativar somente após deploy.
create or replace function app_private.dispatch_google_meet()
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  secret text;
  stamp text := floor(extract(epoch from clock_timestamp()))::bigint::text;
begin
  if not exists (select 1 from app_private.meet_connections) then return null; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'symbach_meet_cron_secret';
  if secret is null or length(secret) < 32 then return null; end if;
  return net.http_post(
    url := 'https://app.directscal.com/api/internal/google-meet',
    headers := jsonb_build_object('x-meet-time', stamp, 'x-meet-signature',
      encode(extensions.hmac('meet:' || stamp, secret, 'sha256'), 'hex')),
    body := '{}'::jsonb, timeout_milliseconds := 300000
  );
end;
$$;
revoke all on function app_private.dispatch_google_meet() from public, anon, authenticated;
select cron.schedule('symbach-google-meet','*/10 * * * *','select app_private.dispatch_google_meet();');
