-- Local demo data for the store (Phase 3). Not for production.
do $$
declare
  sa uuid := (select id from public.stores where name = 'Store A');
  sb uuid := (select id from public.stores where name = 'Store B');
  team_a uuid := (select id from public.teams where name = 'Team A');
  team_b uuid := (select id from public.teams where name = 'Team B');
  ord1 uuid := (select id from public.orders where order_number = 'ORD-2026-001');
  it record;
begin
  if exists (select 1 from public.store_items) then return; end if;

  insert into public.store_items (code, name, category, unit, store_id, reorder_level, unit_cost, color) values
    ('ST-001', 'White poplin fabric',      'fabric',      'metres',  sa, 200, 1800, 'White'),
    ('ST-002', 'Navy gabardine fabric',    'fabric',      'metres',  sa, 150, 2400, 'Navy'),
    ('ST-003', 'Polyester thread, white',  'thread',      'cones',   sb,  20,  950, 'White'),
    ('ST-004', 'Polyester thread, navy',   'thread',      'cones',   sb,  20,  950, 'Navy'),
    ('ST-005', 'Shirt buttons 14mm',       'button',      'packets', sb,  10, 1200, 'White'),
    ('ST-006', 'Trouser zip 7"',           'zip',         'pcs',     sb, 100,  150, 'Navy'),
    ('ST-007', 'Waistband elastic 1"',     'elastic',     'rolls',   sb,   5, 6500, null),
    ('ST-008', 'Collar interlining',       'interlining', 'metres',  sa,  50,  700, null),
    ('ST-009', 'School badges (Demo Sec)', 'badge',       'pcs',     sb, 100,  250, null),
    ('ST-010', 'Machine needles DBx1 #14', 'needle',      'packets', sb,   5, 1500, null);

  for it in select * from public.store_items where code <> 'ST-009' loop
    insert into public.stock_moves (item_id, move_date, kind, quantity, notes, recorded_by)
    values (it.id, current_date - 10, 'opening',
      case it.code when 'ST-001' then 600 when 'ST-002' then 420 when 'ST-003' then 48 when 'ST-004' then 30
                   when 'ST-005' then 25 when 'ST-006' then 300 when 'ST-007' then 8 when 'ST-008' then 120
                   else 12 end,
      'Opening count', null);
  end loop;
  -- Badges (ST-009) start with no opening count; they arrive as a receipt below.

  -- One insert per move, oldest first, so each stock check sees the moves before it.
  for it in select i.id as item_id, v.* from (values
    ('ST-001', 6, 'issued',   180::numeric, null::numeric, 'REQ-0101', team_a, null, ord1, 'Shirt cutting'),
    ('ST-001', 4, 'issued',   140,          null,          'REQ-0107', team_b, null, ord1, 'Shirt cutting'),
    ('ST-001', 3, 'received', 300,          1750,          'WB-5521',  null,   null, null, 'Delivery from supplier'),
    ('ST-003', 5, 'issued',    20,          null,          'REQ-0103', team_a, null, null, null),
    ('ST-004', 2, 'issued',    14,          null,          'REQ-0110', team_b, null, null, null),
    ('ST-005', 5, 'issued',    18,          null,          'REQ-0104', team_a, null, ord1, null),
    ('ST-006', 1, 'issued',   120,          null,          'REQ-0112', null,   'Trouser line', null, null),
    ('ST-009', 7, 'received', 400,          240,           'WB-5498',  null,   null, null, null),
    ('ST-009', 2, 'issued',   220,          null,          'REQ-0111', team_a, null, ord1, 'Badge attaching'),
    ('ST-010', 1, 'issued',     8,          null,          'REQ-0113', null,   'Maintenance', null, null),
    ('ST-007', 1, 'adjusted',  -1,          null,          'COUNT-12', null,   null, null, 'Damaged roll found during count')
  ) v(code, d, k, q, c, r, t, x, o, n)
  join public.store_items i on i.code = v.code
  order by v.d desc, v.k desc
  loop
    insert into public.stock_moves (item_id, move_date, kind, quantity, unit_cost, reference, issued_to_team_id, issued_to, order_id, notes)
    values (it.item_id, current_date - it.d, it.k, it.q, it.c, it.r, it.t, it.x, it.o, it.n);
  end loop;
end $$;
