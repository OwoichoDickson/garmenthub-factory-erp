import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Crown, Pencil, Plus, Target, Trash2, UserMinus, UserPlus, UsersRound } from 'lucide-react'
import { useCollection } from '../../hooks/useCollection'
import { useAuth } from '../../auth/AuthContext'
import { isFullAccess } from '../../auth/roles'
import { table } from '../../api/db'
import {
  Avatar, Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, Field, IconButton, Input, PageHeader,
  Select, Spinner, Textarea, cx, useToast,
} from '../../ui'
import { WORK_DAYS_PER_WEEK, friendlyError } from '../../lib/people'
import { num } from '../../lib/format'

const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316', '#ec4899', '#84cc16', '#06b6d4', '#a855f7']

function AvatarStack({ people, color, max = 5 }) {
  const shown = people.slice(0, max)
  return (
    <div className="flex items-center">
      {shown.map((p, i) => (
        <Avatar key={p.id} name={p.full_name} color={color} size={30} className={cx('ring-2 ring-surface', i > 0 && '-ml-2')} />
      ))}
      {people.length > max && (
        <span className="-ml-2 grid h-[30px] w-[30px] place-items-center rounded-full bg-surface-3 text-[11px] font-semibold text-ink-2 ring-2 ring-surface">
          +{people.length - max}
        </span>
      )}
    </div>
  )
}

export default function TeamsPage() {
  const { roles } = useAuth()
  const canEdit = isFullAccess(roles)
  const teams = useCollection('teams', { order: 'sort_order', ascending: true })
  const staff = useCollection('staff', { order: 'full_name', ascending: true, readFrom: 'staff_directory' })
  const [open, setOpen] = useState(null)

  const active = staff.rows.filter((s) => s.status === 'active')
  const membersOf = (id) => active.filter((s) => s.team_id === id)
  const unassigned = active.filter((s) => !s.team_id)

  return (
    <div className="fade-in">
      <PageHeader
        title="Teams"
        subtitle="Each team has one goal. Everyone on the team does whatever tasks are needed, and all their points count toward it."
        actions={canEdit && <Button icon={Plus} onClick={() => setOpen('new')}>New team</Button>}
      />

      {unassigned.length > 0 && (
        <Card className="mb-5 flex flex-wrap items-center gap-3 border-warn/30 bg-warn-soft/60 p-4">
          <UsersRound size={18} className="text-warn" />
          <p className="flex-1 text-sm text-ink">
            <span className="font-semibold">{unassigned.length} active {unassigned.length === 1 ? 'person is' : 'people are'} not in a team</span>
            <span className="text-ink-2">: {unassigned.slice(0, 4).map((s) => s.full_name).join(', ')}{unassigned.length > 4 ? '…' : ''}</span>
          </p>
        </Card>
      )}

      {teams.loading || staff.loading ? (
        <div className="grid place-items-center py-20"><Spinner /></div>
      ) : teams.rows.length === 0 ? (
        <Card><EmptyState icon={UsersRound} title="No teams yet" text="Create teams and add staff to them." action={canEdit && <Button icon={Plus} onClick={() => setOpen('new')}>New team</Button>} /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {teams.rows.map((t) => {
            const members = membersOf(t.id)
            const lead = staff.rows.find((s) => s.id === t.lead_id)
            return (
              <div key={t.id} className="relative">
              <Link to={`/teams/${t.id}`} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                <Card className={cx('group relative h-full overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-pop', !t.active && 'opacity-60')}>
                  <span className="absolute inset-x-0 top-0 h-1" style={{ background: t.color }} />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-xl text-base font-bold text-white" style={{ background: t.color }}>
                        {t.name.replace(/^Team\s+/i, '').slice(0, 2)}
                      </span>
                      <div>
                        <p className="font-semibold text-ink">{t.name}</p>
                        <p className="text-xs text-ink-3">{members.length} {members.length === 1 ? 'member' : 'members'}</p>
                      </div>
                    </div>
                    {!t.active && <Badge className={canEdit ? 'mr-9' : ''}>Inactive</Badge>}
                  </div>
                  {t.description && <p className="mt-3 line-clamp-2 text-sm text-ink-2">{t.description}</p>}
                  <div className="mt-4 flex items-center justify-between gap-3">
                    {members.length ? <AvatarStack people={members} color={t.color} /> : <span className="text-sm text-ink-3">No members yet</span>}
                    <span className="flex items-center gap-1 text-xs font-medium text-ink-2"><Target size={13} />{t.daily_goal_points ? `${num(t.daily_goal_points)} pts/day` : 'No goal set'}</span>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-xs text-ink-3">
                    <Crown size={13} className={lead ? 'text-warn' : ''} />
                    {lead ? <>Lead: <span className="font-medium text-ink-2">{lead.full_name}</span></> : 'No team lead set'}
                  </div>
                </Card>
              </Link>
              {canEdit && <IconButton icon={Pencil} label={`Edit ${t.name}`} onClick={() => setOpen(t)} size={16} className="absolute right-3 top-4" />}
              </div>
            )
          })}
        </div>
      )}

      <TeamDrawer
        open={!!open} record={open === 'new' ? null : open} onClose={() => setOpen(null)}
        teams={teams} staff={staff} canEdit={canEdit}
      />
    </div>
  )
}

