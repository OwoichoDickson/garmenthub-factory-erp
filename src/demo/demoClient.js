// Demo mode: an in-browser stand-in for the Supabase client, used when the app is
// built with VITE_DEMO=true. No database is involved. Sample data is loaded from
// seed.json (dates moved so they look current), a few weeks of hourly work is
// generated, and everything is kept in this browser's localStorage. Only the parts
// of the supabase-js API that the app uses are implemented.

const STORE_KEY = 'garmenthub-demo-v1'
const SESSION_KEY = 'garmenthub-demo-session'

// ---------------------------------------------------------------- small helpers
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
}))
const nowIso = () => new Date().toISOString()
const pad = (n) => String(n).padStart(2, '0')
const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const err = (message, code = 'DEMO') => ({ message, code, details: null, hint: null })

/** A repeatable random sequence, so every visitor gets the same demo. */
function rng(seed) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// ---------------------------------------------------------------- demo accounts
export const DEMO_USERS = [
  { email: 'admin@demo.garmenthub', full_name: 'Demo Administrator', roles: ['admin'] },
  { email: 'manager@demo.garmenthub', full_name: 'Demo Production Manager', roles: ['manager'] },
  { email: 'recorder@demo.garmenthub', full_name: 'Demo Recorder', roles: ['recorder'] },
  { email: 'supervisor@demo.garmenthub', full_name: 'Demo Supervisor', roles: ['supervisor'] },
  { email: 'store@demo.garmenthub', full_name: 'Demo Storekeeper', roles: ['storekeeper'] },
  { email: 'director@demo.garmenthub', full_name: 'Demo Director', roles: ['director'] },
]
const userId = (email) => `00000000-0000-4000-8000-${String(DEMO_USERS.findIndex((u) => u.email === email) + 1).padStart(12, '0')}`

// ---------------------------------------------------------------- building the sample data
const EXTRA_PEOPLE = [
  ['Chioma Nnaji', 'Machinist', 'sewing', 0], ['Tobi Adeyemi', 'Machinist', 'sewing', 0],
  ['Uche Eze', 'Machinist', 'sewing', 1], ['Blessing Okoro', 'Finisher', 'finishing', 1], ['Kelechi Nwankwo', 'Machinist', 'sewing', 1],
  ['Funmi Bello', 'Machinist', 'sewing', 2], ['Obinna Ani', 'Cutter', 'cutting', 2], ['Halima Musa', 'Finisher', 'finishing', 2],
]

/** Move every date in the seed forward so the demo always looks like "now". */
function shiftDates(value, days) {
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isoDay(addDays(parseDay(value), days))
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(new Date(value).getTime() + days * 86400000).toISOString()
    return value
  }
  if (Array.isArray(value)) return value.map((v) => shiftDates(v, days))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftDates(v, days)]))
  return value
}

