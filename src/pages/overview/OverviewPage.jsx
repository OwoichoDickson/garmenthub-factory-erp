import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowRight, ClipboardList, ClipboardPen, Flame, Gauge, Layers, Trophy, UserCheck } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { loadCatalog, loadOrders, loadPeople, loadStaffDaily } from '../../api/production'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Progress, Spinner, Stat, cx } from '../../ui'
import { addDays, daysLeftText, fmtDay, isOpenOrder, isoDate, pctTone } from '../../lib/production'
import { num } from '../../lib/format'
import { summarizeOrder } from '../orders/orderModel'
import { canRecord } from '../record/RecordPage'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function OverviewPage() {
  const { profile, roles } = useAuth()
  const today = isoDate()
  const from = isoDate(addDays(new Date(), -6))
  const q = useQuery(async () => {
    const [catalog, data, people, daily] = await Promise.all([loadCatalog(), loadOrders({ openOnly: true }), loadPeople(), loadStaffDaily({ from, to: today })])
    return { catalog, data, people, daily }
  }, [today])

  const m = useMemo(() => {
    if (!q.data) return null
    const { catalog, data, people, daily } = q.data
    const active = people.staff.filter((s) => s.status === 'active')
    const todayRows = daily.filter((r) => r.work_date === today)
    const byStaff = Object.fromEntries(todayRows.map((r) => [r.staff_id, r]))
    const pointsToday = todayRows.reduce((s, r) => s + r.points, 0)
    const piecesToday = todayRows.reduce((s, r) => s + r.quantity, 0)
    const goalToday = people.teams.filter((t) => t.active).reduce((s, t) => s + (t.daily_goal_points || 0), 0)

    const orders = data.orders.filter(isOpenOrder).map((o) => summarizeOrder(o, data, catalog))
    const atRisk = orders.filter((s) => ['risk', 'behind', 'overdue'].includes(s.health.key))

    // Slowest operations across open order lines (by % of target).
    const lagging = orders.flatMap((s) => s.lines.filter((l) => l.prog.bottleneck).map((l) => ({
      order: s.order, product: l.product, op: l.prog.bottleneck.op, done: l.prog.bottleneck.done, target: l.line.quantity,
      pct: Math.round((l.prog.bottleneck.done / l.line.quantity) * 100), health: s.health,
    }))).sort((a, b) => a.pct - b.pct).slice(0, 6)

    const teams = people.teams.filter((t) => t.active).map((t) => {
      const members = active.filter((p) => p.team_id === t.id)
      const points = members.reduce((s, p) => s + (byStaff[p.id]?.points || 0), 0)
      const goal = t.daily_goal_points || 0
      return { team: t, members: members.length, points, goal, pct: goal ? Math.round((points / goal) * 100) : 0 }
    }).filter((t) => t.members > 0).sort((a, b) => b.pct - a.pct || b.points - a.points)

    const people_ = active.map((p) => ({ p, points: byStaff[p.id]?.points || 0 }))
    const top = people_.filter((x) => x.points > 0).sort((a, b) => b.points - a.points).slice(0, 5)
    // Active people with nothing recorded yet today (so the recorder can catch them).
    const behind = people_.filter((x) => x.points === 0)

    const chart = Array.from({ length: 7 }, (_, i) => {
      const d = isoDate(addDays(new Date(), i - 6))
      return { day: fmtDay(d, { weekday: 'short' }), date: d, points: daily.filter((r) => r.work_date === d).reduce((s, r) => s + r.points, 0) }
    })
    return { active, pointsToday, piecesToday, goalToday, logged: todayRows.length, orders, atRisk, lagging, teams, top, behind, chart, teamById: people.teamById }
  }, [q.data, today])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load the overview" text={q.error.message} /></Card>

  const goalPct = m.goalToday ? Math.round((m.pointsToday / m.goalToday) * 100) : 0
  const name = (profile?.full_name || '').split(' ')[0]

  return (
    <div className="fade-in">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-ink-3">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{greeting()}{name ? `, ${name}` : ''}</h1>
        </div>
        <div className="flex gap-2">
          <Link to="/orders"><Button variant="secondary" icon={ClipboardList}>Orders</Button></Link>
          {canRecord(roles) && <Link to="/record"><Button icon={ClipboardPen}>Record work</Button></Link>}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[13px] font-medium text-ink-3">Factory points today</p>
              <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{num(m.pointsToday)}{m.goalToday > 0 && <span className="text-sm font-medium text-ink-3"> / {num(m.goalToday)}</span>}</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Gauge size={19} /></div>
          </div>
          <Progress value={goalPct} tone={pctTone(goalPct)} className="mt-3" />
          <p className="mt-1.5 text-xs text-ink-3">{m.goalToday ? `${goalPct}% of all team goals` : 'No team goals set yet'}</p>
        </Card>
        <Stat label="Pieces today" value={num(m.piecesToday)} hint="All tasks, all teams" icon={Layers} />
        <Stat label="Staff logged today" value={`${num(m.logged)} / ${num(m.active.length)}`} hint="Active staff with work recorded" icon={UserCheck} tone={m.logged ? 'good' : 'warn'} />
        <Stat label="Orders behind or at risk" value={num(m.atRisk.length)} hint={`${num(m.orders.length)} open orders`} icon={AlertTriangle} tone={m.atRisk.length ? 'bad' : 'good'} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* Orders */}
        <Card className="xl:col-span-2">
          <CardHeader title="Open orders" subtitle="Garments completed against each order" actions={<Link to="/orders" className="flex items-center gap-1 text-sm font-medium text-brand hover:underline">All orders <ArrowRight size={14} /></Link>} />
          {m.orders.length === 0 ? <EmptyState icon={ClipboardList} title="No open orders" text="Create an order to start tracking progress against it." /> : (
            <ul className="divide-y divide-line">
              {m.orders.slice(0, 6).map((s) => (
                <li key={s.order.id}>
                  <Link to={`/orders/${s.order.id}`} className="block px-5 py-3.5 transition hover:bg-surface-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{s.order.customer_name} <span className="font-normal text-ink-3">· {s.order.order_number}</span></p>
                        <p className="text-xs text-ink-3">{s.lines.map((l) => `${num(l.line.quantity)} ${l.product?.name}`).join(' · ')}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ink-3">{daysLeftText(s.health.daysLeft)}</span>
                        <Badge tone={s.health.tone} dot>{s.health.label}</Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <Progress value={s.pct} tone={s.health.tone === 'neutral' ? 'brand' : s.health.tone} size="sm" />
                      <span className="w-24 text-right text-xs tabular-nums text-ink-2"><span className="font-semibold text-ink">{num(s.completed)}</span> / {num(s.totalQty)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Lagging */}
        <Card>
          <CardHeader title="Where we're lagging" subtitle="Slowest step on each open order" />
          {m.lagging.length === 0 ? <EmptyState icon={Flame} title="Nothing lagging" text="No open order has a step falling behind." /> : (
            <ul className="divide-y divide-line">
              {m.lagging.map((x, i) => (
                <li key={i} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-ink">{x.product?.name} › {x.op.name}</p>
                    <span className={cx('text-sm font-semibold tabular-nums', x.pct < 50 ? 'text-bad' : 'text-warn')}>{x.pct}%</span>
                  </div>
                  <Progress value={x.pct} tone={x.pct < 50 ? 'bad' : 'warn'} size="sm" className="mt-1.5" />
                  <p className="mt-1 text-xs text-ink-3">{num(x.done)} / {num(x.target)} · {x.order.order_number} · due {fmtDay(x.order.due_date)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Teams today */}
        <Card>
          <CardHeader title="Teams today" subtitle="Points against each team's daily goal" actions={<Link to="/teams" className="text-sm font-medium text-brand hover:underline">Teams</Link>} />
          {m.teams.length === 0 ? <EmptyState title="No teams with members" /> : (
            <ul className="divide-y divide-line">
              {m.teams.map((t) => (
                <li key={t.team.id}>
                  <Link to={`/teams/${t.team.id}`} className="block px-5 py-3 transition hover:bg-surface-2">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2 font-medium text-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: t.team.color }} />{t.team.name}</span>
                      <span className="tabular-nums text-ink-2"><span className="font-semibold text-ink">{num(t.points)}</span>{t.goal ? ` / ${num(t.goal)}` : ' pts'}</span>
                    </div>
                    <Progress value={t.pct} tone={pctTone(t.pct)} size="sm" className="mt-1.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Top performers */}
        <Card>
          <CardHeader title="Top performers today" subtitle="By difficulty points" />
          {m.top.length === 0 ? <EmptyState icon={Trophy} title="No work logged today yet" /> : (
            <ul className="divide-y divide-line">
              {m.top.map((x, i) => (
                <li key={x.p.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className={cx('w-5 text-center text-sm font-bold', i === 0 ? 'text-warn' : 'text-ink-3')}>{i + 1}</span>
                  <Avatar name={x.p.full_name} color={m.teamById[x.p.team_id]?.color} size={30} />
                  <Link to={`/staff/${x.p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:text-brand">{x.p.full_name}</Link>
                  <span className="text-sm font-semibold text-ink">{num(x.points)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Needs attention */}
        <Card>
          <CardHeader title="Nothing recorded yet" subtitle={m.behind.length ? `${num(m.behind.length)} active ${m.behind.length === 1 ? 'person' : 'people'} with no work logged today` : 'Today'} />
          {m.behind.length === 0 ? <EmptyState icon={UserCheck} title="Everyone has work recorded today" /> : (
            <ul className="max-h-[320px] divide-y divide-line overflow-y-auto">
              {m.behind.map((x) => (
                <li key={x.p.id} className="flex items-center gap-3 px-5 py-2.5">
                  <Avatar name={x.p.full_name} color={m.teamById[x.p.team_id]?.color} size={30} />
                  <Link to={`/staff/${x.p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:text-brand">{x.p.full_name}</Link>
                  <span className="text-xs text-ink-3">{m.teamById[x.p.team_id]?.name || 'No team'}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Week chart */}
        <Card className="xl:col-span-3">
          <CardHeader title="Factory points, last 7 days" />
          <div className="h-64 px-2 py-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m.chart} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} width={48} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 12 }} />
                <Tooltip cursor={{ fill: 'rgb(var(--surface-3))' }} contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, color: 'rgb(var(--ink))' }}
                  formatter={(v) => [`${num(v)} pts`, 'Points']} labelFormatter={(_, p) => (p?.[0] ? fmtDay(p[0].payload.date, { weekday: 'long', day: 'numeric', month: 'short' }) : '')} />
                <Bar dataKey="points" fill="rgb(var(--brand))" radius={[6, 6, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  )
}
