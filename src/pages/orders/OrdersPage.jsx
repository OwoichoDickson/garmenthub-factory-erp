import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarClock, ClipboardList, PackageCheck, Plus, Shirt } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { loadCatalog, loadOrders } from '../../api/production'
import { Badge, Button, Card, EmptyState, PageHeader, Progress, SearchInput, Spinner, Stat, Tabs } from '../../ui'
import { PRIORITIES, daysLeftText, fmtDay, isOpenOrder, orderStatus } from '../../lib/production'
import { num } from '../../lib/format'
import { summarizeOrder } from './orderModel'
import OrderDrawer from './OrderDrawer'

export const canPlanOrders = (roles) => isFullAccess(roles) || roles.includes('supervisor')

export default function OrdersPage() {
  const { roles } = useAuth()
  const canPlan = canPlanOrders(roles)
  const q = useQuery(async () => {
    const [catalog, data] = await Promise.all([loadCatalog(), loadOrders()])
    return { catalog, data }
  }, [])
  const [tab, setTab] = useState('open')
  const [search, setSearch] = useState('')
  const [drawer, setDrawer] = useState(false)

  const summaries = useMemo(() => {
    if (!q.data) return []
    return q.data.data.orders.map((o) => summarizeOrder(o, q.data.data, q.data.catalog))
  }, [q.data])

  const shown = summaries.filter(({ order: o }) =>
    (tab === 'all' || (tab === 'open' ? isOpenOrder(o) : !isOpenOrder(o))) &&
    (!search || `${o.order_number} ${o.customer_name}`.toLowerCase().includes(search.toLowerCase())))

  const open = summaries.filter((s) => isOpenOrder(s.order))
  const atRisk = open.filter((s) => ['risk', 'behind', 'overdue'].includes(s.health.key))
  const ordered = open.reduce((t, s) => t + s.totalQty, 0)
  const completed = open.reduce((t, s) => t + s.completed, 0)

  return (
    <div className="fade-in">
      <PageHeader
        title="Orders"
        subtitle="Orders given to the factory, their delivery dates and how far along each one is."
        actions={canPlan && <Button icon={Plus} onClick={() => setDrawer(true)}>New order</Button>}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Open orders" value={num(open.length)} icon={ClipboardList} />
        <Stat label="Garments ordered" value={num(ordered)} hint="Across open orders" icon={Shirt} />
        <Stat label="Garments completed" value={num(completed)} hint={ordered ? `${Math.round((completed / ordered) * 100)}% of open orders` : '—'} icon={PackageCheck} tone="good" />
        <Stat label="Behind or at risk" value={num(atRisk.length)} hint={atRisk.length ? atRisk.map((s) => s.order.order_number).join(', ') : 'All on track'} icon={AlertTriangle} tone={atRisk.length ? 'bad' : 'good'} />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onChange={setTab} tabs={[
          { value: 'open', label: 'Open', count: open.length },
          { value: 'closed', label: 'Delivered & cancelled', count: summaries.length - open.length },
          { value: 'all', label: 'All', count: summaries.length },
        ]} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search order or customer…" className="sm:w-72" />
      </div>

      {q.loading && !q.data ? (
        <div className="grid place-items-center py-20"><Spinner /></div>
      ) : q.error ? (
        <Card><EmptyState icon={ClipboardList} title="Could not load orders" text={q.error.message} /></Card>
      ) : shown.length === 0 ? (
        <Card><EmptyState icon={ClipboardList} title={summaries.length ? 'No orders here' : 'No orders yet'}
          text={summaries.length ? 'Try another tab or search.' : 'Create an order with its products, quantities and delivery date. It becomes the target every task is measured against.'}
          action={!summaries.length && canPlan && <Button icon={Plus} onClick={() => setDrawer(true)}>New order</Button>} /></Card>
      ) : (
        <div className="space-y-3">
          {shown.map((s) => <OrderRow key={s.order.id} s={s} />)}
        </div>
      )}

      <OrderDrawer open={drawer} onClose={() => setDrawer(false)} catalog={q.data?.catalog} orders={q.data?.data.orders || []} onSaved={q.reload} />
    </div>
  )
}

function OrderRow({ s }) {
  const { order: o, health } = s
  const st = orderStatus(o.status)
  const pr = PRIORITIES.find((p) => p.value === o.priority)
  return (
    <Link to={`/orders/${o.id}`} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
      <Card className="p-5 transition hover:shadow-pop">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{o.order_number}</span>
              <Badge tone={st.tone}>{st.label}</Badge>
              {o.priority !== 'normal' && <Badge tone={pr.tone}>{pr.label} priority</Badge>}
            </div>
            <p className="mt-0.5 truncate text-sm text-ink-2">{o.customer_name}</p>
          </div>
          <div className="text-right">
            <Badge tone={health.tone} dot>{health.label}</Badge>
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-ink-3"><CalendarClock size={12} />Due {fmtDay(o.due_date)} · {daysLeftText(health.daysLeft)}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
          {s.lines.map((l) => (
            <span key={l.line.id}><span className="font-semibold text-ink">{num(l.prog.completed)}</span>/{num(l.line.quantity)} {l.product?.name}</span>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Progress value={s.pct} tone={health.tone === 'neutral' ? 'brand' : health.tone} />
          <span className="w-12 text-right text-sm font-semibold text-ink">{s.pct}%</span>
        </div>
        {s.slowest && isOpenOrder(o) && (
          <p className="mt-2 text-xs text-ink-3">
            Slowest step: <span className="font-medium text-ink-2">{s.slowest.product?.name} › {s.slowest.op.name}</span> ({num(s.slowest.done)}/{num(s.slowest.target)})
          </p>
        )}
      </Card>
    </Link>
  )
}
