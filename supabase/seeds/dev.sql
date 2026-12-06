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
