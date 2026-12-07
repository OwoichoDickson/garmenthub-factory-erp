import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { deleteItem, saveItem } from '../../api/store'
import { Button, ConfirmDialog, Drawer, Field, Input, Select, Switch, Textarea, useToast } from '../../ui'
import { CATEGORIES, UNITS, nextItemCode } from '../../lib/store'
import { isoDate } from '../../lib/production'
import { friendlyError } from '../../lib/people'

const blank = { name: '', code: '', category: 'other', unit: 'pcs', store_id: '', color: '', reorder_level: '', unit_cost: '', supplier_id: '', notes: '', active: true }

export default function ItemDrawer({ open, item, store, onClose, onSaved }) {
  const { roles } = useAuth()
  const toast = useToast()
  const isNew = !item
  const [v, setV] = useState(() => (item ? { ...blank, ...item, reorder_level: item.reorder_level ?? '', unit_cost: item.unit_cost ?? '', store_id: item.store_id || '', supplier_id: item.supplier_id || '', color: item.color || '', notes: item.notes || '', code: item.code || '' } : { ...blank, code: nextItemCode(store.items), store_id: store.stores[0]?.id || '' }))
  const [opening, setOpening] = useState('')
  const [openingDate, setOpeningDate] = useState(isoDate())
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e?.target ? e.target.value : e })

  // Deleting is only safe while the item has no history beyond its opening count.
  const hasHistory = item && (item.total_in > 0 || item.total_issued > 0)

  const save = async () => {
    const er = {}
    if (!v.name.trim()) er.name = 'Give the item a name.'
    if (v.reorder_level !== '' && Number(v.reorder_level) < 0) er.reorder_level = "Can't be negative."
    if (v.unit_cost !== '' && Number(v.unit_cost) < 0) er.unit_cost = "Can't be negative."
    if (isNew && opening !== '' && Number(opening) < 0) er.opening = "Can't be negative."
    setErrors(er)
    if (Object.keys(er).length) return
    setSaving(true)
    const values = {
      name: v.name.trim(), code: v.code.trim() || null, category: v.category, unit: v.unit, store_id: v.store_id || null,
      color: v.color.trim() || null, reorder_level: Number(v.reorder_level || 0), unit_cost: Number(v.unit_cost || 0),
      supplier_id: v.supplier_id || null, notes: v.notes.trim() || null, active: v.active,
    }
    try {
      await saveItem(values, { id: item?.id, opening, openingDate })
      toast(isNew ? `${values.name} added` : 'Item saved')
      onSaved?.(); onClose()
    } catch (e) {
      if (e.itemSaved) { toast(`Item saved, but the opening stock wasn't: ${friendlyError(e)}`, 'bad'); onSaved?.(); onClose() }
      else toast(friendlyError(e), 'bad')
    } finally { setSaving(false) }
  }

  const remove = async () => {
    setSaving(true)
    try { await deleteItem(item.id); toast('Item deleted'); onSaved?.(); onClose() }
    catch (e) { toast(friendlyError(e), 'bad') }
    finally { setSaving(false); setConfirm(false) }
  }

  return (
    <Drawer open={open} onClose={onClose} title={isNew ? 'New store item' : 'Edit item'} subtitle={isNew ? 'Add something the store keeps, with how much is there now.' : item.name}
      footer={<>
        {!isNew && isFullAccess(roles) && !hasHistory && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad hover:bg-bad-soft hover:text-bad" onClick={() => setConfirm(true)}>Delete</Button>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving}>{isNew ? 'Add item' : 'Save'}</Button>
      </>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_130px]">
          <Field label="Item name" required error={errors.name}><Input value={v.name} onChange={set('name')} placeholder="e.g. White poplin fabric" autoFocus /></Field>
          <Field label="Code"><Input value={v.code} onChange={set('code')} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category"><Select value={v.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
          <Field label="Unit"><Select value={v.unit} onChange={set('unit')}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
          <Field label="Store"><Select value={v.store_id} onChange={set('store_id')}><option value="">—</option>{store.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Reorder level" hint={`Warn when at or below this (${v.unit})`} error={errors.reorder_level}><Input type="number" min="0" step="any" value={v.reorder_level} onChange={set('reorder_level')} placeholder="0" /></Field>
          <Field label="Unit cost (₦)" error={errors.unit_cost}><Input type="number" min="0" step="any" value={v.unit_cost} onChange={set('unit_cost')} placeholder="0" /></Field>
          <Field label="Colour"><Input value={v.color} onChange={set('color')} placeholder="Optional" /></Field>
        </div>
        <Field label="Usual supplier">
          <Select value={v.supplier_id} onChange={set('supplier_id')}>
            <option value="">—</option>
            {store.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>

        {isNew && (
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <p className="mb-3 text-sm font-semibold text-ink">Opening stock</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Quantity counted (${v.unit})`} hint="Leave empty if there is none yet" error={errors.opening}><Input type="number" min="0" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></Field>
              <Field label="Counted on"><Input type="date" value={openingDate} max={isoDate()} onChange={(e) => setOpeningDate(e.target.value)} /></Field>
            </div>
          </div>
        )}

        <Field label="Notes"><Textarea rows={2} value={v.notes} onChange={set('notes')} /></Field>
        {!isNew && <Switch checked={v.active} onChange={(c) => setV({ ...v, active: c })} label="In use" description="Hidden items stay in history but leave the main list." />}
        {!isNew && hasHistory && isFullAccess(roles) && <p className="text-xs text-ink-3">This item has stock history, so it can't be deleted. Turn off "In use" to hide it.</p>}
      </div>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={remove} loading={saving}
        title={`Delete ${item?.name}?`} text="The item and its opening stock entry are removed permanently. This can't be undone." />
    </Drawer>
  )
}
