import { useEffect, useRef, useState } from 'react'
import {
  Upload, FileDown, FileUp, Loader2, CheckCircle2, AlertTriangle, Database, ChevronRight, ArrowRightLeft,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import AccessDenied from '../components/AccessDenied'
import { useAuth } from '../auth/AuthContext'
import { isFullAccess } from '../auth/roles'
import { IMPORT_ENTITIES, coerce, DEDUPE, rowKey } from '../api/importEntities'
import { table } from '../api/db'
import { parseCSV, downloadCSV } from '../lib/csv'
import { supabase } from '../lib/supabase'
import { Button, Card, useToast } from '../ui'

const BATCH = 100

function EntityCard({ entity }) {
  const inputRef = useRef(null)
  const [state, setState] = useState({ status: 'idle' }) // idle | importing | done | error

  const headers = entity.fields.map((f) => f.name)

  const downloadTemplate = () => downloadCSV(`${entity.key}_template.csv`, headers, [])

  const handleFile = async (file) => {
    if (!file) return
    setState({ status: 'importing', total: 0, imported: 0, skipped: 0, duplicates: 0, reasons: [] })
    try {
      const text = await file.text()
      const { records } = parseCSV(text)
      const total = records.length

      // Load existing natural keys so we can ignore duplicates already in the DB.
      const dedupeCols = DEDUPE[entity.key] || null
      const seen = new Set()
      if (dedupeCols) {
        const existing = await table(entity.table).select(dedupeCols)
        for (const r of existing) {
          const k = rowKey(r, dedupeCols)
          if (k) seen.add(k)
        }
      }

      // Coerce types and check required columns; keep the CSV line number for messages.
      const reasons = []
      let duplicates = 0
      let skipped = 0
      let rows = []
      records.forEach((raw, idx) => {
        const line = idx + 2 // +1 for header row, +1 for 1-based
        const row = {}
        for (const fld of entity.fields) row[fld.name] = coerce(raw[fld.name], fld.type)
        const missing = entity.required.filter((r) => row[r] == null || row[r] === '')
        if (missing.length) {
          skipped += 1
          reasons.push(`Row ${line}: missing ${missing.join(', ')}`)
          return
        }
        rows.push({ data: row, line })
      })

      // Entity-specific clean-up: names -> ids, value checks.
      if (entity.prepare) {
        const prepared = await entity.prepare(rows.map((r) => r.data))
        rows = rows.flatMap((r, i) => {
          const p = prepared[i]
          if (p.error) {
            skipped += 1
            reasons.push(`Row ${r.line}: ${p.error}`)
            return []
          }
          return [{ ...p, line: r.line }]
        })
      }

      // Duplicate check — against the DB and rows earlier in this same file.
      const valid = rows.filter((r) => {
        const k = rowKey(r.data, dedupeCols)
        if (k && seen.has(k)) {
          duplicates += 1
          reasons.push(`Row ${r.line}: duplicate (${k}) — ignored`)
          return false
        }
        if (k) seen.add(k)
        return true
      })

      const insert = async (batch) => {
        const inserted = await table(entity.table).bulkCreate(batch.map((b) => b.data))
        if (entity.afterInsert) await entity.afterInsert(inserted, batch)
        return inserted.length || batch.length
      }

      let imported = 0
      for (let i = 0; i < valid.length; i += BATCH) {
        const batch = valid.slice(i, i + BATCH)
        try {
          // Fast path: insert the whole batch in one request.
          imported += await insert(batch)
        } catch (batchErr) {
          // A bad row poisoned the batch — retry each row alone so the good ones
          // still import and only the genuinely-bad rows are skipped.
          // (If only afterInsert failed, the rows are already in: report, don't retry.)
          if (/^items saved/.test(batchErr.message)) {
            imported += batch.length
            reasons.push(batchErr.message)
          } else {
            for (const item of batch) {
              try {
                imported += await insert([item])
              } catch (rowErr) {
                skipped += 1
                reasons.push(`Row ${item.line}: ${rowErr.message}`)
              }
              setState({ status: 'importing', total, imported, skipped, duplicates, reasons })
            }
          }
        }
        setState({ status: 'importing', total, imported, skipped, duplicates, reasons })
      }

      setState({ status: 'done', total, imported, skipped, duplicates, reasons })
    } catch (e) {
      setState({ status: 'error', message: e.message })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const pct = state.total ? Math.round(((state.imported + state.skipped) / state.total) * 100) : 0

  return (
    <div className="glass-card flex flex-col p-5">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand/20">
            <Database size={18} />
          </div>
          <div>
            <p className="font-semibold text-ink">{entity.label}</p>
            <p className="text-xs text-ink-3">{entity.fields.length} columns</p>
          </div>
        </div>
      </div>

      {entity.hint && <p className="mt-3 text-xs text-ink-3">{entity.hint}</p>}

      <div className="mt-4 flex gap-2">
        <button className="btn-ghost min-w-0 flex-1 whitespace-nowrap px-3" onClick={downloadTemplate}>
          <FileDown size={15} /> Template
        </button>
        <button
          className="btn-primary min-w-0 flex-1 whitespace-nowrap px-3"
          onClick={() => inputRef.current?.click()}
          disabled={state.status === 'importing'}
        >
          {state.status === 'importing' ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />}
          Upload CSV
        </button>
        <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])} />
      </div>

      {/* Progress */}
      {state.status === 'importing' && (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-ink-3">
            <span>Importing…</span><span>{pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
            <div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* Summary */}
      {state.status === 'done' && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2 rounded-lg bg-good-soft px-3 py-2 text-sm text-good ring-1 ring-good/30">
            <CheckCircle2 size={16} /> {state.imported} record{state.imported === 1 ? '' : 's'} imported
            {state.duplicates > 0 && <span className="text-warn">· {state.duplicates} duplicate{state.duplicates === 1 ? '' : 's'} ignored</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
            <Stat label="Found" value={state.total} />
            <Stat label="Imported" value={state.imported} tone="text-good" />
            <Stat label="Duplicates" value={state.duplicates || 0} tone={state.duplicates ? 'text-warn' : 'text-ink-2'} />
            <Stat label="Skipped" value={state.skipped} tone={state.skipped ? 'text-bad' : 'text-ink-2'} />
          </div>
          {state.reasons.length > 0 && (
            <details className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
              <summary className="flex cursor-pointer items-center gap-1.5">
                <AlertTriangle size={14} /> {state.reasons.length} row{state.reasons.length === 1 ? '' : 's'} skipped or ignored
              </summary>
              <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                {state.reasons.slice(0, 50).map((r, i) => <li key={i}>• {r}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}

      {state.status === 'error' && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad ring-1 ring-bad/30">
          <AlertTriangle size={16} /> {state.message || 'Could not read file.'}
        </div>
      )}
    </div>
  )
}

const PENDING_LABELS = {
  workers: ['worker', 'workers'], bin_items: ['bin item', 'bin items'],
  bin_entries: ['bin issue', 'bin issues'], raw_materials: ['raw material', 'raw materials'],
}
const REPORT_LABELS = [
  ['staff_created', 'Staff added'], ['staff_matched', 'Matched to existing staff'],
  ['items_created', 'Store items added'], ['items_matched', 'Matched to existing items'],
  ['opening_moves', 'Opening stock entries'], ['issues', 'Issues replayed'],
  ['adjustments', 'Balance corrections'], ['entries_skipped', 'Old issues skipped'],
  ['attendance_relinked', 'Attendance rows re-linked'], ['hourly_relinked', 'Hourly rows re-linked'],
]

/** Moves rows in the old tables (workers, Bin Book, raw materials) into staff and the store. */
function MoveOldData() {
  const toast = useToast()
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState(null)

  const load = async () => {
    const { data, error } = await supabase.rpc('legacy_pending')
    if (!error) setPending(data)
  }
  useEffect(() => { load() }, [])

  const waiting = pending ? Object.keys(PENDING_LABELS).reduce((n, k) => n + (pending[k] || 0), 0) : 0
  if (!pending || (!waiting && !report)) return null

  const run = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('migrate_legacy_data')
    setBusy(false)
    if (error) return toast(error.message, 'bad')
    setReport(data)
    toast('Old records moved')
    load()
  }

  return (
    <Card className="mb-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn">
            <ArrowRightLeft size={18} />
          </div>
          <div>
            <p className="font-semibold text-ink">Move old data</p>
            <p className="mt-0.5 text-sm text-ink-3">
              {waiting
                ? <>Waiting in the old tables: {Object.entries(PENDING_LABELS).filter(([k]) => pending[k]).map(([k, l]) => `${pending[k]} ${l[pending[k] === 1 ? 0 : 1]}`).join(', ')}.
                  {' '}Workers become staff; Bin Book and raw materials become store items with their stock history. Old tables are left as they are, and running it again won’t duplicate anything.</>
                : 'Everything in the old tables has been moved.'}
            </p>
          </div>
        </div>
        {waiting > 0 && <Button onClick={run} loading={busy} disabled={busy}>Move {waiting} record{waiting === 1 ? '' : 's'}</Button>}
      </div>
      {report && (
        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-5">
          {REPORT_LABELS.map(([k, l]) => (
            <Stat key={k} label={l} value={report[k] ?? 0}
              tone={k === 'entries_skipped' && report[k] ? 'text-warn' : report[k] ? 'text-ink' : 'text-ink-3'} />
          ))}
        </div>
      )}
      {report?.notes?.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-warn">{report.notes.slice(0, 20).map((n, i) => <li key={i}>• {n}</li>)}</ul>
      )}
    </Card>
  )
}

function Stat({ label, value, tone = 'text-ink-2' }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 py-2">
      <p className={`text-base font-bold ${tone}`}>{value}</p>
      <p className="text-[11px] text-ink-3">{label}</p>
    </div>
  )
}

export default function ImportCenter() {
  const { roles } = useAuth()
  if (!isFullAccess(roles)) {
    return <AccessDenied message="The Import Center is restricted to administrators." />
  }

  return (
    <div className="fade-in">
      <PageHeader title="Import Center" icon={Upload} subtitle="Upload CSV files to bulk-import records" />

      <div className="mb-6 flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-4 text-sm text-ink-3">
        <FileDown size={18} className="mt-0.5 shrink-0 text-brand" />
        <p>
          Download a <span className="text-ink">template</span> first to get the exact column
          headers, fill in your rows, then <span className="text-ink">upload the CSV</span>.
          Headers must match the template exactly. Records import in batches of {BATCH}.
        </p>
      </div>

      <MoveOldData />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {IMPORT_ENTITIES.filter((e) => !e.legacy).map((e) => <EntityCard key={e.key} entity={e} />)}
      </div>

      <details className="group mt-8">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink">
          <ChevronRight size={16} className="transition-transform group-open:rotate-90" />
          Old tables
          <span className="font-normal text-ink-3">· for bringing records across from the previous system</span>
        </summary>
        <p className="mt-2 text-sm text-ink-3">
          Import old Workers, Bin Book or Raw Materials CSVs here, then use <span className="text-ink">Move old data</span> above
          to turn them into staff and store items.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {IMPORT_ENTITIES.filter((e) => e.legacy).map((e) => <EntityCard key={e.key} entity={e} />)}
        </div>
      </details>
    </div>
  )
}
