import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, FlaskConical, Mail, MessageCircle, Send, XCircle } from 'lucide-react'
import { useQuery } from '../../hooks/useQuery'
import { callSendUpdates, loadDigest, loadRunLog, loadRuns, loadSettings, saveSettings } from '../../api/notifications'
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Switch, cx, useToast } from '../../ui'
import { SLOT_LABELS, formatDigest, skipReason } from '../../../supabase/functions/_shared/digest.js'
import { currentSlot, fmtDay, isoDate } from '../../lib/production'
import { isEmail } from '../../lib/people'

const SLOT_KEYS = ['09:00', '12:00', '15:00', '18:00']
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']]
const STATUS_TONE = { sent: 'good', preview: 'brand', skipped: 'neutral', failed: 'bad' }

export default function NotificationsPage() {
  const toast = useToast()
  const settingsQ = useQuery(loadSettings, [])
  const [v, setV] = useState(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState({ loading: true })
  const [date, setDate] = useState(isoDate())
  const [slot, setSlot] = useState(currentSlot())
  const [selected, setSelected] = useState(null)
  const [confirm, setConfirm] = useState(null) // 'live' | 'test'
  const [sending, setSending] = useState(false)
  const digestQ = useQuery(() => loadDigest(date), [date])
  const runsQ = useQuery(() => loadRuns(), [])

  useEffect(() => { if (settingsQ.data) setV(settingsQ.data) }, [settingsQ.data])
  useEffect(() => {
    callSendUpdates({ mode: 'status' }).then((s) => setStatus(s)).catch((e) => setStatus({ error: e.message }))
  }, [])

  const dirty = v && settingsQ.data && JSON.stringify(v) !== JSON.stringify(settingsQ.data)
  const set = (k, val) => setV((x) => ({ ...x, [k]: val }))
  const toggleIn = (k, item) => setV((x) => ({ ...x, [k]: x[k].includes(item) ? x[k].filter((i) => i !== item) : [...x[k], item].sort() }))

  // Messages as they would be sent with the settings on screen.
  const preview = useMemo(() => {
    if (!v || !digestQ.data) return []
    return digestQ.data.map((d) => ({
      d, msg: formatDigest(d, { slot, date, factoryName: v.factory_name, includeTeam: v.include_team }),
      wa: skipReason(d, 'whatsapp', v), em: skipReason(d, 'email', v),
    }))
  }, [v, digestQ.data, slot, date])
  const willSend = { whatsapp: preview.filter((p) => !p.wa).length, email: preview.filter((p) => !p.em).length }
  const current = preview.find((p) => p.d.staff_id === selected) || preview[0]

  const errors = {}
  if (v) {
    if (v.email_from && !isEmail(v.email_from)) errors.email_from = 'Not a valid email address.'
    if (v.test_email && !isEmail(v.test_email)) errors.test_email = 'Not a valid email address.'
    if (v.test_phone && !/^\+\d{8,15}$/.test(v.test_phone)) errors.test_phone = 'Use international format, e.g. +2348012345678.'
    if (!v.slots.length) errors.slots = 'Choose at least one time.'
  }

  const save = async () => {
    if (Object.keys(errors).length) { toast('Fix the highlighted fields first', 'bad'); return }
    setSaving(true)
    try { const saved = await saveSettings({ ...v, email_from: v.email_from?.trim() || null, test_email: v.test_email?.trim() || null, test_phone: v.test_phone?.trim() || null }); settingsQ.reload(); setV(saved); toast('Notification settings saved') }
    catch (e) { toast(e.message, 'bad') }
    finally { setSaving(false) }
  }

  const send = async (mode) => {
    setSending(true)
    try {
      const r = await callSendUpdates({ mode, date, slot, trigger: 'manual' })
      const t = r.totals || {}
      toast(r.mode === 'test' && mode === 'live'
        ? `Test mode is on: logged ${t.preview} previews and sent ${t.sent} test copies`
        : `${t.sent || 0} sent · ${t.failed || 0} failed · ${t.skipped || 0} skipped${t.preview ? ` · ${t.preview} previews` : ''}`, t.failed ? 'bad' : 'good')
      runsQ.reload()
    } catch (e) { toast(e.message, 'bad') }
    finally { setSending(false); setConfirm(null) }
  }

  if ((settingsQ.loading && !settingsQ.data) || !v) return <div className="grid place-items-center py-24"><Spinner /></div>
  if (settingsQ.error) return <Card><EmptyState title="Could not load notification settings" text={settingsQ.error.message} /></Card>

  return (
    <div className="fade-in">
      <PageHeader title="Notifications" subtitle="WhatsApp and email updates telling each person how their day, week and team are going."
        actions={<Button onClick={save} loading={saving} disabled={!dirty}>Save settings</Button>} />

      <ProviderStatus status={status} settings={v} />

      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <div className="space-y-5">
          <Card className="p-5">
            <Switch checked={v.enabled} onChange={(c) => set('enabled', c)} label="Send updates automatically"
              description={v.enabled ? `Going out at ${v.slots.map((s) => SLOT_LABELS[s]).join(', ')} on ${v.work_days.length === 6 && !v.work_days.includes(7) ? 'Mon–Sat' : DAYS.filter(([d]) => v.work_days.includes(d)).map(([, l]) => l).join(', ')}` : 'Off: nothing is sent on a schedule'} />
            <div className="my-4 border-t border-line" />
            <p className="mb-2 text-[13px] font-medium text-ink-2">Times</p>
            <div className="flex flex-wrap gap-2">
              {SLOT_KEYS.map((s) => (
                <Chip key={s} on={v.slots.includes(s)} onClick={() => toggleIn('slots', s)}>{SLOT_LABELS[s]}{s === '18:00' && ' · close'}</Chip>
              ))}
            </div>
            {errors.slots && <p className="mt-1.5 text-xs text-bad">{errors.slots}</p>}
            <p className="mb-2 mt-4 text-[13px] font-medium text-ink-2">Working days</p>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map(([d, l]) => <Chip key={d} on={v.work_days.includes(d)} onClick={() => toggleIn('work_days', d)}>{l}</Chip>)}
            </div>
            <div className="my-4 border-t border-line" />
            <div className="space-y-3">
              <Switch checked={v.send_whatsapp} onChange={(c) => set('send_whatsapp', c)} label="WhatsApp" description="To staff who have agreed to WhatsApp updates" />
              <Switch checked={v.send_email} onChange={(c) => set('send_email', c)} label="Email" description="To staff with an email address" />
              <Switch checked={v.include_team} onChange={(c) => set('include_team', c)} label="Include team progress" description="Team points and the person's place in the team" />
            </div>
          </Card>

          <Card className="p-5">
            <Switch checked={v.test_mode} onChange={(c) => set('test_mode', c)} label="Test mode"
              description="Staff get nothing. Each run logs previews and sends one sample to the numbers below." />
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <Field label="Test WhatsApp number" error={errors.test_phone}><Input value={v.test_phone || ''} onChange={(e) => set('test_phone', e.target.value)} placeholder="+2348012345678" /></Field>
              <Field label="Test email" error={errors.test_email}><Input type="email" value={v.test_email || ''} onChange={(e) => set('test_email', e.target.value)} placeholder="you@factory.ng" /></Field>
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-sm font-semibold text-ink">Sender</p>
            <div className="space-y-3">
              <Field label="Factory name in messages"><Input value={v.factory_name} onChange={(e) => set('factory_name', e.target.value)} /></Field>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <Field label="Email from name"><Input value={v.email_from_name} onChange={(e) => set('email_from_name', e.target.value)} /></Field>
                <Field label="Email from address" hint="Must be on a domain verified with the email provider" error={errors.email_from}><Input type="email" value={v.email_from || ''} onChange={(e) => set('email_from', e.target.value)} placeholder="updates@yourfactory.ng" /></Field>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Preview" subtitle="Exactly what each person would get, using the settings on the left"
              actions={<div className="flex items-center gap-2">
                <Input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} className="!w-auto" aria-label="Date" />
                <Select value={slot} onChange={(e) => setSlot(e.target.value)} className="!w-auto" aria-label="Checkpoint">
                  {SLOT_KEYS.map((s) => <option key={s} value={s}>{SLOT_LABELS[s]}</option>)}
                </Select>
              </div>} />
            {digestQ.loading && !digestQ.data ? <div className="grid place-items-center py-16"><Spinner /></div>
              : preview.length === 0 ? <EmptyState title="No active staff" text="Add staff to see their updates." />
              : (
                <div className="grid md:grid-cols-[230px_1fr]">
                  <ul className="max-h-[520px] divide-y divide-line overflow-y-auto border-b border-line md:border-b-0 md:border-r">
                    {preview.map((p) => (
                      <li key={p.d.staff_id}>
                        <button onClick={() => setSelected(p.d.staff_id)} className={cx('flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-surface-2', current?.d.staff_id === p.d.staff_id && 'bg-brand-soft/60')}>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">{p.d.full_name}</span>
                            <span className="block text-xs text-ink-3">{Number(p.d.today_points).toLocaleString()} pts today</span>
                          </span>
                          <span className="flex shrink-0 gap-1">
                            <MessageCircle size={15} className={p.wa ? 'text-ink-3/40' : 'text-good'} aria-label={p.wa ? `No WhatsApp: ${p.wa}` : 'Gets WhatsApp'} />
                            <Mail size={15} className={p.em ? 'text-ink-3/40' : 'text-good'} aria-label={p.em ? `No email: ${p.em}` : 'Gets email'} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {current && <MessagePreview p={current} />}
                </div>
              )}
            <div className="flex flex-col gap-3 border-t border-line p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-ink-3">
                For {SLOT_LABELS[slot]} on {fmtDay(date)}: <span className="font-medium text-ink-2">{willSend.whatsapp} WhatsApp</span> and <span className="font-medium text-ink-2">{willSend.email} email</span> would go out.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" icon={FlaskConical} onClick={() => setConfirm('test')} disabled={dirty || !!status.error || status.loading}>Send test</Button>
                <Button icon={Send} onClick={() => setConfirm('live')} disabled={dirty || !!status.error || status.loading}>Send now</Button>
              </div>
            </div>
            {dirty && <p className="border-t border-line px-4 py-2 text-xs text-warn">Save your settings before sending.</p>}
          </Card>

          <RunsCard runsQ={runsQ} />
        </div>
      </div>

      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm === 'test' ? 'Send a test message?' : v.test_mode ? 'Run in test mode?' : 'Send updates now?'}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button icon={Send} loading={sending} onClick={() => send(confirm)}>{confirm === 'test' ? 'Send test' : 'Send'}</Button>
        </>}>
        <p className="text-sm text-ink-2">
          {confirm === 'test' || v.test_mode
            ? <>One sample {SLOT_LABELS[slot]} update will go to <b>{[v.send_whatsapp && (v.test_phone || 'no test number set'), v.send_email && (v.test_email || 'no test email set')].filter(Boolean).join(' and ')}</b>. Staff get nothing.</>
            : <><b>{willSend.whatsapp}</b> WhatsApp messages and <b>{willSend.email}</b> emails for {SLOT_LABELS[slot]} on {fmtDay(date)} will go to staff now. People who already got this update are skipped. Messages can't be recalled once sent.</>}
        </p>
      </Dialog>
    </div>
  )
}

function Chip({ on, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cx('rounded-lg border px-3 py-1.5 text-sm font-medium transition', on ? 'border-brand bg-brand-soft text-brand' : 'border-line text-ink-3 hover:border-line-strong hover:text-ink-2')}>
      {children}
    </button>
  )
}

