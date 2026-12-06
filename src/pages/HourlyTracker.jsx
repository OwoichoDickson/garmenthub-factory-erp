import { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import Modal from '../components/Modal'
import { useCollection } from '../hooks/useCollection'
import { opts } from '../api/schema'
import { num, titleCase } from '../lib/format'

// Departments shown as stacked sections, with daily target per person.
const DEPTS = [
  { key: 'sewing', label: 'Sewing', target: 304 },
  { key: 'cutting', label: 'Cutting', target: null },
  { key: 'finishing', label: 'Finishing (Button Holes/Button Tacking)', target: 570 },
  { key: 'ironing', label: 'Ironing', target: 570 },
  { key: 'packaging_qc', label: 'Packaging / Quality Control', target: 500 },
]
// Older hourly rows used the general department list; fold them into the sections above.
const LEGACY_DEPT = { packaging: 'packaging_qc', quality: 'packaging_qc' }
const deptOf = (d) => LEGACY_DEPT[d] || d

const TEAMS = 'ABCDEFGHIJKL'.split('').map((l) => `Team ${l}`)
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// Hour slots from 06:00 round to 05:00; stored as "HH:00".
const HOURS = Array.from({ length: 24 }, (_, i) => `${String((i + 6) % 24).padStart(2, '0')}:00`)
const hourNum = (h) => Number(String(h || '').split(':')[0])
const hourLabel = (h) => {
  if (!h) return '—'
  const s = hourNum(h)
  const f = (x) => `${x % 12 || 12}${x < 12 ? 'am' : 'pm'}`
  return `${f(s)} – ${f((s + 1) % 24)}`
}
// Morning 6–14, afternoon 14–22, night otherwise (same windows as the shift indicator).
const shiftOf = (h) => {
  const x = hourNum(h)
  if (x >= 6 && x < 14) return 'morning'
  if (x >= 14 && x < 22) return 'afternoon'
  return 'night'
}
// Sort key so the 06:00 slot comes first and 05:00 last.
const hourOrder = (h) => (hourNum(h) + 18) % 24

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
function startOfWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)) // Monday
  return x
}
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const short = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const weekRange = (start) => `${short(start)} – ${short(addDays(start, 6))}, ${addDays(start, 6).getFullYear()}`

function pctTone(p) {
  if (p >= 100) return 'text-emerald-300'
  if (p >= 75) return 'text-blue-300'
  if (p >= 50) return 'text-amber-300'
  return 'text-red-300'
}

// Default day: today, or Saturday when today is Sunday.
function defaultDay() {
  const t = new Date()
  return t.getDay() === 0 ? addDays(t, -1) : t
}

const EMPTY = { date: '', department: 'sewing', worker_name: '', product_type: '', style_description: '', hour: '', target: '', units_produced: '', defects: '', notes: '' }

