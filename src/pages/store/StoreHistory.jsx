import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Download, History } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadMoves, loadStore } from '../../api/store'
import { loadPeople } from '../../api/production'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, SearchInput, Select, Spinner, Stat } from '../../ui'
import { MOVE_KINDS, issuedToText, moveKind, qty } from '../../lib/store'
import { addDays, fmtDay, isoDate } from '../../lib/production'
import { naira } from '../../lib/format'
import { downloadCSV } from '../../lib/csv'

export default function StoreHistory() {
  const [from, setFrom] = useState(isoDate(addDays(new Date(), -30)))
  const [to, setTo] = useState(isoDate())
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const q = useQuery(async () => {
    const [store, moves, people] = await Promise.all([loadStore(), loadMoves({ from, to, kind: kind || undefined }), loadPeople()])
    return { store, moves, people }
  }, [from, to, kind])

  const rows = useMemo(() => {
    if (!q.data) return []
    const s = search.trim().toLowerCase()
    const { itemById, supplierById } = q.data.store
    return q.data.moves.map((m) => {
      const item = itemById[m.item_id]
      const party = m.kind === 'received' ? supplierById[m.supplier_id]?.name || '' : issuedToText(m, q.data.people)
      return { ...m, item, party }
    }).filter((m) => !s || [m.item?.name, m.item?.code, m.reference, m.party, m.notes].some((x) => (x || '').toLowerCase().includes(s)))
  }, [q.data, search])

  const totals = useMemo(() => {
    const t = { inValue: 0, outValue: 0, receipts: 0, issues: 0 }
    for (const m of rows) {
      const cost = Number(m.unit_cost ?? m.item?.unit_cost ?? 0)
      if (m.kind === 'received') { t.receipts++; t.inValue += m.quantity * cost }
      if (m.kind === 'issued') { t.issues++; t.outValue += m.quantity * cost }
    }
    return t
  }, [rows])

  const exportCsv = () => downloadCSV(`store-history-${from}-to-${to}.csv`, ['Date', 'Item', 'Code', 'Type', 'Quantity', 'Unit', 'Reference', 'From / to', 'Notes'],
    rows.map((m) => ({ Date: m.move_date, Item: m.item?.name || '', Code: m.item?.code || '', Type: moveKind(m.kind).label, Quantity: m.delta, Unit: m.item?.unit || '', Reference: m.reference || '', 'From / to': m.party, Notes: m.notes || '' })))

  return (
    <div className="fade-in">
      <Link to="/store" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />Store</Link>
      <PageHeader title="Store history" subtitle="All stock received, issued, returned and adjusted." />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Receipts" value={totals.receipts} icon={ArrowDownToLine} tone="good" />
        <Stat label="Value received" value={naira(totals.inValue)} hint="At receipt cost" icon={ArrowDownToLine} tone="good" />
        <Stat label="Issues" value={totals.issues} icon={ArrowUpFromLine} tone="warn" />
        <Stat label="Value issued" value={naira(totals.outValue)} hint="At item unit cost" icon={ArrowUpFromLine} tone="warn" />
      </div>

      <Card>
        <div className="grid items-end gap-2 border-b border-line p-4 sm:grid-cols-3 xl:grid-cols-[150px_150px_170px_1fr_auto]">
          <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Type">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(MOVE_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          <SearchInput value={search} onChange={setSearch} placeholder="Item, reference, team…" className="sm:col-span-2 xl:col-span-1" />
          <Button variant="ghost" icon={Download} onClick={exportCsv} disabled={!rows.length}>CSV</Button>
        </div>

        {q.loading && !q.data ? <div className="grid place-items-center py-16"><Spinner /></div>
          : q.error ? <EmptyState title="Could not load history" text={q.error.message} />
          : rows.length === 0 ? <EmptyState icon={History} title="No movements" text="Nothing matches these dates and filters." />
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                    <th className="pl-5">Date</th><th>Item</th><th>Type</th><th className="text-right">Quantity</th>
                    <th className="hidden md:table-cell">From / to</th><th className="hidden xl:table-cell pr-5">Reference / notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((m) => (
                    <tr key={m.id} className="hover:bg-surface-2">
                      <td className="whitespace-nowrap py-2.5 pl-5 pr-4 text-ink-2">{fmtDay(m.move_date)}</td>
                      <td className="min-w-[180px] px-4 py-2.5">
                        <Link to={`/store/items/${m.item_id}`} className="font-medium text-ink hover:text-brand">{m.item?.name || 'Deleted item'}</Link>
                        <span className="block text-xs text-ink-3">{m.item?.code}</span>
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={moveKind(m.kind).tone}>{moveKind(m.kind).label}</Badge></td>
                      <td className={`whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums ${m.delta < 0 ? 'text-warn' : 'text-good'}`}>
                        {m.delta > 0 ? '+' : '−'}{qty(Math.abs(m.delta))} <span className="text-xs font-normal text-ink-3">{m.item?.unit}</span>
                      </td>
                      <td className="hidden px-4 py-2.5 text-ink-2 md:table-cell">{m.party || '—'}</td>
                      <td className="hidden max-w-[280px] py-2.5 pl-4 pr-5 xl:table-cell">
                        <span className="text-ink-2">{m.reference}</span>
                        {m.notes && <span className="block truncate text-xs text-ink-3" title={m.notes}>{m.notes}</span>}
                        {!m.reference && !m.notes && <span className="text-ink-3">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </div>
  )
}