function buildData(seed) {
  const today = isoDay()
  const shift = Math.round((parseDay(today) - parseDay(seed.exported_on)) / 86400000)
  const t = shiftDates(Object.fromEntries(Object.entries(seed).filter(([k]) => k !== 'exported_on')), shift)
  const rand = rng(20261207)

  // More people, so each team looks like a team.
  const teams = t.teams.sort((a, b) => a.sort_order - b.sort_order)
  EXTRA_PEOPLE.forEach(([name, position, department, ti], i) => {
    t.staff.push({
      id: uuid(), staff_code: `DEMO-${String(7 + i).padStart(3, '0')}`, full_name: name,
      phone: `+23480000000${String(7 + i).padStart(2, '0')}`, email: `${name.split(' ')[0].toLowerCase()}.demo@example.com`,
      team_id: teams[ti].id, department, position, daily_goal_points: 0, weekly_goal_points: 0,
      whatsapp_opt_in: i % 3 !== 0, email_opt_in: true, status: 'active', hire_date: isoDay(addDays(new Date(), -400 + i * 30)),
      notes: null, profile_id: null, created_at: nowIso(), updated_at: nowIso(),
    })
  })
  const active = t.staff.filter((s) => s.status === 'active')

  // Team goals: about 170 points per person per day, a little different for each team.
  teams.forEach((team, i) => {
    const n = active.filter((s) => s.team_id === team.id).length
    team.daily_goal_points = Math.round((n * [160, 175, 185][i % 3]) / 50) * 50
    team.weekly_goal_points = team.daily_goal_points * 6
  })

  // Hourly work for the last two weeks (Monday–Saturday), up to the current hour today.
  const opsByProduct = {}
  for (const o of t.operations) if (o.active) (opsByProduct[o.product_id] ||= []).push(o)
  const openOrders = new Set(t.orders.filter((o) => ['planned', 'in_production', 'ready'].includes(o.status)).map((o) => o.id))
  const lines = t.order_lines.filter((l) => openOrders.has(l.order_id) && opsByProduct[l.product_id])
  const opBias = Object.fromEntries(t.operations.map((o) => [o.id, 0.35 + rand() * 0.9])) // some tasks lag behind
  const skill = Object.fromEntries(active.map((s) => [s.id, 0.75 + rand() * 0.45]))
  const pick = (items, weight) => {
    const total = items.reduce((s, x) => s + weight(x), 0)
    let r = rand() * total
    for (const x of items) { r -= weight(x); if (r <= 0) return x }
    return items[items.length - 1]
  }
  const now = new Date()
  const nowEnd = Math.min(18, now.getHours() + (now.getMinutes() >= 30 ? 1 : 0))
  const logs = []
  for (let back = 13; back >= 0; back--) {
    const day = addDays(new Date(), -back)
    if (day.getDay() === 0) continue
    const date = isoDay(day)
    const lastHour = back === 0 ? nowEnd : 18
    for (const s of active) {
      if (rand() < 0.06) continue // absent today
      // Each team prefers the order lines split to it.
      const mine = t.order_line_teams.filter((x) => x.team_id === s.team_id).map((x) => x.order_line_id)
      for (let end = 9; end <= lastHour; end++) {
        if (rand() < 0.12) continue // nothing recorded this hour
        const line = pick(lines, (l) => (mine.includes(l.id) ? 3 : 1))
        const op = pick(opsByProduct[line.product_id], (o) => opBias[o.id])
        const quantity = Math.max(1, Math.round((3 + rand() * 9) * skill[s.id] * (op.weight >= 4 ? 0.7 : 1)))
        logs.push({
          id: uuid(), work_date: date, slot: `${pad(end)}:00`, staff_id: s.id, team_id: s.team_id, order_line_id: line.id,
          product_id: line.product_id, operation_id: op.id, quantity, weight: op.weight, points: quantity * op.weight,
          notes: null, recorded_by: userId('recorder@demo.garmenthub'),
          created_at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), end, 2).toISOString(), updated_at: nowIso(),
        })
      }
    }
  }
  t.work_logs = logs

  // Order sizes: the furthest-ahead task on each line is about 80% done, so orders look in progress.
  for (const l of t.order_lines) {
    const byOp = {}
    for (const w of logs) if (w.order_line_id === l.id) byOp[w.operation_id] = (byOp[w.operation_id] || 0) + w.quantity
    const most = Math.max(0, ...Object.values(byOp))
    if (most) {
      const was = l.quantity
      l.quantity = Math.ceil(most / 0.8 / 10) * 10
      for (const sp of t.order_line_teams.filter((x) => x.order_line_id === l.id)) sp.quantity = Math.round((sp.quantity / was) * l.quantity)
    }
  }

  t.profiles = DEMO_USERS.map((u) => ({
    id: userId(u.email), email: u.email, full_name: u.full_name, role: u.roles[0], roles: u.roles,
    created_at: nowIso(), updated_at: nowIso(),
  }))
  t.notification_runs = []
  t.notification_log = []
  return { builtOn: today, tables: t }
}

// ---------------------------------------------------------------- database state
let state = null
let loading = null

