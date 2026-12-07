import { useEffect, useState } from 'react'
import { ShieldCheck, Loader2, Check, Lock, UserPlus } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { table } from '../api/db'
import { useAuth } from '../auth/AuthContext'
import { ROLE_LABELS, NAV, canAccess, CONTACT_ROLES } from '../auth/roles'
import { supabase } from '../lib/supabase'
import { Badge, Card, Switch } from '../ui'
import { fmtDate } from '../lib/format'

const ROLES = Object.keys(ROLE_LABELS)
const rolesOf = (u) => (u.roles?.length ? u.roles : u.role ? [u.role] : [])

export default function UserManagement() {
  const { user, refreshProfile } = useAuth()
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const [signupsOpen, setSignupsOpen] = useState(true)

  const toggleSignups = async (open) => {
    setSignupsOpen(open)
    const { error: e } = await supabase.from('app_settings').update({ signups_open: open, updated_at: new Date().toISOString() }).eq('id', 1)
    if (e) { setSignupsOpen(!open); setError(e.message) }
  }

  const load = async () => {
    setLoading(true)
    try {
      const rows = await table('profiles').list({ order: 'created_at', ascending: true })
      // People waiting for access first.
      setProfiles([...rows.filter((u) => !rolesOf(u).length), ...rows.filter((u) => rolesOf(u).length)])
      const { data } = await supabase.from('app_settings').select('signups_open').eq('id', 1).maybeSingle()
      setSignupsOpen(data?.signups_open ?? true)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  // Add or remove a single role from a user's role set.
  const toggleRole = async (u, role) => {
    const current = rolesOf(u)
    const next = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role]
    setSavingId(u.id)
    setError('')
    try {
      // roles is the source of truth; role mirrors the first for compatibility.
      await table('profiles').update(u.id, { roles: next, role: next[0] ?? null })
      setProfiles((p) => p.map((x) => (x.id === u.id ? { ...x, roles: next, role: next[0] ?? null } : x)))
      if (u.id === user?.id) await refreshProfile()
    } catch (e) {
      setError(e.message)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="fade-in">
      <PageHeader title="Users & Roles" icon={ShieldCheck} subtitle="Assign one or more roles per user — access is the combination of all their roles" />

      <Card className="mb-6 flex items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${signupsOpen ? 'bg-brand-soft text-brand' : 'bg-surface-3 text-ink-3'}`}>
            {signupsOpen ? <UserPlus size={18} /> : <Lock size={18} />}
          </div>
          <div>
            <p className="font-semibold text-ink">New accounts</p>
            <p className="mt-0.5 max-w-xl text-sm text-ink-3">
              {signupsOpen
                ? 'Anyone with the link can create an account. New accounts get no access until you give them a role below.'
                : 'Sign-ups are closed: the login page hides “Create account” and new Google sign-ins are refused. Existing users are not affected.'}
            </p>
          </div>
        </div>
        <div className="w-28 shrink-0"><Switch checked={signupsOpen} onChange={toggleSignups} label={signupsOpen ? 'Open' : 'Closed'} /></div>
      </Card>

      {error && <p className="mb-4 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad ring-1 ring-bad/30">{error}</p>}

      <div className="glass-card mb-8 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                <th className="px-5 py-3 font-medium">User</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Joined</th>
                <th className="px-5 py-3 font-medium">Assigned Roles (click to toggle)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr><td colSpan={4} className="px-5 py-10 text-center text-ink-3"><Loader2 className="mx-auto animate-spin" /></td></tr>
              ) : profiles.map((u) => {
                const isSelf = u.id === user?.id
                const userRoles = rolesOf(u)
                return (
                  <tr key={u.id} className="hover:bg-surface-2 align-top">
                    <td className="px-5 py-4 font-medium text-ink">
                      {u.full_name || '—'} {isSelf && <span className="text-xs text-ink-3">(you)</span>}
                      {!userRoles.length && <div className="mt-1"><Badge tone="warn" dot>Waiting for access</Badge></div>}
                    </td>
                    <td className="px-5 py-4 text-ink-3">{u.email}</td>
                    <td className="px-5 py-4 text-ink-3">{fmtDate(u.created_at)}</td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {ROLES.map((r) => {
                          const on = userRoles.includes(r)
                          return (
                            <button
                              key={r}
                              disabled={isSelf || savingId === u.id}
                              onClick={() => toggleRole(u, r)}
                              className={`chip transition disabled:opacity-60 ${
                                on
                                  ? 'bg-brand/20 text-brand ring-1 ring-brand/40'
                                  : 'bg-surface-3 text-ink-3 hover:bg-surface-3 hover:text-ink'
                              }`}
                            >
                              {on && <Check size={12} />}
                              {ROLE_LABELS[r]}
                            </button>
                          )
                        })}
                        {savingId === u.id && <Loader2 size={15} className="ml-1 animate-spin text-ink-3" />}
                      </div>
                      {isSelf && <p className="mt-1.5 text-[11px] text-ink-3">You can't change your own roles</p>}
                    </td>
                  </tr>
                )
              })}
              {!loading && profiles.length === 0 && (
                <tr><td colSpan={4} className="px-5 py-10 text-center text-ink-3">No users found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role access guide */}
      <h2 className="mb-3 text-sm font-semibold text-ink-2">Role Access Guide</h2>
      <p className="mb-3 text-xs text-ink-3">
        A user with several roles can see every page any of those roles unlocks. A user with no role sees nothing.
        Staff phone numbers and emails are visible only to {CONTACT_ROLES.map((r) => ROLE_LABELS[r]).join(', ')}.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ROLES.map((role) => {
          const pages = NAV.filter((n) => canAccess(role, n.key))
          return (
            <div key={role} className="glass-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-ink">{ROLE_LABELS[role]}</span>
                <StatusBadge value={pages.length >= NAV.length ? 'active' : 'partial'} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pages.map((p) => (
                  <span key={p.key} className="chip bg-surface-3 text-ink-3">{p.label}</span>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
