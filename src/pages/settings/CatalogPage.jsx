import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Info, Layers, Pencil, Plus, Shirt, Trash2 } from 'lucide-react'
import { useCollection } from '../../hooks/useCollection'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { table } from '../../api/db'
import {
  Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, IconButton, Input, PageHeader, Spinner,
  Switch, WeightDots, cx, useToast,
} from '../../ui'
import { friendlyError } from '../../lib/people'

const DIFFICULTY = { 1: 'Very easy', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Very hard' }

export default function CatalogPage() {
  const { roles } = useAuth()
  const canEdit = isFullAccess(roles)
  const toast = useToast()
  const products = useCollection('products', { order: 'sort_order', ascending: true })
  const ops = useCollection('operations', { order: 'sort_order', ascending: true })

  const [selected, setSelected] = useState(null)
  const [productDialog, setProductDialog] = useState(null) // null | 'new' | product
  const [opDialog, setOpDialog] = useState(null)           // null | 'new' | operation
  const [confirm, setConfirm] = useState(null)              // { kind, row }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!selected && products.rows.length) setSelected(products.rows[0].id)
    if (selected && products.rows.length && !products.rows.some((p) => p.id === selected)) setSelected(products.rows[0].id)
  }, [products.rows, selected])

  const opsByProduct = useMemo(() => {
    const m = {}
    for (const o of ops.rows) (m[o.product_id] ||= []).push(o)
    for (const k in m) m[k].sort((a, b) => a.sort_order - b.sort_order)
    return m
  }, [ops.rows])

  const product = products.rows.find((p) => p.id === selected)
  const list = opsByProduct[selected] || []
  const points = (pid) => (opsByProduct[pid] || []).filter((o) => o.active).reduce((s, o) => s + o.weight, 0)

  const run = async (fn, okMsg) => {
    setBusy(true)
    try { await fn(); if (okMsg) toast(okMsg) } catch (e) { toast(friendlyError(e), 'bad') } finally { setBusy(false) }
  }

  const setWeight = (o, weight) => o.weight !== weight &&
    run(() => ops.update(o.id, { weight }), `${o.name}: difficulty ${weight}`)
  const toggleActive = (o) => run(() => ops.update(o.id, { active: !o.active }), o.active ? `${o.name} hidden` : `${o.name} shown`)
  const move = (idx, dir) => run(async () => {
    const a = list[idx], b = list[idx + dir]
    if (!a || !b) return
    // Swap positions (re-number the list so ties don't get stuck).
    const order = list.map((o) => o.id)
    ;[order[idx], order[idx + dir]] = [order[idx + dir], order[idx]]
    await Promise.all(order.map((id, i) => table('operations').update(id, { sort_order: i + 1 })))
    await ops.reload()
  })

  return (
    <div className="fade-in">
      <PageHeader
        eyebrow="Settings"
        title="Products & tasks"
        subtitle="The operations that make up each garment, graded by difficulty from 1 (easiest) to 5 (hardest)."
        actions={canEdit && <Button icon={Plus} variant="secondary" onClick={() => setProductDialog('new')}>Add product</Button>}
      />

      <Card className="mb-5 flex items-start gap-3 bg-brand-soft/50 p-4">
        <Info size={18} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-sm text-ink-2">
          A person's productivity is <span className="font-semibold text-ink">quantity × difficulty</span>.
          For example, 30 collars (difficulty 5) and 40 hems (difficulty 3) = 150 + 120 = <span className="font-semibold text-ink">270 points</span>.
          Changing a difficulty here only affects work logged from now on.
        </p>
      </Card>

      {products.loading || ops.loading ? (
        <div className="grid place-items-center py-20"><Spinner /></div>
      ) : products.rows.length === 0 ? (
        <Card><EmptyState icon={Layers} title="No products yet" text="Add the garments your factory makes, then list the operations for each." action={canEdit && <Button icon={Plus} onClick={() => setProductDialog('new')}>Add product</Button>} /></Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          {/* Product list */}
          <Card className="h-fit p-2">
            {products.rows.map((p) => {
              const n = (opsByProduct[p.id] || []).filter((o) => o.active).length
              return (
                <button key={p.id} onClick={() => setSelected(p.id)}
                  className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                    p.id === selected ? 'bg-brand-soft' : 'hover:bg-surface-2', !p.active && 'opacity-60')}>
                  <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', p.id === selected ? 'bg-brand text-brand-ink' : 'bg-surface-3 text-ink-2')}>
                    <Shirt size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate text-sm font-semibold', p.id === selected ? 'text-brand' : 'text-ink')}>{p.name}</span>
                    <span className="block text-xs text-ink-3">{n} tasks · {points(p.id)} pts per garment</span>
                  </span>
                </button>
              )
            })}
          </Card>

          {/* Operations of the selected product */}
          {product && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-ink">{product.name}</h3>
                    {product.code && <Badge>{product.code}</Badge>}
                    {!product.active && <Badge tone="warn">Inactive</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-ink-3">
                    One complete {product.name.toLowerCase()} = <span className="font-semibold text-ink">{points(product.id)} points</span> across {list.filter((o) => o.active).length} tasks
                  </p>
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setProductDialog(product)}>Edit</Button>
                    <Button size="sm" icon={Plus} onClick={() => setOpDialog('new')}>Add task</Button>
                  </div>
                )}
              </div>

              {list.length === 0 ? (
                <EmptyState icon={Layers} title="No tasks yet" text={`List every operation needed to make a ${product.name.toLowerCase()}.`} action={canEdit && <Button icon={Plus} onClick={() => setOpDialog('new')}>Add task</Button>} />
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((o, i) => (
                    <li key={o.id} className={cx('flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3', !o.active && 'opacity-50')}>
                      <span className="w-6 text-sm font-medium tabular-nums text-ink-3">{i + 1}</span>
                      <div className="min-w-[160px] flex-1">
                        <p className="font-medium text-ink">{o.name}</p>
                        {!o.active && <p className="text-xs text-ink-3">Hidden from the recorder</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <WeightDots value={o.weight} onChange={canEdit && !busy ? (w) => setWeight(o, w) : undefined} />
                        <span className="w-[86px] text-sm">
                          <span className="font-semibold text-ink">{o.weight}</span>
                          <span className="text-ink-3"> · {DIFFICULTY[o.weight]}</span>
                        </span>
                      </div>
                      {canEdit && (
                        <div className="flex items-center">
                          <IconButton icon={ArrowUp} label="Move up" size={16} disabled={i === 0 || busy} onClick={() => move(i, -1)} className="disabled:opacity-30" />
                          <IconButton icon={ArrowDown} label="Move down" size={16} disabled={i === list.length - 1 || busy} onClick={() => move(i, 1)} className="disabled:opacity-30" />
                          <IconButton icon={Pencil} label={`Edit ${o.name}`} size={16} onClick={() => setOpDialog(o)} />
                          <IconButton icon={Trash2} label={`Delete ${o.name}`} size={16} onClick={() => setConfirm({ kind: 'op', row: o })} className="hover:bg-bad-soft hover:text-bad" />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}

      <ProductDialog
        open={!!productDialog} record={productDialog === 'new' ? null : productDialog}
        onClose={() => setProductDialog(null)}
        onDelete={(p) => { setProductDialog(null); setConfirm({ kind: 'product', row: p }) }}
        onSave={(payload, rec) => run(async () => {
          if (rec) await products.update(rec.id, payload)
          else { const r = await products.create({ ...payload, sort_order: products.rows.length + 1 }); setSelected(r.id) }
          setProductDialog(null)
        }, rec ? 'Product saved' : `${payload.name} added`)}
        busy={busy}
      />

      <OperationDialog
        open={!!opDialog} record={opDialog === 'new' ? null : opDialog} product={product}
        onClose={() => setOpDialog(null)}
        onSave={(payload, rec) => run(async () => {
          if (rec) await ops.update(rec.id, payload)
          else await ops.create({ ...payload, product_id: product.id, sort_order: list.length + 1 })
          setOpDialog(null)
        }, rec ? 'Task saved' : `${payload.name} added`)}
        onToggle={(o) => { setOpDialog(null); toggleActive(o) }}
        busy={busy}
      />

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} loading={busy}
        title={confirm?.kind === 'product' ? `Delete ${confirm.row.name}?` : `Delete "${confirm?.row.name}"?`}
        text={confirm?.kind === 'product'
          ? 'The product and all of its tasks will be deleted. Set it to inactive instead if it might be made again.'
          : 'This task will be removed from the product. Hide it instead if you might need it again.'}
        onConfirm={() => run(async () => {
          if (confirm.kind === 'product') await products.remove(confirm.row.id)
          else await ops.remove(confirm.row.id)
          await ops.reload()
          setConfirm(null)
        }, 'Deleted')}
      />
    </div>
  )
}

function ProductDialog({ open, record, onClose, onSave, onDelete, busy }) {
  const [v, setV] = useState({ name: '', code: '', active: true })
  useEffect(() => { if (open) setV(record ? { name: record.name, code: record.code || '', active: record.active } : { name: '', code: '', active: true }) }, [open, record])
  const submit = () => v.name.trim() && onSave({ name: v.name.trim(), code: v.code.trim() || null, active: v.active }, record)
  return (
    <Dialog open={open} onClose={onClose} title={record ? 'Edit product' : 'Add product'}
      footer={<>
        {record && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad hover:bg-bad-soft hover:text-bad" onClick={() => onDelete(record)}>Delete</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} loading={busy} disabled={!v.name.trim()}>{record ? 'Save' : 'Add product'}</Button>
      </>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Product name" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Pinafore" autoFocus /></Field>
        <Field label="Short code" hint="Optional, e.g. PNF"><Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} /></Field>
        <Switch checked={v.active} onChange={(x) => setV({ ...v, active: x })} label="Active" description="Inactive products are hidden when recording work." />
      </form>
    </Dialog>
  )
}

function OperationDialog({ open, record, product, onClose, onSave, onToggle, busy }) {
  const [v, setV] = useState({ name: '', weight: 3 })
  useEffect(() => { if (open) setV(record ? { name: record.name, weight: record.weight } : { name: '', weight: 3 }) }, [open, record])
  const submit = () => v.name.trim() && onSave({ name: v.name.trim(), weight: v.weight }, record)
  return (
    <Dialog open={open} onClose={onClose} title={record ? 'Edit task' : `Add task to ${product?.name || ''}`}
      footer={<>
        {record && <Button variant="ghost" className="mr-auto" onClick={() => onToggle(record)}>{record.active ? 'Hide task' : 'Show task'}</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} loading={busy} disabled={!v.name.trim()}>{record ? 'Save' : 'Add task'}</Button>
      </>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Task name" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Attaching collar" autoFocus /></Field>
        <div>
          <span className="mb-2 block text-[13px] font-medium text-ink-2">Difficulty</span>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setV({ ...v, weight: n })}
                className={cx('rounded-xl border px-2 py-3 text-center transition',
                  v.weight === n ? 'border-brand bg-brand-soft ring-2 ring-brand/20' : 'border-line hover:bg-surface-2')}>
                <span className={cx('block text-xl font-bold', v.weight === n ? 'text-brand' : 'text-ink')}>{n}</span>
                <span className="block text-[11px] text-ink-3">{DIFFICULTY[n]}</span>
              </button>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