async function db() {
  if (state) return state
  if (!loading) {
    loading = (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
        // Rebuild each day so the demo always shows today's work.
        if (saved && saved.builtOn === isoDay()) { state = saved; return state }
      } catch { /* ignore broken saves */ }
      const seed = (await import('./seed.json')).default
      state = buildData(seed)
      save()
      return state
    })()
  }
  return loading
}
let saveTimer = null
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)) } catch { /* storage full: keep in memory */ } }, 50)
}
export function resetDemo() {
  localStorage.removeItem(STORE_KEY)
  state = null; loading = null
}

const rows = (name) => (state.tables[name] ||= [])

// ---------------------------------------------------------------- the signed-in demo user
const listeners = new Set()
let session = (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null } })()
const currentProfile = () => (session ? rows('profiles').find((p) => p.id === session.user.id) : null)
const myRoles = () => currentProfile()?.roles || []
const canSeeContacts = () => myRoles().some((r) => ['admin', 'factory_admin', 'manager', 'director', 'office_admin'].includes(r))
function setSession(s, event) {
  session = s
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY)
  for (const fn of listeners) setTimeout(() => fn(event, s), 0)
}
const makeSession = (u) => ({ access_token: 'demo', token_type: 'bearer', user: { id: userId(u.email), email: u.email, user_metadata: { full_name: u.full_name } } })

// ---------------------------------------------------------------- views (worked out on read)
function view(name) {
  const t = state.tables
  if (name === 'staff_directory') {
    const show = canSeeContacts()
    return t.staff.map((s) => ({ ...s, phone: show ? s.phone : null, email: show ? s.email : null }))
  }
  if (name === 'staff') return canSeeContacts() ? t.staff : []
  if (name === 'staff_daily') {
    const g = {}
    for (const l of t.work_logs) {
      const k = `${l.staff_id}|${l.work_date}`
      const x = (g[k] ||= { staff_id: l.staff_id, work_date: l.work_date, quantity: 0, points: 0, entries: 0 })
      x.quantity += l.quantity; x.points += l.points; x.entries++
    }
    return Object.values(g)
  }
  if (name === 'work_progress') {
    const g = {}
    for (const l of t.work_logs) {
      if (!l.order_line_id) continue
      const k = `${l.order_line_id}|${l.operation_id}|${l.team_id}`
      const x = (g[k] ||= { order_line_id: l.order_line_id, operation_id: l.operation_id, team_id: l.team_id, quantity: 0, points: 0 })
      x.quantity += l.quantity; x.points += l.points
    }
    return Object.values(g)
  }
  if (name === 'store_stock') {
    return t.store_items.map((i) => {
      const ms = (t.stock_moves || []).filter((m) => m.item_id === i.id)
      const sum = (f) => ms.filter(f).reduce((s, m) => s + Number(m.quantity), 0)
      return {
        item_id: i.id, on_hand: ms.reduce((s, m) => s + m.delta, 0), opening: sum((m) => m.kind === 'opening'),
        total_in: sum((m) => ['received', 'returned'].includes(m.kind)), total_issued: sum((m) => m.kind === 'issued'),
        total_adjusted: sum((m) => m.kind === 'adjusted'), last_move: ms.reduce((d, m) => (!d || m.move_date > d ? m.move_date : d), null),
      }
    })
  }
  return rows(name)
}
const VIEWS = new Set(['staff_directory', 'staff_daily', 'work_progress', 'store_stock'])

// ---------------------------------------------------------------- what the database triggers did
const DEFAULTS = {
  staff: { status: 'active', whatsapp_opt_in: false, email_opt_in: true, daily_goal_points: 0, weekly_goal_points: 0 },
  teams: { active: true, color: '#6366f1', sort_order: 0, daily_goal_points: 0, weekly_goal_points: 0 },
  products: { active: true, sort_order: 0 },
  operations: { active: true, weight: 1, sort_order: 0 },
  orders: { status: 'planned', priority: 'normal' },
  store_items: { active: true, reorder_level: 0 },
}

