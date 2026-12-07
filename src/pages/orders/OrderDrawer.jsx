import { useEffect, useState } from 'react'
import { Plus, Split, Trash2, X } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadPeople, saveOrder } from '../../api/production'
import { Button, Drawer, Field, IconButton, Input, Select, Textarea, cx, useToast } from '../../ui'
import { ORDER_STATUSES, PRIORITIES, addDays, isoDate, nextOrderNumber } from '../../lib/production'
import { friendlyError } from '../../lib/people'
import { num } from '../../lib/format'

const blankLine = () => ({ key: Math.random().toString(36).slice(2), product_id: '', quantity: '', split: false, splits: [] })

export default function OrderDrawer({ open, onClose, catalog, orders, order, data, onSaved }) {
  const toast = useToast()
  const people = useQuery(loadPeople, [])
  const teams = (people.data?.teams || []).filter((t) => t.active)
  const [v, setV] = useState(null)
  const [lines, setLines] = useState([])
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    if (order) {
      setV({ order_number: order.order_number, customer_name: order.customer_name, received_date: order.received_date, due_date: order.due_date, status: order.status, priority: order.priority, notes: order.notes || '' })
      setLines(data.lines.filter((l) => l.order_id === order.id).map((l) => {
        const splits = data.splits.filter((s) => s.order_line_id === l.id).map((s) => ({ team_id: s.team_id, quantity: s.quantity }))
        return { key: l.id, product_id: l.product_id, quantity: l.quantity, split: splits.length > 0, splits }
      }))
    } else {
      setV({ order_number: nextOrderNumber(orders), customer_name: '', received_date: isoDate(), due_date: isoDate(addDays(new Date(), 14)), status: 'planned', priority: 'normal', notes: '' })
      setLines([blankLine()])
    }
  }, [open, order]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!v) return null
  const products = (catalog?.products || []).filter((p) => p.active || lines.some((l) => l.product_id === p.id))
  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  const save = async () => {
    const errs = {}
    if (!v.customer_name.trim()) errs.customer_name = 'Enter the customer.'
    if (!v.order_number.trim()) errs.order_number = 'Enter an order number.'
    if (!v.due_date) errs.due_date = 'Pick the delivery date.'
    else if (v.due_date < v.received_date) errs.due_date = 'Delivery date must be on or after the date received.'
    const filled = lines.filter((l) => l.product_id || l.quantity)
    if (!filled.length) errs.lines = 'Add at least one product.'
    const seen = new Set()
    for (const l of filled) {
      if (!l.product_id || !(Number(l.quantity) > 0)) { errs.lines = 'Each line needs a product and a quantity.'; break }
      if (seen.has(l.product_id)) { errs.lines = 'Each product can only appear once. Combine the quantities.'; break }
      seen.add(l.product_id)
      if (l.split) {
        const sum = l.splits.reduce((s, x) => s + (Number(x.quantity) || 0), 0)
        if (sum > Number(l.quantity)) { errs.lines = `Team shares add up to more than the ${catalog.productById[l.product_id]?.name} quantity.`; break }
      }
    }
    setErrors(errs)
    if (Object.keys(errs).length) return

    setSaving(true)
    try {
      const payload = { ...v, order_number: v.order_number.trim(), customer_name: v.customer_name.trim(), notes: v.notes.trim() || null }
      const id = await saveOrder(payload, filled.map((l) => ({ product_id: l.product_id, quantity: Number(l.quantity), splits: l.split ? l.splits : [] })), order?.id)
      toast(order ? 'Order saved' : `${payload.order_number} created`)
      onSaved?.(id)
      onClose()
    } catch (e) {
      toast(friendlyError(e), 'bad')
    } finally { setSaving(false) }
  }

  return (
    <Drawer open={open} onClose={onClose} width="max-w-2xl"
      title={order ? `Edit ${order.order_number}` : 'New order'}
      subtitle="Each product's quantity becomes the target for every one of its tasks."
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving}>{order ? 'Save order' : 'Create order'}</Button>
      </>}>
      <div className="space-y-8">
        <section className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer" required error={errors.customer_name} className="sm:col-span-2">
            <Input value={v.customer_name} onChange={(e) => setV({ ...v, customer_name: e.target.value })} placeholder="e.g. Queen's School, Enugu" autoFocus={!order} />
          </Field>
          <Field label="Order number" required error={errors.order_number}>
            <Input value={v.order_number} onChange={(e) => setV({ ...v, order_number: e.target.value })} />
          </Field>
          <Field label="Priority">
            <Select value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value })}>
              {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Select>
          </Field>
          <Field label="Date received">
            <Input type="date" value={v.received_date} onChange={(e) => setV({ ...v, received_date: e.target.value })} />
          </Field>
          <Field label="Must go out by" required error={errors.due_date}>
            <Input type="date" value={v.due_date} min={v.received_date} onChange={(e) => setV({ ...v, due_date: e.target.value })} />
          </Field>
          {order && (
            <Field label="Status">
              <Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}>
                {ORDER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">Products</h4>
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => setLines((ls) => [...ls, blankLine()])}>Add product</Button>
          </div>
          {errors.lines && <p className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{errors.lines}</p>}
          <div className="space-y-3">
            {lines.map((l) => {
              const assigned = l.splits.reduce((s, x) => s + (Number(x.quantity) || 0), 0)
              const remaining = (Number(l.quantity) || 0) - assigned
              return (
                <div key={l.key} className="rounded-xl border border-line bg-surface-2/60 p-3">
                  <div className="flex gap-2">
                    <Select value={l.product_id} onChange={(e) => setLine(l.key, { product_id: e.target.value })} className="flex-1" aria-label="Product">
                      <option value="">Choose product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                    <Input type="number" min="1" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} placeholder="Qty" className="w-28" aria-label="Quantity" />
                    <IconButton icon={Split} label="Split between teams" onClick={() => setLine(l.key, { split: !l.split, splits: l.split ? [] : [{ team_id: '', quantity: '' }] })}
                      className={cx(l.split && 'bg-brand-soft text-brand')} />
                    <IconButton icon={Trash2} label="Remove product" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blankLine()]))} className="hover:bg-bad-soft hover:text-bad" />
                  </div>
                  {l.split && (
                    <div className="mt-3 space-y-2 border-t border-line pt-3">
                      <p className="text-xs text-ink-3">Team targets for this product. {Number(l.quantity) > 0 && (remaining >= 0 ? `${num(remaining)} not yet assigned.` : <span className="text-bad">{num(-remaining)} over the quantity.</span>)}</p>
                      {l.splits.map((s, i) => (
                        <div key={i} className="flex gap-2">
                          <Select value={s.team_id} onChange={(e) => setLine(l.key, { splits: l.splits.map((x, j) => (j === i ? { ...x, team_id: e.target.value } : x)) })} className="flex-1" aria-label="Team">
                            <option value="">Choose team…</option>
                            {teams.map((t) => <option key={t.id} value={t.id} disabled={l.splits.some((x, j) => j !== i && x.team_id === t.id)}>{t.name}</option>)}
                          </Select>
                          <Input type="number" min="1" value={s.quantity} onChange={(e) => setLine(l.key, { splits: l.splits.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} placeholder="Qty" className="w-28" aria-label="Team quantity" />
                          <IconButton icon={X} label="Remove team" onClick={() => setLine(l.key, { splits: l.splits.filter((_, j) => j !== i) })} />
                        </div>
                      ))}
                      <Button size="sm" variant="ghost" icon={Plus} onClick={() => setLine(l.key, { splits: [...l.splits, { team_id: '', quantity: remaining > 0 ? remaining : '' }] })}>Add team</Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <Field label="Notes">
          <Textarea value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="Sizes, colours, delivery instructions…" />
        </Field>
      </div>
    </Drawer>
  )
}
