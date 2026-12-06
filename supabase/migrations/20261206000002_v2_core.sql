-- ============================================================================
-- GarmentHub v2 — Phase 1 core: staff profiles, teams, products, operations.
-- Products/operations are seeded from the factory's handwritten task sheets;
-- weights are 1 (easiest) to 5 (hardest) and stay editable in Settings.
-- ============================================================================

-- ---------- New roles: recorder (logs work) and team_lead ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin','factory_admin','manager','director','supervisor',
                  'office_admin','storekeeper','floor_assistant','recorder','team_lead'));

-- ---------- Teams ----------
create table if not exists public.teams (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  color        text not null default '#6366f1',
  description  text,
  lead_id      uuid,                               -- staff.id, FK added below
  active       boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------- Staff profiles (factory floor people; login not required) ----------
create table if not exists public.staff (
  id                  uuid primary key default gen_random_uuid(),
  staff_code          text unique,                 -- e.g. GH-014
  full_name           text not null,
  phone               text,                        -- WhatsApp number, international format (+234…)
  email               text,
  team_id             uuid references public.teams(id) on delete set null,
  department          text,                        -- usual department; work can still be logged anywhere
  position            text,                        -- job title
  daily_goal_points   int not null default 0 check (daily_goal_points >= 0),
  weekly_goal_points  int not null default 0 check (weekly_goal_points >= 0),
  whatsapp_opt_in     boolean not null default false,  -- consent to receive WhatsApp updates
  email_opt_in        boolean not null default true,
  status              text not null default 'active' check (status in ('active','on_leave','inactive')),
  hire_date           date,
  notes               text,
  profile_id          uuid unique references public.profiles(id) on delete set null,  -- linked login, if any
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists staff_team_idx on public.staff(team_id);

alter table public.teams drop constraint if exists teams_lead_fk;
alter table public.teams add constraint teams_lead_fk
  foreign key (lead_id) references public.staff(id) on delete set null;

-- ---------- Products and their operations ----------
create table if not exists public.products (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  code         text,
  description  text,
  active       boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.operations (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  name         text not null,
  weight       int not null check (weight between 1 and 5),
  active       boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (product_id, name)
);
create index if not exists operations_product_idx on public.operations(product_id);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['teams','staff','products','operations'] loop
    execute format('drop trigger if exists trg_%1$s_updated on public.%1$s;', t);
    execute format('create trigger trg_%1$s_updated before update on public.%1$s
                    for each row execute function public.set_updated_at();', t);
  end loop;
end $$;

-- ---------- Row level security ----------
-- Everyone signed in can read. Only admin-tier (admin, factory_admin, manager) can change.
do $$
declare t text;
begin
  foreach t in array array['teams','staff','products','operations'] loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists "read_all" on public.%I;', t);
    execute format('create policy "read_all" on public.%I for select to authenticated using (true);', t);
    execute format('drop policy if exists "admin_write" on public.%I;', t);
    execute format($p$create policy "admin_write" on public.%I for all to authenticated
                     using (public.is_admin()) with check (public.is_admin());$p$, t);
  end loop;
end $$;

-- ---------- Seed: teams A–L ----------
insert into public.teams (name, color, sort_order)
select 'Team ' || chr(64 + i),
       (array['#6366f1','#0ea5e9','#10b981','#f59e0b','#ef4444','#8b5cf6',
              '#14b8a6','#f97316','#ec4899','#84cc16','#06b6d4','#a855f7'])[i],
       i
from generate_series(1, 12) as i
on conflict (name) do nothing;

-- ---------- Seed: products + operations (from the task sheets) ----------
insert into public.products (name, code, sort_order) values
  ('Shirt',                  'SHT', 1),
  ('Short & Trouser',        'SHT-TRS', 2),
  ('Pinafore',               'PNF', 3),
  ('Crossing Belt Pinafore', 'CBP', 4),
  ('Cape Shirt',             'CPS', 5),
  ('Skirt',                  'SKT', 6)
on conflict (name) do nothing;

insert into public.operations (product_id, name, weight, sort_order)
select p.id, o.name, o.weight, o.ord
from (values
  ('Shirt', 'Preparing collar', 5, 1),
  ('Shirt', 'Hemming', 3, 2),
  ('Shirt', 'Left side', 4, 3),
  ('Shirt', 'Right side', 3, 4),
  ('Shirt', 'Attaching collar', 4, 5),
  ('Shirt', 'Serging', 5, 6),
  ('Shirt', 'Preparing sleeve', 2, 7),
  ('Shirt', 'Badge attaching', 2, 8),

  ('Short & Trouser', 'Left pocket', 3, 1),
  ('Short & Trouser', 'Right pocket', 3, 2),
  ('Short & Trouser', 'Attaching of band', 4, 3),
  ('Short & Trouser', 'Closing band', 5, 4),
  ('Short & Trouser', 'Attaching zipper', 5, 5),
  ('Short & Trouser', 'Hemming', 3, 6),
  ('Short & Trouser', 'Serging', 5, 7),
  ('Short & Trouser', 'Attaching of flap', 3, 8),
  ('Short & Trouser', 'Belt holder', 1, 9),

  ('Pinafore', 'Pleating', 4, 1),
  ('Pinafore', 'Attaching of band', 3, 2),
  ('Pinafore', 'Piping', 5, 3),
  ('Pinafore', 'Preparing of top', 2, 4),
  ('Pinafore', 'Serging', 5, 5),
  ('Pinafore', 'Hemming', 2, 6),
  ('Pinafore', 'Button stand', 1, 7),
  ('Pinafore', 'Attaching of badge', 2, 8),

  ('Crossing Belt Pinafore', 'Pleating', 4, 1),
  ('Crossing Belt Pinafore', 'Preparing of top', 3, 2),
  ('Crossing Belt Pinafore', 'Preparing of belt', 2, 3),
  ('Crossing Belt Pinafore', 'Hemming', 2, 4),
  ('Crossing Belt Pinafore', 'Serging', 1, 5),
  ('Crossing Belt Pinafore', 'Attaching badge', 2, 6),
  ('Crossing Belt Pinafore', 'Attaching of zip', 2, 7),
  ('Crossing Belt Pinafore', 'Completing of pinafore', 5, 8),

  ('Cape Shirt', 'Preparation of cape', 3, 1),
  ('Cape Shirt', 'Button stand', 4, 2),
  ('Cape Shirt', 'Sleeve preparation', 2, 3),
  ('Cape Shirt', 'Hemming', 2, 4),
  ('Cape Shirt', 'Serging', 5, 5),

  ('Skirt', 'Pleating', 4, 1),
  ('Skirt', 'Attaching of band', 5, 2),
  ('Skirt', 'Zip attaching', 4, 3),
  ('Skirt', 'Hemming', 2, 4),
  ('Skirt', 'Serging', 1, 5)
) as o(product, name, weight, ord)
join public.products p on p.name = o.product
on conflict (product_id, name) do nothing;
