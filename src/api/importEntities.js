/**
 * Importable entities for the Import Center (and a future Export Center).
 * `fields` field names are the EXACT snake_case Supabase columns — template CSV
 * headers must match these so imports need no transformation. `type` drives
 * value coercion: text | number | date | array | json | boolean.
 * `required` lists NOT-NULL columns (without DB defaults); rows missing them are skipped.
 *
 * Fields marked `virtual` are read from the CSV but not saved as-is: the entity's
 * `prepare(rows)` turns them into real columns (e.g. a team name into team_id).
 * `prepare` returns, per row, either { data } or { error }.
 * `afterInsert(inserted, prepared)` runs after each batch (e.g. opening stock).
 * `legacy: true` puts the entity under "Old tables".
 */
import { supabase } from '../lib/supabase'
import { normalizePhone, isEmail, DEPARTMENTS } from '../lib/people'
import { CATEGORIES, UNITS } from '../lib/store'

const f = (name, type = 'text', extra = {}) => ({ name, type, ...extra })
const v = (name, type = 'text') => f(name, type, { virtual: true })
const lc = (s) => String(s ?? '').trim().toLowerCase()

async function lookup(tableName, col = 'name') {
  const { data, error } = await supabase.from(tableName).select(`id,${col}`)
  if (error) throw error
  return new Map((data || []).map((r) => [lc(r[col]), r.id]))
}
const strip = (row, fields) => {
  const out = { ...row }
  for (const fl of fields) if (fl.virtual) delete out[fl.name]
  return out
}
const pick = (value, list, label) => {
  if (value == null || value === '') return { ok: true, value: null }
  const hit = list.find((o) => lc(o.value) === lc(value) || lc(o.label) === lc(value))
  return hit ? { ok: true, value: hit.value } : { ok: false, error: `unknown ${label} "${value}"` }
}

const STAFF_FIELDS = [
  f('staff_code'), f('full_name'), f('phone'), f('email'), v('team'), f('department'), f('position'),
  f('daily_goal_points', 'number'), f('weekly_goal_points', 'number'),
  f('whatsapp_opt_in', 'boolean'), f('email_opt_in', 'boolean'), f('status'), f('hire_date', 'date'), f('notes'),
]

const STORE_FIELDS = [
  f('code'), f('name'), f('category'), f('unit'), v('store'), f('reorder_level', 'number'),
  f('unit_cost', 'number'), f('color'), v('supplier'), f('notes'),
  v('opening_stock', 'number'), v('opening_date', 'date'),
]

