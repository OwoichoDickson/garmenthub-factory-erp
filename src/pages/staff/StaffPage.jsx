import { useMemo, useState } from 'react'
import { Mail, MessageCircle, Phone, Plus, Target, UserCheck, Users, UsersRound } from 'lucide-react'
import { useCollection } from '../../hooks/useCollection'
import { useAuth } from '../../auth/AuthContext'
import { canSeeContacts, isFullAccess } from '../../auth/roles'
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, SearchInput, Select, Spinner, Stat, Tabs, cx } from '../../ui'
import { deptLabel, statusOf } from '../../lib/people'
import { num } from '../../lib/format'
import StaffDrawer from './StaffDrawer'

export default function StaffPage() {
  const { roles } = useAuth()
  const contacts = canSeeContacts(roles)
  const canEdit = isFullAccess(roles)
  const staff = useCollection('staff', { order: 'full_name', ascending: true, readFrom: 'staff_directory' })
  const teams = useCollection('teams', { order: 'sort_order', ascending: true })

  const [q, setQ] = useState('')
  const [team, setTeam] = useState('')
  const [status, setStatus] = useState('active')
  const [open, setOpen] = useState(null) // null | 'new' | staff row

  const teamById = useMemo(() => Object.fromEntries(teams.rows.map((t) => [t.id, t])), [teams.rows])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return staff.rows.filter((p) =>
      (status === 'all' || p.status === status) &&
      (!team || (team === 'none' ? !p.team_id : p.team_id === team)) &&
      (!s || [p.full_name, p.staff_code, p.phone, p.email, p.position].some((v) => v?.toLowerCase().includes(s))))
  }, [staff.rows, q, team, status])

  const counts = useMemo(() => ({
    all: staff.rows.length,
    active: staff.rows.filter((p) => p.status === 'active').length,
    on_leave: staff.rows.filter((p) => p.status === 'on_leave').length,
    inactive: staff.rows.filter((p) => p.status === 'inactive').length,
    whatsapp: staff.rows.filter((p) => p.whatsapp_opt_in && p.phone).length,
    unassigned: staff.rows.filter((p) => !p.team_id && p.status === 'active').length,
  }), [staff.rows])

  return (
    <div className="fade-in">
      <PageHeader
        title="Staff"
        subtitle="Everyone on the factory floor, their team, contact details and goals."
        actions={canEdit && <Button icon={Plus} onClick={() => setOpen('new')}>Add staff</Button>}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Active staff" value={num(counts.active)} hint={`${num(counts.all)} on record`} icon={UserCheck} />
        <Stat label="Teams" value={num(teams.rows.filter((t) => t.active).length)} hint={counts.unassigned ? `${counts.unassigned} active staff not in a team` : 'Everyone is in a team'} icon={UsersRound} tone={counts.unassigned ? 'warn' : 'good'} />
        {contacts
          ? <Stat label="WhatsApp updates" value={num(counts.whatsapp)} hint="Opted in with a phone number" icon={MessageCircle} tone="good" />
          : <Stat label="WhatsApp updates" value={num(staff.rows.filter((p) => p.whatsapp_opt_in).length)} hint="Opted in" icon={MessageCircle} tone="good" />}
        <Stat label="Combined daily goal" value={`${num(staff.rows.filter((p) => p.status === 'active').reduce((t, p) => t + (p.daily_goal_points || 0), 0))} pts`} hint="Sum of active staff goals" icon={Target} />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 xl:flex-row xl:items-center xl:justify-between">
          <Tabs
            value={status} onChange={setStatus}
            tabs={[
              { value: 'active', label: 'Active', count: counts.active },
              { value: 'on_leave', label: 'On leave', count: counts.on_leave },
              { value: 'inactive', label: 'Inactive', count: counts.inactive },
              { value: 'all', label: 'All', count: counts.all },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchInput value={q} onChange={setQ} placeholder={contacts ? 'Search name, code, phone…' : 'Search name, code…'} className="sm:flex-1 xl:w-72 xl:flex-none" />
            <Select value={team} onChange={(e) => setTeam(e.target.value)} className="sm:w-44" aria-label="Filter by team">
              <option value="">All teams</option>
              {teams.rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="none">No team</option>
            </Select>
          </div>
        </div>

        {staff.loading ? (
          <div className="grid place-items-center py-16"><Spinner /></div>
        ) : staff.error ? (
          <EmptyState icon={Users} title="Could not load staff" text={staff.error.message} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={staff.rows.length ? 'No one matches these filters' : 'No staff yet'}
            text={staff.rows.length ? 'Try a different search, team or status.' : 'Add your factory staff with their phone number and email so they can receive their daily updates.'}
            action={!staff.rows.length && canEdit && <Button icon={Plus} onClick={() => setOpen('new')}>Add first staff member</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-left text-xs font-medium text-ink-3 [&>th]:whitespace-nowrap">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Team</th>
                  <th className="hidden px-4 py-2.5 font-medium xl:table-cell">Role</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Contact</th>
                  <th className="px-4 py-2.5 text-right font-medium">Goal / day</th>
                  <th className="hidden px-4 py-2.5 text-right font-medium xl:table-cell">Goal / week</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((p) => {
                  const t = teamById[p.team_id]
                  const st = statusOf(p.status)
                  return (
                    <tr key={p.id} onClick={() => setOpen(p)} className="cursor-pointer transition hover:bg-surface-2">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={p.full_name} color={t?.color} size={34} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{p.full_name}</p>
                            <p className="text-xs text-ink-3">{p.staff_code || 'No code'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {t ? (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />{t.name}
                          </span>
                        ) : <span className="text-ink-3">—</span>}
                      </td>
                      <td className="hidden px-4 py-3 xl:table-cell">
                        <p className="text-ink-2">{p.position || '—'}</p>
                        <p className="text-xs text-ink-3">{deptLabel(p.department)}</p>
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div className="space-y-0.5 text-xs">
{contacts ? (<>
                          <p className={cx('flex items-center gap-1.5', p.phone ? 'text-ink-2' : 'text-ink-3')}>
                            <Phone size={12} />{p.phone || 'No phone'}
                            {p.phone && p.whatsapp_opt_in && <MessageCircle size={12} className="text-good" aria-label="WhatsApp updates on" />}
                          </p>
                          <p className={cx('flex items-center gap-1.5', p.email ? 'text-ink-2' : 'text-ink-3')}><Mail size={12} />{p.email || 'No email'}</p>
                          </>) : <p className="text-ink-3">Contact hidden</p>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-ink">{p.daily_goal_points ? `${num(p.daily_goal_points)} pts` : <span className="font-normal text-ink-3">—</span>}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-right text-ink-2 xl:table-cell">{p.weekly_goal_points ? `${num(p.weekly_goal_points)} pts` : <span className="text-ink-3">—</span>}</td>
                      <td className="px-4 py-3"><Badge tone={st.tone} dot>{st.label}</Badge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <StaffDrawer
        open={!!open}
        record={open === 'new' ? null : open}
        onClose={() => setOpen(null)}
        teams={teams.rows}
        allStaff={staff.rows}
        canEdit={canEdit}
        api={staff}
      />
    </div>
  )
}
