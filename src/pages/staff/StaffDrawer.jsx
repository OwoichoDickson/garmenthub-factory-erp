import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Avatar, Button, ConfirmDialog, Drawer, Field, Input, Select, Switch, Textarea, useToast } from '../../ui'
import { DEPARTMENTS, STATUSES, WORK_DAYS_PER_WEEK, friendlyError, isEmail, nextStaffCode, normalizePhone } from '../../lib/people'

const blank = (staff) => ({
  full_name: '', staff_code: nextStaffCode(staff), phone: '', email: '', team_id: '', department: '', position: '',
  daily_goal_points: '', weekly_goal_points: '', status: 'active', hire_date: '', whatsapp_opt_in: false,
  email_opt_in: true, notes: '',
})

function Section({ title, children }) {
  return (
    <section className="space-y-4">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">{title}</h4>
      {children}
    </section>
  )
}

export default function StaffDrawer({ open, record, onClose, teams, allStaff, canEdit, api }) {
  const toast = useToast()
  const [v, setV] = useState(blank([]))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [weeklyTouched, setWeeklyTouched] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setWeeklyTouched(!!record?.weekly_goal_points)
    setV(record
      ? Object.fromEntries(Object.entries({ ...blank(allStaff), ...record }).map(([k, x]) => [k, x ?? '']))
      : blank(allStaff))
  }, [open, record]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, x) => setV((s) => {
    const next = { ...s, [k]: x }
    // Suggest the weekly goal from the daily goal until the user sets it themselves.
    if (k === 'daily_goal_points' && !weeklyTouched) next.weekly_goal_points = x === '' ? '' : Number(x) * WORK_DAYS_PER_WEEK
    return next
  })
  const ro = !canEdit

  const save = async () => {
    const phone = normalizePhone(v.phone)
    const errs = {}
    if (!v.full_name.trim()) errs.full_name = 'Enter the full name.'
    if (!phone.valid) errs.phone = 'Enter a valid number, e.g. 0803 123 4567 or +234 803 123 4567.'
    if (!isEmail(v.email.trim())) errs.email = 'Enter a valid email address.'
    if (v.whatsapp_opt_in && !phone.value) errs.phone = 'A phone number is needed for WhatsApp updates.'
    setErrors(errs)
    if (Object.keys(errs).length) return

    const payload = {
      full_name: v.full_name.trim(),
      staff_code: v.staff_code.trim() || null,
      phone: phone.value || null,
      email: v.email.trim() || null,
      team_id: v.team_id || null,
      department: v.department || null,
      position: v.position.trim() || null,
      daily_goal_points: Number(v.daily_goal_points) || 0,
      weekly_goal_points: Number(v.weekly_goal_points) || 0,
      status: v.status,
      hire_date: v.hire_date || null,
      whatsapp_opt_in: !!v.whatsapp_opt_in,
      email_opt_in: !!v.email_opt_in,
      notes: v.notes.trim() || null,
    }
    setSaving(true)
    try {
      if (record) await api.update(record.id, payload)
      else await api.create(payload)
      toast(record ? 'Staff profile saved' : `${payload.full_name} added`)
      onClose()
    } catch (e) {
      toast(friendlyError(e), 'bad')
    } finally { setSaving(false) }
  }

  const remove = async () => {
    setSaving(true)
    try {
      await api.remove(record.id)
      toast(`${record.full_name} removed`)
      setConfirm(false); onClose()
    } catch (e) { toast(friendlyError(e), 'bad') } finally { setSaving(false) }
  }

  const team = teams.find((t) => t.id === v.team_id)

  return (
    <>
      <Drawer
        open={open} onClose={onClose}
        title={record ? record.full_name : 'Add staff member'}
        subtitle={record ? [record.staff_code, team?.name].filter(Boolean).join(' · ') : 'Profile, contact details and goals'}
        footer={canEdit ? (
          <>
            {record && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad hover:bg-bad-soft hover:text-bad" onClick={() => setConfirm(true)}>Remove</Button>}
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={save} loading={saving}>{record ? 'Save changes' : 'Add staff'}</Button>
          </>
        ) : <Button variant="secondary" onClick={onClose}>Close</Button>}
      >
        <div className="space-y-8">
          {record && (
            <div className="flex items-center gap-4 rounded-xl bg-surface-2 p-4">
              <Avatar name={v.full_name} color={team?.color} size={52} />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-ink">{v.full_name}</p>
                <p className="text-sm text-ink-3">{v.position || 'No position'} · {team?.name || 'No team'}</p>
              </div>
            </div>
          )}

          <Section title="Profile">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required error={errors.full_name} className="sm:col-span-2">
                <Input value={v.full_name} onChange={(e) => set('full_name', e.target.value)} disabled={ro} autoFocus={!record} />
              </Field>
              <Field label="Staff code" hint={record ? undefined : "Suggested automatically; change it if you use your own codes."}>
                <Input value={v.staff_code} onChange={(e) => set('staff_code', e.target.value)} disabled={ro} />
              </Field>
              <Field label="Status">
                <Select value={v.status} onChange={(e) => set('status', e.target.value)} disabled={ro}>
                  {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Team" hint="Work can still be logged on any task.">
                <Select value={v.team_id} onChange={(e) => set('team_id', e.target.value)} disabled={ro}>
                  <option value="">No team</option>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
              <Field label="Usual department">
                <Select value={v.department} onChange={(e) => set('department', e.target.value)} disabled={ro}>
                  <option value="">—</option>
                  {DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </Select>
              </Field>
              <Field label="Position">
                <Input value={v.position} onChange={(e) => set('position', e.target.value)} placeholder="e.g. Machinist" disabled={ro} />
              </Field>
              <Field label="Date joined">
                <Input type="date" value={v.hire_date} onChange={(e) => set('hire_date', e.target.value)} disabled={ro} />
              </Field>
            </div>
          </Section>

          <Section title="Contact & updates">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone (WhatsApp)" error={errors.phone} hint="Local numbers are converted to +234 automatically.">
                <Input type="tel" inputMode="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)}
                  onBlur={() => { const p = normalizePhone(v.phone); if (p.valid) set('phone', p.value) }}
                  placeholder="0803 123 4567" disabled={ro} />
              </Field>
              <Field label="Email" error={errors.email}>
                <Input type="email" value={v.email} onChange={(e) => set('email', e.target.value)} placeholder="name@example.com" disabled={ro} />
              </Field>
            </div>
            <div className="space-y-3 rounded-xl border border-line p-4">
              <Switch
                checked={!!v.whatsapp_opt_in} onChange={(x) => !ro && set('whatsapp_opt_in', x)}
                label="Send WhatsApp updates"
                description="Only switch on if this person has agreed to receive messages."
              />
              <div className="h-px bg-line" />
              <Switch
                checked={!!v.email_opt_in} onChange={(x) => !ro && set('email_opt_in', x)}
                label="Send email updates" description="Daily and weekly summaries by email."
              />
            </div>
          </Section>

          <Section title="Goals (difficulty points)">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Daily goal" hint="Points = quantity × task difficulty (1–5).">
                <div className="relative">
                  <Input type="number" min="0" value={v.daily_goal_points} onChange={(e) => set('daily_goal_points', e.target.value)} disabled={ro} className="pr-11" />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">pts</span>
                </div>
              </Field>
              <Field label="Weekly goal" hint={weeklyTouched ? ' ' : `Suggested: daily × ${WORK_DAYS_PER_WEEK} working days.`}>
                <div className="relative">
                  <Input type="number" min="0" value={v.weekly_goal_points}
                    onChange={(e) => { setWeeklyTouched(true); set('weekly_goal_points', e.target.value) }} disabled={ro} className="pr-11" />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">pts</span>
                </div>
              </Field>
            </div>
          </Section>

          <Section title="Notes">
            <Textarea value={v.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Skills, machines they can operate, anything useful…" disabled={ro} />
          </Section>
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirm} onClose={() => setConfirm(false)} onConfirm={remove} loading={saving}
        title={`Remove ${record?.full_name}?`}
        text="Their profile will be deleted. If they've only left or are on leave, change their status instead so their history is kept."
      />
    </>
  )
}