function TeamDrawer({ open, record, onClose, teams, staff, canEdit }) {
  const toast = useToast()
  const [v, setV] = useState({ name: '', color: COLORS[0], description: '', lead_id: '', active: true, daily: '', weekly: '' })
  const [weeklyTouched, setWeeklyTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [adding, setAdding] = useState('')
  const ro = !canEdit

  useEffect(() => {
    if (!open) return
    setAdding('')
    setV(record
      ? { name: record.name, color: record.color, description: record.description || '', lead_id: record.lead_id || '', active: record.active, daily: record.daily_goal_points || '', weekly: record.weekly_goal_points || '' }
      : { name: `Team ${String.fromCharCode(65 + teams.rows.length)}`, color: COLORS[teams.rows.length % COLORS.length], description: '', lead_id: '', active: true, daily: '', weekly: '' })
    setWeeklyTouched(!!record?.weekly_goal_points && record.weekly_goal_points !== record.daily_goal_points * WORK_DAYS_PER_WEEK)
  }, [open, record]) // eslint-disable-line react-hooks/exhaustive-deps

  const members = useMemo(() => (record ? staff.rows.filter((s) => s.team_id === record.id) : []), [staff.rows, record])
  const others = staff.rows.filter((s) => s.status === 'active' && s.team_id !== record?.id)

  const save = async () => {
    if (!v.name.trim()) return toast('Enter a team name.', 'bad')
    setSaving(true)
    try {
      const payload = {
        name: v.name.trim(), color: v.color, description: v.description.trim() || null, lead_id: v.lead_id || null, active: v.active,
        daily_goal_points: Number(v.daily) || 0, weekly_goal_points: Number(v.weekly) || 0,
      }
      if (record) await teams.update(record.id, payload)
      else await teams.create({ ...payload, sort_order: teams.rows.length + 1 })
      toast(record ? 'Team saved' : `${payload.name} created`)
      onClose()
    } catch (e) { toast(friendlyError(e), 'bad') } finally { setSaving(false) }
  }

  const moveStaff = async (person, teamId) => {
    try {
      await table('staff').update(person.id, { team_id: teamId })
      if (!teamId && v.lead_id === person.id) setV((s) => ({ ...s, lead_id: '' }))
      await staff.reload()
      toast(teamId ? `${person.full_name} added to ${record.name}` : `${person.full_name} removed from ${record.name}`)
    } catch (e) { toast(friendlyError(e), 'bad') }
  }

  const remove = async () => {
    setSaving(true)
    try {
      await teams.remove(record.id)
      await staff.reload()
      toast(`${record.name} deleted`)
      setConfirm(false); onClose()
    } catch (e) { toast(friendlyError(e), 'bad') } finally { setSaving(false) }
  }


  return (
    <>
      <Drawer
        open={open} onClose={onClose}
        title={record ? record.name : 'New team'}
        subtitle={record ? `${members.length} members · ${record.daily_goal_points ? `${num(record.daily_goal_points)} pts/day goal` : 'no goal set'}` : 'Name, colour, goal and team lead'}
        footer={canEdit ? (
          <>
            {record && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad hover:bg-bad-soft hover:text-bad" onClick={() => setConfirm(true)}>Delete</Button>}
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={save} loading={saving}>{record ? 'Save team' : 'Create team'}</Button>
          </>
        ) : <Button variant="secondary" onClick={onClose}>Close</Button>}
      >
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Team name" required>
              <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} disabled={ro} />
            </Field>
            <Field label="Status">
              <Select value={v.active ? 'yes' : 'no'} onChange={(e) => setV({ ...v, active: e.target.value === 'yes' })} disabled={ro}>
                <option value="yes">Active</option>
                <option value="no">Inactive</option>
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Colour</span>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button key={c} type="button" disabled={ro} onClick={() => setV({ ...v, color: c })} aria-label={`Colour ${c}`}
                    className={cx('h-8 w-8 rounded-full ring-offset-2 ring-offset-surface transition', v.color === c ? 'ring-2 ring-ink' : 'hover:scale-110')}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
            <Field label="Daily goal" hint="Points the whole team should make in a day. Harder tasks earn more points.">
              <div className="relative">
                <Input type="number" min="0" value={v.daily} disabled={ro} className="pr-11"
                  onChange={(e) => { const x = e.target.value; setV((s) => ({ ...s, daily: x, weekly: weeklyTouched ? s.weekly : (x === '' ? '' : Number(x) * WORK_DAYS_PER_WEEK) })) }} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">pts</span>
              </div>
            </Field>
            <Field label="Weekly goal" hint={`Fills in as daily × ${WORK_DAYS_PER_WEEK} work days. Change it if needed.`}>
              <div className="relative">
                <Input type="number" min="0" value={v.weekly} disabled={ro} className="pr-11"
                  onChange={(e) => { setWeeklyTouched(true); setV({ ...v, weekly: e.target.value }) }} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">pts</span>
              </div>
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="What this team usually works on" disabled={ro} />
            </Field>
            {record && (
              <Field label="Team lead" hint="Pick from the team's members." className="sm:col-span-2">
                <Select value={v.lead_id} onChange={(e) => setV({ ...v, lead_id: e.target.value })} disabled={ro}>
                  <option value="">No lead</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                </Select>
              </Field>
            )}
          </div>

          {record && (
            <section>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-3">Members</h4>
              {canEdit && (
                <div className="mb-3 flex gap-2">
                  <Select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Add a member">
                    <option value="">Add someone to {record.name}…</option>
                    {others.map((s) => {
                      const from = teams.rows.find((t) => t.id === s.team_id)
                      return <option key={s.id} value={s.id}>{s.full_name}{from ? ` (now in ${from.name})` : ''}</option>
                    })}
                  </Select>
                  <Button variant="secondary" icon={UserPlus} disabled={!adding}
                    onClick={async () => { const p = staff.rows.find((s) => s.id === adding); setAdding(''); if (p) await moveStaff(p, record.id) }}>
                    Add
                  </Button>
                </div>
              )}
              {members.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">No members yet.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                      <Avatar name={m.full_name} color={v.color} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                          {m.full_name}{v.lead_id === m.id && <Crown size={13} className="text-warn" aria-label="Team lead" />}
                        </p>
                        <p className="text-xs text-ink-3">{m.position || '—'}{m.status !== 'active' ? ` · ${m.status.replace('_', ' ')}` : ''}</p>
                      </div>
                      {canEdit && <IconButton icon={UserMinus} label={`Remove ${m.full_name} from team`} onClick={() => moveStaff(m, null)} size={16} />}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirm} onClose={() => setConfirm(false)} onConfirm={remove} loading={saving}
        title={`Delete ${record?.name}?`}
        text={`Its ${members.length} members will stay on record but won't be in any team. You can set the team to Inactive instead.`}
      />
    </>
  )
}
