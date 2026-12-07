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

// Goals belong to the team, so the encouragement is about the team's progress.
function encouragement(d, slot) {
  const mine = Number(d.today_points) || 0
  const goal = Number(d.team_daily_goal) || 0
  const p = d.team_name ? pct(d.team_today_points, goal) : null
  if (isCloseOfWork(slot)) {
    if (mine === 0) return 'No work was recorded for you today. Speak to your supervisor if this is wrong.'
    if (p == null) return 'Thanks for your work today.'
    if (p >= 100) return 'Your team reached its goal today. Well done!'
    if (p >= 75) return 'Your team came close to its goal today. Good effort.'
    return "Let's push together for the team goal tomorrow."
  }
  if (mine === 0) return 'Nothing recorded for you yet today. Make sure your work is being logged.'
  if (p == null) return 'Keep going!'
  if (p >= 100) return 'Your team has reached its goal. Brilliant!'
  return `Your team needs ${n(Math.max(0, goal - Number(d.team_today_points || 0)))} more pts today. Keep going!`
}

/**
 * @param d    one row from notification_digest()
 * @param opts { slot, date (YYYY-MM-DD), factoryName }
 * @returns { whatsapp, subject, text, html, params } — params are single-line
 *          values for a WhatsApp template (no newlines allowed there).
 */
export function formatDigest(d, { slot, date, factoryName = 'GarmentHub' }) {
  const name = firstName(d.full_name)
  const when = `${isCloseOfWork(slot) ? 'end-of-day summary' : `${SLOT_LABELS[slot] || slot} update`} for ${dayLabel(date)}`
  const today = `${n(d.today_points)} pts · ${n(d.today_pieces)} pieces`
  const week = `${n(d.week_points)} pts`
  const tasks = (d.top_tasks || []).map((t) => `${t.name} ${n(t.quantity)}`).join(', ')
  // The team line always shows when the person has a team: the goal is the team's.
  const hasTeam = !!d.team_name
  const team = hasTeam
    ? `${progressText(d.team_today_points, d.team_daily_goal)}${Number(d.team_today_points) > 0 ? ` · your share ${pct(d.today_points, d.team_today_points)}%` : ''}`
    : ''
  const cheer = encouragement(d, slot)

  const lines = [
    `Hi ${name}, here is your ${when}.`,
    '',
    `*You today:* ${today}`,
    tasks ? `*Top tasks:* ${tasks}` : null,
    `*You this week:* ${week}`,
    hasTeam ? `*${d.team_name} today:* ${team}` : null,
    '',
    cheer,
    `— ${factoryName}`,
  ].filter((l) => typeof l === 'string')
  // Collapse double blank lines left by missing rows.
  const whatsapp = lines.join('\n').replace(/\n{3,}/g, '\n\n')

  const text = whatsapp.replace(/\*/g, '')
  const subject = `${isCloseOfWork(slot) ? 'Your day' : 'Your progress'}: ${n(d.today_points)} pts · ${dayLabel(date)}`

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
        ${block('You today', today, null)}
        ${tasks ? block('Top tasks today', tasks, null) : ''}
        ${block('You this week', week, null)}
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