export const IMPORT_ENTITIES = [
  {
    key: 'staff', table: 'staff', label: 'Staff', required: ['full_name'],
    hint: 'team = team name; department e.g. Sewing; status active / on_leave / inactive; opt-ins yes/no',
    fields: STAFF_FIELDS,
    async prepare(rows) {
      const teams = await lookup('teams')
      return rows.map((row) => {
        const data = strip(row, STAFF_FIELDS)
        if (row.team) {
          const id = teams.get(lc(row.team))
          if (!id) return { error: `unknown team "${row.team}"` }
          data.team_id = id
        }
        const dept = pick(row.department, DEPARTMENTS, 'department')
        if (!dept.ok) return { error: dept.error }
        data.department = dept.value
        const st = pick(row.status || 'active', [
          { value: 'active' }, { value: 'on_leave', label: 'on leave' }, { value: 'inactive' },
        ], 'status')
        if (!st.ok) return { error: st.error }
        data.status = st.value
        if (row.phone) {
          const ph = normalizePhone(row.phone)
          if (!ph.valid) return { error: `phone "${row.phone}" doesn't look right` }
          data.phone = ph.value
        }
        if (!isEmail(row.email)) return { error: `email "${row.email}" doesn't look right` }
        for (const k of ['daily_goal_points', 'weekly_goal_points']) data[k] = Math.max(0, Math.round(row[k] || 0))
        for (const k of ['whatsapp_opt_in', 'email_opt_in']) if (data[k] == null) delete data[k]
        return { data }
      })
    },
  },
  {
    key: 'store_items', table: 'store_items', label: 'Store items', required: ['name'],
    hint: 'store = Store A / Store B; supplier = supplier name; opening_stock adds an opening entry',
    fields: STORE_FIELDS,
    async prepare(rows) {
      const [stores, suppliers, existing] = await Promise.all([
        lookup('stores'), lookup('suppliers'),
        supabase.from('store_items').select('code').then(({ data, error }) => { if (error) throw error; return data || [] }),
      ])
      let n = existing.reduce((m, i) => Math.max(m, Number(/^ST-(\d+)$/i.exec(i.code || '')?.[1] || 0)), 0)
      return rows.map((row) => {
        const data = strip(row, STORE_FIELDS)
        const cat = pick(row.category || 'other', CATEGORIES, 'category')
        if (!cat.ok) return { error: cat.error }
        data.category = cat.value
        const unit = lc(row.unit || 'pcs').replace(/^meters?$/, 'metres').replace(/^metre$/, 'metres')
        if (!UNITS.includes(unit)) return { error: `unknown unit "${row.unit}" (use ${UNITS.join(', ')})` }
        data.unit = unit
        if (row.store) {
          const id = stores.get(lc(row.store))
          if (!id) return { error: `unknown store "${row.store}"` }
          data.store_id = id
        }
        if (row.supplier) {
          const id = suppliers.get(lc(row.supplier))
          if (!id) return { error: `unknown supplier "${row.supplier}" (add it under Suppliers first)` }
          data.supplier_id = id
        }
        if ((row.opening_stock ?? 0) < 0) return { error: 'opening_stock cannot be negative' }
        data.reorder_level = Math.max(0, row.reorder_level || 0)
        data.unit_cost = Math.max(0, row.unit_cost || 0)
        if (!data.code) { n += 1; data.code = `ST-${String(n).padStart(3, '0')}` }
        return { data, opening: row.opening_stock > 0 ? { quantity: row.opening_stock, date: row.opening_date } : null }
      })
    },
    // Opening stock goes into the stock ledger, linked by item code.
    async afterInsert(inserted, prepared) {
      const byCode = new Map(inserted.map((i) => [i.code, i.id]))
      const moves = prepared
        .filter((p) => p.opening && byCode.get(p.data.code))
        .map((p) => ({
          item_id: byCode.get(p.data.code), kind: 'opening', quantity: p.opening.quantity,
          move_date: p.opening.date || new Date().toISOString().slice(0, 10),
          unit_cost: p.data.unit_cost || null, reference: 'Import',
        }))
      if (!moves.length) return
      const { error } = await supabase.from('stock_moves').insert(moves)
      if (error) throw new Error(`items saved, but opening stock failed: ${error.message}`)
    },
  },
  {
    key: 'workers', table: 'workers', label: 'Workers', required: ['name'], legacy: true,
    fields: [
      f('name'), f('employee_id'), f('role'), f('department'), f('team'),
      f('shift'), f('phone'), f('hourly_rate', 'number'), f('status'), f('hire_date', 'date'),
    ],
  },
  {
    key: 'attendance', table: 'attendance', label: 'Attendance', required: [],
    fields: [
      f('worker_name'), f('worker_id'), f('date', 'date'), f('shift'), f('clock_in'),
      f('clock_out'), f('hours_worked', 'number'), f('overtime_hours', 'number'), f('status'),
    ],
  },
  {
    key: 'weekly_production_entries', table: 'weekly_production_entries', label: 'Weekly Production', required: ['date'],
    fields: [
      f('date', 'date'), f('week_label'), f('department'), f('team_or_worker_name'),
      f('product_category'), f('product_type'), f('style_description'),
      f('target_per_day', 'number'), f('day_output', 'number'), f('night_output', 'number'), f('remarks'),
    ],
  },
  {
    key: 'daily_production', table: 'daily_production', label: 'Daily Production', required: [],
    fields: [
      f('date', 'date'), f('order_number'), f('uniforms_ready_pickup', 'number'), f('uniforms_carried_out', 'number'),
      f('uniforms_awaiting_badges', 'number'), f('badges_produced', 'number'), f('notes'),
    ],
  },
  {
    key: 'power_outages', table: 'power_outages', label: 'Power Outage', required: [],
    fields: [
      f('date'), f('month'), f('year', 'number'), f('power_off'), f('power_back'),
      f('duration'), f('total_hours', 'number'), f('notes'),
    ],
  },
  {
    key: 'hourly_progress', table: 'hourly_progress', label: 'Hourly Progress', required: [],
    fields: [
      f('worker_name'), f('worker_id'), f('date', 'date'), f('hour'), f('shift'),
      f('department'), f('units_produced', 'number'), f('defects', 'number'), f('notes'),
      f('product_type'), f('style_description'), f('target', 'number'),
    ],
  },
  {
    key: 'production_orders', table: 'production_orders', label: 'Production Orders', required: [],
    fields: [
      f('order_number'), f('product_name'), f('design_code'), f('target_quantity', 'number'),
      f('actual_output', 'number'), f('defects', 'number'), f('waste_kg', 'number'), f('shift'),
      f('stage'), f('status'), f('assigned_team', 'array'), f('start_date', 'date'), f('due_date', 'date'), f('notes'),
    ],
  },
  {
    legacy: true, key: 'raw_materials', table: 'raw_materials', label: 'Raw Materials', required: ['fabric_type'],
    fields: [
      f('fabric_type'), f('color'), f('gsm', 'number'), f('cost_per_unit', 'number'),
      f('batch_number'), f('warehouse_location'), f('supplier'), f('quantity', 'number'),
      f('unit'), f('reorder_level', 'number'), f('status'),
    ],
  },
  {
    key: 'finished_products', table: 'finished_products', label: 'Finished Products', required: ['product_name'],
    fields: [
      f('sku'), f('product_name'), f('size'), f('color'), f('design_code'), f('production_batch'),
      f('cost_price', 'number'), f('selling_price', 'number'), f('quantity_available', 'number'),
      f('category'), f('image_url'),
    ],
  },
  {
    legacy: true, key: 'stock_movements', table: 'stock_movements', label: 'Stock Movements', required: [],
    fields: [
      f('material_type'), f('item_name'), f('item_id'), f('movement_type'),
      f('quantity', 'number'), f('reference'), f('notes'),
    ],
  },
  {
    key: 'sales_orders', table: 'sales_orders', label: 'Sales Orders', required: [],
    fields: [
      f('invoice_number'), f('customer_name'), f('customer_id'), f('order_type'), f('items', 'json'),
      f('subtotal', 'number'), f('discount_percent', 'number'), f('vat_percent', 'number'),
      f('vat_amount', 'number'), f('total_amount', 'number'), f('payment_status'),
      f('payment_method'), f('amount_paid', 'number'), f('status'), f('notes'),
    ],
  },
  {
    key: 'customers', table: 'customers', label: 'Customers', required: ['name'],
    fields: [
      f('name'), f('type'), f('email'), f('phone'), f('address'), f('company'),
      f('credit_limit', 'number'), f('total_orders', 'number'), f('total_spent', 'number'),
    ],
  },
  {
    key: 'suppliers', table: 'suppliers', label: 'Suppliers', required: ['name'],
    fields: [
      f('name'), f('contact_person'), f('email'), f('phone'), f('address'),
      f('materials_supplied', 'array'), f('payment_terms'), f('rating', 'number'), f('status'),
    ],
  },
  {
    key: 'expenses', table: 'expenses', label: 'Expenses', required: [],
    fields: [
      f('category'), f('description'), f('amount', 'number'), f('date', 'date'),
      f('payment_method'), f('receipt_url'), f('approved_by'),
    ],
  },
  {
    legacy: true, key: 'bin_items', table: 'bin_items', label: 'Bin Items', required: ['name'],
    fields: [
      f('name'), f('category'), f('store'), f('unit'),
      f('opening_stock', 'number'), f('current_stock', 'number'), f('reorder_level', 'number'),
    ],
  },
  {
    legacy: true, key: 'bin_entries', table: 'bin_entries', label: 'Bin Entries', required: [],
    fields: [
      f('item_id'), f('item_name'), f('store'), f('date', 'date'), f('month'),
      f('quantity_issued', 'number'), f('issued_to'), f('notes'),
    ],
  },
]

