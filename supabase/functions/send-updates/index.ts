// send-updates: builds each person's progress update and sends it by WhatsApp
// and email. Called by pg_cron at the checkpoints (9 AM, 12 PM, 3 PM, 6 PM) and
// by admins from Settings › Notifications.
//
// POST body: { mode: 'status' | 'preview' | 'live' | 'test', date?, slot?, staffIds?, trigger? }
//   status  – which providers are configured (no messages)
//   preview – compose and log messages, send nothing
//   live    – send to everyone who should get it (respects test mode in settings)
//   test    – send ONE sample message to the test phone / email from settings
//
// Secrets (supabase secrets set …) – see docs/notifications.md:
//   WhatsApp via Meta Cloud API: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE [, WHATSAPP_TEMPLATE_LANG]
//   WhatsApp via Twilio:         TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM, TWILIO_CONTENT_SID
//   Email via Resend:            RESEND_API_KEY [, EMAIL_FROM]

import { createClient } from 'npm:@supabase/supabase-js@2'
import { formatDigest, skipReason } from '../_shared/digest.js'

const env = (k: string) => Deno.env.get(k) || ''
const SLOTS = ['09:00', '12:00', '15:00', '18:00']
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// ---------- providers ----------
type SendResult = { ok: true; id?: string } | { ok: false; error: string }

