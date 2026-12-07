// Shared helpers for staff & teams.

export const DEPARTMENTS = [
  { value: 'sewing', label: 'Sewing' },
  { value: 'cutting', label: 'Cutting' },
  { value: 'finishing', label: 'Finishing' },
  { value: 'ironing', label: 'Ironing' },
  { value: 'packaging_qc', label: 'Packaging / QC' },
  { value: 'store', label: 'Store' },
  { value: 'admin', label: 'Admin / Office' },
]
export const deptLabel = (v) => DEPARTMENTS.find((d) => d.value === v)?.label || v || '—'

export const STATUSES = [
  { value: 'active', label: 'Active', tone: 'good' },
  { value: 'on_leave', label: 'On leave', tone: 'warn' },
  { value: 'inactive', label: 'Inactive', tone: 'neutral' },
]
export const statusOf = (v) => STATUSES.find((s) => s.value === v) || STATUSES[0]

/**
 * Normalise a phone number to international format for WhatsApp.
 * Nigerian local numbers (080…, 70…, 2340…) become +234…; others keep their + prefix.
 * Returns { value, valid }.
 */
export function normalizePhone(raw) {
  const s = String(raw || '').trim()
  if (!s) return { value: '', valid: true }
  let d = s.replace(/[^\d+]/g, '')
  if (d.startsWith('+')) d = `+${d.slice(1).replace(/\+/g, '')}`
  else if (d.startsWith('00')) d = `+${d.slice(2)}`
  else if (d.startsWith('2340')) d = `+234${d.slice(4)}`
  else if (d.startsWith('234')) d = `+${d}`
  else if (d.startsWith('0')) d = `+234${d.slice(1)}`
  else if (/^[789]\d{9}$/.test(d)) d = `+234${d}`
  const valid = /^\+\d{8,15}$/.test(d) && (!d.startsWith('+234') || /^\+234[789]\d{9}$/.test(d))
  return { value: d, valid }
}

export const isEmail = (s) => !s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

/** Next staff code like GH-007, based on existing GH-### codes. */
export function nextStaffCode(staff) {
  const max = staff.reduce((m, s) => {
    const n = /^GH-(\d+)$/.exec(s.staff_code || '')?.[1]
    return n ? Math.max(m, Number(n)) : m
  }, 0)
  return `GH-${String(max + 1).padStart(3, '0')}`
}

export const WORK_DAYS_PER_WEEK = 6

/** Turn a Supabase/Postgres error into a sentence a factory admin understands. */
export function friendlyError(e) {
  const msg = e?.message || String(e || '')
  if (e?.code === '23505' || /duplicate key/i.test(msg)) {
    if (/staff_code/.test(msg)) return 'That staff code is already used by someone else.'
    if (/store_items_code/.test(msg)) return 'That item code is already used.'
    if (/stock_moves_one_opening/.test(msg)) return 'This item already has an opening stock entry.'
    if (/name/.test(msg)) return 'That name is already used.'
    return 'That record already exists.'
  }
  if (e?.code === '42501' || e?.code === 'PGRST116' || /row-level security/i.test(msg)) return "You don't have permission to make this change."
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Could not reach the server. Check your connection and try again.'
  return msg || 'Something went wrong.'
}
