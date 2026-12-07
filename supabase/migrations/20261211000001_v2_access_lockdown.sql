-- Lock down access before going live.
--
-- 1. New sign-ups get NO roles. Without a role you can read nothing; an admin
--    assigns roles in Users & Roles. (The very first account still becomes admin.)
-- 2. Every "any signed-in user" policy becomes "any user with a role".
-- 3. Staff phone numbers and emails are only visible to roles that manage people
--    (admin tier, director, office admin). Everyone else reads `staff_directory`,
--    which blanks those two fields.
-- 4. Admins can close sign-ups. Enforced here, so it covers Google sign-in too.

---------------------------------------------------------------- helpers
create or replace function public.has_access()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and cardinality(roles) > 0)
$$;

-- Who may see staff phone numbers and emails. Edit this list to widen or narrow it.
create or replace function public.can_see_contacts()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles where id = auth.uid()
      and roles && array['admin','factory_admin','manager','director','office_admin']
  )
$$;

revoke all on function public.has_access() from public, anon;
revoke all on function public.can_see_contacts() from public, anon;
grant execute on function public.has_access() to authenticated;
grant execute on function public.can_see_contacts() to authenticated;

---------------------------------------------------------------- 1. no roles by default
alter table public.profiles alter column role drop not null;
alter table public.profiles alter column role drop default;
alter table public.profiles alter column roles set default '{}';

-- Allow an empty roles list (= no access); keep role mirroring roles[1].
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.roles is distinct from old.roles)
     and not public.is_admin() then
    new.role := old.role;
    new.roles := old.roles;
    return new;
  end if;
  new.roles := coalesce(new.roles, '{}');
  new.role := new.roles[1];
  return new;
end $$;

---------------------------------------------------------------- 4. sign-up switch
create table if not exists public.app_settings (
  id           int primary key default 1 check (id = 1),
  signups_open boolean not null default true,
  updated_at   timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
-- The login page needs to know whether to show "Create account".
drop policy if exists read_all on public.app_settings;
create policy read_all on public.app_settings for select to anon, authenticated using (true);
drop policy if exists admin_write on public.app_settings;
create policy admin_write on public.app_settings for update to authenticated using (is_admin()) with check (is_admin());
grant select on public.app_settings to anon;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  is_first boolean := not exists (select 1 from public.profiles);
begin
  if not is_first and not coalesce((select signups_open from public.app_settings where id = 1), true) then
    raise exception 'SIGNUPS_CLOSED: New accounts are closed. Ask an administrator to open sign-ups.'
      using errcode = 'P0001';
  end if;
  insert into public.profiles (id, email, full_name, role, roles)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    case when is_first then 'admin' end,
    case when is_first then array['admin'] else '{}'::text[] end
  );
  return new;
end $$;

---------------------------------------------------------------- 2. "signed in" -> "has a role"
-- Profiles: you see your own row; admins see everyone (Users & Roles).
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());

-- Every other open policy in public.
do $$
declare p record;
begin
  for p in
    select tablename, policyname, cmd, qual, with_check from pg_policies
    where schemaname = 'public' and tablename not in ('profiles', 'app_settings')
      and (qual = 'true' or with_check = 'true')
  loop
    if p.cmd in ('SELECT', 'DELETE') then
      execute format('alter policy %I on public.%I using (public.has_access())', p.policyname, p.tablename);
    elsif p.cmd = 'INSERT' then
      execute format('alter policy %I on public.%I with check (public.has_access())', p.policyname, p.tablename);
    else
      execute format('alter policy %I on public.%I using (%s) with check (%s)', p.policyname, p.tablename,
        case when p.qual = 'true' then 'public.has_access()' else p.qual end,
        case when p.with_check = 'true' then 'public.has_access()' else coalesce(p.with_check, 'true') end);
    end if;
  end loop;
end $$;

---------------------------------------------------------------- 3. staff contacts
-- The table itself is now readable only by people who may see contacts.
alter policy read_all on public.staff using (public.can_see_contacts());

-- Everyone with a role reads this instead: same columns, phone/email blank unless allowed.
-- Runs as its owner (no security_invoker), so it sees all rows and applies its own filter.
create or replace view public.staff_directory as
select
  s.id, s.staff_code, s.full_name,
  case when public.can_see_contacts() then s.phone end as phone,
  case when public.can_see_contacts() then s.email end as email,
  s.team_id, s.department, s.position, s.daily_goal_points, s.weekly_goal_points,
  s.whatsapp_opt_in, s.email_opt_in, s.status, s.hire_date, s.notes, s.profile_id,
  s.created_at, s.updated_at
from public.staff s
where public.has_access();

revoke all on public.staff_directory from public, anon;
grant select on public.staff_directory to authenticated;

-- Old-data counts are for admins only.
create or replace function public.legacy_pending()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then
    raise exception 'Only an administrator can see this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'workers',       (select count(*) from workers w       where not exists (select 1 from legacy_map m where m.source = 'workers'       and m.old_id = w.id)),
    'bin_items',     (select count(*) from bin_items b     where not exists (select 1 from legacy_map m where m.source = 'bin_items'     and m.old_id = b.id)),
    'bin_entries',   (select count(*) from bin_entries e   where not exists (select 1 from legacy_map m where m.source = 'bin_entries'   and m.old_id = e.id)),
    'raw_materials', (select count(*) from raw_materials r where not exists (select 1 from legacy_map m where m.source = 'raw_materials' and m.old_id = r.id)),
    'moved',         (select count(*) from legacy_map)
  );
end $$;
