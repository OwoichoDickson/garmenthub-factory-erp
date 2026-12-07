import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Crown, Gauge, Layers, Target, UserCheck } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadCatalog, loadOrders, loadPeople, loadWorkLogs } from '../../api/production'
import { Avatar, Badge, Card, CardHeader, EmptyState, Progress, Spinner, Stat, Tabs, cx } from '../../ui'
import { fmtDay, isOpenOrder, isoDate, lineProgress, pctTone, startOfWeek } from '../../lib/production'
import { num } from '../../lib/format'

export default function TeamBoard() {
  const { id } = useParams()
  const [period, setPeriod] = useState('today')
  const today = isoDate()
  const weekStart = isoDate(startOfWeek())
  const q = useQuery(async () => {
    const [catalog, people, orders, logs] = await Promise.all([
      loadCatalog(), loadPeople(), loadOrders({ openOnly: true }), loadWorkLogs({ teamId: id, from: weekStart, to: today }),
    ])
    return { catalog, people, orders, logs }
  }, [id, today])

  const m = useMemo(() => {
    if (!q.data) return null
    const { catalog, people, orders, logs } = q.data
    const team = people.teamById[id]
    if (!team) return { team: null }
    const members = people.staff.filter((s) => s.team_id === id && s.status !== 'inactive')
    const inPeriod = logs.filter((l) => (period === 'today' ? l.work_date === today : true))
    const byStaff = {}
    for (const l of inPeriod) {
      const x = (byStaff[l.staff_id] ||= { quantity: 0, points: 0, ops: {} })
      x.quantity += l.quantity; x.points += l.points
      x.ops[l.operation_id] = (x.ops[l.operation_id] || 0) + l.quantity
    }
    // Everything logged for this team counts, including by people who have since moved team.
    const points = inPeriod.reduce((s, l) => s + l.points, 0)
    const pieces = inPeriod.reduce((s, l) => s + l.quantity, 0)
    const goal = (period === 'today' ? team.daily_goal_points : team.weekly_goal_points) || 0
    const rows = members.map((p) => {
      const x = byStaff[p.id] || { quantity: 0, points: 0, ops: {} }
      const topOp = Object.entries(x.ops).sort((a, b) => b[1] - a[1])[0]
      return { p, ...x, share: points ? Math.round((x.points / points) * 100) : 0, topOp: topOp ? catalog.operations.find((o) => o.id === topOp[0]) : null }
    }).sort((a, b) => b.points - a.points)

    // Team targets from order splits
    const orderById = Object.fromEntries(orders.orders.map((o) => [o.id, o]))
    const targets = orders.splits.filter((s) => s.team_id === id).map((s) => {
      const line = orders.lines.find((l) => l.id === s.order_line_id)
      const order = orderById[line?.order_id]
      if (!line || !isOpenOrder(order)) return null
      return { order, product: catalog.productById[line.product_id], prog: lineProgress(line, catalog.activeOps(line.product_id), orders.progress, { teamId: id, target: s.quantity }) }
    }).filter(Boolean)

    return { team, lead: people.staffById[team.lead_id], rows, points, pieces, goal, logged: rows.filter((r) => r.points > 0).length, targets }
  }, [q.data, period, id, today])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load the team" text={q.error.message} /></Card>
  if (!m.team) return <Card><EmptyState title="Team not found" /></Card>

  const pct = m.goal ? Math.round((m.points / m.goal) * 100) : 0
  const left = Math.max(0, m.goal - m.points)
  return (
    <div className="fade-in">
      <Link to="/teams" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />All teams</Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl text-xl font-bold text-white" style={{ background: m.team.color }}>{m.team.name.replace(/^Team\s+/i, '').slice(0, 2)}</span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">{m.team.name}</h1>
            <p className="flex items-center gap-1.5 text-sm text-ink-3">{m.rows.length} members{m.lead && <> · <Crown size={13} className="text-warn" /> {m.lead.full_name}</>}</p>
          </div>
        </div>
        <Tabs value={period} onChange={setPeriod} tabs={[{ value: 'today', label: 'Today' }, { value: 'week', label: `This week (from ${fmtDay(weekStart)})` }]} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[13px] font-medium text-ink-3">Team points</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{num(m.points)}{m.goal > 0 && <span className="text-sm font-medium text-ink-3"> / {num(m.goal)}</span>}</p>
          {m.goal > 0 ? (
            <>
              <Progress value={pct} tone={pctTone(pct)} className="mt-3" />
              <p className="mt-1.5 text-xs text-ink-3">{pct}% of the {period === 'today' ? 'daily' : 'weekly'} goal{left ? ` · ${num(left)} to go` : ' · reached'}</p>
            </>
          ) : <p className="mt-3 text-xs text-ink-3">No goal set. Set one on the Teams page.</p>}
        </Card>
        <Stat label="Pieces" value={num(m.pieces)} icon={Layers} />
        <Stat label="Members with work logged" value={`${m.logged} / ${m.rows.length}`} icon={UserCheck} tone={m.logged === m.rows.length ? 'good' : 'warn'} />
        <Stat label="Average per member" value={`${num(m.rows.length ? Math.round(m.points / m.rows.length) : 0)} pts`} icon={Gauge} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Members" subtitle="What each person has added to the team goal" />
          {m.rows.length === 0 ? <EmptyState title="No members" text="Add people to this team from the Teams page." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-5 [&>th]:py-2.5 [&>th]:font-medium">
                    <th>Name</th><th className="text-right">Pieces</th><th className="text-right">Points</th><th className="w-40">Share of team</th><th className="hidden lg:table-cell">Most done</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {m.rows.map((r) => (
                    <tr key={r.p.id} className="hover:bg-surface-2">
                      <td className="px-5 py-3">
                        <Link to={`/staff/${r.p.id}`} className="flex items-center gap-3">
                          <Avatar name={r.p.full_name} color={m.team.color} size={30} />
                          <span className="font-medium text-ink hover:text-brand">{r.p.full_name}</span>
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-ink-2">{num(r.quantity)}</td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums text-ink">{num(r.points)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2"><Progress value={r.share} tone="brand" size="sm" /><span className="w-10 text-right text-xs font-medium text-ink-2">{r.share}%</span></div>
                      </td>
                      <td className="hidden px-5 py-3 text-xs text-ink-3 lg:table-cell">{r.topOp ? `${q.data.catalog.productById[r.topOp.product_id]?.name} › ${r.topOp.name}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="h-fit">
          <CardHeader title="Team targets" subtitle="This team's share of open orders" />
          {m.targets.length === 0 ? (
            <EmptyState icon={Target} title="No team targets" text="Split an order's quantity between teams to give this team its own target." />
          ) : (
            <div className="divide-y divide-line">
              {m.targets.map((t, i) => (
                <div key={i} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <Link to={`/orders/${t.order.id}`} className="text-sm font-semibold text-ink hover:text-brand">{t.product?.name} · {t.order.order_number}</Link>
                    <Badge tone={pctTone(t.prog.pct)}>{num(t.prog.completed)} / {num(t.prog.target)}</Badge>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {t.prog.ops.map((x) => (
                      <li key={x.op.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
                        <span className={cx('truncate text-xs', t.prog.bottleneck?.op.id === x.op.id ? 'font-semibold text-bad' : 'text-ink-2')}>{x.op.name}</span>
                        <span className="text-xs tabular-nums text-ink-3">{num(x.done)}/{num(t.prog.target)}</span>
                        <Progress value={x.pct} size="sm" tone={t.prog.bottleneck?.op.id === x.op.id ? 'bad' : x.pct >= 100 ? 'good' : 'brand'} className="col-span-2" />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
