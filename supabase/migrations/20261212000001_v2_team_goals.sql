-- Goals belong to teams, not people.
--
-- Each team has a daily and weekly goal in points (difficulty-weighted). Everyone
-- on the team does whatever tasks are needed and their points count toward it.
-- staff.daily_goal_points / weekly_goal_points are no longer used by the app;
-- they stay in the table so old imports and exports still load.

alter table public.teams
  add column if not exists daily_goal_points  int not null default 0 check (daily_goal_points >= 0),
  add column if not exists weekly_goal_points int not null default 0 check (weekly_goal_points >= 0);

-- Start each team from what its members' personal goals added up to.
update public.teams t set
  daily_goal_points  = g.daily,
  weekly_goal_points = g.weekly
from (
  select team_id,
    coalesce(sum(daily_goal_points)  filter (where status = 'active'), 0)::int as daily,
    coalesce(sum(weekly_goal_points) filter (where status = 'active'), 0)::int as weekly
  from public.staff where team_id is not null group by team_id
) g
where g.team_id = t.id and t.daily_goal_points = 0 and t.weekly_goal_points = 0;

-- Update digest: personal goals come back null; team goals come from teams.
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
  -- Team totals count every log made for the team (team_id on the log), so work
  -- by someone who later moved team still counts where it was done.
  team_logs as (
    select l.team_id,
      coalesce(sum(l.points) filter (where l.work_date = p_date), 0) as today_points,
      coalesce(sum(l.points), 0) as week_points
    from logs l where l.team_id is not null group by l.team_id
  ),
  team_size as (
    select team_id, count(*) filter (where status <> 'inactive') as size
    from staff where team_id is not null group by team_id
  ),
  ranked as (
    select s.id, rank() over (partition by s.team_id order by coalesce(ps.today_points, 0) desc)::int as rnk
    from staff s left join per_staff ps on ps.staff_id = s.id
    where s.status <> 'inactive' and s.team_id is not null
  )
  select s.id, s.full_name, s.phone, s.email, s.whatsapp_opt_in, s.email_opt_in,
    s.team_id, t.name, null::int, null::int,
    coalesce(ps.today_points, 0), coalesce(ps.today_pieces, 0), coalesce(ps.week_points, 0), coalesce(ps.week_pieces, 0),
    coalesce(tk.top_tasks, '[]'::jsonb),
    coalesce(tl.today_points, 0), t.daily_goal_points::bigint, coalesce(tl.week_points, 0), t.weekly_goal_points::bigint,
    r.rnk, tsz.size::int
  from staff s
  left join teams t on t.id = s.team_id
  left join per_staff ps on ps.staff_id = s.id
  left join tasks tk on tk.staff_id = s.id
  left join team_logs tl on tl.team_id = s.team_id
  left join team_size tsz on tsz.team_id = s.team_id
  left join ranked r on r.id = s.id
  where s.status = 'active' and (p_staff is null or s.id = any(p_staff))
  order by s.full_name;
$$;

revoke all on function public.notification_digest(date, uuid[]) from public, anon;
grant execute on function public.notification_digest(date, uuid[]) to authenticated, service_role;

-- Fix: the work-log trigger looks up the person's team in `staff`, which only
-- contact-viewing roles can read since the access lockdown. For a recorder the
-- lookup found nothing and the log was saved with no team. Run it as owner,
-- always take the team from the staff record, and repair logs saved without one.
create or replace function public.work_logs_prepare()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  op record;
  line_product uuid;
begin
  select product_id, weight into op from public.operations where id = new.operation_id;
  if not found then raise exception 'Unknown task'; end if;

  if tg_op = 'INSERT' or new.operation_id is distinct from old.operation_id then
    new.weight := op.weight;          -- difficulty at the time of logging
  end if;
  new.product_id := op.product_id;

  if new.order_line_id is not null then
    select product_id into line_product from public.order_lines where id = new.order_line_id;
    if line_product is distinct from op.product_id then
      raise exception 'This task does not belong to the product on that order';
    end if;
  end if;

  -- The team the person is in when the work is logged (kept if they move later).
  if tg_op = 'INSERT' or new.staff_id is distinct from old.staff_id then
    select team_id into new.team_id from public.staff where id = new.staff_id;
  end if;
  return new;
end $$;
revoke all on function public.work_logs_prepare() from public, anon, authenticated;

update public.work_logs w set team_id = s.team_id
from public.staff s
where s.id = w.staff_id and w.team_id is null and s.team_id is not null;