export default function HourlyTracker() {
  const { rows, loading, create, update, remove } = useCollection('hourly_progress')
  const { rows: workers } = useCollection('workers', { order: 'name', ascending: true })

  const [day, setDay] = useState(iso(defaultDay()))
  const [collapsed, setCollapsed] = useState({})
  const [form, setForm] = useState(null) // null = closed; otherwise values (+ id when editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(null)

  const weekStart = startOfWeek(parse(day))
  const year = String(weekStart.getFullYear())

  const years = useMemo(() => {
    const ys = new Set([new Date().getFullYear(), 2026, 2025, 2024, Number(year)])
    rows.forEach((r) => r.date && ys.add(Number(r.date.slice(0, 4))))
    return [...ys].sort((a, b) => b - a)
  }, [rows, year])

  const workerNames = useMemo(
    () => [...new Set(workers.filter((w) => w.status !== 'terminated').map((w) => w.name).filter(Boolean))],
    [workers],
  )

  const sections = useMemo(() => {
    const dayRows = rows.filter((r) => r.date === day)
    const known = new Set(DEPTS.map((d) => d.key))
    const list = DEPTS.map((d) => ({ ...d, rows: dayRows.filter((r) => deptOf(r.department) === d.key) }))
    const other = dayRows.filter((r) => !known.has(deptOf(r.department)))
    if (other.length) list.push({ key: 'other', label: 'Other', target: null, rows: other })
    return list.map((s) => {
      const sorted = [...s.rows].sort((a, b) => hourOrder(a.hour) - hourOrder(b.hour))
      const night = sorted.filter((r) => shiftOf(r.hour) === 'night').reduce((t, r) => t + Number(r.units_produced || 0), 0)
      const total = sorted.reduce((t, r) => t + Number(r.units_produced || 0), 0)
      return { ...s, rows: sorted, day: total - night, night, total }
    })
  }, [rows, day])

  const goWeek = (n) => setDay(iso(addDays(parse(day), n * 7)))
  // Jump to the first full week (Monday) of the chosen year.
  const onYear = (y) => {
    const first = startOfWeek(new Date(Number(y), 0, 1))
    setDay(iso(first.getFullYear() < Number(y) ? addDays(first, 7) : first))
  }

  const openNew = (department = 'sewing') => { setError(''); setForm({ ...EMPTY, date: day, department }) }
  const openEdit = (r) => {
    setError('')
    setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])), department: deptOf(r.department) })
  }
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async () => {
    if (!form.date || !form.department || !form.worker_name || !form.hour) {
      setError('Date, department, team/worker and hour are required.')
      return
    }
    setSaving(true); setError('')
    const n = (v) => (v === '' || v == null ? 0 : Number(v))
    const payload = {
      date: form.date,
      department: form.department,
      worker_name: form.worker_name,
      product_type: form.product_type || null,
      style_description: form.style_description || null,
      hour: form.hour,
      shift: shiftOf(form.hour),
      target: n(form.target),
      units_produced: n(form.units_produced),
      defects: n(form.defects),
      notes: form.notes || null,
    }
    try {
      if (form.id) await update(form.id, payload)
      else await create(payload)
      setDay(form.date)
      setForm(null)
    } catch (e) {
      setError(/column/i.test(e.message || '')
        ? 'The database needs the Hourly Tracker update (supabase/hourly_tracker.sql). Ask an admin to run it.'
        : e.message || 'Could not save entry.')
    } finally { setSaving(false) }
  }

  const dayName = parse(day).toLocaleDateString('en-US', { weekday: 'long' })
  const formWeek = form?.date ? weekRange(startOfWeek(parse(form.date))) : ''
  // Keep an existing entry's name selectable even if it is no longer a team/active worker.
  const extraName = form && form.worker_name && !TEAMS.includes(form.worker_name) && !workerNames.includes(form.worker_name)
    ? form.worker_name : null

  return (
    <div className="fade-in">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-100 sm:text-2xl">Hourly Production Tracker</h1>
          <p className="text-sm text-slate-400">Enugu Fashion &amp; Garment Hub — hourly output by department</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input w-28" value={year} onChange={(e) => onYear(e.target.value)}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="btn-primary whitespace-nowrap" onClick={() => openNew()}><Plus size={16} /> Add Entry</button>
        </div>
      </div>

      {/* Week navigation */}
      <div className="mb-5 flex items-center gap-3">
        <button className="btn-ghost px-2.5 py-2.5" onClick={() => goWeek(-1)} aria-label="Previous week"><ChevronLeft size={16} /></button>
        <div className="glass-card px-6 py-2 text-center">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Week of</p>
          <p className="text-sm font-semibold text-slate-100">{weekRange(weekStart)}</p>
        </div>
        <button className="btn-ghost px-2.5 py-2.5" onClick={() => goWeek(1)} aria-label="Next week"><ChevronRight size={16} /></button>
      </div>

      {/* Day tabs */}
      <div className="mb-6 flex flex-wrap gap-2">
        {DAYS.map((name, i) => {
          const d = addDays(weekStart, i)
          const active = iso(d) === day
          const count = rows.filter((r) => r.date === iso(d)).length
          return (
            <button
              key={name}
              onClick={() => setDay(iso(d))}
              className={`rounded-xl border px-4 py-2 text-center transition ${
                active ? 'border-accent bg-accent/15 text-white' : 'border-slate-700/60 bg-slate-900/40 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <p className="text-xs text-slate-400">{name}</p>
              <p className="text-sm font-semibold">{short(d)}</p>
              {count > 0 && <p className="text-[10px] text-accent">{count} {count === 1 ? 'entry' : 'entries'}</p>}
            </button>
          )
        })}
      </div>

      {/* Department sections */}
      <div className="space-y-5">
        {sections.map((s) => (
          <div key={s.key} className="glass-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <button className="flex items-center gap-3 text-left" onClick={() => setCollapsed((c) => ({ ...c, [s.key]: !c[s.key] }))}>
                <ChevronDown size={18} className={`text-slate-400 transition ${collapsed[s.key] ? '-rotate-90' : ''}`} />
                <span className="font-semibold uppercase tracking-wide text-slate-100">{s.label}</span>
                {s.target && (
                  <span className="flex items-center gap-1 text-xs text-slate-400"><Target size={13} /> Target: {s.target}/person</span>
                )}
              </button>
              <div className="flex items-center gap-4 text-sm text-slate-400">
                <span>Day: <b className="text-emerald-300">{num(s.day)}</b></span>
                <span>Night: <b className="text-blue-300">{num(s.night)}</b></span>
                <span>Total: <b className="text-slate-100">{num(s.total)}</b></span>
                {s.key !== 'other' && (
                  <button className="flex items-center gap-1 font-medium text-accent hover:text-blue-300" onClick={() => openNew(s.key)}>
                    <Plus size={15} /> Add
                  </button>
                )}
              </div>
            </div>

            {!collapsed[s.key] && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-y border-slate-700/60 bg-slate-900/50 text-left text-xs uppercase tracking-wider text-slate-400">
                      {['Hour', 'Team / Worker', 'Product', 'Style', 'Shift', 'Target', 'Output', 'Defects', 'vs Target', 'Remarks', ''].map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-3 font-semibold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {loading ? (
                      <tr><td colSpan={11} className="px-4 py-8 text-center text-slate-500">Loading…</td></tr>
                    ) : s.rows.length === 0 ? (
                      <tr><td colSpan={11} className="px-4 py-8 text-center text-slate-500">No entries for {dayName}. Click + Add to record output.</td></tr>
                    ) : s.rows.map((r) => {
                      const target = Number(r.target || 0)
                      const pct = target ? Math.round((Number(r.units_produced || 0) / target) * 100) : null
                      return (
                        <tr key={r.id} className="hover:bg-slate-800/40">
                          <td className="whitespace-nowrap px-4 py-3 text-slate-300">{hourLabel(r.hour)}</td>
                          <td className="px-4 py-3 text-slate-200">{r.worker_name || '—'}</td>
                          <td className="px-4 py-3 text-slate-300">{r.product_type ? titleCase(r.product_type) : '—'}</td>
                          <td className="px-4 py-3 text-slate-400">{r.style_description || '—'}</td>
                          <td className="px-4 py-3 text-slate-400">{titleCase(r.shift || shiftOf(r.hour))}</td>
                          <td className="px-4 py-3 text-slate-300">{target ? num(target) : '—'}</td>
                          <td className="px-4 py-3 font-medium text-slate-100">{num(r.units_produced)}</td>
                          <td className="px-4 py-3 text-slate-400">{num(r.defects)}</td>
                          <td className={`px-4 py-3 font-semibold ${pct == null ? 'text-slate-500' : pctTone(pct)}`}>{pct == null ? '—' : `${pct}%`}</td>
                          <td className="max-w-[16rem] truncate px-4 py-3 text-slate-400" title={r.notes || ''}>{r.notes || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1">
                              <button onClick={() => openEdit(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-700 hover:text-accent" aria-label="Edit"><Pencil size={15} /></button>
                              <button onClick={() => setDeleting(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-400" aria-label="Delete"><Trash2 size={15} /></button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add / edit entry */}
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit Production Entry' : 'Add Production Entry'}
        footer={<>
          <button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Entry'}</button>
        </>}
      >
        {form && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Date</label>
              <input type="date" className="input" value={form.date} onChange={set('date')} />
            </div>
            <div>
              <label className="label">Week (auto from date)</label>
              <input className="input text-slate-400" value={formWeek} readOnly />
            </div>
            <div>
              <label className="label">Department</label>
              <select className="input" value={form.department} onChange={set('department')}>
                {DEPTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Team / Worker Name</label>
              <select className="input" value={form.worker_name} onChange={set('worker_name')}>
                <option value="">Select worker or team…</option>
                {extraName && <option value={extraName}>{extraName}</option>}
                <optgroup label="Teams">
                  {TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}
                </optgroup>
                {workerNames.length > 0 && (
                  <optgroup label="Workers">
                    {workerNames.map((w) => <option key={w} value={w}>{w}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="label">Product Type</label>
              <select className="input" value={form.product_type} onChange={set('product_type')}>
                <option value="">Select…</option>
                {opts.productType.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Style</label>
              <input className="input" placeholder="e.g. Short-sleeve shirt" value={form.style_description} onChange={set('style_description')} />
            </div>
            <div>
              <label className="label">Hour</label>
              <select className="input" value={form.hour} onChange={set('hour')}>
                <option value="">Select hour…</option>
                {extraHour(form.hour) && <option value={form.hour}>{form.hour}</option>}
                {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)} ({titleCase(shiftOf(h))})</option>)}
              </select>
            </div>
            <div>
              <label className="label">Target (this hour)</label>
              <input type="number" min="0" className="input" value={form.target} onChange={set('target')} />
            </div>
            <div>
              <label className="label">Output (units)</label>
              <input type="number" min="0" className="input" value={form.units_produced} onChange={set('units_produced')} />
            </div>
            <div>
              <label className="label">Defects</label>
              <input type="number" min="0" className="input" value={form.defects} onChange={set('defects')} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Remarks</label>
              <textarea rows={3} className="input" value={form.notes} onChange={set('notes')} />
            </div>
            {error && <p className="text-sm text-red-400 sm:col-span-2">{error}</p>}
          </div>
        )}
      </Modal>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete entry?" size="sm"
        footer={<>
          <button className="btn-ghost" onClick={() => setDeleting(null)}>Cancel</button>
          <button className="btn-danger" onClick={async () => { await remove(deleting.id); setDeleting(null) }}>Delete</button>
        </>}>
        <p className="text-sm text-slate-300">Remove this hourly entry?</p>
      </Modal>
    </div>
  )
}

// Older entries may hold a non-slot time like "14:30"; keep it selectable when editing.
function extraHour(h) {
  return h && !HOURS.includes(h)
}
