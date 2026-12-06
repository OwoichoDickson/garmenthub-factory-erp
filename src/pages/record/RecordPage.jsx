import { useEffect, useMemo, useState } from 'react'
import { Check, ClipboardPen, Minus, Plus, Search, Trash2, X } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { deleteWorkLog, loadCatalog, loadOrders, loadPeople, loadWorkLogs, logWork } from '../../api/production'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Spinner, WeightDots, cx, useToast } from '../../ui'
import { SLOTS, currentSlot, fmtDay, isOpenOrder, isoDate, slotLabel } from '../../lib/production'
import { friendlyError } from '../../lib/people'
import { num } from '../../lib/format'

export const canRecord = (roles) => isFullAccess(roles) || roles.some((r) => ['supervisor', 'recorder'].includes(r))

function Step({ n, title, done, children, aside }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className={cx('grid h-7 w-7 place-items-center rounded-full text-xs font-bold', done ? 'bg-good text-white' : 'bg-brand-soft text-brand')}>
            {done ? <Check size={15} /> : n}
          </span>
          <h3 className="font-semibold text-ink">{title}</h3>
        </div>
        {aside}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </Card>
  )
}

export default function RecordPage() {
  const { roles, user } = useAuth()
  const toast = useToast()
  const allowed = canRecord(roles)
  const base = useQuery(async () => {
    const [catalog, people, orders] = await Promise.all([loadCatalog(), loadPeople(), loadOrders({ openOnly: true })])
    return { catalog, people, orders }
  }, [])

  const [date, setDate] = useState(isoDate())
  const [slot, setSlot] = useState(currentSlot())
  const [staffId, setStaffId] = useState(null)
  const [search, setSearch] = useState('')
  const [lineId, setLineId] = useState(null)       // order line id, or 'none'
  const [productId, setProductId] = useState(null) // used when no order
  const [qty, setQty] = useState({})               // operation_id -> quantity
  const [saving, setSaving] = useState(false)

  const logs = useQuery(() => loadWorkLogs({ from: date, to: date }), [date], [])

  // Reset quantities when the person or the work changes.
  useEffect(() => { setQty({}) }, [staffId, lineId, productId])

  const d = base.data
  const lines = useMemo(() => {
    if (!d) return []
    const orderById = Object.fromEntries(d.orders.orders.map((o) => [o.id, o]))
    return d.orders.lines
      .filter((l) => isOpenOrder(orderById[l.order_id]) && d.catalog.productById[l.product_id]?.active)
      .map((l) => ({ ...l, order: orderById[l.order_id], product: d.catalog.productById[l.product_id] }))
      .sort((a, b) => a.order.due_date.localeCompare(b.order.due_date))
  }, [d])

  if (base.loading && !d) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (base.error) return <Card><EmptyState title="Could not load" text={base.error.message} /></Card>
  if (!allowed) return <Card><EmptyState icon={ClipboardPen} title="Recording is for recorders and supervisors" text="Ask an administrator to give you the Recorder role." /></Card>

  const { staff, teamById, staffById } = d.people
  const active = staff.filter((s) => s.status === 'active')
  const filteredStaff = active.filter((s) => !search || `${s.full_name} ${s.staff_code || ''}`.toLowerCase().includes(search.toLowerCase()))
  const person = staffById[staffId]
  const line = lines.find((l) => l.id === lineId)
  const pid = line ? line.product_id : lineId === 'none' ? productId : null
  const ops = pid ? d.catalog.activeOps(pid) : []

  const pointsToday = {}
  for (const l of logs.data) pointsToday[l.staff_id] = (pointsToday[l.staff_id] || 0) + l.points

  const entries = ops.filter((o) => Number(qty[o.id]) > 0).map((o) => ({ op: o, quantity: Number(qty[o.id]) }))
  const totalPieces = entries.reduce((s, e) => s + e.quantity, 0)
  const totalPoints = entries.reduce((s, e) => s + e.quantity * e.op.weight, 0)

  const save = async () => {
    if (!person || !entries.length) return
    setSaving(true)
    try {
      await logWork(entries.map((e) => ({
        work_date: date, slot, staff_id: person.id, order_line_id: line?.id || null, operation_id: e.op.id, quantity: e.quantity,
      })))
      toast(`Saved ${num(totalPoints)} points for ${person.full_name}`)
      setQty({}); setStaffId(null); setSearch('')
      logs.reload()
    } catch (e) { toast(friendlyError(e), 'bad') } finally { setSaving(false) }
  }

  const remove = async (log) => {
    try { await deleteWorkLog(log.id); toast('Entry removed'); logs.reload() } catch (e) { toast(friendlyError(e), 'bad') }
  }

  const opById = Object.fromEntries(d.catalog.operations.map((o) => [o.id, o]))

  return (
    <div className="fade-in pb-24">
      <PageHeader
        title="Record work"
        subtitle="Log what each person did. Points are worked out from each task's difficulty."
        actions={(
          <div className="flex items-center gap-2">
            <Input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} className="w-40" aria-label="Work date" />
            <div className="inline-flex rounded-lg border border-line bg-surface-2 p-1" role="radiogroup" aria-label="Checkpoint">
              {SLOTS.map((s) => (
                <button key={s.value} role="radio" aria-checked={slot === s.value} onClick={() => setSlot(s.value)} title={s.long}
                  className={cx('whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition', slot === s.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-3 hover:text-ink')}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* 1. Person */}
          <Step n={1} title={person ? person.full_name : 'Who did the work?'} done={!!person}
            aside={person && <Button size="sm" variant="ghost" icon={X} onClick={() => setStaffId(null)}>Change</Button>}>
            {person ? (
              <div className="flex items-center gap-3">
                <Avatar name={person.full_name} color={teamById[person.team_id]?.color} size={44} />
                <div>
                  <p className="font-semibold text-ink">{person.full_name}</p>
                  <p className="text-sm text-ink-3">{teamById[person.team_id]?.name || 'No team'} · {num(pointsToday[person.id] || 0)} pts on {fmtDay(date)}{person.daily_goal_points ? ` of ${num(person.daily_goal_points)} goal` : ''}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="relative mb-3">
                  <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or staff code…" className="h-11 pl-9" autoFocus />
                </div>
                {filteredStaff.length === 0 ? <p className="py-6 text-center text-sm text-ink-3">No active staff match.</p> : (
                  <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {filteredStaff.map((s) => {
                      const t = teamById[s.team_id]
                      return (
                        <button key={s.id} onClick={() => setStaffId(s.id)}
                          className="flex items-center gap-3 rounded-xl border border-line p-2.5 text-left transition hover:border-brand hover:bg-brand-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                          <Avatar name={s.full_name} color={t?.color} size={36} />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">{s.full_name}</span>
                            <span className="block truncate text-xs text-ink-3">{t?.name || 'No team'}{pointsToday[s.id] ? ` · ${num(pointsToday[s.id])} pts` : ''}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </Step>

          {/* 2. Order / product */}
          <Step n={2} title="Which order?" done={!!pid}>
            {lines.length === 0 && <p className="mb-3 text-sm text-ink-3">No open orders. Work can still be logged without an order.</p>}
            <div className="flex flex-wrap gap-2">
              {lines.map((l) => (
                <button key={l.id} onClick={() => { setLineId(l.id); setProductId(null) }}
                  className={cx('rounded-xl border px-3.5 py-2.5 text-left transition', lineId === l.id ? 'border-brand bg-brand-soft ring-2 ring-brand/20' : 'border-line hover:bg-surface-2')}>
                  <span className={cx('block text-sm font-semibold', lineId === l.id ? 'text-brand' : 'text-ink')}>{l.product.name} · {num(l.quantity)}</span>
                  <span className="block text-xs text-ink-3">{l.order.order_number} · {l.order.customer_name} · due {fmtDay(l.order.due_date)}</span>
                </button>
              ))}
              <button onClick={() => setLineId('none')}
                className={cx('rounded-xl border border-dashed px-3.5 py-2.5 text-left transition', lineId === 'none' ? 'border-brand bg-brand-soft' : 'border-line hover:bg-surface-2')}>
                <span className="block text-sm font-semibold text-ink">No order</span>
                <span className="block text-xs text-ink-3">General or sample work</span>
              </button>
            </div>
            {lineId === 'none' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {d.catalog.products.filter((p) => p.active).map((p) => (
                  <button key={p.id} onClick={() => setProductId(p.id)}
                    className={cx('rounded-lg border px-3 py-1.5 text-sm font-medium transition', productId === p.id ? 'border-brand bg-brand text-brand-ink' : 'border-line text-ink-2 hover:bg-surface-2')}>
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </Step>

          {/* 3. Tasks */}
          <Step n={3} title="Tasks and quantities" done={entries.length > 0}>
            {!pid ? <p className="py-4 text-center text-sm text-ink-3">Choose an order or product first.</p>
              : ops.length === 0 ? <p className="py-4 text-center text-sm text-ink-3">This product has no tasks set up yet.</p> : (
                <ul className="divide-y divide-line">
                  {ops.map((o) => {
                    const v = qty[o.id] ?? ''
                    const n = Number(v) || 0
                    const set = (x) => setQty((q) => ({ ...q, [o.id]: x === '' ? '' : Math.max(0, x) }))
                    return (
                      <li key={o.id} className="flex flex-wrap items-center gap-3 py-2.5">
                        <div className="min-w-[150px] flex-1">
                          <p className="text-sm font-medium text-ink">{o.name}</p>
                          <div className="mt-1 flex items-center gap-2"><WeightDots value={o.weight} size="sm" /><span className="text-xs text-ink-3">× {o.weight}</span></div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => set(Math.max(0, n - 1))} className="grid h-10 w-10 place-items-center rounded-lg border border-line text-ink-2 hover:bg-surface-2" aria-label={`Less ${o.name}`}><Minus size={16} /></button>
                          <Input type="number" inputMode="numeric" min="0" value={v} onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
                            className="h-10 w-20 text-center text-base font-semibold" aria-label={`${o.name} quantity`} placeholder="0" />
                          <button type="button" onClick={() => set(n + 1)} className="grid h-10 w-10 place-items-center rounded-lg border border-line text-ink-2 hover:bg-surface-2" aria-label={`More ${o.name}`}><Plus size={16} /></button>
                        </div>
                        <span className={cx('w-16 text-right text-sm tabular-nums', n ? 'font-semibold text-brand' : 'text-ink-3')}>{n ? `${num(n * o.weight)} pts` : '—'}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
          </Step>
        </div>

        {/* Logged on this date */}
        <Card className="h-fit xl:sticky xl:top-4">
          <CardHeader title={`Logged ${date === isoDate() ? 'today' : fmtDay(date)}`} subtitle={`${num(logs.data.length)} entries · ${num(logs.data.reduce((s, l) => s + l.points, 0))} points`} />
          {logs.loading && !logs.data.length ? <div className="grid place-items-center py-10"><Spinner /></div>
            : logs.data.length === 0 ? <EmptyState icon={ClipboardPen} title="Nothing logged yet" text="Entries appear here as you save them." />
              : (
                <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
                  {logs.data.map((l) => {
                    const p = staffById[l.staff_id]
                    const op = opById[l.operation_id]
                    const mine = l.recorded_by === user?.id || isFullAccess(roles)
                    return (
                      <li key={l.id} className="group flex items-center gap-3 px-5 py-2.5">
                        <Avatar name={p?.full_name} color={teamById[l.team_id]?.color} size={28} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{p?.full_name}</p>
                          <p className="truncate text-xs text-ink-3">{num(l.quantity)} × {op?.name} · {d.catalog.productById[l.product_id]?.name} · {slotLabel(l.slot)}</p>
                        </div>
                        <Badge tone="brand">{num(l.points)}</Badge>
                        {mine && (
                          <button onClick={() => remove(l)} className="rounded-md p-1 text-ink-3 opacity-0 transition hover:bg-bad-soft hover:text-bad focus:opacity-100 group-hover:opacity-100" aria-label="Remove entry">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
        </Card>
      </div>

      {/* Sticky save bar */}
      <div className={cx('fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur transition lg:left-[248px]', entries.length ? 'translate-y-0' : 'translate-y-full')}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <p className="text-sm text-ink-2">
            <span className="font-semibold text-ink">{person?.full_name || 'Choose a person'}</span>
            {' · '}{entries.length} {entries.length === 1 ? 'task' : 'tasks'} · {num(totalPieces)} pieces ·{' '}
            <span className="font-semibold text-brand">{num(totalPoints)} points</span>
          </p>
          <Button size="lg" icon={Check} onClick={save} loading={saving} disabled={!person}>Save</Button>
        </div>
      </div>
    </div>
  )
}
