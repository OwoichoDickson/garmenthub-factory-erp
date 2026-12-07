import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadOrders, loadPeople } from '../../api/production'
import { recordMoves } from '../../api/store'
import { Button, Dialog, Field, IconButton, Input, Select, Tabs, Textarea, cx, useToast } from '../../ui'
import { CATEGORIES, qty, qtyUnit } from '../../lib/store'
import { isoDate } from '../../lib/production'
import { friendlyError } from '../../lib/people'

const MODES = {
  received: { done: 'Receipt saved', title: 'Receive stock', desc: 'Record items that came into the store, e.g. from a supplier delivery.', save: 'Save receipt', ref: 'Waybill / invoice no.' },
  issued: { done: 'Issue saved', title: 'Issue stock', desc: 'Record items given out of the store to a team, person or section.', save: 'Save issue', ref: 'Requisition no.' },
  returned: { done: 'Return saved', title: 'Return to store', desc: 'Record unused items brought back into the store.', save: 'Save return', ref: 'Reference' },
  adjusted: { done: 'Adjustment saved', title: 'Adjust stock', desc: 'Correct the level after a physical count, damage or loss. Use + to add, − to remove.', save: 'Save adjustment', ref: 'Count / reference' },
}

const newLine = (itemId = '') => ({ key: Math.random().toString(36).slice(2), item_id: itemId, quantity: '', unit_cost: '' })

