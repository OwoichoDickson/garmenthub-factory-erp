import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, CheckCircle2, Pencil, Shirt, Trophy, TriangleAlert, Users } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { loadCatalog, loadOrders, loadPeople } from '../../api/production'
import { supabase } from '../../lib/supabase'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Progress, Spinner, Stat, Tabs, cx } from '../../ui'
import { PRIORITIES, daysLeftText, fmtDay, orderStatus, pctTone } from '../../lib/production'
import { num } from '../../lib/format'
import { summarizeOrder } from './orderModel'
import OrderDrawer from './OrderDrawer'
import { canPlanOrders } from './OrdersPage'

export default function OrderDetail() {
  const { id } = useParams()
  const { roles } = useAuth()
  const q = useQuery(async () => {
    const [catalog, data, people] = await Promise.all([loadCatalog(), loadOrders(), loadPeople()])
    const lineIds = data.lines.filter((l) => l.order_id === id).map((l) => l.id)
    const logs = lineIds.length
      ? await supabase.from('work_logs').select('staff_id, team_id, quantity, points').in('order_line_id', lineIds).then(({ data: d, error }) => { if (error) throw error; return d })
      : []
    return { catalog, data, people, logs }
  }, [id])
  const [editing, setEditing] = useState(false)

  const s = useMemo(() => {
    const o = q.data?.data.orders.find((x) => x.id === id)
    return o ? summarizeOrder(o, q.data.data, q.data.catalog) : null
  }, [q.data, id])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load this order" text={q.error.message} /></Card>
  if (!s) return <Card><EmptyState title="Order not found" action={<Link to="/orders"><Button variant="secondary" icon={ArrowLeft}>Back to orders</Button></Link>} /></Card>

  const { order: o, health } = s
  const st = orderStatus(o.status)
  const pr = PRIORITIES.find((p) => p.value === o.priority)
  const { staffById, teamById } = q.data.people

  // Contributors on this order
  const byStaff = {}
  for (const l of q.data.logs) {
    const x = (byStaff[l.staff_id] ||= { staff_id: l.staff_id, team_id: l.team_id, quantity: 0, points: 0 })
    x.quantity += l.quantity; x.points += l.points
  }
  const contributors = Object.values(byStaff).sort((a, b) => b.points - a.points)

  return (
    <div className="fade-in">
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />All orders</Link>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{o.order_number}<Badge tone={st.tone}>{st.label}</Badge>{o.priority !== 'normal' && <Badge tone={pr.tone}>{pr.label} priority</Badge>}</span>}
        subtitle={`${o.customer_name} · received ${fmtDay(o.received_date)}`}
        actions={canPlanOrders(roles) && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit order</Button>}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Garments completed" value={`${num(s.completed)} / ${num(s.totalQty)}`} hint={`${s.pct}% of the order`} icon={CheckCircle2} tone={pctTone(s.pct)} />
        <Stat label="Delivery" value={fmtDay(o.due_date)} hint={daysLeftText(health.daysLeft)} icon={CalendarClock} tone={health.tone === 'neutral' ? 'brand' : health.tone} />
        <Stat label="Status" value={health.label} hint={s.slowest ? `Slowest: ${s.slowest.op.name}` : 'No bottleneck'} icon={TriangleAlert} tone={health.tone === 'neutral' ? 'brand' : health.tone} />
        <Stat label="People involved" value={num(contributors.length)} hint={`${num(s.points)} points of work`} icon={Users} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {s.lines.map((l) => <LineCard key={l.line.id} l={l} teamById={teamById} />)}
          {o.notes && <Card className="p-5"><p className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-3">Notes</p><p className="whitespace-pre-wrap text-sm text-ink-2">{o.notes}</p></Card>}
        </div>

        <Card className="h-fit">
          <CardHeader title="Contributors" subtitle="Ranked by points on this order" />
          {contributors.length === 0 ? (
            <EmptyState icon={Trophy} title="No work logged yet" text="Work recorded against this order will show here." />
          ) : (
            <ul className="divide-y divide-line">
              {contributors.slice(0, 12).map((c, i) => {
                const p = staffById[c.staff_id]
                const t = teamById[c.team_id]
                return (
                  <li key={c.staff_id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className={cx('w-5 text-center text-sm font-semibold', i < 3 ? 'text-warn' : 'text-ink-3')}>{i + 1}</span>
                    <Avatar name={p?.full_name} color={t?.color} size={30} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/staff/${c.staff_id}`} className="block truncate text-sm font-medium text-ink hover:text-brand">{p?.full_name || 'Unknown'}</Link>
                      <p className="text-xs text-ink-3">{t?.name || 'No team'} · {num(c.quantity)} pieces</p>
                    </div>
                    <span className="text-sm font-semibold text-ink">{num(c.points)}<span className="text-xs font-normal text-ink-3"> pts</span></span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      {editing && (
        <OrderDrawer open onClose={() => setEditing(false)} catalog={q.data.catalog} orders={q.data.data.orders}
          order={o} data={q.data.data} onSaved={q.reload} />
      )}
    </div>
  )
}

function LineCard({ l, teamById }) {
  const [scope, setScope] = useState('all')
  const prog = scope === 'all' ? l.prog : l.teamProg[scope]
  const tabs = [{ value: 'all', label: 'Whole order' }, ...l.splits.map((s) => ({ value: s.team_id, label: `${teamById[s.team_id]?.name || 'Team'} · ${num(s.quantity)}` }))]
  const maxDone = Math.max(0, ...prog.ops.map((x) => x.done))

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Shirt size={19} /></span>
          <div>
            <h3 className="font-semibold text-ink">{l.product?.name}</h3>
            <p className="text-sm text-ink-3"><span className="font-semibold text-ink">{num(prog.completed)}</span> of {num(prog.target)} complete · {prog.pct}%</p>
          </div>
        </div>
        {l.splits.length > 0 && <Tabs value={scope} onChange={setScope} tabs={tabs} />}
      </div>
      {prog.ops.length === 0 ? (
        <EmptyState title="This product has no tasks" text="Add its operations in Settings › Products & tasks." />
      ) : (
        <ul className="divide-y divide-line">
          {prog.ops.map((x) => {
            const isSlow = prog.bottleneck?.op.id === x.op.id
            const done = x.done >= prog.target
            const tone = done ? 'good' : isSlow ? 'bad' : x.done === maxDone ? 'good' : 'brand'
            return (
              <li key={x.op.id} className={cx('grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-5 py-3 sm:grid-cols-[200px_1fr_auto]', isSlow && 'bg-bad-soft/40')}>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-ink">{x.op.name}</span>
                  {isSlow && <Badge tone="bad">Slowest</Badge>}
                  {done && <CheckCircle2 size={15} className="text-good" aria-label="Target reached" />}
                </div>
                <Progress value={x.pct} tone={tone} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
                <span className="text-right text-sm tabular-nums text-ink-2"><span className="font-semibold text-ink">{num(x.done)}</span> / {num(prog.target)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