function prepare(name, row, old) {
  const t = state.tables
  if (name === 'work_logs') {
    const op = t.operations.find((o) => o.id === row.operation_id)
    if (!op) throw err('Unknown task')
    if (!old || row.operation_id !== old.operation_id) row.weight = op.weight
    row.product_id = op.product_id
    if (row.order_line_id) {
      const line = t.order_lines.find((l) => l.id === row.order_line_id)
      if (line && line.product_id !== op.product_id) throw err('This task does not belong to the product on that order')
    }
    if (!old || row.staff_id !== old.staff_id) row.team_id = t.staff.find((s) => s.id === row.staff_id)?.team_id ?? null
    row.work_date ||= isoDay()
    row.slot ||= '18:00'
    row.points = Number(row.quantity) * row.weight
    if (!(Number(row.quantity) > 0)) throw err('Quantity must be more than 0')
  }
  if (name === 'stock_moves' && !old) {
    row.move_date ||= isoDay()
    row.quantity = Number(row.quantity)
    row.delta = row.kind === 'issued' ? -row.quantity : row.quantity
    if (row.delta < 0) {
      const item = t.store_items.find((i) => i.id === row.item_id)
      const bal = (t.stock_moves || []).filter((m) => m.item_id === row.item_id).reduce((s, m) => s + m.delta, 0)
      if (bal + row.delta < 0) throw err(`Not enough ${item?.name} in stock: ${bal} ${item?.unit} on hand, ${-row.delta} requested`)
    }
  }
  if (name === 'profiles') {
    row.roles = row.roles || []
    row.role = row.roles[0] ?? null
  }
  return row
}

// ---------------------------------------------------------------- the query builder
const cmp = (a, b) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : a > b ? 1 : 0)

