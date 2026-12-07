import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Download, Pencil, Scale, Trash2, Undo2 } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { deleteMove, loadMoves, loadStore } from '../../api/store'
import { loadPeople } from '../../api/production'
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, IconButton, Progress, Spinner, Stat, cx, useToast } from '../../ui'
import { categoryLabel, issuedToText, moveKind, qty, qtyUnit, stockStatus } from '../../lib/store'
import { fmtDay } from '../../lib/production'
import { naira } from '../../lib/format'
import { friendlyError } from '../../lib/people'
import { downloadCSV } from '../../lib/csv'
import { canManageStore } from './StorePage'
import ItemDrawer from './ItemDrawer'
import MoveDialog from './MoveDialog'

export default function ItemDetail() {
  const { id } = useParams()
  const { roles, user } = useAuth()
  const toast = useToast()
  const canEdit = canManageStore(roles)
  const q = useQuery(async () => {
    const [store, moves, people] = await Promise.all([loadStore(), loadMoves({ itemId: id }), loadPeople()])
    return { store, moves, people }
  }, [id])
  const [editing, setEditing] = useState(false)
  const [moving, setMoving] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)

  // Bin card: oldest first with a running balance, shown newest first.
  const ledger = useMemo(() => {
    if (!q.data) return []
    const asc = [...q.data.moves].sort((a, b) => (a.move_date === b.move_date ? a.created_at.localeCompare(b.created_at) : a.move_date.localeCompare(b.move_date)))
    let bal = 0
    return asc.map((m) => { bal += Number(m.delta); return { ...m, balance: bal } }).reverse()
  }, [q.data])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load this item" text={q.error.message} /></Card>
  const item = q.data.store.itemById[id]
  if (!item) return <Card><EmptyState title="Item not found" action={<Link to="/store"><Button variant="secondary" icon={ArrowLeft}>Back to store</Button></Link>} /></Card>

  const st = stockStatus(item.on_hand, item.reorder_level)
  const { supplierById, storeById } = q.data.store
  const people = q.data.people
  const levelPct = item.reorder_level > 0 ? Math.min(100, Math.round((item.on_hand / (item.reorder_level * 3)) * 100)) : null
  const canRemove = (m) => isFullAccess(roles) || (m.recorded_by === user?.id && Date.now() - new Date(m.created_at).getTime() < 86400000)

  const remove = async () => {
    setBusy(true)
    try { await deleteMove(removing.id); toast('Entry removed'); q.reload() }
    catch (e) { toast(friendlyError(e), 'bad') }
    finally { setBusy(false); setRemoving(null) }
  }

  const exportCsv = () => downloadCSV(`bin-card-${item.code || item.name}.csv`, ['Date', 'Type', 'In', 'Out', 'Balance', 'Reference', 'From / to', 'Notes'],
    ledger.map((m) => ({
      Date: m.move_date, Type: moveKind(m.kind).label, In: m.delta > 0 ? m.delta : '', Out: m.delta < 0 ? -m.delta : '', Balance: m.balance,
      Reference: m.reference || '', 'From / to': m.kind === 'received' ? supplierById[m.supplier_id]?.name || '' : issuedToText(m, people), Notes: m.notes || '',
    })))

  return (
    <div className="fade-in">
      <Link to="/store" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />Store</Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight text-ink">{item.name}<Badge tone={st.tone} dot>{st.label}</Badge>{!item.active && <Badge>Hidden</Badge>}</h1>
          <p className="mt-1 text-sm text-ink-3">{[item.code, categoryLabel(item.category), storeById[item.store_id]?.name, item.color, supplierById[item.supplier_id] && `Supplier: ${supplierById[item.supplier_id].name}`].filter(Boolean).join(' · ')}</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
            <Button variant="secondary" icon={Scale} onClick={() => setMoving('adjusted')}>Adjust</Button>
            <Button variant="secondary" icon={Undo2} onClick={() => setMoving('returned')}>Return</Button>
            <Button variant="secondary" icon={ArrowDownToLine} onClick={() => setMoving('received')}>Receive</Button>
            <Button icon={ArrowUpFromLine} onClick={() => setMoving('issued')} disabled={item.on_hand <= 0}>Issue</Button>
          </div>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[13px] font-medium text-ink-3">On hand</p>
          <p className={cx('mt-1 text-2xl font-bold tracking-tight', st.key === 'out' ? 'text-bad' : st.key === 'low' ? 'text-warn' : 'text-ink')}>{qty(item.on_hand)} <span className="text-sm font-medium text-ink-3">{item.unit}</span></p>
          {levelPct != null && <Progress value={levelPct} tone={st.tone === 'neutral' ? 'brand' : st.tone} size="sm" className="mt-3" />}
          <p className="mt-1.5 text-xs text-ink-3">{item.reorder_level > 0 ? `Reorder at ${qtyUnit(item.reorder_level, item.unit)}` : 'No reorder level set'}{item.unit_cost > 0 && ` · worth ${naira(Math.max(0, item.on_hand) * item.unit_cost)}`}</p>
        </Card>
        <Stat label="Opening stock" value={qtyUnit(item.opening, item.unit)} icon={Scale} />
        <Stat label="Received / returned" value={qtyUnit(item.total_in, item.unit)} icon={ArrowDownToLine} tone="good" />
        <Stat label="Issued" value={qtyUnit(item.total_issued, item.unit)} icon={ArrowUpFromLine} tone="warn" />
      </div>

      <Card>
        <CardHeader title="Bin card" subtitle="Every movement in and out, with the balance after each one"
          actions={<Button variant="ghost" size="sm" icon={Download} onClick={exportCsv} disabled={!ledger.length}>CSV</Button>} />
        {ledger.length === 0 ? <EmptyState title="No movements yet" text="Opening stock, receipts and issues will be listed here." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                  <th className="pl-5">Date</th><th>Type</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-right">Balance</th>
                  <th className="hidden md:table-cell">From / to</th><th className="hidden lg:table-cell">Reference / notes</th><th className="w-12 pr-5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ledger.map((m) => {
                  const k = moveKind(m.kind)
                  const party = m.kind === 'received' ? supplierById[m.supplier_id]?.name : issuedToText(m, people)
                  return (
                    <tr key={m.id} className="hover:bg-surface-2">
                      <td className="whitespace-nowrap py-2.5 pl-5 pr-4 text-ink-2">{fmtDay(m.move_date)}</td>
                      <td className="px-4 py-2.5"><Badge tone={k.tone}>{k.label}</Badge></td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-good">{m.delta > 0 ? qty(m.delta) : ''}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-warn">{m.delta < 0 ? qty(-m.delta) : ''}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">{qty(m.balance)}</td>
                      <td className="hidden px-4 py-2.5 text-ink-2 md:table-cell">{party || '—'}</td>
                      <td className="hidden max-w-[260px] px-4 py-2.5 lg:table-cell">
                        <span className="text-ink-2">{m.reference}</span>
                        {m.notes && <span className="block truncate text-xs text-ink-3" title={m.notes}>{m.notes}</span>}
                        {!m.reference && !m.notes && <span className="text-ink-3">—</span>}
                      </td>
                      <td className="py-2.5 pr-5 text-right">
                        {canEdit && canRemove(m) && <IconButton icon={Trash2} size={15} label="Remove entry" onClick={() => setRemoving(m)} />}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && <ItemDrawer open item={item} store={q.data.store} onClose={() => setEditing(false)} onSaved={q.reload} />}
      {moving && <MoveDialog open mode={moving} itemId={item.id} store={q.data.store} onClose={() => setMoving(null)} onSaved={q.reload} />}
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} loading={busy} confirmLabel="Remove"
        title="Remove this entry?" text={removing ? `${moveKind(removing.kind).label} of ${qtyUnit(Math.abs(removing.delta), item.unit)} on ${fmtDay(removing.move_date)} will be removed and the stock level recalculated.` : ''} />
    </div>
  )
}
