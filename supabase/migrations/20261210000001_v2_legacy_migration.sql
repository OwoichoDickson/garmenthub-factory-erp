-- Phase 6: move records from the old tables into the new ones.
--
--   workers                    -> staff
--   bin_items + bin_entries    -> store_items + stock_moves (opening, issued, balancing adjustments)
--   raw_materials              -> store_items (category fabric) + opening stock
--   attendance / hourly_progress.worker_id  re-pointed from the old worker id to the new staff id
--
-- Safe to run more than once: legacy_map remembers what was already moved, so a
-- second run only picks up old rows added since. Old tables are left untouched.
--
-- Run it from Import Center (admins) or the SQL editor:  select public.migrate_legacy_data();
-- Preview what's waiting:                                  select public.legacy_pending();

create table if not exists public.legacy_map (
  source     text not null,          -- old table name
  old_id     uuid not null,
  new_id     uuid,                   -- null when the row was skipped on purpose
  note       text,
  created_at timestamptz not null default now(),
  primary key (source, old_id)
);
alter table public.legacy_map enable row level security;
drop policy if exists admin_all on public.legacy_map;
create policy admin_all on public.legacy_map for all to authenticated using (is_admin()) with check (is_admin());

-- Nigerian numbers to +234… (same rules as normalizePhone in src/lib/people.js).
-- Anything that doesn't fit is kept as typed so nothing is lost.
create or replace function public.legacy_phone(raw text)
returns text language sql immutable as $$
  select case
    when d is null or d = '' then null
    when d ~ '^\+\d{8,15}$' then d
    when d ~ '^00\d{8,15}$' then '+' || substr(d, 3)
    when d ~ '^2340[789]\d{9}$' then '+234' || substr(d, 5)
    when d ~ '^234[789]\d{9}$' then '+' || d
    when d ~ '^0[789]\d{9}$' then '+234' || substr(d, 2)
    when d ~ '^[789]\d{9}$' then '+234' || d
    else trim(raw)
  end
  from (select regexp_replace(coalesce(raw, ''), '[^\d+]', '', 'g') as d) x
$$;

-- How many old rows have not been moved yet.
create or replace function public.legacy_pending()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'workers',       (select count(*) from workers w       where not exists (select 1 from legacy_map m where m.source = 'workers'       and m.old_id = w.id)),
    'bin_items',     (select count(*) from bin_items b     where not exists (select 1 from legacy_map m where m.source = 'bin_items'     and m.old_id = b.id)),
    'bin_entries',   (select count(*) from bin_entries e   where not exists (select 1 from legacy_map m where m.source = 'bin_entries'   and m.old_id = e.id)),
    'raw_materials', (select count(*) from raw_materials r where not exists (select 1 from legacy_map m where m.source = 'raw_materials' and m.old_id = r.id)),
    'moved',         (select count(*) from legacy_map)
  )
$$;

create or replace function public.migrate_legacy_data()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rep jsonb := jsonb_build_object(
    'staff_created', 0, 'staff_matched', 0,
    'items_created', 0, 'items_matched', 0,
    'opening_moves', 0, 'issues', 0, 'adjustments', 0,
    'entries_skipped', 0, 'attendance_relinked', 0, 'hourly_relinked', 0,
    'notes', '[]'::jsonb);
  r record;
  e record;
  v_id uuid;
  v_team uuid;
  v_store uuid;
  v_supplier uuid;
  v_staff uuid;
  v_code_n int;
  v_issued numeric;
  v_open numeric;
  v_first date;
  v_bal numeric;
  v_target numeric;
  v_cat text;
  v_unit text;
  v_n int;
  new_items uuid[] := '{}';
  bin_targets jsonb := '{}'::jsonb;   -- new item id -> old current_stock
