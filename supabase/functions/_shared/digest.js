// Builds the WhatsApp and email text for one person's progress update.
// Plain JavaScript with no imports: used by the send-updates Edge Function
// (Deno) and by the app's preview screen (Vite), so both show the same text.

export const SLOT_LABELS = { '09:00': '9 AM', '12:00': '12 PM', '15:00': '3 PM', '18:00': '6 PM' }
export const isCloseOfWork = (slot) => slot === '18:00'

// Thousands separators without relying on the runtime's locale data.
const n = (v) => String(Math.round(Number(v || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const pct = (done, goal) => (goal > 0 ? Math.round((Number(done || 0) / goal) * 100) : null)
const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || 'there'

// Built by hand (not toLocaleDateString) so Deno and browsers give identical text.
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dayLabel(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MO[m - 1]}`
}

function progressText(points, goal) {
  const p = pct(points, goal)
  return goal > 0 ? `${n(points)} / ${n(goal)} pts (${p}%)` : `${n(points)} pts`
}

function encouragement(d, slot) {
  const p = pct(d.today_points, d.daily_goal)
  if (isCloseOfWork(slot)) {
    if (p == null) return Number(d.today_points) > 0 ? 'Thanks for your work today.' : 'No work was recorded for you today.'
    if (p >= 100) return 'Daily goal reached. Well done!'
    if (p >= 75) return 'Close to your goal today. Good effort.'
    if (Number(d.today_points) === 0) return 'No work was recorded for you today. Speak to your supervisor if this is wrong.'
    return "Let's aim higher tomorrow."
  }
  if (p == null) return 'Keep going!'
  if (p >= 100) return 'Goal already reached. Brilliant!'
  if (Number(d.today_points) === 0) return 'Nothing recorded yet today. Make sure your work is being logged.'
  return `${n(Math.max(0, d.daily_goal - d.today_points))} pts to go. Keep going!`
}

/**
 * @param d    one row from notification_digest()
 * @param opts { slot, date (YYYY-MM-DD), factoryName, includeTeam }
 * @returns { whatsapp, subject, text, html, params } — params are single-line
 *          values for a WhatsApp template (no newlines allowed there).
 */
export function formatDigest(d, { slot, date, factoryName = 'GarmentHub', includeTeam = true }) {
  const name = firstName(d.full_name)
  const when = `${isCloseOfWork(slot) ? 'end-of-day summary' : `${SLOT_LABELS[slot] || slot} update`} for ${dayLabel(date)}`
  const today = `${progressText(d.today_points, d.daily_goal)} · ${n(d.today_pieces)} pieces`
  const week = progressText(d.week_points, d.weekly_goal)
  const tasks = (d.top_tasks || []).map((t) => `${t.name} ${n(t.quantity)}`).join(', ')
  const hasTeam = includeTeam && d.team_name
  const team = hasTeam
    ? `${progressText(d.team_today_points, d.team_daily_goal)}${d.team_size > 1 && d.team_rank ? ` · you're #${d.team_rank} of ${d.team_size}` : ''}`
    : ''
  const cheer = encouragement(d, slot)

  const lines = [
    `Hi ${name}, here is your ${when}.`,
    '',
    `*Today:* ${today}`,
    tasks ? `*Top tasks:* ${tasks}` : null,
    `*This week:* ${week}`,
    hasTeam ? `*${d.team_name} today:* ${team}` : null,
    '',
    cheer,
    `— ${factoryName}`,
  ].filter((l) => typeof l === 'string')
  // Collapse double blank lines left by missing rows.
  const whatsapp = lines.join('\n').replace(/\n{3,}/g, '\n\n')

  const text = whatsapp.replace(/\*/g, '')
  const subject = `${isCloseOfWork(slot) ? 'Your day' : 'Your progress'}: ${n(d.today_points)}${d.daily_goal ? ` / ${n(d.daily_goal)}` : ''} pts · ${dayLabel(date)}`

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const bar = (p) => {
    const w = Math.max(0, Math.min(100, p || 0))
    const color = w >= 100 ? '#16a34a' : w >= 60 ? '#4f46e5' : w >= 30 ? '#d97706' : '#dc2626'
    return `<div style="height:8px;background:#e5e7eb;border-radius:4px;overflow:hidden;margin-top:6px"><div style="height:8px;width:${w}%;background:${color}"></div></div>`
  }
  const block = (label, value, p) => `
    <tr><td style="padding:12px 0;border-bottom:1px solid #eef0f3">
      <div style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em">${esc(label)}</div>
      <div style="font-size:16px;font-weight:600;color:#111827;margin-top:2px">${esc(value)}</div>
      ${p != null ? bar(p) : ''}
    </td></tr>`
  const html = `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px;border:1px solid #e5e7eb">
      <tr><td style="padding:22px 24px 8px">
        <div style="font-size:13px;font-weight:600;color:#4f46e5">${esc(factoryName)}</div>
        <div style="font-size:20px;font-weight:700;color:#111827;margin-top:4px">Hi ${esc(name)}, here is your ${esc(when)}</div>
      </td></tr>
      <tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${block('Today', today, pct(d.today_points, d.daily_goal))}
        ${tasks ? block('Top tasks today', tasks, null) : ''}
        ${block('This week', week, pct(d.week_points, d.weekly_goal))}
        ${hasTeam ? block(`${d.team_name} today`, team, pct(d.team_today_points, d.team_daily_goal)) : ''}
      </table></td></tr>
      <tr><td style="padding:16px 24px 24px;font-size:14px;color:#374151">${esc(cheer)}</td></tr>
    </table>
    <div style="font-size:11px;color:#9ca3af;margin-top:12px">You get this because you're on the ${esc(factoryName)} staff list. Ask your supervisor to stop these updates.</div>
  </td></tr></table></body></html>`

  // Template variables for WhatsApp (see docs/notifications.md for the template text).
  const params = [name, when, today, tasks || 'none yet', week, hasTeam ? `${d.team_name}: ${team}` : 'n/a', cheer]

  return { whatsapp, subject, text, html, params }
}

/** Why a person won't get a message on a channel (null = will be sent). */
export function skipReason(d, channel, settings) {
  if (channel === 'whatsapp') {
    if (!settings.send_whatsapp) return 'WhatsApp updates are turned off'
    if (!d.whatsapp_opt_in) return 'Has not agreed to WhatsApp updates'
    if (!d.phone) return 'No phone number'
    if (!/^\+\d{8,15}$/.test(d.phone)) return 'Phone number is not in +234… format'
  } else {
    if (!settings.send_email) return 'Email updates are turned off'
    if (!d.email_opt_in) return 'Has turned off email updates'
    if (!d.email) return 'No email address'
  }
  return null
}
