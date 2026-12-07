import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileText, Gauge, Layers, ListChecks, UserCheck } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { loadAllWorkLogs, loadCatalog, loadOrders, loadPeople } from '../../api/production'
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, PageHeader, SearchInput, Select, Spinner, Stat, Tabs, cx } from '../../ui'
import { WORK_HOURS, addDays, fmtDay, isoDate, parseDate, slotLabel } from '../../lib/production'
import { downloadCSV } from '../../lib/csv'
import { num } from '../../lib/format'
import TeamProgress from './TeamProgress'

const NO_TEAM = { id: 'none', name: 'No team', color: '#94a3b8' }

/** Columns of the grid: the work hours for a single day, otherwise one column per day. */
function gridColumns(from, to, rows) {
  if (from === to) {
    const extra = [...new Set(rows.map((r) => r.slot))].filter((s) => !WORK_HOURS.some((h) => h.value === s)).sort()
    return [...WORK_HOURS.map((h) => ({ key: h.value, label: h.short, title: h.label })),
      ...extra.map((s) => ({ key: s, label: slotLabel(s), title: slotLabel(s) }))]
  }
  const cols = []
  for (let d = parseDate(from); isoDate(d) <= to && cols.length < 62; d = addDays(d, 1)) {
    const k = isoDate(d)
    cols.push({ key: k, label: fmtDay(k, { weekday: 'short', day: 'numeric' }), title: fmtDay(k, { weekday: 'long', day: 'numeric', month: 'long' }) })
  }
  return cols
}

