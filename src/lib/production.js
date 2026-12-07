// Production logic shared by orders, recorder and dashboards.

/** Local YYYY-MM-DD (avoids the UTC shift of toISOString). */
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000)
export const startOfWeek = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
export const fmtDay = (s, opts = { day: 'numeric', month: 'short' }) => parseDate(s).toLocaleDateString('en-GB', opts)

/** Recording checkpoints through the day (work is counted "up to" each time). */
export const SLOTS = [
  { value: '09:00', label: '9 AM', long: 'Up to 9 AM' },
  { value: '12:00', label: '12 PM', long: 'Up to 12 PM' },
  { value: '15:00', label: '3 PM', long: 'Up to 3 PM' },
  { value: '18:00', label: '6 PM', long: 'Close of work (6 PM)' },
]
/** Factory hours for recording work. Each is stored as the time it ENDS ("09:00" = 8–9 AM),
 *  so 9 AM / 12 PM / 3 PM / 6 PM updates count everything up to that time. */
const h12 = (h) => `${((h + 11) % 12) + 1}`
const ap = (h) => (h < 12 ? 'AM' : 'PM')
export const WORK_HOURS = Array.from({ length: 10 }, (_, i) => {
  const end = 9 + i
  const start = end - 1
  return {
    value: `${String(end).padStart(2, '0')}:00`,
    label: ap(start) === ap(end) ? `${h12(start)}–${h12(end)} ${ap(end)}` : `${h12(start)} ${ap(start)}–${h12(end)} ${ap(end)}`,
    short: `${h12(start)}–${h12(end)}`,
  }
})
/** Label for a stored slot: an hour ("8–9 AM"), or an older checkpoint. */
export const slotLabel = (v) => WORK_HOURS.find((h) => h.value === v)?.label || SLOTS.find((s) => s.value === v)?.label || v
/** The hour just finished, or nearly finished: 10:40 → 10–11, 11:10 → 10–11. Clamped to work hours. */
export function currentHour(now = new Date()) {
  const end = Math.round((now.getHours() * 60 + now.getMinutes()) / 60)
  const first = Number(WORK_HOURS[0].value.slice(0, 2))
  const last = Number(WORK_HOURS[WORK_HOURS.length - 1].value.slice(0, 2))
  return `${String(Math.min(last, Math.max(first, end))).padStart(2, '0')}:00`
}
/** The checkpoint the current time falls into: the next one at or after now (6 PM after close). */
export function currentSlot(now = new Date()) {
  const mins = now.getHours() * 60 + now.getMinutes()
  return (SLOTS.find((s) => { const [h, m] = s.value.split(':').map(Number); return mins <= h * 60 + m }) || SLOTS[SLOTS.length - 1]).value
}

export const ORDER_STATUSES = [
  { value: 'planned', label: 'Planned', tone: 'neutral' },
  { value: 'in_production', label: 'In production', tone: 'brand' },
  { value: 'ready', label: 'Ready', tone: 'good' },
  { value: 'delivered', label: 'Delivered', tone: 'good' },
  { value: 'cancelled', label: 'Cancelled', tone: 'neutral' },
]
export const orderStatus = (v) => ORDER_STATUSES.find((s) => s.value === v) || ORDER_STATUSES[0]
export const isOpenOrder = (o) => ['planned', 'in_production', 'ready'].includes(o.status)
export const PRIORITIES = [
  { value: 'normal', label: 'Normal', tone: 'neutral' },
  { value: 'high', label: 'High', tone: 'warn' },
  { value: 'urgent', label: 'Urgent', tone: 'bad' },
]

/** Next order number like ORD-2026-007 (per year). */
export function nextOrderNumber(orders, year = new Date().getFullYear()) {
  const re = new RegExp(`^ORD-${year}-(\\d+)$`)
  const max = orders.reduce((m, o) => { const n = re.exec(o.order_number || '')?.[1]; return n ? Math.max(m, Number(n)) : m }, 0)
  return `ORD-${year}-${String(max + 1).padStart(3, '0')}`
}

/**
 * Progress of one order line.
 * @param line      { id, product_id, quantity }
 * @param ops       active operations of the product, in order
 * @param progress  rows from work_progress { order_line_id, operation_id, team_id, quantity, points }
 * @param opts.teamId  limit to one team's work; opts.target overrides the target (team share)
 * Returns { target, completed, pct, ops: [{ op, done, pct }], bottleneck, points }
 */
export function lineProgress(line, ops, progress, { teamId, target } = {}) {
  const tgt = target ?? line.quantity
  const rows = progress.filter((p) => p.order_line_id === line.id && (!teamId || p.team_id === teamId))
  const byOp = {}
  let points = 0
  for (const r of rows) { byOp[r.operation_id] = (byOp[r.operation_id] || 0) + r.quantity; points += r.points }
  const list = ops.map((op) => {
    const done = byOp[op.id] || 0
    return { op, done, pct: tgt ? Math.min(100, Math.round((done / tgt) * 100)) : 0 }
  })
  const completed = list.length ? Math.min(tgt, ...list.map((x) => x.done)) : 0
  const bottleneck = list.length && completed < tgt ? list.reduce((a, b) => (b.done < a.done ? b : a)) : null
  return { target: tgt, completed, pct: tgt ? Math.round((completed / tgt) * 100) : 0, ops: list, bottleneck, points }
}

/**
 * On-track check: compares garments completed with the share of time used.
 * Returns { key, label, tone, daysLeft }.
 */
export function orderHealth(order, completedPct, today = isoDate()) {
  const daysLeft = daysBetween(today, order.due_date)
  if (order.status === 'delivered') return { key: 'delivered', label: 'Delivered', tone: 'good', daysLeft }
  if (order.status === 'cancelled') return { key: 'cancelled', label: 'Cancelled', tone: 'neutral', daysLeft }
  if (completedPct >= 100) return { key: 'done', label: 'Complete', tone: 'good', daysLeft }
  if (daysLeft < 0) return { key: 'overdue', label: 'Overdue', tone: 'bad', daysLeft }
  const total = Math.max(1, daysBetween(order.received_date, order.due_date))
  const used = Math.min(100, Math.max(0, ((total - daysLeft) / total) * 100))
  if (completedPct + 25 < used) return { key: 'behind', label: 'Behind', tone: 'bad', daysLeft }
  if (completedPct + 10 < used) return { key: 'risk', label: 'At risk', tone: 'warn', daysLeft }
  return { key: 'ok', label: 'On track', tone: 'good', daysLeft }
}

export const daysLeftText = (n) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} overdue` : n === 0 ? 'Due today' : `${n} day${n === 1 ? '' : 's'} left`)

/** Tone for a % against goal/target. */
export const pctTone = (p) => (p >= 100 ? 'good' : p >= 75 ? 'brand' : p >= 50 ? 'warn' : 'bad')
