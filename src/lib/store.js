// Store inventory constants and helpers (Phase 3).
import { num } from './format'

export const CATEGORIES = [
  { value: 'fabric', label: 'Fabric' },
  { value: 'thread', label: 'Thread' },
  { value: 'zip', label: 'Zips' },
  { value: 'button', label: 'Buttons' },
  { value: 'elastic', label: 'Elastic' },
  { value: 'interlining', label: 'Interlining' },
  { value: 'label', label: 'Labels' },
  { value: 'badge', label: 'Badges' },
  { value: 'packaging', label: 'Packaging' },
  { value: 'needle', label: 'Needles' },
  { value: 'tools', label: 'Tools & spares' },
  { value: 'other', label: 'Other' },
]
export const categoryLabel = (v) => CATEGORIES.find((c) => c.value === v)?.label || 'Other'

export const UNITS = ['pcs', 'metres', 'yards', 'kg', 'rolls', 'cones', 'boxes', 'packets', 'dozens']

export const MOVE_KINDS = {
  opening: { label: 'Opening stock', tone: 'neutral', sign: 1 },
  received: { label: 'Received', tone: 'good', sign: 1 },
  returned: { label: 'Returned', tone: 'brand', sign: 1 },
  issued: { label: 'Issued', tone: 'warn', sign: -1 },
  adjusted: { label: 'Adjustment', tone: 'neutral', sign: 0 },
}
export const moveKind = (k) => MOVE_KINDS[k] || { label: k, tone: 'neutral' }

/** Level status from on-hand quantity and reorder level. */
export function stockStatus(onHand, reorder) {
  if (onHand <= 0) return { key: 'out', label: 'Out of stock', tone: 'bad' }
  if (reorder > 0 && onHand <= reorder) return { key: 'low', label: 'Low', tone: 'warn' }
  return { key: 'ok', label: 'In stock', tone: 'good' }
}

/** Quantities can be fractional (metres, kg); show up to 2 decimals. */
export const qty = (n) => Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 })
export const qtyUnit = (n, unit) => `${qty(n)} ${unit || ''}`.trim()

export function nextItemCode(items) {
  const max = items.reduce((m, i) => {
    const n = /^ST-(\d+)$/i.exec(i.code || '')
    return n ? Math.max(m, Number(n[1])) : m
  }, 0)
  return `ST-${String(max + 1).padStart(3, '0')}`
}

/** Who a move went to, as display text. */
export function issuedToText(m, people) {
  if (m.issued_to_staff_id) return people?.staffById?.[m.issued_to_staff_id]?.full_name || 'Staff member'
  if (m.issued_to_team_id) return people?.teamById?.[m.issued_to_team_id]?.name || 'Team'
  return m.issued_to || ''
}

export { num }