export default function MoveDialog({ open, mode: initialMode, store, itemId, onClose, onSaved }) {
  const toast = useToast()
  const [mode, setMode] = useState(initialMode)
  const [date, setDate] = useState(isoDate())
  const [reference, setReference] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [toKind, setToKind] = useState('team')
  const [toId, setToId] = useState('')
  const [toText, setToText] = useState('')
  const [orderId, setOrderId] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState([newLine(itemId)])
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const cfg = MODES[mode]
  const outgoing = mode === 'issued'

  const ctx = useQuery(async () => {
    const [people, orders] = await Promise.all([loadPeople(), loadOrders({ openOnly: true })])
    return { people, orders: orders.orders }
  }, [])

  const items = useMemo(() => store.items.filter((i) => i.active || i.id === itemId), [store.items, itemId])
  const grouped = useMemo(() => CATEGORIES.map((c) => ({ ...c, items: items.filter((i) => i.category === c.value) })).filter((g) => g.items.length), [items])

  // Quantity already requested per item on this form (same item on two lines).
  const requested = {}
  for (const l of lines) if (l.item_id) requested[l.item_id] = (requested[l.item_id] || 0) + Number(l.quantity || 0)

  const setLine = (key, patch) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
    setErrors((er) => (er[key] || er.lines ? { ...er, [key]: undefined, lines: undefined } : er))
  }

  const save = async () => {
    const er = {}
    const filled = lines.filter((l) => l.item_id || l.quantity !== '')
    if (!filled.length) er.lines = 'Add at least one item.'
    for (const l of filled) {
      const n = Number(l.quantity)
      if (!l.item_id) er[l.key] = 'Choose an item.'
      else if (!l.quantity || Number.isNaN(n) || (mode === 'adjusted' ? n === 0 : n <= 0)) er[l.key] = mode === 'adjusted' ? 'Enter a non-zero amount.' : 'Enter a quantity above 0.'
      else if (outgoing && requested[l.item_id] > store.itemById[l.item_id].on_hand) er[l.key] = `Only ${qtyUnit(store.itemById[l.item_id].on_hand, store.itemById[l.item_id].unit)} in stock.`
      else if (mode === 'adjusted' && store.itemById[l.item_id].on_hand + n < 0) er[l.key] = `Would go below zero (${qty(store.itemById[l.item_id].on_hand)} on hand).`
    }
    if (outgoing && toKind !== 'other' && !toId) er.to = 'Choose who received it.'
    if (outgoing && toKind === 'other' && !toText.trim()) er.to = 'Say who or where it went.'
    if (mode === 'adjusted' && !notes.trim()) er.notes = 'Give a reason for the adjustment.'
    if (date > isoDate()) er.date = "Can't be in the future."
    setErrors(er)
    if (Object.keys(er).length) return

    const rows = filled.map((l) => ({
      item_id: l.item_id, kind: mode, quantity: Number(l.quantity), move_date: date,
      unit_cost: mode === 'received' && l.unit_cost !== '' ? Number(l.unit_cost) : null,
      reference: reference.trim() || null, notes: notes.trim() || null,
      supplier_id: mode === 'received' ? supplierId || null : null,
      issued_to_team_id: outgoing && toKind === 'team' ? toId : null,
      issued_to_staff_id: outgoing && toKind === 'staff' ? toId : null,
      issued_to: outgoing && toKind === 'other' ? toText.trim() : null,
      order_id: outgoing ? orderId || null : null,
    }))
    setSaving(true)
    try {
      await recordMoves(rows)
      toast(`${cfg.done} · ${rows.length} item${rows.length === 1 ? '' : 's'}`)
      onSaved?.(); onClose()
    } catch (e) {
      toast(friendlyError(e), 'bad')
    } finally { setSaving(false) }
  }

  const people = ctx.data?.people
  return (
    <Dialog open={open} onClose={onClose} title={cfg.title} description={cfg.desc} width="max-w-2xl"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving}>{cfg.save}</Button>
      </>}>
      <div className="space-y-4">
        {!itemId && (
          <Tabs value={mode} onChange={(m) => { setMode(m); setErrors({}) }} tabs={[
            { value: 'received', label: 'Receive' }, { value: 'issued', label: 'Issue' },
            { value: 'returned', label: 'Return' }, { value: 'adjusted', label: 'Adjust' },
          ]} />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" error={errors.date}><Input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={cfg.ref}><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional" /></Field>
        </div>

        {mode === 'received' && (
          <Field label="Supplier">
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">—</option>
              {store.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}

        {outgoing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Given to" required error={errors.to}>
              <div className="flex gap-2">
                <Select value={toKind} onChange={(e) => { setToKind(e.target.value); setToId('') }} className="w-32 shrink-0" aria-label="Recipient type">
                  <option value="team">Team</option><option value="staff">Person</option><option value="other">Other</option>
                </Select>
                {toKind === 'other' ? (
                  <Input value={toText} onChange={(e) => setToText(e.target.value)} placeholder="e.g. Cutting room" aria-label="Recipient" />
                ) : (
                  <Select value={toId} onChange={(e) => setToId(e.target.value)} aria-label="Recipient">
                    <option value="">{ctx.loading ? 'Loading…' : 'Choose…'}</option>
                    {(toKind === 'team' ? people?.teams.filter((t) => t.active) : people?.staff.filter((s) => s.status !== 'inactive'))?.map((x) => <option key={x.id} value={x.id}>{x.name || x.full_name}</option>)}
                  </Select>
                )}
              </div>
            </Field>
            <Field label="For order" hint="Optional: link the issue to an order">
              <Select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                <option value="">—</option>
                {ctx.data?.orders.map((o) => <option key={o.id} value={o.id}>{o.order_number} · {o.customer_name}</option>)}
              </Select>
            </Field>
          </div>
        )}

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-2">Items</p>
          <div className="space-y-2">
            {lines.map((l) => {
              const it = store.itemById[l.item_id]
              const after = it ? it.on_hand + (outgoing ? -1 : 1) * Number(l.quantity || 0) : null
              return (
                <div key={l.key} className="rounded-xl border border-line p-3">
                  <div className={cx('grid gap-2', mode === 'received' ? 'sm:grid-cols-[1fr_120px_120px_auto]' : 'sm:grid-cols-[1fr_140px_auto]')}>
                    <Select value={l.item_id} onChange={(e) => setLine(l.key, { item_id: e.target.value, unit_cost: '' })} aria-label="Item" disabled={!!itemId}>
                      <option value="">Choose item…</option>
                      {grouped.map((g) => (
                        <optgroup key={g.value} label={g.label}>
                          {g.items.map((i) => <option key={i.id} value={i.id}>{i.name} — {qtyUnit(i.on_hand, i.unit)}</option>)}
                        </optgroup>
                      ))}
                    </Select>
                    <Input type="number" step="any" min={mode === 'adjusted' ? undefined : 0} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                      placeholder={mode === 'adjusted' ? '+/− qty' : `Qty${it ? ` (${it.unit})` : ''}`} aria-label="Quantity" />
                    {mode === 'received' && <Input type="number" step="any" min="0" value={l.unit_cost} onChange={(e) => setLine(l.key, { unit_cost: e.target.value })} placeholder={it ? `₦ ${qty(it.unit_cost)}` : 'Unit cost ₦'} aria-label="Unit cost" />}
                    {lines.length > 1 && !itemId ? <IconButton icon={X} label="Remove line" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} /> : <span className="hidden sm:block sm:w-9" />}
                  </div>
                  {(it || errors[l.key]) && (
                    <p className={cx('mt-1.5 text-xs', errors[l.key] ? 'text-bad' : 'text-ink-3')}>
                      {errors[l.key] || <>On hand {qtyUnit(it.on_hand, it.unit)}{l.quantity !== '' && !Number.isNaN(after) && <> → after this <span className={cx('font-medium', after < 0 ? 'text-bad' : 'text-ink-2')}>{qtyUnit(after, it.unit)}</span></>}</>}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          {errors.lines && <p className="mt-1.5 text-xs text-bad">{errors.lines}</p>}
          {!itemId && <Button variant="ghost" size="sm" icon={Plus} className="mt-2" onClick={() => setLines((ls) => [...ls, newLine()])}>Add another item</Button>}
        </div>

        <Field label={mode === 'adjusted' ? 'Reason' : 'Notes'} required={mode === 'adjusted'} error={errors.notes}>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={mode === 'adjusted' ? 'e.g. Physical count on Friday found 2 rolls fewer' : 'Optional'} />
        </Field>
      </div>
    </Dialog>
  )
}