export default function WorkRecordsPage() {
  const [section, setSection] = useState('progress')
  const [from, setFrom] = useState(isoDate())
  const [to, setTo] = useState(isoDate())
  const [teamId, setTeamId] = useState('')
  const [staffId, setStaffId] = useState('')
  const [hour, setHour] = useState('')
  const [lineId, setLineId] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState('grid')
  const [exporting, setExporting] = useState(false)

  const base = useQuery(async () => {
    const [catalog, people, orders] = await Promise.all([loadCatalog(), loadPeople(), loadOrders()])
    return { catalog, people, orders }
  }, [])
  const logs = useQuery(() => loadAllWorkLogs({ from, to }), [from, to], [])

  const d = base.data
  const lookups = useMemo(() => {
    if (!d) return null
    const orderById = Object.fromEntries(d.orders.orders.map((o) => [o.id, o]))
    const lineById = Object.fromEntries(d.orders.lines.map((l) => [l.id, { ...l, order: orderById[l.order_id] }]))
    const opById = Object.fromEntries(d.catalog.operations.map((o) => [o.id, o]))
    return { lineById, opById }
  }, [d])

  // Entries with names filled in, then filtered.
  const rows = useMemo(() => {
    if (!d || !lookups) return []
    const { staffById, teamById } = d.people
    const s = search.trim().toLowerCase()
    return logs.data.map((l) => {
      const person = staffById[l.staff_id]
      const team = teamById[l.team_id] || NO_TEAM
      const line = lookups.lineById[l.order_line_id]
      const op = lookups.opById[l.operation_id]
      const product = d.catalog.productById[l.product_id]
      return { ...l, person, team, line, op, product }
    }).filter((r) =>
      (!teamId || r.team.id === teamId) &&
      (!staffId || r.staff_id === staffId) &&
      (!hour || r.slot === hour) &&
      (!lineId || (lineId === 'none' ? !r.order_line_id : r.order_line_id === lineId)) &&
      (!s || [r.person?.full_name, r.person?.staff_code, r.op?.name, r.product?.name, r.line?.order?.order_number, r.line?.order?.customer_name, r.notes]
        .some((x) => (x || '').toLowerCase().includes(s))))
  }, [d, lookups, logs.data, teamId, staffId, hour, lineId, search])

  const totals = useMemo(() => ({
    pieces: rows.reduce((s, r) => s + r.quantity, 0),
    points: rows.reduce((s, r) => s + r.points, 0),
    people: new Set(rows.map((r) => r.staff_id)).size,
  }), [rows])

  // Grid: rows = people grouped by team, columns = hours (one day) or days (a range).
  const grid = useMemo(() => {
    if (!d) return null
    const cols = gridColumns(from, to, rows)
    const colKey = (r) => (from === to ? r.slot : r.work_date)
    const byTeam = new Map()
    const ensure = (team) => {
      if (!byTeam.has(team.id)) byTeam.set(team.id, { team, people: new Map(), cells: {}, total: { points: 0, pieces: 0 } })
      return byTeam.get(team.id)
    }
    for (const r of rows) {
      const g = ensure(r.team)
      if (!g.people.has(r.staff_id)) g.people.set(r.staff_id, { person: r.person, cells: {}, total: { points: 0, pieces: 0 } })
      const p = g.people.get(r.staff_id)
      const k = colKey(r)
      const add = (bucket) => { const c = (bucket[k] ||= { points: 0, pieces: 0 }); c.points += r.points; c.pieces += r.quantity }
      add(p.cells); add(g.cells)
      p.total.points += r.points; p.total.pieces += r.quantity
      g.total.points += r.points; g.total.pieces += r.quantity
    }
    // When looking at one team (or no filters by person), also list members with nothing recorded.
    if (!staffId && !hour && !lineId && !search.trim()) {
      for (const s of d.people.staff.filter((x) => x.status === 'active')) {
        const team = d.people.teamById[s.team_id] || NO_TEAM
        if (teamId && team.id !== teamId) continue
        const g = ensure(team)
        if (!g.people.has(s.id)) g.people.set(s.id, { person: s, cells: {}, total: { points: 0, pieces: 0 } })
      }
    }
    const order = Object.fromEntries(d.people.teams.map((t, i) => [t.id, i]))
    const groups = [...byTeam.values()]
      .sort((a, b) => (order[a.team.id] ?? 999) - (order[b.team.id] ?? 999))
      .map((g) => ({ ...g, people: [...g.people.values()].sort((a, b) => b.total.points - a.total.points || (a.person?.full_name || '').localeCompare(b.person?.full_name || '')) }))
    const colTotals = {}
    for (const g of groups) for (const [k, c] of Object.entries(g.cells)) colTotals[k] = (colTotals[k] || 0) + c.points
    return { cols, groups, colTotals }
  }, [d, rows, from, to, teamId, staffId, hour, lineId, search])

  if (base.loading && !d) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (base.error) return <Card><EmptyState title="Could not load" text={base.error.message} /></Card>

  const { staff, teams } = d.people
  const teamOptions = [...teams.filter((t) => t.active), ...(staff.some((s) => !s.team_id) ? [NO_TEAM] : [])]
  const peopleOptions = staff.filter((s) => !teamId || (teamId === 'none' ? !s.team_id : s.team_id === teamId))
  const lineOptions = d.orders.lines
    .map((l) => ({ ...l, order: lookups.lineById[l.id]?.order, product: d.catalog.productById[l.product_id] }))
    .filter((l) => l.order)
    .sort((a, b) => b.order.due_date.localeCompare(a.order.due_date))
  const range = from === to ? fmtDay(from, { weekday: 'long', day: 'numeric', month: 'long' }) : `${fmtDay(from)} – ${fmtDay(to)}`
  const fileBase = from === to ? `work-records-${from}` : `work-records-${from}-to-${to}`

  const setPreset = (p) => {
    const today = new Date()
    if (p === 'today') { setFrom(isoDate()); setTo(isoDate()) }
    if (p === 'yesterday') { const y = isoDate(addDays(today, -1)); setFrom(y); setTo(y) }
    if (p === 'week') { const x = new Date(today); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); setFrom(isoDate(x)); setTo(isoDate()) }
    if (p === '30') { setFrom(isoDate(addDays(today, -29))); setTo(isoDate()) }
  }

  const csvRows = () => rows.map((r) => ({
    Date: r.work_date, Hour: slotLabel(r.slot), Team: r.team.name, Person: r.person?.full_name || '', 'Staff code': r.person?.staff_code || '',
    Order: r.line?.order?.order_number || 'No order', Customer: r.line?.order?.customer_name || '', Product: r.product?.name || '',
    Task: r.op?.name || '', Difficulty: r.weight, Pieces: r.quantity, Points: r.points, Notes: r.notes || '',
  }))
  const exportCsv = () => downloadCSV(`${fileBase}.csv`,
    ['Date', 'Hour', 'Team', 'Person', 'Staff code', 'Order', 'Customer', 'Product', 'Task', 'Difficulty', 'Pieces', 'Points', 'Notes'], csvRows())

  const exportPdf = async () => {
    setExporting(true)
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
      doc.setFontSize(15); doc.setTextColor('#0f172a'); doc.text('Work records', 14, 15)
      doc.setFontSize(9.5); doc.setTextColor('#475569')
      const filters = [teamId && `Team: ${teamOptions.find((t) => t.id === teamId)?.name}`, staffId && `Person: ${d.people.staffById[staffId]?.full_name}`,
        hour && `Hour: ${slotLabel(hour)}`, lineId && `Order: ${lineId === 'none' ? 'No order' : lookups.lineById[lineId]?.order?.order_number}`, search && `Search: "${search}"`].filter(Boolean)
      doc.text(`${range}${filters.length ? ` · ${filters.join(' · ')}` : ''}`, 14, 21)
      doc.text(`${num(rows.length)} entries · ${num(totals.pieces)} pieces · ${num(totals.points)} points · ${num(totals.people)} people`, 14, 26)

      // Grid first: who did how much in each hour (or day).
      const head = [['Person', ...grid.cols.map((c) => c.label), 'Total']]
      const body = []
      for (const g of grid.groups) {
        body.push([{ content: `${g.team.name}`, colSpan: grid.cols.length + 1, styles: { fontStyle: 'bold', fillColor: '#eef2ff' } }, { content: num(g.total.points), styles: { fontStyle: 'bold', fillColor: '#eef2ff' } }])
        for (const p of g.people) body.push([p.person?.full_name || '—', ...grid.cols.map((c) => (p.cells[c.key] ? num(p.cells[c.key].points) : '')), num(p.total.points)])
      }
      body.push([{ content: 'All', styles: { fontStyle: 'bold' } }, ...grid.cols.map((c) => ({ content: grid.colTotals[c.key] ? num(grid.colTotals[c.key]) : '', styles: { fontStyle: 'bold' } })), { content: num(totals.points), styles: { fontStyle: 'bold' } }])
      autoTable(doc, { startY: 31, head, body, styles: { fontSize: 7.5, cellPadding: 1.4 }, headStyles: { fillColor: '#4f46e5' }, columnStyles: { 0: { cellWidth: 38 } } })

      // Then every entry.
      doc.addPage()
      doc.setFontSize(12); doc.setTextColor('#0f172a'); doc.text(`All entries · ${range}`, 14, 15)
      autoTable(doc, {
        startY: 20,
        head: [['Date', 'Hour', 'Team', 'Person', 'Order', 'Product', 'Task', 'Diff.', 'Pieces', 'Points']],
        body: rows.map((r) => [fmtDay(r.work_date), slotLabel(r.slot), r.team.name, r.person?.full_name || '', r.line?.order?.order_number || 'No order',
          r.product?.name || '', r.op?.name || '', r.weight, num(r.quantity), num(r.points)]),
        styles: { fontSize: 7.5, cellPadding: 1.3 }, headStyles: { fillColor: '#4f46e5' },
        columnStyles: { 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } },
      })
      doc.save(`${fileBase}.pdf`)
    } finally { setExporting(false) }
  }

  return (
    <div className="fade-in">
      <PageHeader
        title="Work records"
        subtitle="How each team is adding up toward its target, and every entry behind it."
        actions={section === 'records' && (
          <div className="flex gap-2">
            <Button variant="secondary" icon={Download} onClick={exportCsv} disabled={!rows.length}>CSV</Button>
            <Button variant="secondary" icon={FileText} onClick={exportPdf} loading={exporting} disabled={!rows.length}>PDF</Button>
          </div>
        )}
      />

      <div className="mb-5">
        <Tabs value={section} onChange={setSection} tabs={[{ value: 'progress', label: 'Team progress' }, { value: 'records', label: 'Records' }]} />
      </div>

      {section === 'progress' ? <TeamProgress /> : (<>
      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          {[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['30', 'Last 30 days']].map(([k, l]) => (
            <button key={k} onClick={() => setPreset(k)} className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium text-ink-2 transition hover:bg-surface-2">{l}</button>
          ))}
          <span className="ml-auto text-sm text-ink-3">{range}</span>
        </div>
        <div className="grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[150px_150px_1fr_1fr_150px_1fr_1fr]">
          <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} max={isoDate()} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field>
          <Field label="Team">
            <Select value={teamId} onChange={(e) => { setTeamId(e.target.value); setStaffId('') }}>
              <option value="">All teams</option>
              {teamOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Person">
            <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">Everyone</option>
              {peopleOptions.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.status !== 'active' ? ` (${s.status.replace('_', ' ')})` : ''}</option>)}
            </Select>
          </Field>
          <Field label="Hour">
            <Select value={hour} onChange={(e) => setHour(e.target.value)}>
              <option value="">All hours</option>
              {WORK_HOURS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
            </Select>
          </Field>
          <Field label="Order">
            <Select value={lineId} onChange={(e) => setLineId(e.target.value)}>
              <option value="">All orders</option>
              <option value="none">No order</option>
              {lineOptions.map((l) => <option key={l.id} value={l.id}>{l.order.order_number} · {l.product?.name} · {l.order.customer_name}</option>)}
            </Select>
          </Field>
          <Field label="Search"><SearchInput value={search} onChange={setSearch} placeholder="Name, task, order…" /></Field>
        </div>
      </Card>

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Points" value={num(totals.points)} hint="Pieces × task difficulty" icon={Gauge} />
        <Stat label="Pieces" value={num(totals.pieces)} icon={Layers} />
        <Stat label="Entries" value={num(rows.length)} icon={ListChecks} />
        <Stat label="People with work" value={num(totals.people)} icon={UserCheck} tone="good" />
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <Tabs value={view} onChange={setView} tabs={[
            { value: 'grid', label: from === to ? 'By hour' : 'By day' },
            { value: 'list', label: 'All entries', count: rows.length },
          ]} />
          <p className="text-xs text-ink-3">{view === 'grid' ? 'Points per person. Hover a cell for pieces.' : 'Newest first'}</p>
        </div>

        {logs.loading && !logs.data.length ? <div className="grid place-items-center py-16"><Spinner /></div>
          : logs.error ? <EmptyState title="Could not load records" text={logs.error.message} />
          : view === 'grid' ? (
            grid.groups.length === 0 ? <EmptyState icon={ListChecks} title="Nothing recorded" text="No work matches these dates and filters." /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-2 text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-2.5 [&>th]:py-2.5 [&>th]:font-medium">
                      <th className="sticky left-0 z-10 bg-surface-2 pl-5 text-left">Person</th>
                      {grid.cols.map((c) => <th key={c.key} className="text-center" title={c.title}>{c.label}</th>)}
                      <th className="pr-5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grid.groups.map((g) => (
                      <Fragment key={g.team.id}>
                        <tr className="border-y border-line bg-surface-2/60">
                          <td className="sticky left-0 z-10 bg-surface-2 py-2 pl-5 pr-3">
                            <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.team.color }} />
                              {g.team.id === 'none' ? g.team.name : <Link to={`/teams/${g.team.id}`} className="hover:text-brand">{g.team.name}</Link>}
                              {g.team.daily_goal_points > 0 && from === to && <span className="font-normal text-ink-3">· goal {num(g.team.daily_goal_points)}</span>}
                            </span>
                          </td>
                          {grid.cols.map((c) => <td key={c.key} className="px-2.5 py-2 text-center text-xs font-semibold tabular-nums text-ink-2">{g.cells[c.key] ? num(g.cells[c.key].points) : ''}</td>)}
                          <td className="py-2 pr-5 text-right font-bold tabular-nums text-ink">{num(g.total.points)}</td>
                        </tr>
                        {g.people.map((p) => (
                          <tr key={p.person?.id || Math.random()} className="border-b border-line/60 hover:bg-surface-2">
                            <td className="sticky left-0 z-10 bg-surface py-2 pl-5 pr-3">
                              {p.person ? (
                                <Link to={`/staff/${p.person.id}`} className="flex items-center gap-2.5">
                                  <Avatar name={p.person.full_name} color={g.team.color} size={26} />
                                  <span className="whitespace-nowrap font-medium text-ink hover:text-brand">{p.person.full_name}</span>
                                </Link>
                              ) : <span className="text-ink-3">Removed person</span>}
                            </td>
                            {grid.cols.map((c) => {
                              const cell = p.cells[c.key]
                              return (
                                <td key={c.key} className="px-1.5 py-1.5 text-center">
                                  {cell ? (
                                    <span title={`${num(cell.pieces)} pieces · ${num(cell.points)} points`}
                                      className="inline-block min-w-[40px] rounded-md bg-brand-soft px-1.5 py-1 text-xs font-semibold tabular-nums text-brand">
                                      {num(cell.points)}
                                    </span>
                                  ) : <span className="text-xs text-ink-3/50">·</span>}
                                </td>
                              )
                            })}
                            <td className={cx('py-2 pr-5 text-right font-semibold tabular-nums', p.total.points ? 'text-ink' : 'text-ink-3')}>{p.total.points ? num(p.total.points) : '—'}</td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                    <tr className="border-t-2 border-line bg-surface-2">
                      <td className="sticky left-0 z-10 bg-surface-2 py-2.5 pl-5 pr-3 text-[13px] font-semibold text-ink">All teams</td>
                      {grid.cols.map((c) => <td key={c.key} className="px-2.5 py-2.5 text-center text-xs font-semibold tabular-nums text-ink">{grid.colTotals[c.key] ? num(grid.colTotals[c.key]) : ''}</td>)}
                      <td className="py-2.5 pr-5 text-right font-bold tabular-nums text-ink">{num(totals.points)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )
          ) : rows.length === 0 ? <EmptyState icon={ListChecks} title="Nothing recorded" text="No work matches these dates and filters." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-3 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                    <th className="pl-5">When</th><th>Person</th><th className="hidden md:table-cell">Order</th><th>Task</th>
                    <th className="text-right">Pieces</th><th className="pr-5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.slice(0, 500).map((r) => (
                    <tr key={r.id} className="hover:bg-surface-2">
                      <td className="whitespace-nowrap py-2.5 pl-5 pr-4">
                        <span className="block text-ink-2">{fmtDay(r.work_date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                        <span className="block text-xs text-ink-3">{slotLabel(r.slot)}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        {r.person ? <Link to={`/staff/${r.person.id}`} className="font-medium text-ink hover:text-brand">{r.person.full_name}</Link> : <span className="text-ink-3">Removed person</span>}
                        <span className="flex items-center gap-1.5 text-xs text-ink-3"><span className="h-2 w-2 rounded-full" style={{ background: r.team.color }} />{r.team.name}</span>
                      </td>
                      <td className="hidden px-4 py-2.5 md:table-cell">
                        {r.line?.order ? (
                          <Link to={`/orders/${r.line.order.id}`} className="text-ink-2 hover:text-brand">{r.line.order.order_number}<span className="block text-xs text-ink-3">{r.line.order.customer_name}</span></Link>
                        ) : <span className="text-ink-3">No order</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-ink">{r.op?.name || 'Removed task'}</span>
                        <span className="block text-xs text-ink-3">{r.product?.name} · difficulty {r.weight}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-2">{num(r.quantity)}</td>
                      <td className="py-2.5 pl-4 pr-5 text-right"><Badge tone="brand">{num(r.points)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 500 && <p className="border-t border-line px-5 py-3 text-center text-xs text-ink-3">Showing the newest 500 of {num(rows.length)} entries. Narrow the filters, or download CSV for all of them.</p>}
            </div>
          )}
      </Card>
      </>)}
    </div>
  )
}
