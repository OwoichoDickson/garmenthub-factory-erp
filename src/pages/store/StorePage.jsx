import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, Download, History, PackageX, Plus, Wallet } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { loadStore } from '../../api/store'
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput, Select, Spinner, Stat, Tabs, cx } from '../../ui'
import { CATEGORIES, categoryLabel, qty, stockStatus } from '../../lib/store'
import { fmtDay } from '../../lib/production'
import { naira } from '../../lib/format'
import { downloadCSV } from '../../lib/csv'
import ItemDrawer from './ItemDrawer'
import MoveDialog from './MoveDialog'

export const canManageStore = (roles) => isFullAccess(roles) || (roles || []).includes('storekeeper')

export default function StorePage() {
  const { roles } = useAuth()
  const navigate = useNavigate()
  const canEdit = canManageStore(roles)
  const q = useQuery(loadStore, [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [storeId, setStoreId] = useState('')
  const [editing, setEditing] = useState(null) // null | 'new' | item
  const [moving, setMoving] = useState(null) // null | 'received' | 'issued' | 'adjusted'

  const m = useMemo(() => {
    if (!q.data) return null
    const items = q.data.items.filter((i) => i.active || tab === 'inactive')
    const withStatus = items.map((i) => ({ ...i, status: stockStatus(i.on_hand, i.reorder_level) }))
    const active = withStatus.filter((i) => i.active)
    return {
      all: withStatus,
      low: active.filter((i) => i.status.key === 'low').length,
      out: active.filter((i) => i.status.key === 'out').length,
      value: active.reduce((s, i) => s + Math.max(0, i.on_hand) * Number(i.unit_cost || 0), 0),
      count: active.length,
    }
  }, [q.data, tab])

  const rows = useMemo(() => {
    if (!m) return []
    const s = search.trim().toLowerCase()
    return m.all.filter((i) => {
      if (tab === 'low' && i.status.key !== 'low') return false
      if (tab === 'out' && i.status.key !== 'out') return false
      if (tab === 'inactive' && i.active) return false
      if (category && i.category !== category) return false
      if (storeId && i.store_id !== storeId) return false
      return !s || i.name.toLowerCase().includes(s) || (i.code || '').toLowerCase().includes(s)
    })
  }, [m, tab, search, category, storeId])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load the store" text={q.error.message} /></Card>

  const { storeById } = q.data
  const exportCsv = () => downloadCSV(`store-levels-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Code', 'Item', 'Category', 'Store', 'Unit', 'Opening', 'Received', 'Issued', 'On hand', 'Reorder level', 'Status', 'Unit cost', 'Value'],
    rows.map((i) => ({
      Code: i.code, Item: i.name, Category: categoryLabel(i.category), Store: storeById[i.store_id]?.name || '', Unit: i.unit,
      Opening: i.opening, Received: i.total_in, Issued: i.total_issued, 'On hand': i.on_hand, 'Reorder level': i.reorder_level,
      Status: i.status.label, 'Unit cost': i.unit_cost, Value: Math.max(0, i.on_hand) * Number(i.unit_cost || 0),
    })))

  return (
    <div className="fade-in">
      <PageHeader
        title="Store"
        subtitle="What's in the store, what came in and what was given out."
        actions={<>
          <Link to="/store/history"><Button variant="secondary" icon={History}>History</Button></Link>
          {canEdit && <>
            <Button variant="secondary" icon={ArrowDownToLine} onClick={() => setMoving('received')}>Receive</Button>
            <Button icon={ArrowUpFromLine} onClick={() => setMoving('issued')}>Issue</Button>
          </>}
        </>}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Items tracked" value={m.count} hint={`${q.data.stores.length} stores`} icon={Boxes} />
        <Stat label="Stock value" value={naira(m.value)} hint="On hand × unit cost" icon={Wallet} />
        <Stat label="Running low" value={m.low} hint="At or below reorder level" icon={AlertTriangle} tone={m.low ? 'warn' : 'good'} />
        <Stat label="Out of stock" value={m.out} hint={m.out ? 'Needs restocking' : 'Nothing has run out'} icon={PackageX} tone={m.out ? 'bad' : 'good'} />
      </div>

      <Card>
        <div className="space-y-3 border-b border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={tab} onChange={setTab} tabs={[
              { value: 'all', label: 'All items' },
              { value: 'low', label: `Low · ${m.low}` },
              { value: 'out', label: `Out · ${m.out}` },
              { value: 'inactive', label: 'Hidden' },
            ]} />
            <div className="flex items-center gap-2">
              <Button variant="ghost" icon={Download} onClick={exportCsv} disabled={!rows.length}>CSV</Button>
              {canEdit && <Button variant="secondary" icon={Plus} onClick={() => setEditing('new')}>New item</Button>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_190px_160px]">
            <SearchInput value={search} onChange={setSearch} placeholder="Search item or code…" />
            <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              <option value="">All categories</option>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
            <Select value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Store">
              <option value="">All stores</option>
              {q.data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Boxes} title={q.data.items.length ? 'No items match' : 'No store items yet'}
            text={q.data.items.length ? 'Try a different search or filter.' : 'Add the items you keep in the store, with their opening stock.'}
            action={canEdit && !q.data.items.length && <Button icon={Plus} onClick={() => setEditing('new')}>New item</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                  <th className="pl-5">Item</th>
                  <th className="hidden lg:table-cell">Category</th>
                  <th className="hidden xl:table-cell">Store</th>
                  <th className="hidden xl:table-cell text-right">Received</th>
                  <th className="hidden xl:table-cell text-right">Issued</th>
                  <th className="text-right">On hand</th>
                  <th className="hidden sm:table-cell text-right">Reorder at</th>
                  <th>Status</th>
                  <th className="hidden lg:table-cell pr-5">Last movement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((i) => (
                  <tr key={i.id} onClick={() => navigate(`/store/items/${i.id}`)} className="cursor-pointer hover:bg-surface-2">
                    <td className="py-3 pl-5 pr-4">
                      <Link to={`/store/items/${i.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:text-brand">{i.name}</Link>
                      <p className="text-xs text-ink-3">{i.code}{i.color ? ` · ${i.color}` : ''}</p>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-ink-2 lg:table-cell">{categoryLabel(i.category)}</td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-ink-2 xl:table-cell">{storeById[i.store_id]?.name || '—'}</td>
                    <td className="hidden px-4 py-3 text-right tabular-nums text-ink-2 xl:table-cell">{qty(i.total_in)}</td>
                    <td className="hidden px-4 py-3 text-right tabular-nums text-ink-2 xl:table-cell">{qty(i.total_issued)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <span className={cx('font-semibold tabular-nums', i.status.key === 'out' ? 'text-bad' : i.status.key === 'low' ? 'text-warn' : 'text-ink')}>{qty(i.on_hand)}</span>
                      <span className="text-xs text-ink-3"> {i.unit}</span>
                    </td>
                    <td className="hidden px-4 py-3 text-right tabular-nums text-ink-3 sm:table-cell">{qty(i.reorder_level)}</td>
                    <td className="px-4 py-3"><Badge tone={i.status.tone} dot>{i.status.label}</Badge></td>
                    <td className="hidden whitespace-nowrap py-3 pl-4 pr-5 text-ink-3 lg:table-cell">{i.last_move ? fmtDay(i.last_move) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && <ItemDrawer open item={editing === 'new' ? null : editing} store={q.data} onClose={() => setEditing(null)} onSaved={q.reload} />}
      {moving && <MoveDialog open mode={moving} store={q.data} onClose={() => setMoving(null)} onSaved={q.reload} />}
    </div>
  )
}
