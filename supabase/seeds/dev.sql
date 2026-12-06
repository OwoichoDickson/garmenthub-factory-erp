-- Local development only: a few demo staff so the screens have something to show.
-- Not applied to a cloud project unless you push seeds explicitly.
insert into public.staff (staff_code, full_name, phone, email, team_id, department, position,
                          daily_goal_points, weekly_goal_points, whatsapp_opt_in)
select d.code, d.name, d.phone, d.email, t.id, d.dept, d.pos, d.daily, d.daily * 6, d.wa
from (values
  ('DEMO-001', 'Ada Okafor',      '+2348000000001', 'ada.demo@example.com',    'Team A', 'sewing',    'Machinist',     300, true),
  ('DEMO-002', 'Emeka Nwosu',     '+2348000000002', 'emeka.demo@example.com',  'Team A', 'sewing',    'Machinist',     300, true),
  ('DEMO-003', 'Ngozi Eze',       '+2348000000003', null,                      'Team A', 'finishing', 'Finisher',      250, false),
  ('DEMO-004', 'Chidi Okeke',     '+2348000000004', 'chidi.demo@example.com',  'Team B', 'sewing',    'Team lead',     320, true),
  ('DEMO-005', 'Amaka Obi',       '+2348000000005', 'amaka.demo@example.com',  'Team B', 'cutting',   'Cutter',        280, true),
  ('DEMO-006', 'Ifeanyi Udeh',    null,             'ifeanyi.demo@example.com','Team C', 'ironing',   'Presser',       260, false)
) as d(code, name, phone, email, team, dept, pos, daily, wa)
join public.teams t on t.name = d.team
on conflict (staff_code) do nothing;

update public.teams set lead_id = (select id from public.staff where staff_code = 'DEMO-004')
where name = 'Team B' and lead_id is null;

-- Demo orders (local only)
insert into public.orders (order_number, customer_name, received_date, due_date, status, priority)
values
  ('ORD-2026-001', 'Demo Secondary School', current_date - 6, current_date + 8, 'in_production', 'normal'),
  ('ORD-2026-002', 'Demo Primary School',   current_date - 4, current_date + 2, 'in_production', 'high')
on conflict (order_number) do nothing;

insert into public.order_lines (order_id, product_id, quantity)
select o.id, p.id, x.qty
from (values ('ORD-2026-001', 'Shirt', 200), ('ORD-2026-001', 'Skirt', 150), ('ORD-2026-002', 'Short & Trouser', 120)) as x(ord, product, qty)
join public.orders o on o.order_number = x.ord
join public.products p on p.name = x.product
on conflict (order_id, product_id) do nothing;

-- Shirts split between Team A (120) and Team B (80)
insert into public.order_line_teams (order_line_id, team_id, quantity)
select l.id, t.id, x.qty
from (values ('Team A', 120), ('Team B', 80)) as x(team, qty)
join public.teams t on t.name = x.team
join public.order_lines l on l.product_id = (select id from public.products where name = 'Shirt')
  and l.order_id = (select id from public.orders where order_number = 'ORD-2026-001')
on conflict (order_line_id, team_id) do nothing;

-- Demo work over the last 4 days: each demo staff member works a few tasks per day.
insert into public.work_logs (work_date, slot, staff_id, order_line_id, operation_id, quantity)
select current_date - d.n,
       (array['09:00','12:00','15:00','18:00'])[1 + ((s.rn + o.sort_order + d.n) % 4)],
       s.id, l.id, o.id,
       8 + ((s.rn * 7 + o.sort_order * 5 + d.n * 3) % 15)
from (select id, row_number() over (order by staff_code) as rn from public.staff where staff_code like 'DEMO-%') s
cross join generate_series(0, 3) as d(n)
join public.order_lines l on true
join public.orders ord on ord.id = l.order_id and ord.order_number in ('ORD-2026-001', 'ORD-2026-002')
join public.operations o on o.product_id = l.product_id
where (s.rn + o.sort_order + d.n) % 3 = 0          -- spread tasks around
  and not (o.name = 'Serging' and l.product_id = (select id from public.products where name = 'Shirt') and d.n < 2) -- make shirt serging lag
  and not exists (select 1 from public.work_logs where staff_id = s.id and work_date = current_date - d.n);
