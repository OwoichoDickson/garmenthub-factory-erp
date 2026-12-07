// Data access for the store (Phase 3). Stock levels come from the store_stock view.
import { supabase } from '../lib/supabase'

const must = ({ data, error }) => { if (error) throw error; return data || [] }
const one = ({ data, error }) => { if (error) throw error; return data }

export async function loadStore() {
  const [stores, items, stock, suppliers] = await Promise.all([
    supabase.from('stores').select('*').order('sort_order').then(must),
    supabase.from('store_items').select('*').order('name').then(must),
    supabase.from('store_stock').select('*').then(must),
    supabase.from('suppliers').select('id, name, status').order('name').then(must),
  ])
  const stockById = Object.fromEntries(stock.map((s) => [s.item_id, s]))
  const rows = items.map((i) => {
    const s = stockById[i.id] || {}
    return { ...i, on_hand: Number(s.on_hand || 0), opening: Number(s.opening || 0), total_in: Number(s.total_in || 0), total_issued: Number(s.total_issued || 0), last_move: s.last_move || null }
  })
  return {
    stores, suppliers, items: rows,
    itemById: Object.fromEntries(rows.map((r) => [r.id, r])),
    storeById: Object.fromEntries(stores.map((s) => [s.id, s])),
    supplierById: Object.fromEntries(suppliers.map((s) => [s.id, s])),
  }
}

export async function loadMoves({ itemId, from, to, kind, limit } = {}) {
  let q = supabase.from('stock_moves').select('*').order('move_date', { ascending: false }).order('created_at', { ascending: false })
  if (itemId) q = q.eq('item_id', itemId)
  if (from) q = q.gte('move_date', from)
  if (to) q = q.lte('move_date', to)
  if (kind) q = q.eq('kind', kind)
  if (limit) q = q.limit(limit)
  return must(await q)
}

/** Create or update an item. On create, an opening quantity > 0 is saved as the opening move. */
export async function saveItem(values, { id, opening, openingDate } = {}) {
  if (id) return one(await supabase.from('store_items').update(values).eq('id', id).select().single())
  const item = one(await supabase.from('store_items').insert(values).select().single())
  if (Number(opening) > 0) {
    const { error } = await supabase.from('stock_moves').insert({ item_id: item.id, kind: 'opening', quantity: Number(opening), move_date: openingDate, unit_cost: values.unit_cost || null, notes: 'Opening count' })
    if (error) throw Object.assign(error, { itemSaved: item })
  }
  return item
}

export async function deleteItem(id) {
  const { error } = await supabase.from('store_items').delete().eq('id', id)
  if (error) throw error
}

/** Save a receipt / issue with several lines in one transaction (all or nothing). */
export async function recordMoves(rows) {
  return must(await supabase.rpc('record_stock_moves', { moves: rows }))
}

export async function deleteMove(id) {
  const { data, error } = await supabase.from('stock_moves').delete().eq('id', id).select()
  if (error) throw error
  if (!data?.length) throw new Error("You can't remove this entry. Only your own entries from the last 24 hours can be removed; use an adjustment instead.")
}
