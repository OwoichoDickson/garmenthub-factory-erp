-- Phase 4: run send-updates at each checkpoint.
-- Cron runs in UTC. Lagos is UTC+1 all year (no daylight saving), so
-- 08:00/11:00/14:00/17:00 UTC = 9 AM / 12 PM / 3 PM / 6 PM in the factory.
-- The function itself checks the master switch, chosen checkpoints and work days.
--
-- It needs two Vault secrets (set once per environment, see docs/notifications.md):
--   project_url       e.g. https://<project-ref>.supabase.co
--   service_role_key  the project's service role key
-- Until both exist the job does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.trigger_send_updates()
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url' limit 1);
  key  text := (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1);
begin
  if base is null or key is null then
    raise notice 'send-updates: project_url / service_role_key not set in Vault; skipping';
    return null;
  end if;
  return net.http_post(
    url := rtrim(base, '/') || '/functions/v1/send-updates',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := jsonb_build_object('mode', 'live', 'trigger', 'schedule'),
    timeout_milliseconds := 60000
  );
end $$;

revoke all on function public.trigger_send_updates() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-updates') then
    perform cron.unschedule('send-updates');
  end if;
  perform cron.schedule('send-updates', '0 8,11,14,17 * * *', 'select public.trigger_send_updates()');
end $$;
