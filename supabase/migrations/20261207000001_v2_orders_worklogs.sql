-- ============================================================================
-- GarmentHub v2 — Phase 2: orders, order lines (with optional team split) and
-- work logs (who did which task, how many, for which order).
--
-- How targets work: an order line "2,000 Shirts" means every Shirt operation has
-- a target of 2,000. Garments completed = the lowest count across the operations
-- (a shirt isn't finished until every step is done). If a line is split between
-- teams, each team's target for every operation is its share.
-- Points = quantity × the operation's difficulty at the time the work was logged.
-- ============================================================================

-- ---------- Role helper ----------
create or replace function public.has_any_role(wanted text[])
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and roles && wanted);
$$;

-- ---------- Orders ----------
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_number   text not null unique,
  customer_name  text not null,
  received_date  date not null default current_date,
  due_date       date not null,
  status         text not null default 'planned'
                 check (status in ('planned','in_production','ready','delivered','cancelled')),
  priority       text not null default 'normal' check (priority in ('normal','high','urgent')),
  notes          text,
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (due_date >= received_date)
);

create table if not exists public.order_lines (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete restrict,
  quantity    int not null check (quantity > 0),
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (order_id, product_id)
);
create index if not exists order_lines_order_idx on public.order_lines(order_id);

-- Optional: split a line's quantity between teams (team targets).
create table if not exists public.order_line_teams (
  id             uuid primary key default gen_random_uuid(),
  order_line_id  uuid not null references public.order_lines(id) on delete cascade,
  team_id        uuid not null references public.teams(id) on delete cascade,
  quantity       int not null check (quantity > 0),
  created_at     timestamptz not null default now(),
  unique (order_line_id, team_id)
);

-- ---------- Work logs ----------
create table if not exists public.work_logs (
  id             uuid primary key default gen_random_uuid(),
  work_date      date not null default current_date,
  slot           text not null default '18:00',          -- checkpoint the work was counted at: 09:00, 12:00, 15:00, 18:00
  staff_id       uuid not null references public.staff(id) on delete restrict,
  team_id        uuid references public.teams(id) on delete set null,   -- staff's team when logged (set by trigger)
  order_line_id  uuid references public.order_lines(id) on delete restrict,
  product_id     uuid not null references public.products(id) on delete restrict,  -- set by trigger from the operation
  operation_id   uuid not null references public.operations(id) on delete restrict,
  quantity       int not null check (quantity > 0),
  weight         int not null default 1 check (weight between 1 and 5),        -- difficulty snapshot (set by trigger)
  points         int generated always as (quantity * weight) stored,
  notes          text,
  recorded_by    uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists work_logs_date_idx on public.work_logs(work_date);
create index if not exists work_logs_staff_idx on public.work_logs(staff_id, work_date);
create index if not exists work_logs_line_idx on public.work_logs(order_line_id, operation_id);

-- Fill in product, difficulty and team; check the task belongs to the order's product.
create or replace function public.work_logs_prepare()
returns trigger language plpgsql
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

  if tg_op = 'INSERT' and new.team_id is null then
    select team_id into new.team_id from public.staff where id = new.staff_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_work_logs_prepare on public.work_logs;
create trigger trg_work_logs_prepare before insert or update on public.work_logs
  for each row execute function public.work_logs_prepare();

-- ---------- Progress views (respect the caller's RLS) ----------
-- Quantity and points per order line × task × team.
create or replace view public.work_progress with (security_invoker = true) as
  select order_line_id, operation_id, team_id,
         sum(quantity)::int as quantity, sum(points)::int as points
  from public.work_logs
  where order_line_id is not null
  group by order_line_id, operation_id, team_id;

-- Per person per day.
create or replace view public.staff_daily with (security_invoker = true) as
  select staff_id, work_date,
         sum(quantity)::int as quantity, sum(points)::int as points, count(*)::int as entries
  from public.work_logs
  group by staff_id, work_date;

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['orders','order_lines','work_logs'] loop
    execute format('drop trigger if exists trg_%1$s_updated on public.%1$s;', t);
    execute format('create trigger trg_%1$s_updated before update on public.%1$s
                    for each row execute function public.set_updated_at();', t);
  end loop;
end $$;

-- ---------- Row level security ----------
-- Orders: everyone signed in reads; admin-tier and supervisors change.
do $$
declare t text;
begin
  foreach t in array array['orders','order_lines','order_line_teams'] loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists "read_all" on public.%I;', t);
    execute format('create policy "read_all" on public.%I for select to authenticated using (true);', t);
    execute format('drop policy if exists "planner_write" on public.%I;', t);
    execute format($p$create policy "planner_write" on public.%I for all to authenticated
                     using (public.is_admin() or public.has_any_role(array['supervisor']))
                     with check (public.is_admin() or public.has_any_role(array['supervisor']));$p$, t);
  end loop;
end $$;

-- Work logs: everyone reads; recorders/supervisors/admins log work.
-- Recorders can fix their own entries from today or yesterday; admins can fix anything.
alter table public.work_logs enable row level security;
drop policy if exists "read_all" on public.work_logs;
create policy "read_all" on public.work_logs for select to authenticated using (true);

drop policy if exists "log_insert" on public.work_logs;
create policy "log_insert" on public.work_logs for insert to authenticated
  with check (public.is_admin() or public.has_any_role(array['supervisor','recorder']));

drop policy if exists "log_update" on public.work_logs;
create policy "log_update" on public.work_logs for update to authenticated
  using (public.is_admin() or (recorded_by = auth.uid() and work_date >= current_date - 1))
  with check (public.is_admin() or (recorded_by = auth.uid() and work_date >= current_date - 1));

drop policy if exists "log_delete" on public.work_logs;
create policy "log_delete" on public.work_logs for delete to authenticated
  using (public.is_admin() or (recorded_by = auth.uid() and work_date >= current_date - 1));
