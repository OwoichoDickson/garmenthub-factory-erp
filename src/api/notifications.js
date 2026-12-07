// Notification settings, preview data and the send-updates Edge Function (Phase 4).
import { supabase } from '../lib/supabase'

const must = ({ data, error }) => { if (error) throw error; return data }

export const loadSettings = async () => must(await supabase.from('notification_settings').select('*').eq('id', 1).single())

export async function saveSettings(values) {
  const { id, updated_at, ...rest } = values
  return must(await supabase.from('notification_settings').update(rest).eq('id', 1).select().single())
}

export const loadDigest = async (date) => must(await supabase.rpc('notification_digest', { p_date: date })) || []

export async function loadRuns(limit = 15) {
  return must(await supabase.from('notification_runs').select('*').order('started_at', { ascending: false }).limit(limit)) || []
}

export const loadRunLog = async (runId) =>
  must(await supabase.from('notification_log').select('*').eq('run_id', runId).order('created_at')) || []

/** Calls the Edge Function; turns HTTP errors into readable messages. */
export async function callSendUpdates(body) {
  const { data, error } = await supabase.functions.invoke('send-updates', { body })
  if (error) {
    let msg = error.message
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error } catch { /* not JSON */ }
    if (/Failed to send a request|Failed to fetch|FunctionsFetchError/i.test(msg) || error.name === 'FunctionsFetchError') {
      msg = 'The sending service is not reachable. It may not be deployed yet.'
    }
    throw new Error(msg)
  }
  return data
}
