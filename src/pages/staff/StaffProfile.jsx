import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, Gauge, Layers, ListChecks, Mail, MessageCircle, Pencil, Phone } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { useCollection } from '../../hooks/useCollection'
import { useAuth } from '../../auth/AuthContext'
import { canSeeContacts, isFullAccess } from '../../auth/roles'
import { loadCatalog, loadPeople, loadWorkLogs } from '../../api/production'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Progress, Spinner, Stat, Tabs } from '../../ui'
import { addDays, fmtDay, isoDate, pctTone, slotLabel, startOfWeek } from '../../lib/production'
import { deptLabel, statusOf } from '../../lib/people'
import { num } from '../../lib/format'
import StaffDrawer from './StaffDrawer'

const PERIODS = [{ value: 'today', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'Last 30 days' }]

export default function StaffProfile() {
  const { id } = useParams()
  const { roles } = useAuth()
  const [period, setPeriod] = useState('today')
  const [editing, setEditing] = useState(false)
  const staffApi = useCollection('staff', { order: 'full_name', ascending: true, readFrom: 'staff_directory' })
  const today = isoDate()
  const from30 = isoDate(addDays(new Date(), -29))
  const q = useQuery(async () => {
    const [catalog, people, logs] = await Promise.all([loadCatalog(), loadPeople(), loadWorkLogs({ staffId: id, from: from30, to: today })])
    return { catalog, people, logs }
  }, [id, today, staffApi.rows])

  const m = useMemo(() => {
    if (!q.data) return null
    const { catalog, people, logs } = q.data
    const p = people.staffById[id]
    if (!p) return { p: null }
    const weekStart = isoDate(startOfWeek())
    const start = period === 'today' ? today : period === 'week' ? weekStart : from30
    const inPeriod = logs.filter((l) => l.work_date >= start)
    const points = inPeriod.reduce((s, l) => s + l.points, 0)
    const pieces = inPeriod.reduce((s, l) => s + l.quantity, 0)
    const goal = period === 'today' ? p.daily_goal_points : period === 'week' ? p.weekly_goal_points : 0
    const days = new Set(inPeriod.map((l) => l.work_date)).size

    const byOp = {}
    for (const l of inPeriod) {
      const x = (byOp[l.operation_id] ||= { op: catalog.operations.find((o) => o.id === l.operation_id), quantity: 0, points: 0 })
      x.quantity += l.quantity; x.points += l.points
    }
    const tasks = Object.values(byOp).sort((a, b) => b.points - a.points)

    const chart = Array.from({ length: 14 }, (_, i) => {
      const d = isoDate(addDays(new Date(), i - 13))
      return { date: d, day: fmtDay(d, { day: 'numeric', month: 'short' }), points: logs.filter((l) => l.work_date === d).reduce((s, l) => s + l.points, 0) }
    })
    return { p, team: people.teamById[p.team_id], points, pieces, goal, pct: goal ? Math.round((points / goal) * 100) : null, days, tasks, chart, recent: inPeriod.slice(0, 15), catalog }
  }, [q.data, period, id, today, from30])

  if (q.loading && !q.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (q.error) return <Card><EmptyState title="Could not load this person" text={q.error.message} /></Card>
  if (!m.p) return <Card><EmptyState title="Staff member not found" /></Card>

  const { p, team } = m
  const st = statusOf(p.status)
  return (
    <div className="fade-in">
      <Link to="/staff" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />All staff</Link>

      <Card className="mb-6 p-5">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={p.full_name} color={team?.color} size={60} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-ink">{p.full_name}</h1>
                <Badge tone={st.tone} dot>{st.label}</Badge>
              </div>
              <p className="text-sm text-ink-3">
                {[p.staff_code, p.position, deptLabel(p.department)].filter((x) => x && x !== '—').join(' · ')}
                {team && <> · <Link to={`/teams/${team.id}`} className="font-medium text-ink-2 hover:text-brand">{team.name}</Link></>}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
{canSeeContacts(roles) ? (<>
                <span className="flex items-center gap-1"><Phone size={12} />{p.phone || 'No phone'}{p.phone && p.whatsapp_opt_in && <MessageCircle size={12} className="text-good" aria-label="WhatsApp updates on" />}</span>
                <span className="flex items-center gap-1"><Mail size={12} />{p.email || 'No email'}</span>
                </>) : <span>Contact details hidden</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tabs value={period} onChange={setPeriod} tabs={PERIODS} />
            {isFullAccess(roles) && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>}
          </div>
        </div>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[13px] font-medium text-ink-3">Points</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{num(m.points)}{m.goal ? <span className="text-sm font-medium text-ink-3"> / {num(m.goal)}</span> : null}</p>
          {m.pct != null ? (
            <><Progress value={m.pct} tone={pctTone(m.pct)} className="mt-3" /><p className="mt-1.5 text-xs text-ink-3">{m.pct}% of {period === 'today' ? 'daily' : 'weekly'} goal</p></>
          ) : <p className="mt-2 text-xs text-ink-3">{period === 'month' ? 'No monthly goal' : 'No goal set'}</p>}
        </Card>
        <Stat label="Pieces" value={num(m.pieces)} icon={Layers} />
        <Stat label="Different tasks" value={num(m.tasks.length)} hint="Moves between tasks are fine" icon={ListChecks} />
        <Stat label="Average per working day" value={`${num(m.days ? Math.round(m.points / m.days) : 0)} pts`} hint={`${m.days} day${m.days === 1 ? '' : 's'} with work`} icon={Gauge} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Daily points, last 14 days" subtitle={p.daily_goal_points ? `Dashed line: daily goal (${num(p.daily_goal_points)})` : undefined} />
            <div className="h-60 px-2 py-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.chart} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} interval={1} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} width={44} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 11 }} />
                  <Tooltip cursor={{ fill: 'rgb(var(--surface-3))' }} contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, color: 'rgb(var(--ink))' }} formatter={(v) => [`${num(v)} pts`, 'Points']} />
                  {p.daily_goal_points > 0 && <ReferenceLine y={p.daily_goal_points} stroke="rgb(var(--warn))" strokeDasharray="5 4" />}
                  <Bar dataKey="points" fill="rgb(var(--brand))" radius={[5, 5, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <CardHeader title="Tasks done" subtitle={PERIODS.find((x) => x.value === period).label} />
            {m.tasks.length === 0 ? <EmptyState icon={ListChecks} title="No work logged in this period" /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:px-5 [&>th]:py-2.5 [&>th]:font-medium">
                      <th>Task</th><th className="text-right">Difficulty</th><th className="text-right">Pieces</th><th className="text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {m.tasks.map((t) => (
                      <tr key={t.op?.id}>
                        <td className="px-5 py-2.5"><span className="font-medium text-ink">{t.op?.name}</span> <span className="text-ink-3">· {m.catalog.productById[t.op?.product_id]?.name}</span></td>
                        <td className="px-5 py-2.5 text-right text-ink-2">{t.op?.weight}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums text-ink-2">{num(t.quantity)}</td>
                        <td className="px-5 py-2.5 text-right font-semibold tabular-nums text-ink">{num(t.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Recent entries" />
          {m.recent.length === 0 ? <EmptyState title="Nothing yet" /> : (
            <ul className="divide-y divide-line">
              {m.recent.map((l) => {
                const op = m.catalog.operations.find((o) => o.id === l.operation_id)
                return (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">{num(l.quantity)} × {op?.name}</p>
                      <p className="text-xs text-ink-3">{m.catalog.productById[l.product_id]?.name} · {fmtDay(l.work_date)} · {slotLabel(l.slot)}</p>
                    </div>
                    <Badge tone="brand">{num(l.points)} pts</Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <StaffDrawer open={editing} record={p} onClose={() => setEditing(false)} teams={q.data.people.teams} allStaff={staffApi.rows} canEdit={isFullAccess(roles)} api={staffApi} />
    </div>
  )
}
