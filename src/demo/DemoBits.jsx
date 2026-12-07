import { useState } from 'react'
import { FlaskConical, LogIn, RotateCcw } from 'lucide-react'
import { DEMO_USERS, resetDemo } from './demoClient'
import { useAuth } from '../auth/AuthContext'
import { cx } from '../ui'

const LABEL = {
  admin: 'Administrator', manager: 'Production Manager', recorder: 'Recorder',
  supervisor: 'Supervisor', storekeeper: 'Storekeeper', director: 'Director',
}

/** Login page in demo mode: one tap per demo account, no password. */
export function DemoSignIn({ signIn }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const go = async (email) => {
    setBusy(email); setError('')
    const { error: e } = await signIn(email, 'demo')
    if (e) { setError(e.message); setBusy(null) }
  }
  return (
    <div className="mt-6">
      <div className="mb-4 flex gap-2.5 rounded-xl border border-brand/30 bg-brand-soft/60 p-3 text-sm text-ink-2">
        <FlaskConical size={18} className="mt-0.5 shrink-0 text-brand" />
        <p><span className="font-semibold text-ink">Demo with sample data.</span> No database: everything stays in this browser. Pick who to sign in as.</p>
      </div>
      <div className="grid gap-2">
        {DEMO_USERS.map((u) => (
          <button key={u.email} onClick={() => go(u.email)} disabled={!!busy}
            className={cx('flex items-center justify-between rounded-xl border border-line px-4 py-3 text-left transition hover:border-brand hover:bg-brand-soft/40 disabled:opacity-60',
              busy === u.email && 'border-brand bg-brand-soft/40')}>
            <span>
              <span className="block text-sm font-semibold text-ink">{LABEL[u.roles[0]]}</span>
              <span className="block text-xs text-ink-3">{u.full_name}</span>
            </span>
            <LogIn size={16} className="text-ink-3" />
          </button>
        ))}
      </div>
      {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
    </div>
  )
}

/** Thin strip above every page in demo mode. */
export function DemoBar() {
  const { profile, signOut } = useAuth()
  const reset = () => {
    if (!window.confirm('Start the demo again with fresh sample data? Anything you changed is lost.')) return
    resetDemo()
    window.location.reload()
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-[#1e1b4b] px-4 py-1.5 text-xs text-indigo-100 sm:px-6">
      <FlaskConical size={14} className="text-indigo-300" />
      <span><span className="font-semibold text-white">Demo</span> · sample data in this browser, no database{profile ? ` · signed in as ${LABEL[profile.roles?.[0]] || profile.full_name}` : ''}</span>
      <span className="ml-auto flex gap-3">
        <button onClick={signOut} className="font-medium text-white underline-offset-2 hover:underline">Switch user</button>
        <button onClick={reset} className="inline-flex items-center gap-1 font-medium text-white underline-offset-2 hover:underline"><RotateCcw size={12} />Reset demo</button>
      </span>
    </div>
  )
}
