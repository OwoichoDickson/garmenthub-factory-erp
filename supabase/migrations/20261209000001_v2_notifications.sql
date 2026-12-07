-- Phase 4: WhatsApp / email progress updates.
-- Provider keys are NOT stored here; they live in Edge Function secrets.

create table if not exists public.notification_settings (
  id               int primary key default 1 check (id = 1),   -- single row
  enabled          boolean not null default false,              -- master switch for scheduled sends
  send_whatsapp    boolean not null default true,
  send_email       boolean not null default true,
  slots            text[] not null default array['09:00','12:00','15:00','18:00'],
  work_days        int[]  not null default array[1,2,3,4,5,6], -- ISO weekday, 1 = Monday
  timezone         text   not null default 'Africa/Lagos',
  include_team     boolean not null default true,
  factory_name     text   not null default 'GarmentHub',
  email_from_name  text   not null default 'GarmentHub',
  email_from       text,                                        -- e.g. updates@yourfactory.ng (verified with the email provider)
  test_mode        boolean not null default true,               -- only send to the test recipients below
  test_phone       text,
  test_email       text,
  updated_at       timestamptz not null default now(),
  constraint notification_slots_valid check (slots <@ array['09:00','12:00','15:00','18:00'])
);
insert into public.notification_settings (id) values (1) on conflict (id) do nothing;

drop trigger if exists notification_settings_updated_at on public.notification_settings;
create trigger notification_settings_updated_at before update on public.notification_settings
for each row execute function public.set_updated_at();

create table if not exists public.notification_runs (
  id            uuid primary key default gen_random_uuid(),
  run_date      date not null,
  slot          text not null,
  trigger       text not null check (trigger in ('schedule','manual')),
  mode          text not null check (mode in ('live','preview','test')),
  started_by    uuid references public.profiles(id) on delete set null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  totals        jsonb not null default '{}'::jsonb,   -- {sent, failed, skipped, preview}
  error         text
);
create index if not exists notification_runs_date_idx on public.notification_runs(run_date desc, started_at desc);

create table if not exists public.notification_log (
  id                   uuid primary key default gen_random_uuid(),
  run_id               uuid references public.notification_runs(id) on delete cascade,
  run_date             date not null,
  slot                 text not null,
  staff_id             uuid references public.staff(id) on delete set null,
  channel              text not null check (channel in ('whatsapp','email')),
  recipient            text,
  subject              text,
  body                 text,
  status               text not null check (status in ('preview','sent','failed','skipped')),
  reason               text,             -- why skipped / error message
  provider             text,
  provider_message_id  text,
  created_at           timestamptz not null default now()
);
create index if not exists notification_log_run_idx on public.notification_log(run_id);
create index if not exists notification_log_staff_idx on public.notification_log(staff_id, run_date desc);
-- Never send the same person the same update twice on one channel.
create unique index if not exists notification_log_once on public.notification_log(run_date, slot, staff_id, channel) where status = 'sent';

alter table public.notification_settings enable row level security;
alter table public.notification_runs     enable row level security;
alter table public.notification_log      enable row level security;

drop policy if exists admin_all on public.notification_settings;
create policy admin_all on public.notification_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_read on public.notification_runs;
create policy admin_read on public.notification_runs for select to authenticated using (public.is_admin());
drop policy if exists admin_read on public.notification_log;
create policy admin_read on public.notification_log for select to authenticated using (public.is_admin());
-- Runs and log rows are written by the Edge Function with the service role.

-- ---------- Digest: the numbers each person's update is built from ----------
-- Today's and this week's (Mon–date) points, pieces, top tasks, and the team's
-- totals against the combined goals of its active members.
create or replace function public.notification_digest(p_date date default current_date, p_staff uuid[] default null)
returns table (
  staff_id uuid, full_name text, phone text, email text, whatsapp_opt_in boolean, email_opt_in boolean,
  team_id uuid, team_name text, daily_goal int, weekly_goal int,
  today_points numeric, today_pieces numeric, week_points numeric, week_pieces numeric, top_tasks jsonb,
  team_today_points numeric, team_daily_goal bigint, team_week_points numeric, team_weekly_goal bigint,
  team_rank int, team_size int
)
language sql stable security invoker set search_path = public as $$
  with wk as (select date_trunc('week', p_date)::date as start),
  logs as (
    select w.* from work_logs w, wk where w.work_date between wk.start and p_date
  ),
  per_staff as (
    select l.staff_id,
      sum(l.points)   filter (where l.work_date = p_date) as today_points,
      sum(l.quantity) filter (where l.work_date = p_date) as today_pieces,
      sum(l.points)   as week_points,
      sum(l.quantity) as week_pieces
    from logs l group by l.staff_id
  ),
  tasks as (
    select t.staff_id, jsonb_agg(jsonb_build_object('name', t.name, 'product', t.product, 'quantity', t.qty) order by t.qty desc) as top_tasks
    from (
      select l.staff_id, o.name, p.name as product, sum(l.quantity) as qty,
             row_number() over (partition by l.staff_id order by sum(l.quantity) desc) as rn
      from logs l join operations o on o.id = l.operation_id join products p on p.id = l.product_id
      where l.work_date = p_date
      group by l.staff_id, o.name, p.name
    ) t where t.rn <= 3
    group by t.staff_id
  ),
  team_tot as (
    select s.team_id,
      coalesce(sum(ps.today_points), 0) as today_points,
      coalesce(sum(ps.week_points), 0)  as week_points,
      sum(s.daily_goal_points)  filter (where s.status = 'active') as daily_goal,
      sum(s.weekly_goal_points) filter (where s.status = 'active') as weekly_goal,
      count(*) filter (where s.status <> 'inactive') as size
    from staff s left join per_staff ps on ps.staff_id = s.id
    where s.team_id is not null
    group by s.team_id
  ),
  ranked as (
    select s.id, rank() over (partition by s.team_id order by coalesce(ps.today_points, 0) desc)::int as rnk
    from staff s left join per_staff ps on ps.staff_id = s.id
    where s.status <> 'inactive' and s.team_id is not null
  )
  select s.id, s.full_name, s.phone, s.email, s.whatsapp_opt_in, s.email_opt_in,
    s.team_id, t.name, s.daily_goal_points, s.weekly_goal_points,
    coalesce(ps.today_points, 0), coalesce(ps.today_pieces, 0), coalesce(ps.week_points, 0), coalesce(ps.week_pieces, 0),
    coalesce(tk.top_tasks, '[]'::jsonb),
    tt.today_points, tt.daily_goal, tt.week_points, tt.weekly_goal, r.rnk, tt.size::int
  from staff s
  left join teams t on t.id = s.team_id
  left join per_staff ps on ps.staff_id = s.id
  left join tasks tk on tk.staff_id = s.id
  left join team_tot tt on tt.team_id = s.team_id
  left join ranked r on r.id = s.id
  where s.status = 'active' and (p_staff is null or s.id = any(p_staff))
  order by s.full_name;
$$;

revoke all on function public.notification_digest(date, uuid[]) from public, anon;
grant execute on function public.notification_digest(date, uuid[]) to authenticated, service_role;