function ProviderStatus({ status, settings }) {
  if (status.loading) return null
  const items = status.error
    ? [{ ok: false, icon: AlertTriangle, title: 'Sending service not available', text: `${status.error} Previews below still work; see docs/notifications.md to deploy it.` }]
    : [
      { ok: status.whatsapp?.configured, icon: MessageCircle, title: status.whatsapp?.configured ? `WhatsApp ready (${status.whatsapp.provider === 'meta' ? 'Meta Cloud API' : 'Twilio'})` : 'WhatsApp not connected', text: status.whatsapp?.configured ? 'Uses your approved message template.' : 'Add Meta or Twilio keys to the sending service.' },
      { ok: status.email?.configured, icon: Mail, title: status.email?.configured ? `Email ready (from ${status.email.from})` : 'Email not connected', text: status.email?.configured ? 'Sent through Resend.' : status.email?.provider ? 'Set a "From" address below.' : 'Add a Resend API key to the sending service.' },
      { ok: settings.enabled && !settings.test_mode, warn: settings.test_mode, icon: Clock, title: !settings.enabled ? 'Schedule off' : settings.test_mode ? 'Schedule on: test mode' : 'Schedule on', text: !settings.enabled ? 'Turn on "Send updates automatically" to start.' : settings.test_mode ? 'Staff get nothing until test mode is turned off.' : 'Staff receive updates at the chosen times.' },
    ]
  return (
    <div className="mb-5 grid gap-3 md:grid-cols-3">
      {items.map((it) => (
        <Card key={it.title} className="flex items-start gap-3 p-4">
          <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', it.ok ? 'bg-good-soft text-good' : it.warn ? 'bg-warn-soft text-warn' : 'bg-surface-3 text-ink-3')}><it.icon size={17} /></span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">{it.title}{it.ok && <CheckCircle2 size={14} className="text-good" />}</p>
            <p className="text-xs text-ink-3">{it.text}</p>
          </div>
        </Card>
      ))}
    </div>
  )
}

