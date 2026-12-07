import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CheckCircle2, Clock, Target, TrendingDown, TrendingUp } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadAllWorkLogs, loadPeople } from '../../api/production'
import { Avatar, Card, EmptyState, Input, Progress, Select, Spinner, Tabs, cx } from '../../ui'
import { WORK_HOURS, addDays, fmtDay, isoDate, parseDate, pctTone, startOfWeek } from '../../lib/production'
import { WORK_DAYS_PER_WEEK } from '../../lib/people'
import { num } from '../../lib/format'

const PERIODS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]
const isWorkDay = (d) => d.getDay() !== 0 // Monday–Saturday
const clock = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`

/**
 * The time steps of a period, each with how much of the target should be done by its end.
 * Day: one step per work hour. Week/month: one step per calendar day (Sundays add no target).
 */
function buildSteps(period, anchor) {
  if (period === 'day') {
    return {
      from: anchor, to: anchor,
      steps: [{ key: 'start', label: clock(Number(WORK_HOURS[0].value.slice(0, 2)) - 1), title: 'Start of work', share: 0, end: null },
        ...WORK_HOURS.map((h, i) => ({ key: h.value, label: clock(Number(h.value.slice(0, 2))), title: `Up to ${clock(Number(h.value.slice(0, 2)))} (${h.label})`, share: (i + 1) / WORK_HOURS.length, end: h.value }))],
    }
  }
  const start = period === 'week' ? startOfWeek(parseDate(anchor)) : new Date(parseDate(anchor).getFullYear(), parseDate(anchor).getMonth(), 1)
  const end = period === 'week' ? addDays(start, 6) : new Date(start.getFullYear(), start.getMonth() + 1, 0)
  const days = []
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) days.push(new Date(d))
  const workDays = days.filter(isWorkDay).length
  let done = 0
  const steps = days.map((d) => {
    if (isWorkDay(d)) done++
    const k = isoDate(d)
    return { key: k, label: period === 'week' ? fmtDay(k, { weekday: 'short' }) : String(d.getDate()), title: fmtDay(k, { weekday: 'long', day: 'numeric', month: 'long' }), share: done / workDays, end: k }
  })
  return { from: isoDate(start), to: isoDate(end), steps, workDays }
}

/** The target for a team over the period. */
function teamTarget(team, period, workDays) {
  if (period === 'day') return team.daily_goal_points || 0
  if (period === 'week') return team.weekly_goal_points || (team.daily_goal_points || 0) * WORK_DAYS_PER_WEEK
  return (team.daily_goal_points || 0) * workDays
}

function PaceBadge({ actual, pace, target, finished }) {
  if (!target) return <span className="text-xs text-ink-3">No target set</span>
  const diff = Math.round(actual - pace)
  if (actual >= target) return <span className="inline-flex items-center gap-1 rounded-full bg-good-soft px-2.5 py-1 text-xs font-semibold text-good"><CheckCircle2 size={13} />Target reached</span>
  if (diff >= 0) return <span className="inline-flex items-center gap-1 rounded-full bg-good-soft px-2.5 py-1 text-xs font-semibold text-good"><TrendingUp size={13} />{finished ? 'Ended' : 'On pace'}{diff > 0 ? `, ${num(diff)} ahead` : ''}</span>
  return <span className="inline-flex items-center gap-1 rounded-full bg-bad-soft px-2.5 py-1 text-xs font-semibold text-bad"><TrendingDown size={13} />{num(-diff)} pts behind{finished ? '' : ' pace'}</span>
}

function CumulativeChart({ data, color, height = 220 }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={14} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} width={48} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 11 }} tickFormatter={(v) => num(v)} />
          <Tooltip
            cursor={{ stroke: 'rgb(var(--ink-3))', strokeDasharray: '3 3' }}
            contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, color: 'rgb(var(--ink))', fontSize: 12 }}
            labelFormatter={(_, p) => p?.[0]?.payload?.title || p?.[0]?.payload?.label || ''}
            formatter={(v, name) => [v == null ? '—' : `${num(v)} pts`, name === 'actual' ? 'Done so far' : 'On-pace target']}
          />
          <Area type="monotone" dataKey="actual" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} connectNulls={false}
            dot={{ r: 3, fill: color, strokeWidth: 0 }} activeDot={{ r: 5, strokeWidth: 2, stroke: 'rgb(var(--surface))' }} isAnimationActive={false} />
          <Line type="linear" dataKey="pace" stroke="rgb(var(--ink-3))" strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Team progress tab of Work records: running totals against each team's target, and each person's part. */
export default function TeamProgress() {
  const [period, setPeriod] = useState('day')
  const [anchor, setAnchor] = useState(isoDate())
  const [teamFilter, setTeamFilter] = useState('')
  const today = isoDate()
  const now = new Date()
  const nowHour = `${String(Math.min(18, now.getHours() + (now.getMinutes() >= 30 ? 1 : 0))).padStart(2, '0')}:00`

  const plan = useMemo(() => buildSteps(period, anchor), [period, anchor])
  const people = useQuery(() => loadPeople(), [])
  const logs = useQuery(() => loadAllWorkLogs({ from: plan.from, to: plan.to }), [plan.from, plan.to], [])

  const m = useMemo(() => {
    if (!people.data) return null
    const { staff, teams, staffById } = people.data
    const steps = plan.steps
    // The last step that has already happened: later steps get no "done" line yet.
    const isToday = period === 'day' && anchor === today
    const reached = steps.reduce((last, s, i) => {
      const happened = period === 'day' ? (s.key === 'start' || !isToday || s.end <= nowHour) : s.end <= today
      return happened ? i : last
    }, -1)
    const finished = reached === steps.length - 1
    const stepOf = (l) => (period === 'day' ? steps.findIndex((s) => s.end && l.slot <= s.end) : steps.findIndex((s) => s.end === l.work_date))

    const build = (team, teamLogs, members) => {
      const target = teamTarget(team, period, plan.workDays)
      const perStep = new Array(steps.length).fill(0)
      const byPerson = {}
      for (const l of teamLogs) {
        const i = stepOf(l)
        if (i >= 0) perStep[i] += l.points
        const p = (byPerson[l.staff_id] ||= { points: 0, pieces: 0, steps: new Set() })
        p.points += l.points; p.pieces += l.quantity
        if (i >= 0) p.steps.add(i)
      }
      let run = 0
      const data = steps.map((s, i) => {
        run += perStep[i]
        return { label: s.label, title: s.title, actual: i <= reached ? run : null, pace: target ? Math.round(target * s.share) : null }
      })
      const actual = teamLogs.reduce((s, l) => s + l.points, 0)
      const pace = target && reached >= 0 ? Math.round(target * steps[reached].share) : 0
      const ids = new Set([...members.map((x) => x.id), ...Object.keys(byPerson)])
      const rows = [...ids].map((id) => {
        const p = byPerson[id] || { points: 0, pieces: 0, steps: new Set() }
        return { person: staffById[id], points: p.points, pieces: p.pieces, active: p.steps.size,
          ofTarget: target ? Math.round((p.points / target) * 100) : null, share: actual ? Math.round((p.points / actual) * 100) : 0 }
      }).sort((a, b) => b.points - a.points || (a.person?.full_name || '').localeCompare(b.person?.full_name || ''))
      return { team, target, actual, pace, pct: target ? Math.round((actual / target) * 100) : null, data, rows, left: Math.max(0, target - actual) }
    }

    const activeTeams = teams.filter((t) => t.active)
    const teamCards = activeTeams
      .map((t) => build(t, logs.data.filter((l) => l.team_id === t.id), staff.filter((s) => s.team_id === t.id && s.status === 'active')))
      .filter((c) => c.rows.length)
    const factory = build({ name: 'Factory', daily_goal_points: activeTeams.reduce((s, t) => s + (t.daily_goal_points || 0), 0),
      weekly_goal_points: activeTeams.reduce((s, t) => s + (t.weekly_goal_points || (t.daily_goal_points || 0) * WORK_DAYS_PER_WEEK), 0) }, logs.data, [])
    return { teamCards, factory, finished, reached }
  }, [people.data, logs.data, plan, period, anchor, today, nowHour])

  if (people.loading && !people.data) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (people.error) return <Card><EmptyState title="Could not load" text={people.error.message} /></Card>

  const periodText = period === 'day'
    ? fmtDay(anchor, { weekday: 'long', day: 'numeric', month: 'long' })
    : period === 'week' ? `Week of ${fmtDay(plan.from)} – ${fmtDay(plan.to)}` : parseDate(anchor).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const shown = teamFilter ? m.teamCards.filter((c) => c.team.id === teamFilter) : m.teamCards
  const f = m.factory
  const teamWord = period === 'day' ? 'daily' : period === 'week' ? 'weekly' : 'monthly'

  return (
    <div>
      <Card className="mb-5 flex flex-wrap items-center gap-2 p-3">
        <Tabs value={period} onChange={setPeriod} tabs={PERIODS} />
        <div className="w-40"><Input type="date" value={anchor} max={today} onChange={(e) => e.target.value && setAnchor(e.target.value)} aria-label="Date" /></div>
        <div className="w-40">
          <Select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} aria-label="Team">
            <option value="">All teams</option>
            {m.teamCards.map((c) => <option key={c.team.id} value={c.team.id}>{c.team.name}</option>)}
          </Select>
        </div>
        <span className="ml-auto pr-1 text-sm text-ink-3">{periodText}</span>
      </Card>

      {/* Factory: all teams together */}
      {!teamFilter && (
        <Card className="mb-5 p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[13px] font-medium text-ink-3">Whole factory · {periodText}</p>
              <p className="mt-1 text-3xl font-bold tracking-tight text-ink">{num(f.actual)}{f.target > 0 && <span className="text-base font-medium text-ink-3"> / {num(f.target)} pts</span>}</p>
              {f.target > 0 && <p className="mt-0.5 text-sm text-ink-3">{f.pct}% of all team targets{f.left ? ` · ${num(f.left)} to go` : ''}</p>}
            </div>
            <PaceBadge actual={f.actual} pace={f.pace} target={f.target} finished={m.finished} />
          </div>
          {logs.loading && !logs.data.length ? <div className="grid h-[220px] place-items-center"><Spinner /></div> : <CumulativeChart data={f.data} color="rgb(var(--brand))" />}
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-brand" />Points done, adding up</span>
            <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-ink-3" />Where the target says we should be</span>
          </p>
        </Card>
      )}

      {shown.length === 0 ? (
        <Card><EmptyState icon={Target} title="No teams with members" text="Add teams and people on the Teams page." /></Card>
      ) : (
        <div className="space-y-5">
          {shown.map((c) => (
            <Card key={c.team.id} className="overflow-hidden">
              <span className="block h-1" style={{ background: c.team.color }} />
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: c.team.color }}>{c.team.name.replace(/^Team\s+/i, '').slice(0, 2)}</span>
                  <div>
                    <Link to={`/teams/${c.team.id}`} className="font-semibold text-ink hover:text-brand">{c.team.name}</Link>
                    <p className="text-sm text-ink-3">
                      <span className="font-semibold text-ink">{num(c.actual)}</span>{c.target ? ` / ${num(c.target)} pts ${teamWord} target` : ' pts · no target set'}
                      {c.target > 0 && <> · {c.pct}%{c.left ? ` · ${num(c.left)} to go` : ''}</>}
                    </p>
                  </div>
                </div>
                <PaceBadge actual={c.actual} pace={c.pace} target={c.target} finished={m.finished} />
              </div>

              <div className="grid gap-0 lg:grid-cols-[1fr_420px]">
                <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
                  <p className="mb-1 text-xs font-medium text-ink-3">Running total against the target</p>
                  <CumulativeChart data={c.data} color={c.team.color} height={200} />
                </div>
                <div>
                  <div className="grid grid-cols-[1fr_auto] gap-2 border-b border-line bg-surface-2 px-5 py-2 text-xs font-medium text-ink-3">
                    <span>Each person's effort</span><span>Points · share of team</span>
                  </div>
                  <ul className="max-h-[260px] divide-y divide-line overflow-y-auto">
                    {c.rows.map((r) => (
                      <li key={r.person?.id || Math.random()} className="px-5 py-2.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={r.person?.full_name} color={c.team.color} size={30} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              {r.person ? <Link to={`/staff/${r.person.id}`} className="truncate text-sm font-medium text-ink hover:text-brand">{r.person.full_name}</Link> : <span className="text-sm text-ink-3">Removed person</span>}
                              <span className="shrink-0 text-sm tabular-nums"><span className={cx('font-semibold', r.points ? 'text-ink' : 'text-ink-3')}>{num(r.points)}</span><span className="text-ink-3"> · {r.share}%</span></span>
                            </div>
                            <Progress value={r.ofTarget ?? r.share} size="sm" className="mt-1.5" tone={r.points ? 'brand' : 'neutral'} />
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-3">
                              {r.points ? <>{num(r.pieces)} pieces · <Clock size={11} />{r.active} {period === 'day' ? (r.active === 1 ? 'hour' : 'hours') : (r.active === 1 ? 'day' : 'days')} with work{r.ofTarget != null ? ` · ${r.ofTarget}% of team target` : ''}</> : 'Nothing recorded yet'}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {c.target > 0 && (
                <div className="border-t border-line px-5 py-3">
                  <Progress value={c.pct} tone={pctTone(c.pct)} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