class Query {
  constructor(name) {
    this.name = name; this.op = 'select'; this.filters = []; this.orders = []
    this.limitN = null; this.rangeAB = null; this.mode = null; this.returning = false; this.payload = null; this.opts = {}
  }
  select(cols = '*') { if (this.op === 'select') this.cols = cols; else this.returning = true; return this }
  insert(values) { this.op = 'insert'; this.payload = values; return this }
  upsert(values, opts = {}) { this.op = 'upsert'; this.payload = values; this.opts = opts; return this }
  update(values) { this.op = 'update'; this.payload = values; return this }
  delete() { this.op = 'delete'; return this }
  eq(c, v) { this.filters.push((r) => r[c] == v); return this } // eslint-disable-line eqeqeq
  neq(c, v) { this.filters.push((r) => r[c] != v); return this } // eslint-disable-line eqeqeq
  gt(c, v) { this.filters.push((r) => r[c] != null && r[c] > v); return this }
  gte(c, v) { this.filters.push((r) => r[c] != null && r[c] >= v); return this }
  lt(c, v) { this.filters.push((r) => r[c] != null && r[c] < v); return this }
  lte(c, v) { this.filters.push((r) => r[c] != null && r[c] <= v); return this }
  in(c, vs) { const s = new Set(vs); this.filters.push((r) => s.has(r[c])); return this }
  is(c, v) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this }
  match(obj) { for (const [c, v] of Object.entries(obj)) this.eq(c, v); return this }
  contains(c, vs) { this.filters.push((r) => Array.isArray(r[c]) && vs.every((v) => r[c].includes(v))); return this }
  ilike(c, pat) { const re = new RegExp(`^${pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i'); this.filters.push((r) => re.test(r[c] ?? '')); return this }
  order(c, { ascending = true } = {}) { this.orders.push([c, ascending]); return this }
  limit(n) { this.limitN = n; return this }
  range(a, b) { this.rangeAB = [a, b]; return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  then(ok, bad) { return this.run().then(ok, bad) }

  async run() {
    await db()
    try {
      let data = this.exec()
      if (this.mode) {
        if (data.length > 1 || (this.mode === 'single' && data.length === 0)) {
          return { data: null, error: err('JSON object requested, multiple (or no) rows returned', 'PGRST116') }
        }
        data = data[0] ?? null
      }
      return { data, error: null }
    } catch (e) {
      return { data: null, error: e.message ? e : err(String(e)) }
    }
  }

  exec() {
    const match = (r) => this.filters.every((f) => f(r))
    if (this.op === 'select') {
      let out = view(this.name).filter(match)
      if (this.orders.length) {
        out = [...out].sort((a, b) => {
          for (const [c, asc] of this.orders) { const x = cmp(a[c], b[c]); if (x) return asc ? x : -x }
          return 0
        })
      }
      if (this.rangeAB) out = out.slice(this.rangeAB[0], this.rangeAB[1] + 1)
      if (this.limitN != null) out = out.slice(0, this.limitN)
      return this.project(out)
    }
    if (VIEWS.has(this.name) && this.name !== 'staff') throw err('This view is read-only')
    const table = rows(this.name)
    let changed = []
    if (this.op === 'insert' || this.op === 'upsert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload]
      const keys = (this.opts.onConflict || 'id').split(',').map((s) => s.trim())
      for (const v of list) {
        const existing = this.op === 'upsert' ? table.find((r) => keys.every((k) => v[k] != null && r[k] === v[k])) : null
        if (existing) {
          Object.assign(existing, prepare(this.name, { ...existing, ...v, updated_at: nowIso() }, existing))
          changed.push(existing)
        } else {
          const row = prepare(this.name, { ...(DEFAULTS[this.name] || {}), id: uuid(), created_at: nowIso(), updated_at: nowIso(), recorded_by: session?.user.id ?? null, ...v })
          table.push(row); changed.push(row)
        }
      }
    } else if (this.op === 'update') {
      for (const r of table.filter(match)) {
        const next = prepare(this.name, { ...r, ...this.payload, updated_at: nowIso() }, r)
        Object.assign(r, next); changed.push(r)
      }
    } else if (this.op === 'delete') {
      const gone = table.filter(match)
      if (this.name === 'stock_moves') {
        for (const m of gone) {
          const bal = table.filter((x) => x.item_id === m.item_id).reduce((s, x) => s + x.delta, 0)
          if (m.delta > 0 && bal - m.delta < 0) throw err(`Cannot remove this entry: stock would fall below zero (${bal} on hand)`)
        }
      }
      state.tables[this.name] = table.filter((r) => !match(r))
      changed = gone
    }
    save()
    return this.returning ? this.project(changed) : []
  }

  project(list) {
    const cols = (this.cols || '*').split(',').map((s) => s.trim()).filter(Boolean)
    if (!cols.length || cols.includes('*')) return list.map((r) => ({ ...r }))
    return list.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])))
  }
}

// ---------------------------------------------------------------- database functions
function digest(pDate, pStaff) {
  const t = state.tables
  const wkStart = (() => { const d = parseDay(pDate); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d) })()
  const logs = t.work_logs.filter((l) => l.work_date >= wkStart && l.work_date <= pDate)
  const per = {}, team = {}
  for (const l of logs) {
    const p = (per[l.staff_id] ||= { tp: 0, tq: 0, wp: 0, wq: 0, tasks: {} })
    p.wp += l.points; p.wq += l.quantity
    if (l.work_date === pDate) {
      p.tp += l.points; p.tq += l.quantity
      const op = t.operations.find((o) => o.id === l.operation_id)
      const k = `${op?.name}|${l.product_id}`
      p.tasks[k] = (p.tasks[k] || 0) + l.quantity
    }
    if (l.team_id) {
      const x = (team[l.team_id] ||= { tp: 0, wp: 0 })
      x.wp += l.points; if (l.work_date === pDate) x.tp += l.points
    }
  }
  const members = (id) => t.staff.filter((s) => s.team_id === id && s.status !== 'inactive')
  return t.staff.filter((s) => s.status === 'active' && (!pStaff || pStaff.includes(s.id))).map((s) => {
    const p = per[s.id] || { tp: 0, tq: 0, wp: 0, wq: 0, tasks: {} }
    const tm = t.teams.find((x) => x.id === s.team_id)
    const mates = tm ? members(tm.id) : []
    const rank = 1 + mates.filter((m) => (per[m.id]?.tp || 0) > p.tp).length
    return {
      staff_id: s.id, full_name: s.full_name, phone: s.phone, email: s.email, whatsapp_opt_in: s.whatsapp_opt_in, email_opt_in: s.email_opt_in,
      team_id: s.team_id, team_name: tm?.name ?? null, daily_goal: null, weekly_goal: null,
      today_points: p.tp, today_pieces: p.tq, week_points: p.wp, week_pieces: p.wq,
      top_tasks: Object.entries(p.tasks).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, q]) => {
        const [name, pid] = k.split('|'); return { name, product: t.products.find((x) => x.id === pid)?.name, quantity: q }
      }),
      team_today_points: tm ? (team[tm.id]?.tp || 0) : null, team_daily_goal: tm?.daily_goal_points ?? null,
      team_week_points: tm ? (team[tm.id]?.wp || 0) : null, team_weekly_goal: tm?.weekly_goal_points ?? null,
      team_rank: tm ? rank : null, team_size: tm ? mates.length : null,
    }
  }).sort((a, b) => a.full_name.localeCompare(b.full_name))
}

async function rpc(name, args = {}) {
  await db()
  try {
    if (name === 'notification_digest') return { data: digest(args.p_date || isoDay(), args.p_staff || null), error: null }
    if (name === 'record_stock_moves') {
      const before = state.tables.stock_moves.length
      try {
        const out = []
        for (const m of args.moves || []) {
          const row = prepare('stock_moves', { id: uuid(), created_at: nowIso(), recorded_by: session?.user.id ?? null, ...m })
          state.tables.stock_moves.push(row); out.push(row)
        }
        save()
        return { data: out, error: null }
      } catch (e) {
        state.tables.stock_moves.length = before // all or nothing
        throw e
      }
    }
    if (name === 'legacy_pending') return { data: { workers: 0, bin_items: 0, bin_entries: 0, raw_materials: 0, moved: 0 }, error: null }
    if (name === 'migrate_legacy_data') return { data: { staff_created: 0, items_created: 0, notes: ['Demo: there is no old data to move.'] }, error: null }
    return { data: null, error: err(`${name} is not available in the demo`) }
  } catch (e) {
    return { data: null, error: e.message ? e : err(String(e)) }
  }
}

// ---------------------------------------------------------------- the client
export function createDemoClient() {
  return {
    from: (name) => new Query(name),
    rpc,
    functions: {
      async invoke() {
        return { data: null, error: { name: 'DemoError', message: 'This is a demo: WhatsApp and email messages are not sent from it.' } }
      },
    },
    auth: {
      async getSession() { await db(); return { data: { session }, error: null } },
      onAuthStateChange(fn) {
        listeners.add(fn)
        return { data: { subscription: { unsubscribe: () => listeners.delete(fn) } } }
      },
      async signInWithPassword({ email }) {
        await db()
        const u = DEMO_USERS.find((x) => x.email === String(email).trim().toLowerCase())
        if (!u) return { data: null, error: err('Use one of the demo accounts listed on this page.') }
        const s = makeSession(u)
        setSession(s, 'SIGNED_IN')
        return { data: { session: s, user: s.user }, error: null }
      },
      async signUp() { return { data: null, error: err('New accounts are switched off in the demo. Use a demo account.') } },
      async signInWithOAuth() { return { data: null, error: err('Google sign-in is not available in the demo. Use a demo account.') } },
      async signOut() { setSession(null, 'SIGNED_OUT'); return { error: null } },
      async getUser() { return { data: { user: session?.user ?? null }, error: null } },
    },
  }
}
