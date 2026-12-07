-- Phase 3: store inventory.
-- Every change to stock is a row in stock_moves (opening, received, issued,
-- returned, adjusted). Stock on hand is always the sum of an item's moves, so
-- levels can never drift from the history.

create table if not exists public.stores (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.stores (name, sort_order) values ('Store A', 1), ('Store B', 2)
on conflict (name) do nothing;

create table if not exists public.store_items (
  id             uuid primary key default gen_random_uuid(),
  code           text unique,
  name           text not null,
  category       text not null default 'other'
                 check (category in ('fabric','thread','zip','button','elastic','interlining','label','badge','packaging','needle','tools','other')),
  unit           text not null default 'pcs'
                 check (unit in ('pcs','metres','yards','kg','rolls','cones','boxes','packets','dozens')),
  store_id       uuid references public.stores(id) on delete set null,
  reorder_level  numeric not null default 0 check (reorder_level >= 0),
  unit_cost      numeric not null default 0 check (unit_cost >= 0),
  supplier_id    uuid references public.suppliers(id) on delete set null,
  color          text,
  notes          text,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists store_items_store_idx on public.store_items(store_id);

create table if not exists public.stock_moves (
  id                  uuid primary key default gen_random_uuid(),
  item_id             uuid not null references public.store_items(id) on delete cascade,
  move_date           date not null default current_date,
  kind                text not null check (kind in ('opening','received','issued','returned','adjusted')),
  -- Always positive except for 'adjusted', which may be either sign.
  quantity            numeric not null,
  delta               numeric generated always as (case when kind = 'issued' then -quantity else quantity end) stored,
  unit_cost           numeric check (unit_cost >= 0),
  reference           text,          -- waybill / invoice / requisition number
  supplier_id         uuid references public.suppliers(id) on delete set null,
  issued_to_team_id   uuid references public.teams(id) on delete set null,
  issued_to_staff_id  uuid references public.staff(id) on delete set null,
  issued_to           text,          -- free text when not a team/person (e.g. "Cutting room")
  order_id            uuid references public.orders(id) on delete set null,
  notes               text,
  recorded_by         uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint stock_moves_qty check ((kind = 'adjusted' and quantity <> 0) or (kind <> 'adjusted' and quantity > 0))
);
create index if not exists stock_moves_item_idx on public.stock_moves(item_id, move_date);
create index if not exists stock_moves_date_idx on public.stock_moves(move_date);
create unique index if not exists stock_moves_one_opening on public.stock_moves(item_id) where kind = 'opening';

-- Block moves that would take stock below zero. Locks the item row so two
-- issues at the same moment cannot both pass the check.
create or replace function public.stock_moves_guard()
returns trigger language plpgsql as $$
declare
  bal numeric;
  item_name text;
  item_unit text;
  new_delta numeric := case when new.kind = 'issued' then -new.quantity else new.quantity end;
begin
  select name, unit into item_name, item_unit from public.store_items where id = new.item_id for update;
  if new_delta < 0 then
    select coalesce(sum(delta), 0) into bal from public.stock_moves where item_id = new.item_id;
    if bal + new_delta < 0 then
      raise exception 'Not enough % in stock: % % on hand, % requested', item_name, bal, item_unit, abs(new_delta)
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists stock_moves_guard on public.stock_moves;
create trigger stock_moves_guard before insert on public.stock_moves
for each row execute function public.stock_moves_guard();

-- Deleting a receipt must not leave later issues with negative stock.
create or replace function public.stock_moves_guard_delete()
returns trigger language plpgsql as $$
declare bal numeric;
begin
  if old.delta > 0 then
    perform 1 from public.store_items where id = old.item_id for update;
    select coalesce(sum(delta), 0) into bal from public.stock_moves where item_id = old.item_id;
    if bal - old.delta < 0 then
      raise exception 'Cannot remove this entry: stock would fall below zero (% on hand)', bal using errcode = 'P0001';
    end if;
  end if;
  return old;
end $$;

drop trigger if exists stock_moves_guard_delete on public.stock_moves;
create trigger stock_moves_guard_delete before delete on public.stock_moves
for each row execute function public.stock_moves_guard_delete();

drop trigger if exists store_items_updated_at on public.store_items;
create trigger store_items_updated_at before update on public.store_items
for each row execute function public.set_updated_at();

-- Current level per item.
create or replace view public.store_stock with (security_invoker = true) as
select
  i.id as item_id,
  coalesce(sum(m.delta), 0)                                            as on_hand,
  coalesce(sum(m.quantity) filter (where m.kind = 'opening'), 0)       as opening,
  coalesce(sum(m.quantity) filter (where m.kind in ('received','returned')), 0) as total_in,
  coalesce(sum(m.quantity) filter (where m.kind = 'issued'), 0)        as total_issued,
  coalesce(sum(m.quantity) filter (where m.kind = 'adjusted'), 0)      as total_adjusted,
  max(m.move_date)                                                     as last_move
from public.store_items i
left join public.stock_moves m on m.item_id = i.id
group by i.id;

-- ---------- RLS ----------
alter table public.stores      enable row level security;
alter table public.store_items enable row level security;
alter table public.stock_moves enable row level security;

drop policy if exists read_all on public.stores;
create policy read_all on public.stores for select to authenticated using (true);
drop policy if exists admin_write on public.stores;
create policy admin_write on public.stores for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists read_all on public.store_items;
create policy read_all on public.store_items for select to authenticated using (true);
drop policy if exists store_write on public.store_items;
create policy store_write on public.store_items for all to authenticated
  using (public.is_admin() or public.has_any_role(array['storekeeper']))
  with check (public.is_admin() or public.has_any_role(array['storekeeper']));

drop policy if exists read_all on public.stock_moves;
create policy read_all on public.stock_moves for select to authenticated using (true);
drop policy if exists store_insert on public.stock_moves;
create policy store_insert on public.stock_moves for insert to authenticated
  with check (public.is_admin() or public.has_any_role(array['storekeeper']));
-- Moves are a ledger: no edits. Mistakes are corrected by deleting a recent
-- entry (the person who made it, within a day) or with an adjustment.
drop policy if exists store_delete on public.stock_moves;
create policy store_delete on public.stock_moves for delete to authenticated
  using (public.is_admin() or (recorded_by = auth.uid() and created_at > now() - interval '1 day'));

-- Save several moves (one receipt / requisition) in a single transaction:
-- either every line is saved or none is. Runs as the caller, so RLS applies.
create or replace function public.record_stock_moves(moves jsonb)
returns setof public.stock_moves
language plpgsql security invoker set search_path = public as $$
declare m jsonb; r public.stock_moves;
begin
  for m in select value from jsonb_array_elements(moves) loop
    insert into public.stock_moves (item_id, move_date, kind, quantity, unit_cost, reference, supplier_id,
                                    issued_to_team_id, issued_to_staff_id, issued_to, order_id, notes)
    values ((m->>'item_id')::uuid, coalesce((m->>'move_date')::date, current_date), m->>'kind', (m->>'quantity')::numeric,
            nullif(m->>'unit_cost', '')::numeric, nullif(m->>'reference', ''), nullif(m->>'supplier_id', '')::uuid,
            nullif(m->>'issued_to_team_id', '')::uuid, nullif(m->>'issued_to_staff_id', '')::uuid, nullif(m->>'issued_to', ''),
            nullif(m->>'order_id', '')::uuid, nullif(m->>'notes', ''))
    returning * into r;
    return next r;
  end loop;
end $$;

revoke all on function public.record_stock_moves(jsonb) from public, anon;
grant execute on function public.record_stock_moves(jsonb) to authenticated;