begin
  -- Admins only when called from the app. From the SQL editor there is no user, which is allowed.
  if auth.uid() is not null and not is_admin() then
    raise exception 'Only an administrator can move old data' using errcode = '42501';
  end if;

  -- One run at a time.
  perform pg_advisory_xact_lock(hashtext('migrate_legacy_data'));

  ---------------------------------------------------------------- workers -> staff
  for r in
    select w.* from workers w
    where not exists (select 1 from legacy_map m where m.source = 'workers' and m.old_id = w.id)
    order by w.created_at
  loop
    -- Same person already in staff? Match on employee code.
    v_id := null;
    if nullif(trim(r.employee_id), '') is not null then
      select id into v_id from staff where lower(staff_code) = lower(trim(r.employee_id));
    end if;

    if v_id is not null then
      rep := jsonb_set(rep, '{staff_matched}', to_jsonb((rep->>'staff_matched')::int + 1));
    else
      select id into v_team from teams where lower(name) = lower(trim(r.team)) limit 1;
      insert into staff (staff_code, full_name, phone, department, position, team_id, status, hire_date, notes)
      values (
        nullif(trim(r.employee_id), ''),
        trim(r.name),
        public.legacy_phone(r.phone),
        case r.department
          when 'cutting' then 'cutting' when 'sewing' then 'sewing' when 'finishing' then 'finishing'
          when 'packaging' then 'packaging_qc' when 'quality' then 'packaging_qc' when 'warehouse' then 'store'
        end,
        nullif(initcap(replace(coalesce(r.role, ''), '_', ' ')), ''),
        v_team,
        case r.status when 'terminated' then 'inactive' when 'on_leave' then 'on_leave' else 'active' end,
        r.hire_date,
        nullif(concat_ws('; ',
          case when v_team is null and nullif(trim(r.team), '') is not null then 'Old team: ' || trim(r.team) end,
          case when nullif(r.shift, '') is not null then 'Old shift: ' || r.shift end,
          'Moved from old Workers list'), '')
      )
      returning id into v_id;
      rep := jsonb_set(rep, '{staff_created}', to_jsonb((rep->>'staff_created')::int + 1));
    end if;
    insert into legacy_map (source, old_id, new_id) values ('workers', r.id, v_id);
  end loop;

  -- Re-point old attendance and hourly rows at the staff record (worker_id is text).
  update attendance a set worker_id = m.new_id::text
  from legacy_map m
  where m.source = 'workers' and m.new_id is not null and a.worker_id = m.old_id::text;
  get diagnostics v_n = row_count;
  rep := jsonb_set(rep, '{attendance_relinked}', to_jsonb(v_n));

  update hourly_progress h set worker_id = m.new_id::text
  from legacy_map m
  where m.source = 'workers' and m.new_id is not null and h.worker_id = m.old_id::text;
  get diagnostics v_n = row_count;
  rep := jsonb_set(rep, '{hourly_relinked}', to_jsonb(v_n));

  -- Next free ST-### code.
  select coalesce(max((substring(code from '^ST-(\d+)$'))::int), 0) into v_code_n
  from store_items where code ~ '^ST-\d+$';

  ---------------------------------------------------------------- bin_items -> store_items
  for r in
    select b.* from bin_items b
    where not exists (select 1 from legacy_map m where m.source = 'bin_items' and m.old_id = b.id)
    order by b.created_at
  loop
    select id into v_store from stores where name = r.store;
    select id into v_id from store_items
      where lower(name) = lower(trim(r.name)) and store_id is not distinct from v_store limit 1;

    if v_id is not null then
      -- Already set up in the new store: don't add stock twice.
      rep := jsonb_set(rep, '{items_matched}', to_jsonb((rep->>'items_matched')::int + 1));
      insert into legacy_map (source, old_id, new_id, note) values ('bin_items', r.id, v_id, 'matched existing item');
      continue;
    end if;

    v_cat := case
      when r.category in ('thread','zip','elastic','needle','fabric','other') then r.category
      when r.category in ('tape','chalk','pencil','pin') then 'tools'
      else 'other' end;
    v_unit := case r.unit when 'meters' then 'metres' when null then 'pcs' else coalesce(r.unit, 'pcs') end;
    v_code_n := v_code_n + 1;

    insert into store_items (code, name, category, unit, store_id, reorder_level, notes)
    values ('ST-' || lpad(v_code_n::text, 3, '0'), trim(r.name), v_cat, v_unit, v_store,
            greatest(coalesce(r.reorder_level, 0), 0),
            case when r.category in ('tape','chalk','pencil','pin') then 'Old category: ' || r.category end)
    returning id into v_id;
    new_items := new_items || v_id;
    bin_targets := bin_targets || jsonb_build_object(v_id::text, greatest(coalesce(r.current_stock, 0), 0));
    rep := jsonb_set(rep, '{items_created}', to_jsonb((rep->>'items_created')::int + 1));
    insert into legacy_map (source, old_id, new_id) values ('bin_items', r.id, v_id);

    -- Opening stock, dated on or before the first old issue.
    select min(date), coalesce(sum(quantity_issued), 0) into v_first, v_issued
    from bin_entries
    where (item_id = r.id::text or (item_id is null and lower(item_name) = lower(r.name) and store is not distinct from r.store))
      and coalesce(quantity_issued, 0) > 0;
    v_first := least(coalesce(v_first, r.created_at::date), r.created_at::date);
    v_open := greatest(coalesce(r.opening_stock, 0), 0);

    if v_open > 0 then
      insert into stock_moves (item_id, move_date, kind, quantity, reference, notes)
      values (v_id, v_first, 'opening', v_open, 'Old Bin Book', 'Moved from old Bin Book');
      rep := jsonb_set(rep, '{opening_moves}', to_jsonb((rep->>'opening_moves')::int + 1));
    end if;

    -- More was issued than the opening stock: old records missed some receipts.
    if v_issued > v_open then
      insert into stock_moves (item_id, move_date, kind, quantity, reference, notes)
      values (v_id, v_first, 'adjusted', v_issued - v_open, 'Old Bin Book',
              'Balance correction: old records issued more than the opening stock (receipts not recorded)');
      rep := jsonb_set(rep, '{adjustments}', to_jsonb((rep->>'adjustments')::int + 1));
    end if;
  end loop;

  ---------------------------------------------------------------- bin_entries -> issued moves
  for e in
    select x.* from bin_entries x
    where not exists (select 1 from legacy_map m where m.source = 'bin_entries' and m.old_id = x.id)
    order by x.date, x.created_at
  loop
    -- Find the old item (by id, else by name + store), then its new id.
    select m.new_id into v_id
    from bin_items b join legacy_map m on m.source = 'bin_items' and m.old_id = b.id
    where (e.item_id is not null and b.id::text = e.item_id)
       or (e.item_id is null and lower(b.name) = lower(e.item_name) and b.store is not distinct from e.store)
    limit 1;

    if v_id is null or coalesce(e.quantity_issued, 0) <= 0 then
      insert into legacy_map (source, old_id, new_id, note)
      values ('bin_entries', e.id, null, case when v_id is null then 'item not found' else 'zero quantity' end);
      rep := jsonb_set(rep, '{entries_skipped}', to_jsonb((rep->>'entries_skipped')::int + 1));
      continue;
    end if;

    -- Only replay history for items this run created. Entries for an item that
    -- was matched to an existing one were already counted in its stock.
    if not (v_id = any(new_items)) then
      insert into legacy_map (source, old_id, new_id, note) values ('bin_entries', e.id, null, 'item already in new store');
      rep := jsonb_set(rep, '{entries_skipped}', to_jsonb((rep->>'entries_skipped')::int + 1));
      continue;
    end if;

    v_staff := null; v_team := null;
    select id into v_staff from staff where lower(full_name) = lower(trim(e.issued_to)) limit 1;
    if v_staff is null then
      select id into v_team from teams where lower(name) = lower(trim(e.issued_to)) limit 1;
    end if;

    begin
      insert into stock_moves (item_id, move_date, kind, quantity, issued_to_staff_id, issued_to_team_id, issued_to, reference, notes)
      values (v_id, e.date, 'issued', e.quantity_issued, v_staff, v_team,
              case when v_staff is null and v_team is null then nullif(trim(e.issued_to), '') end,
              'Old Bin Book', e.notes)
      returning id into v_staff;   -- reuse var for the new move id
      insert into legacy_map (source, old_id, new_id) values ('bin_entries', e.id, v_staff);
      rep := jsonb_set(rep, '{issues}', to_jsonb((rep->>'issues')::int + 1));
    exception when others then
      insert into legacy_map (source, old_id, new_id, note) values ('bin_entries', e.id, null, sqlerrm);
      rep := jsonb_set(rep, '{entries_skipped}', to_jsonb((rep->>'entries_skipped')::int + 1));
      rep := jsonb_set(rep, '{notes}', (rep->'notes') || to_jsonb(e.item_name || ' on ' || e.date || ': ' || sqlerrm));
    end;
  end loop;

  -- Match each new item to the old Bin Book's "current stock" (the count people kept up to date).
  for r in select key::uuid as item_id, value::numeric as target from jsonb_each_text(bin_targets) loop
    select coalesce(sum(delta), 0) into v_bal from stock_moves where item_id = r.item_id;
    if r.target <> v_bal then
      insert into stock_moves (item_id, move_date, kind, quantity, reference, notes)
      values (r.item_id, current_date, 'adjusted', r.target - v_bal, 'Old Bin Book',
              'Balance correction: matched the old Bin Book current stock');
      rep := jsonb_set(rep, '{adjustments}', to_jsonb((rep->>'adjustments')::int + 1));
    end if;
  end loop;

  ---------------------------------------------------------------- raw_materials -> store_items
  for r in
    select x.* from raw_materials x
    where not exists (select 1 from legacy_map m where m.source = 'raw_materials' and m.old_id = x.id)
    order by x.created_at
  loop
    select id into v_id from store_items
      where category = 'fabric' and lower(name) = lower(trim(r.fabric_type))
        and lower(coalesce(color, '')) = lower(coalesce(trim(r.color), '')) limit 1;
    if v_id is not null then
      rep := jsonb_set(rep, '{items_matched}', to_jsonb((rep->>'items_matched')::int + 1));
      insert into legacy_map (source, old_id, new_id, note) values ('raw_materials', r.id, v_id, 'matched existing item');
      continue;
    end if;

    select id into v_supplier from suppliers where lower(name) = lower(trim(r.supplier)) limit 1;
    v_code_n := v_code_n + 1;
    insert into store_items (code, name, category, unit, color, reorder_level, unit_cost, supplier_id, notes)
    values ('ST-' || lpad(v_code_n::text, 3, '0'), trim(r.fabric_type), 'fabric',
            case r.unit when 'meters' then 'metres' else coalesce(r.unit, 'metres') end,
            nullif(trim(r.color), ''),
            greatest(coalesce(r.reorder_level, 0), 0), greatest(coalesce(r.cost_per_unit, 0), 0), v_supplier,
            nullif(concat_ws('; ',
              case when r.gsm is not null then 'GSM ' || r.gsm end,
              case when nullif(r.batch_number, '') is not null then 'Batch ' || r.batch_number end,
              case when nullif(r.warehouse_location, '') is not null then 'Location ' || r.warehouse_location end,
              case when v_supplier is null and nullif(trim(r.supplier), '') is not null then 'Supplier ' || trim(r.supplier) end
            ), ''))
    returning id into v_id;
    rep := jsonb_set(rep, '{items_created}', to_jsonb((rep->>'items_created')::int + 1));
    insert into legacy_map (source, old_id, new_id) values ('raw_materials', r.id, v_id);

    if coalesce(r.quantity, 0) > 0 then
      insert into stock_moves (item_id, move_date, kind, quantity, unit_cost, reference, notes)
      values (v_id, coalesce(r.updated_at, r.created_at)::date, 'opening', r.quantity,
              nullif(greatest(coalesce(r.cost_per_unit, 0), 0), 0), 'Old Raw Materials', 'Moved from old Raw Materials');
      rep := jsonb_set(rep, '{opening_moves}', to_jsonb((rep->>'opening_moves')::int + 1));
    end if;
  end loop;

  return rep;
end $$;

revoke all on function public.migrate_legacy_data() from public, anon;
revoke all on function public.legacy_pending() from public, anon;
grant execute on function public.migrate_legacy_data() to authenticated;
grant execute on function public.legacy_pending() to authenticated;