function MessagePreview({ p }) {
  const [tab, setTab] = useState('whatsapp')
  const reason = tab === 'whatsapp' ? p.wa : p.em
  return (
    <div className="min-w-0 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-line bg-surface-2 p-1">
          {[['whatsapp', 'WhatsApp', MessageCircle], ['email', 'Email', Mail]].map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={cx('flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium', tab === k ? 'bg-surface text-ink shadow-sm' : 'text-ink-3')}><I size={14} />{l}</button>
          ))}
        </div>
        <Link to={`/staff/${p.d.staff_id}`} className="truncate text-xs text-ink-3 hover:text-brand">{tab === 'whatsapp' ? p.d.phone || 'No phone' : p.d.email || 'No email'}</Link>
      </div>
      {reason && <p className="mb-3 flex items-center gap-1.5 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn"><AlertTriangle size={14} />Won't be sent: {reason}</p>}
      {tab === 'whatsapp' ? (
        <div className={cx('rounded-xl bg-[#e5ddd5] p-4 dark:bg-[#0b141a]', reason && 'opacity-60')}>
          <div className="max-w-[340px] whitespace-pre-wrap rounded-lg rounded-tl-none bg-white px-3 py-2 text-[13px] leading-relaxed text-[#111b21] shadow-sm dark:bg-[#202c33] dark:text-[#e9edef]"
            dangerouslySetInnerHTML={{ __html: waHtml(p.msg.whatsapp) }} />
        </div>
      ) : (
        <div className={cx('overflow-hidden rounded-xl border border-line', reason && 'opacity-60')}>
          <p className="border-b border-line bg-surface-2 px-3 py-2 text-xs text-ink-3">Subject: <span className="font-medium text-ink">{p.msg.subject}</span></p>
          <iframe title="Email preview" srcDoc={p.msg.html} sandbox="" className="h-[420px] w-full bg-white" />
        </div>
      )}
    </div>
  )
}

