import { useEffect, useState } from 'react'
import { IS_DEMO, supabase } from '../lib/supabase'
import { DemoSignIn } from '../demo/DemoBits'
import { BarChart3, Layers, MessageCircle, Scissors, UsersRound } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { Button, Field, Input, Tabs } from '../ui'

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8a12 12 0 1 1 7.9-21l5.7-5.7A20 20 0 1 0 24 44a20 20 0 0 0 19.6-23.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8A12 12 0 0 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 0 0 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 12.7 28l-6.5 5A20 20 0 0 0 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C39 35.7 44 30.5 44 24c0-1.2-.1-2.4-.4-3.5z" />
    </svg>
  )
}

const FEATURES = [
  { icon: Layers, title: 'Every task graded', text: 'Each operation scored 1–5 by difficulty, so output is measured fairly.' },
  { icon: UsersRound, title: 'People, teams, factory', text: "Each person's work rolls up to their team's target and the factory's order." },
  { icon: BarChart3, title: 'See where you lag', text: 'Spot slow operations and move people before deadlines slip.' },
  { icon: MessageCircle, title: 'Updates on WhatsApp', text: 'Staff receive their daily and weekly progress automatically.' },
]

// Supabase reports a refused sign-up (handle_new_user) as a generic database error.
const authMessage = (msg, fallback) =>
  /database error saving new user|SIGNUPS_CLOSED/i.test(msg || '')
    ? 'New accounts are closed. Ask an administrator to open sign-ups, then try again.'
    : msg || fallback

export default function Login() {
  const { signIn, signUp, signInWithGoogle } = useAuth()
  const [mode, setMode] = useState('signin')
  const [form, setForm] = useState({ email: '', password: '', fullName: '' })
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [signupsOpen, setSignupsOpen] = useState(true)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  useEffect(() => {
    supabase.from('app_settings').select('signups_open').eq('id', 1).maybeSingle()
      .then(({ data }) => { if (data && !data.signups_open) { setSignupsOpen(false); setMode('signin') } })
    // Errors from a Google sign-in come back in the address.
    const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, '&'))
    const desc = params.get('error_description')
    if (desc) {
      setError(authMessage(desc, 'Sign-in failed.'))
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const googleSignIn = async () => {
    setError('')
    setGoogleLoading(true)
    try {
      const { error: err } = await signInWithGoogle()
      if (err) throw err
    } catch (err) {
      setError(authMessage(err.message, 'Google sign-in failed.'))
      setGoogleLoading(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setError(''); setInfo(''); setLoading(true)
    try {
      if (mode === 'signin') {
        const { error: err } = await signIn(form.email, form.password)
        if (err) throw err
      } else {
        const { error: err } = await signUp(form.email, form.password, form.fullName)
        if (err) throw err
        setInfo('Account created. If email confirmation is on, check your inbox; otherwise sign in now. An administrator will give you access.')
        setMode('signin')
      }
    } catch (err) {
      setError(authMessage(err.message, 'Sign-in failed.'))
    } finally { setLoading(false) }
  }

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-[#1e1b4b] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20"><Scissors size={21} /></div>
          <div className="leading-tight">
            <p className="text-lg font-bold">GarmentHub</p>
            <p className="text-xs text-indigo-200">Enugu Fashion &amp; Garment Hub</p>
          </div>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-4xl font-bold leading-tight tracking-tight">Know exactly where every order stands.</h2>
          <p className="mt-3 text-indigo-200">From each collar and hem to the full factory target.</p>
          <div className="mt-10 grid gap-5">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-3.5">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15"><f.icon size={17} /></div>
                <div>
                  <p className="text-sm font-semibold">{f.title}</p>
                  <p className="text-sm text-indigo-200">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative mt-12 text-xs text-indigo-300">Powered by <span className="font-semibold text-indigo-100">Vantix Innovations</span>&trade;</p>
      </div>

      {/* Form */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand text-brand-ink"><Scissors size={21} /></div>
            <p className="text-lg font-bold text-ink">GarmentHub</p>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-1 text-sm text-ink-3">{mode === 'signin' ? 'Sign in to the factory dashboard.' : 'An administrator gives new accounts access.'}</p>

          {signupsOpen && !IS_DEMO && (
            <div className="mt-6">
              <Tabs value={mode} onChange={(m) => { setMode(m); setError(''); setInfo('') }}
                tabs={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]} />
            </div>
          )}

          {IS_DEMO ? <DemoSignIn signIn={signIn} /> : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Button type="button" variant="secondary" className="w-full" onClick={googleSignIn} loading={googleLoading} disabled={loading}>
              {!googleLoading && <GoogleIcon />} Continue with Google
            </Button>
            <div className="flex items-center gap-3 text-xs text-ink-3">
              <span className="h-px flex-1 bg-line" />or use email<span className="h-px flex-1 bg-line" />
            </div>
            {mode === 'signup' && (
              <Field label="Full name"><Input value={form.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="Jane Doe" autoComplete="name" /></Field>
            )}
            <Field label="Email"><Input type="email" required value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@factory.ng" autoComplete="email" /></Field>
            <Field label="Password"><Input type="password" required minLength={6} value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="••••••••" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} /></Field>

            {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
            {info && <p className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{info}</p>}

            <Button type="submit" className="w-full" loading={loading}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Button>
          </form>
          )}
        </div>
      </div>
    </div>
  )
}