/**
 * Natural keys used to detect duplicates on import. A row is a duplicate if a
 * record with the same key already exists (or appeared earlier in the file).
 * Entities not listed here have no meaningful natural key (e.g. stock movements,
 * expenses, bin issuances legitimately repeat) and are always inserted.
 */
export const DEDUPE = {
  staff: ['staff_code'],
  store_items: ['code'],
  workers: ['employee_id'],
  attendance: ['worker_name', 'date', 'shift'],
  weekly_production_entries: ['date', 'department', 'team_or_worker_name', 'product_type'],
  daily_production: ['date'],
  power_outages: ['date', 'year', 'power_off'],
  hourly_progress: ['worker_name', 'date', 'hour'],
  production_orders: ['order_number'],
  raw_materials: ['batch_number'],
  finished_products: ['sku'],
  sales_orders: ['invoice_number'],
  customers: ['name', 'phone'],
  suppliers: ['name'],
  bin_items: ['name', 'store'],
}

/** Build a normalized comparison key, or null if every key part is blank. */
export function rowKey(obj, cols) {
  if (!cols) return null
  const parts = cols.map((c) => String(obj[c] ?? '').trim().toLowerCase())
  if (parts.every((p) => p === '')) return null
  return parts.join('|')
}

/** Coerce a raw CSV string into the right JS type for a column. */
export function coerce(value, type) {
  const v = (value ?? '').trim()
  if (v === '') return type === 'array' ? [] : type === 'json' ? null : null
  switch (type) {
    case 'number': {
      const n = Number(v.replace(/,/g, ''))
      return Number.isNaN(n) ? null : n
    }
    case 'array':
      return v.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
    case 'boolean':
      return /^(y|yes|true|1|x)$/i.test(v) ? true : /^(n|no|false|0)$/i.test(v) ? false : null
    case 'json':
      try { return JSON.parse(v) } catch { return null }
    default:
      return v
  }
}