function whatsappProvider() {
  const forced = env('WHATSAPP_PROVIDER')
  if ((forced === 'meta' || !forced) && env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_NUMBER_ID') && env('WHATSAPP_TEMPLATE')) return 'meta'
  if ((forced === 'twilio' || !forced) && env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_WHATSAPP_FROM') && env('TWILIO_CONTENT_SID')) return 'twilio'
  return null
}
const emailProvider = () => (env('RESEND_API_KEY') ? 'resend' : null)

async function sendWhatsApp(provider: string, to: string, params: string[]): Promise<SendResult> {
  try {
    if (provider === 'meta') {
      const base = env('META_API_BASE') || 'https://graph.facebook.com/v21.0'
      const res = await fetch(`${base}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template',
          template: {
            name: env('WHATSAPP_TEMPLATE'), language: { code: env('WHATSAPP_TEMPLATE_LANG') || 'en' },
            components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
          },
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return { ok: false, error: body?.error?.message || `WhatsApp error ${res.status}` }
      return { ok: true, id: body?.messages?.[0]?.id }
    }
    if (provider === 'twilio') {
      const base = env('TWILIO_API_BASE') || 'https://api.twilio.com'
      const sid = env('TWILIO_ACCOUNT_SID')
      const vars = Object.fromEntries(params.map((p, i) => [String(i + 1), p]))
      const form = new URLSearchParams({ From: env('TWILIO_WHATSAPP_FROM'), To: `whatsapp:${to}`, ContentSid: env('TWILIO_CONTENT_SID'), ContentVariables: JSON.stringify(vars) })
      const res = await fetch(`${base}/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${sid}:${env('TWILIO_AUTH_TOKEN')}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return { ok: false, error: body?.message || `Twilio error ${res.status}` }
      return { ok: true, id: body?.sid }
    }
    return { ok: false, error: 'No WhatsApp provider configured' }
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e) }
  }
}

async function sendEmail(from: string, to: string, subject: string, html: string, text: string): Promise<SendResult> {
  try {
    const base = env('RESEND_API_BASE') || 'https://api.resend.com'
    const res = await fetch(`${base}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.message || `Email error ${res.status}` }
    return { ok: true, id: body?.id }
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e) }
  }
}

// ---------- time helpers (factory time zone) ----------
function localNow(tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
  }).formatToParts(new Date()).map((p) => [p.type, p.value]))
  const iso = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), isoWeekday: iso }
}
/** The checkpoint within 20 minutes of now, if any. */
function slotNear(minutes: number) {
  return SLOTS.find((s) => { const [h, m] = s.split(':').map(Number); return Math.abs(h * 60 + m - minutes) <= 20 }) || null
}

// ---------- handler ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  const url = env('SUPABASE_URL')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  // Who is calling: the scheduler (service role key) or a signed-in admin.
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  let startedBy: string | null = null
  // The gateway verifies the JWT signature (verify_jwt = true), so the role claim can be trusted.
  const role = (() => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role } catch { return null } })()
  const isService = !!token && (token === serviceKey || role === 'service_role')
  if (!isService) {
    const userClient = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } })
    const { data: u } = await userClient.auth.getUser(token)
    if (!u?.user) return json({ error: 'Sign in first' }, 401)
    const { data: ok } = await userClient.rpc('is_admin')
    if (!ok) return json({ error: 'Only administrators can send updates' }, 403)
    startedBy = u.user.id
  }

  const body = await req.json().catch(() => ({}))
  const mode: string = body.mode || 'preview'
  const wa = whatsappProvider()
  const em = emailProvider()

  const { data: settings, error: se } = await admin.from('notification_settings').select('*').eq('id', 1).single()
  if (se || !settings) return json({ error: 'Notification settings are missing' }, 500)
  const emailFrom = settings.email_from || env('EMAIL_FROM')

  if (mode === 'status') {
    return json({ whatsapp: { provider: wa, configured: !!wa }, email: { provider: em, configured: !!em && !!emailFrom, from: emailFrom || null } })
  }

  const now = localNow(settings.timezone || 'Africa/Lagos')
  const trigger = isService && body.trigger !== 'manual' ? 'schedule' : 'manual'
  const date: string = body.date || now.date
  let slot: string | null = body.slot || null

  if (trigger === 'schedule') {
    slot = slot || slotNear(now.minutes)
    const why = !settings.enabled ? 'Updates are switched off'
      : !slot ? 'Not a checkpoint time'
      : !settings.slots.includes(slot) ? `${slot} is not a chosen checkpoint`
      : !settings.work_days.includes(now.isoWeekday) ? 'Not a working day' : null
    if (why) return json({ skipped: why, date, slot })
  }
  if (!slot || !SLOTS.includes(slot)) return json({ error: 'Choose a checkpoint: 09:00, 12:00, 15:00 or 18:00' }, 400)

  // In test mode, scheduled/live runs only log previews and send one sample to the test recipients.
  const effective = mode === 'live' && settings.test_mode ? 'test' : mode
  const { data: rows, error: de } = await admin.rpc('notification_digest', { p_date: date, p_staff: body.staffIds?.length ? body.staffIds : null })
  if (de) return json({ error: de.message }, 500)

  const { data: run, error: re } = await admin.from('notification_runs')
    .insert({ run_date: date, slot, trigger, mode: effective, started_by: startedBy }).select().single()
  if (re) return json({ error: re.message }, 500)

  const { data: already } = await admin.from('notification_log').select('staff_id, channel')
    .eq('run_date', date).eq('slot', slot).eq('status', 'sent')
  const sentKey = new Set((already || []).map((r) => `${r.staff_id}:${r.channel}`))

  const totals = { sent: 0, failed: 0, skipped: 0, preview: 0 }
  const log: Record<string, unknown>[] = []
  const opts = { slot, date, factoryName: settings.factory_name, includeTeam: settings.include_team }
  const fromHeader = emailFrom ? `${settings.email_from_name} <${emailFrom}>` : ''

  // Test: pick the person with the most points today (or the first) and send to test recipients only.
  const sample = effective === 'test'
    ? [...(rows || [])].sort((a, b) => Number(b.today_points) - Number(a.today_points))[0]
    : null

  for (const d of rows || []) {
    const msg = formatDigest(d, opts)
    for (const channel of ['whatsapp', 'email'] as const) {
      const base = { run_id: run.id, run_date: date, slot, staff_id: d.staff_id, channel, subject: channel === 'email' ? msg.subject : null, body: channel === 'email' ? msg.text : msg.whatsapp }
      const reason = skipReason(d, channel, settings)
      const isSample = sample && d.staff_id === sample.staff_id

      if (effective === 'preview' || (effective === 'test' && !isSample)) {
        log.push({ ...base, recipient: channel === 'email' ? d.email : d.phone, status: reason ? 'skipped' : 'preview', reason })
        reason ? totals.skipped++ : totals.preview++
        continue
      }

      let to = channel === 'email' ? d.email : d.phone
      if (effective === 'test') {
        to = channel === 'email' ? settings.test_email : settings.test_phone
        const off = channel === 'email' ? !settings.send_email : !settings.send_whatsapp
        const missing = !to ? `No test ${channel === 'email' ? 'email' : 'phone'} set` : off ? `${channel === 'email' ? 'Email' : 'WhatsApp'} updates are turned off` : null
        if (missing) { log.push({ ...base, recipient: to, status: 'skipped', reason: missing }); totals.skipped++; continue }
      } else if (reason) {
        log.push({ ...base, recipient: to, status: 'skipped', reason }); totals.skipped++; continue
      } else if (sentKey.has(`${d.staff_id}:${channel}`)) {
        log.push({ ...base, recipient: to, status: 'skipped', reason: 'Already sent for this checkpoint' }); totals.skipped++; continue
      }

      const provider = channel === 'email' ? (em && fromHeader ? em : null) : wa
      if (!provider) {
        const r = channel === 'email' ? (em ? 'Set a "From" email address in settings' : 'Email provider not set up') : 'WhatsApp provider not set up'
        log.push({ ...base, recipient: to, status: 'skipped', reason: r }); totals.skipped++; continue
      }
      const res = channel === 'email'
        ? await sendEmail(fromHeader, to, effective === 'test' ? `[Test] ${msg.subject}` : msg.subject, msg.html, msg.text)
        : await sendWhatsApp(provider, to, msg.params)
      if (res.ok) {
        // Test sends are not marked 'sent' for the person, so the real update still goes out.
        log.push({ ...base, recipient: to, status: effective === 'test' ? 'preview' : 'sent', reason: effective === 'test' ? 'Test copy' : null, provider, provider_message_id: res.id || null })
        totals.sent++
      } else {
        log.push({ ...base, recipient: to, status: 'failed', reason: res.error, provider }); totals.failed++
      }
    }
  }

  if (log.length) {
    const { error: le } = await admin.from('notification_log').insert(log)
    if (le) await admin.from('notification_runs').update({ error: `Log write failed: ${le.message}` }).eq('id', run.id)
  }
  await admin.from('notification_runs').update({ finished_at: new Date().toISOString(), totals }).eq('id', run.id)
  return json({ run_id: run.id, mode: effective, date, slot, people: rows?.length || 0, totals })
})
