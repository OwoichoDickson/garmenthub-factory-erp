// Data loaders for orders, work logs and dashboards (Phase 2).
import { supabase } from '../lib/supabase'

const must = ({ data, error }) => { if (error) throw error; return data || [] }

/** Products and their operations (ops grouped by product, in order). */
export async function loadCatalog() {
  const [products, operations] = await Promise.all([
    supabase.from('products').select('*').order('sort_order').then(must),
    supabase.from('operations').select('*').order('sort_order').then(must),
  ])
  const opsByProduct = {}
  for (const o of operations) (opsByProduct[o.product_id] ||= []).push(o)
  const activeOps = (pid) => (opsByProduct[pid] || []).filter((o) => o.active)
  return { products, operations, opsByProduct, activeOps, productById: Object.fromEntries(products.map((p) => [p.id, p])) }
}

/** Orders with their lines, team splits and progress. */
export async function loadOrders({ openOnly = false } = {}) {
  let q = supabase.from('orders').select('*').order('due_date', { ascending: true })
  if (openOnly) q = q.in('status', ['planned', 'in_production', 'ready'])
  const orders = must(await q)
  const ids = orders.map((o) => o.id)
  if (!ids.length) return { orders, lines: [], splits: [], progress: [] }
  const lines = must(await supabase.from('order_lines').select('*').in('order_id', ids))
  const lineIds = lines.map((l) => l.id)
  const [splits, progress] = lineIds.length
    ? await Promise.all([
      supabase.from('order_line_teams').select('*').in('order_line_id', lineIds).then(must),
      supabase.from('work_progress').select('*').in('order_line_id', lineIds).then(must),
    ])
    : [[], []]
  return { orders, lines, splits, progress }
}

/** Work log entries in a date range, optionally for one person or team. */
export async function loadWorkLogs({ from, to, staffId, teamId, limit } = {}) {
  let q = supabase.from('work_logs').select('*').order('created_at', { ascending: false })
  if (from) q = q.gte('work_date', from)
  if (to) q = q.lte('work_date', to)
  if (staffId) q = q.eq('staff_id', staffId)
  if (teamId) q = q.eq('team_id', teamId)
  if (limit) q = q.limit(limit)
  return must(await q)
}

/** Every work log in a date range, fetched in pages (the API returns at most 1000 rows per request). */
export async function loadAllWorkLogs({ from, to }) {
  const size = 1000
  const out = []
  for (let start = 0; ; start += size) {
    const page = must(await supabase.from('work_logs').select('*')
      .gte('work_date', from).lte('work_date', to)
      .order('work_date', { ascending: false }).order('slot', { ascending: false }).order('created_at', { ascending: false }).order('id')
      .range(start, start + size - 1))
    out.push(...page)
    if (page.length < size) return out
  }
}

export async function loadStaffDaily({ from, to, staffId } = {}) {
  let q = supabase.from('staff_daily').select('*')
  if (from) q = q.gte('work_date', from)
  if (to) q = q.lte('work_date', to)
  if (staffId) q = q.eq('staff_id', staffId)
  return must(await q)
}

export async function loadPeople() {
  const [staff, teams] = await Promise.all([
    supabase.from('staff_directory').select('*').order('full_name').then(must),
    supabase.from('teams').select('*').order('sort_order').then(must),
  ])
  return { staff, teams, teamById: Object.fromEntries(teams.map((t) => [t.id, t])), staffById: Object.fromEntries(staff.map((s) => [s.id, s])) }
}

// ---------- Writes ----------

/** Create or update an order with its lines and team splits in one go. */
export async function saveOrder(order, lines, existingId) {
  let id = existingId
  if (id) must(await supabase.from('orders').update(order).eq('id', id).select())
  else id = must(await supabase.from('orders').insert(order).select())[0].id

  const current = must(await supabase.from('order_lines').select('id, product_id').eq('order_id', id))
  const keep = new Set(lines.map((l) => l.product_id))
  const removed = current.filter((c) => !keep.has(c.product_id))
  if (removed.length) {
    const { error } = await supabase.from('order_lines').delete().in('id', removed.map((r) => r.id))
    if (error) throw Object.assign(error, { message: /foreign key/i.test(error.message) ? 'A product with logged work cannot be removed from the order.' : error.message })
  }
  for (const l of lines) {
    const row = must(await supabase.from('order_lines')
      .upsert({ order_id: id, product_id: l.product_id, quantity: l.quantity }, { onConflict: 'order_id,product_id' })
      .select())[0]
    must(await supabase.from('order_line_teams').delete().eq('order_line_id', row.id).select())
    const splits = (l.splits || []).filter((s) => s.team_id && Number(s.quantity) > 0)
    if (splits.length) {
      must(await supabase.from('order_line_teams')
        .insert(splits.map((s) => ({ order_line_id: row.id, team_id: s.team_id, quantity: Number(s.quantity) }))).select())
    }
  }
  return id
}

export async function logWork(entries) {
  return must(await supabase.from('work_logs').insert(entries).select())
}
export async function deleteWorkLog(id) {
  const { error } = await supabase.from('work_logs').delete().eq('id', id)
  if (error) throw error
}
