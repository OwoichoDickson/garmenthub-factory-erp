import { Pencil, Trash2, Inbox, Star } from 'lucide-react'
import StatusBadge from './StatusBadge'
import { Card, Progress } from '../ui'
import { naira, num, fmtDate, fmtDateTime } from '../lib/format'

function ProgressCell({ row, col }) {
  const a = Number(row[col.num] || 0)
  const b = Number(row[col.den] || 0)
  const pct = b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0
  const tone = pct >= 100 ? 'good' : pct >= 60 ? 'brand' : 'warn'
  return (
    <div className="min-w-[120px]">
      <div className="mb-1 flex justify-between text-xs text-ink-3">
        <span>{num(a)} / {num(b)}</span>
        <span>{pct}%</span>
      </div>
      <Progress value={pct} tone={tone} size="sm" />
    </div>
  )
}

function Rating({ value }) {
  const v = Number(value || 0)
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={i <= v ? 'fill-warn text-warn' : 'text-line-strong'} />
      ))}
    </span>
  )
}

function Cell({ row, col }) {
  const v = row[col.key]
  switch (col.type) {
    case 'currency': return naira(v)
    case 'number': return num(v)
    case 'date': return fmtDate(v)
    case 'datetime': return fmtDateTime(v)
    case 'badge': return <StatusBadge value={v} />
    case 'rating': return <Rating value={v} />
    case 'progress': return <ProgressCell row={row} col={col} />
    case 'bool': return v ? 'Yes' : 'No'
    case 'tags':
      return Array.isArray(v) && v.length
        ? <span className="flex flex-wrap gap-1">{v.map((t, i) => (
            <span key={i} className="chip bg-surface-3 text-ink-2">{t}</span>
          ))}</span>
        : <span className="text-ink-3">—</span>
    default:
      return v == null || v === '' ? <span className="text-ink-3">—</span> : String(v)
  }
}

export default function DataTable({ columns, rows, loading, onEdit, onDelete, rowAccent }) {
  const hasActions = onEdit || onDelete

  if (loading) {
    return (
      <Card className="overflow-hidden">
        <div className="animate-pulse divide-y divide-line">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-4 px-4 py-3.5">
              {columns.map((_, j) => (
                <div key={j} className="h-3.5 flex-1 rounded bg-surface-3" />
              ))}
            </div>
          ))}
        </div>
      </Card>
    )
  }

  if (!rows.length) {
    return (
      <Card className="grid place-items-center px-6 py-16 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-3 text-ink-3"><Inbox size={22} /></span>
        <p className="mt-3 text-sm font-semibold text-ink">No records found</p>
        <p className="text-sm text-ink-3">Try adjusting the filters or add a new entry.</p>
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3">
              {columns.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-4 py-2.5 font-medium">{c.label}</th>
              ))}
              {hasActions && <th className="px-4 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, i) => (
              <tr
                key={row.id || i}
                className={`transition hover:bg-surface-2 ${rowAccent?.(row) ? 'bg-warn-soft/50' : ''}`}
              >
                {columns.map((c) => (
                  <td key={c.key} className="whitespace-nowrap px-4 py-3 text-ink">
                    <Cell row={row} col={c} />
                  </td>
                ))}
                {hasActions && (
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {onEdit && (
                        <button
                          onClick={() => onEdit(row)}
                          className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-3 hover:text-brand"
                          title="Edit" aria-label="Edit"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          onClick={() => onDelete(row)}
                          className="rounded-lg p-1.5 text-ink-3 hover:bg-bad-soft hover:text-bad"
                          title="Delete" aria-label="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
