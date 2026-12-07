import { useEffect, useMemo, useState } from 'react'
import { Check, CheckCircle2, ClipboardPen, Clock, Minus, Plus, Search, Trash2, X } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { deleteWorkLog, loadCatalog, loadOrders, loadPeople, loadWorkLogs, logWork } from '../../api/production'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Progress, Spinner, Tabs, WeightDots, cx, useToast } from '../../ui'
import { WORK_HOURS, currentHour, fmtDay, isOpenOrder, isoDate, pctTone, slotLabel } from '../../lib/production'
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
  const [slot, setSlot] = useState(currentHour())
  const [teamId, setTeamId] = useState(null)       // team id, or 'none' for people without a team
  const [staffId, setStaffId] = useState(null)
  const [search, setSearch] = useState('')
  const [lineId, setLineId] = useState(null)       // order line id, or 'none'
  const [productId, setProductId] = useState(null) // used when no order
  const [qty, setQty] = useState({})               // operation_id -> quantity
  const [saving, setSaving] = useState(false)
  const [showDay, setShowDay] = useState(false)    // side list: this hour only, or the whole day

  const logs = useQuery(() => loadWorkLogs({ from: date, to: date }), [date], [])

  // Reset quantities when the person or the work changes.
  useEffect(() => { setQty({}) }, [staffId, lineId, productId])
  // A new team means a new person.
  useEffect(() => { setStaffId(null); setSearch('') }, [teamId])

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

  const { staff, teams, teamById, staffById } = d.people
  const active = staff.filter((s) => s.status === 'active')
  const membersOf = (id) => active.filter((s) => (id === 'none' ? !s.team_id : s.team_id === id))
  const teamList = [
    ...teams.filter((t) => t.active && membersOf(t.id).length),
    ...(membersOf('none').length ? [{ id: 'none', name: 'No team', color: '#94a3b8', daily_goal_points: 0 }] : []),
  ]
  const team = teamList.find((t) => t.id === teamId)
  const members = team ? membersOf(team.id) : []
  const filteredMembers = members.filter((s) => !search || `${s.full_name} ${s.staff_code || ''}`.toLowerCase().includes(search.toLowerCase()))
  const person = staffById[staffId]
  const line = lines.find((l) => l.id === lineId)
  const pid = line ? line.product_id : lineId === 'none' ? productId : null
  const ops = pid ? d.catalog.activeOps(pid) : []

  // Totals for the chosen date.
  const pointsToday = {}, teamPoints = {}, doneThisHour = new Set(), hoursWithWork = new Set()
  for (const l of logs.data) {
    pointsToday[l.staff_id] = (pointsToday[l.staff_id] || 0) + l.points
    const tk = l.team_id || 'none'
    teamPoints[tk] = (teamPoints[tk] || 0) + l.points
    if (l.slot === slot) doneThisHour.add(l.staff_id)
    hoursWithWork.add(l.slot)
  }
  const hour = WORK_HOURS.find((h) => h.value === slot) || { label: slotLabel(slot) }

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
      toast(`Saved ${num(totalPoints)} points for ${person.full_name}, ${hour.label}`)
      // Stay on the same team and order so the next person is one tap away.
      setQty({}); setStaffId(null); setSearch('')
      logs.reload()
    } catch (e) { toast(friendlyError(e), 'bad') } finally { setSaving(false) }
  }

  const remove = async (log) => {
    try { await deleteWorkLog(log.id); toast('Entry removed'); logs.reload() } catch (e) { toast(friendlyError(e), 'bad') }
  }

  const opById = Object.fromEntries(d.catalog.operations.map((o) => [o.id, o]))
  const sideLogs = logs.data.filter((l) => (showDay || l.slot === slot) && (!team || (l.team_id || 'none') === team.id))
  const teamGoal = team?.daily_goal_points || 0
  const teamPct = teamGoal ? Math.round(((teamPoints[team?.id] || 0) / teamGoal) * 100) : 0

  return (
    <div className="fade-in pb-24">
      <PageHeader
        title="Record work"
        subtitle="Every hour: pick the team, then each person on it, and what they did. Everyone's points count toward the team goal."
        actions={<Input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} className="w-40" aria-label="Work date" />}
      />

      {/* Hour */}
      <Card className="mb-5 p-3">
        <div className="flex items-center gap-3">
          <span className="flex shrink-0 items-center gap-1.5 pl-1 text-[13px] font-medium text-ink-2"><Clock size={15} />Hour</span>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Hour worked">
            {WORK_HOURS.map((h) => (
              <button key={h.value} role="radio" aria-checked={slot === h.value} onClick={() => setSlot(h.value)} title={h.label}
                className={cx('relative whitespace-nowrap rounded-lg border px-3 py-2 text-[13px] font-medium transition',
                  slot === h.value ? 'border-brand bg-brand text-brand-ink' : 'border-line text-ink-2 hover:bg-surface-2')}>
                {h.label}
                {hoursWithWork.has(h.value) && <span className={cx('absolute right-1 top-1 h-1.5 w-1.5 rounded-full', slot === h.value ? 'bg-brand-ink' : 'bg-good')} aria-label="Work recorded" />}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* 1. Team */}
          <Step n={1} title={team ? team.name : 'Which team?'} done={!!team}
            aside={team && <Button size="sm" variant="ghost" icon={X} onClick={() => setTeamId(null)}>Change</Button>}>
            {team ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-base font-bold text-white" style={{ background: team.color }}>{team.name.replace(/^Team\s+/i, '').slice(0, 2)}</span>
                <div className="min-w-[200px] flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="text-ink-2"><span className="text-lg font-bold text-ink">{num(teamPoints[team.id] || 0)}</span>{teamGoal ? ` / ${num(teamGoal)} pts team goal` : ' pts today'}</span>
                    <span className="text-xs text-ink-3">{members.filter((m) => doneThisHour.has(m.id)).length} of {members.length} recorded for {hour.label}</span>
                  </div>
                  {teamGoal > 0 && <Progress value={teamPct} tone={pctTone(teamPct)} className="mt-2" />}
                </div>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {teamList.map((t) => {
                  const ms = membersOf(t.id)
                  const pts = teamPoints[t.id] || 0
                  const goal = t.daily_goal_points || 0
                  const pct = goal ? Math.round((pts / goal) * 100) : 0
                  const done = ms.filter((m) => doneThisHour.has(m.id)).length
                  return (
                    <button key={t.id} onClick={() => setTeamId(t.id)}
                      className="rounded-xl border border-line p-3 text-left transition hover:border-brand hover:bg-brand-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-semibold text-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />{t.name}</span>
                        <span className={cx('text-xs', done === ms.length ? 'font-medium text-good' : 'text-ink-3')}>{done}/{ms.length} this hour</span>
                      </span>
                      <span className="mt-1 block text-xs text-ink-3">{num(pts)}{goal ? ` / ${num(goal)}` : ''} pts today</span>
                      {goal > 0 && <Progress value={pct} tone={pctTone(pct)} size="sm" className="mt-2" />}
                    </button>
                  )
                })}
              </div>
            )}
          </Step>

          {/* 2. Person on the team */}
          <Step n={2} title={person ? person.full_name : team ? `Who on ${team.name}?` : 'Who did the work?'} done={!!person}
            aside={person && <Button size="sm" variant="ghost" icon={X} onClick={() => setStaffId(null)}>Change</Button>}>
            {!team ? <p className="py-4 text-center text-sm text-ink-3">Choose a team first.</p>
              : person ? (
                <div className="flex items-center gap-3">
                  <Avatar name={person.full_name} color={team.color} size={44} />
                  <div>
                    <p className="font-semibold text-ink">{person.full_name}</p>
                    <p className="text-sm text-ink-3">{num(pointsToday[person.id] || 0)} pts toward {team.id === 'none' ? 'the factory' : team.name} on {fmtDay(date)}{doneThisHour.has(person.id) ? ` · already has work for ${hour.label}` : ''}</p>
                  </div>
                </div>
              ) : (
                <>
                  {members.length > 8 && (
                    <div className="relative mb-3">
                      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or staff code…" className="h-11 pl-9" />
                    </div>
                  )}
                  {filteredMembers.length === 0 ? <p className="py-6 text-center text-sm text-ink-3">No active members match.</p> : (
                    <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                      {filteredMembers.map((s) => {
                        const done = doneThisHour.has(s.id)
                        return (
                          <button key={s.id} onClick={() => setStaffId(s.id)}
                            className={cx('flex items-center gap-3 rounded-xl border p-2.5 text-left transition hover:border-brand hover:bg-brand-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                              done ? 'border-good/40 bg-good-soft/40' : 'border-line')}>
                            <Avatar name={s.full_name} color={team.color} size={36} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-ink">{s.full_name}</span>
                              <span className="block truncate text-xs text-ink-3">{pointsToday[s.id] ? `${num(pointsToday[s.id])} pts today` : 'Nothing yet today'}</span>
                            </span>
                            {done && <CheckCircle2 size={18} className="shrink-0 text-good" aria-label={`Recorded for ${hour.label}`} />}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </>
              )}
          </Step>

          {/* 3. Order / product */}
          <Step n={3} title="Which order?" done={!!pid}>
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

          {/* 4. Tasks */}
          <Step n={4} title="Tasks and quantities" done={entries.length > 0}>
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
          <CardHeader
            title={`${team ? `${team.name}, ` : ''}${showDay ? (date === isoDate() ? 'today' : fmtDay(date)) : hour.label}`}
            subtitle={`${num(sideLogs.length)} entries · ${num(sideLogs.reduce((s, l) => s + l.points, 0))} points`}
            actions={<Tabs value={showDay ? 'day' : 'hour'} onChange={(x) => setShowDay(x === 'day')} tabs={[{ value: 'hour', label: 'Hour' }, { value: 'day', label: 'Day' }]} />}
          />
          {logs.loading && !logs.data.length ? <div className="grid place-items-center py-10"><Spinner /></div>
            : sideLogs.length === 0 ? <EmptyState icon={ClipboardPen} title="Nothing logged yet" text="Entries appear here as you save them." />
              : (
                <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
                  {sideLogs.map((l) => {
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
            <span className="font-semibold text-ink">{person?.full_name || 'Choose a person'}</span>{' · '}{hour.label}
            {' · '}{entries.length} {entries.length === 1 ? 'task' : 'tasks'} · {num(totalPieces)} pieces ·{' '}
            <span className="font-semibold text-brand">{num(totalPoints)} points</span>
          </p>
          <Button size="lg" icon={Check} onClick={save} loading={saving} disabled={!person}>Save</Button>
        </div>
      </div>
    </div>
  )
}