// WhatsApp-style formatting: escape, then *bold*.
const waHtml = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\*([^*\n]+)\*/g, '<b>$1</b>')

function RunsCard({ runsQ }) {
  const [open, setOpen] = useState(null)
  return (
    <Card>
      <CardHeader title="Recent runs" subtitle="Scheduled and manual sends" actions={<Button variant="ghost" size="sm" onClick={runsQ.reload}>Refresh</Button>} />
      {runsQ.loading && !runsQ.data ? <div className="grid place-items-center py-10"><Spinner /></div>
        : !runsQ.data?.length ? <EmptyState icon={Send} title="Nothing sent yet" text="Runs appear here after each checkpoint or manual send." />
        : (
          <ul className="divide-y divide-line">
            {runsQ.data.map((r) => (
              <li key={r.id}>
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-2">
                  {open === r.id ? <ChevronDown size={16} className="text-ink-3" /> : <ChevronRight size={16} className="text-ink-3" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{SLOT_LABELS[r.slot]} · {fmtDay(r.run_date)} <span className="font-normal text-ink-3">· {r.trigger === 'schedule' ? 'scheduled' : 'manual'}</span></p>
                    <p className="text-xs text-ink-3">{new Date(r.started_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{r.error && <span className="text-bad"> · {r.error}</span>}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    <Badge tone={r.mode === 'live' ? 'good' : r.mode === 'test' ? 'warn' : 'neutral'}>{r.mode}</Badge>
                    {r.totals?.sent > 0 && <Badge tone="good">{r.totals.sent} sent</Badge>}
                    {r.totals?.failed > 0 && <Badge tone="bad">{r.totals.failed} failed</Badge>}
                  </div>
                </button>
                {open === r.id && <RunLog runId={r.id} />}
              </li>
            ))}
          </ul>
        )}
    </Card>
  )
}

function RunLog({ runId }) {
  const q = useQuery(() => loadRunLog(runId), [runId])
  if (q.loading) return <div className="grid place-items-center py-6"><Spinner /></div>
  if (q.error) return <p className="px-5 py-3 text-sm text-bad">{q.error.message}</p>
  return (
    <div className="overflow-x-auto bg-surface-2/60 px-5 pb-3">
      <table className="w-full text-xs">
        <tbody className="divide-y divide-line">
          {q.data.map((l) => (
            <tr key={l.id}>
              <td className="py-1.5 pr-3">{l.channel === 'whatsapp' ? <MessageCircle size={13} className="text-ink-3" /> : <Mail size={13} className="text-ink-3" />}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-ink-2">{l.recipient || '—'}</td>
              <td className="py-1.5 pr-3"><Badge tone={STATUS_TONE[l.status]}>{l.status === 'failed' ? <XCircle size={11} /> : null}{l.status}</Badge></td>
              <td className="py-1.5 text-ink-3">{l.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
