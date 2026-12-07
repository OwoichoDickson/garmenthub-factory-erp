import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { LogOut, Menu, Moon, Scissors, Sun } from 'lucide-react'
import Sidebar from './Sidebar'
import { useAuth } from '../auth/AuthContext'
import { NAV, ROLE_LABELS } from '../auth/roles'
import { currentShift, SHIFTS } from '../lib/format'
import { Avatar, IconButton, cx } from '../ui'
import { useTheme } from '../ui/theme'
import { IS_DEMO } from '../lib/supabase'
import { DemoBar } from '../demo/DemoBits'

const SHIFT_DOT = { morning: 'bg-amber-400', afternoon: 'bg-sky-500', night: 'bg-violet-500' }

function matchNav(pathname) {
  // Longest matching path wins ('/' only matches exactly).
  return [...NAV]
    .sort((a, b) => b.path.length - a.path.length)
    .find((n) => (n.path === '/' ? pathname === '/' : pathname === n.path || pathname.startsWith(`${n.path}/`)))
}

function ShiftPill() {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id) }, [])
  const key = currentShift(now)
  return (
    <div className="hidden items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink-2 md:flex" title={SHIFTS[key].window}>
      <span className={cx('h-2 w-2 rounded-full', SHIFT_DOT[key])} />
      {SHIFTS[key].label} shift
      <span className="text-ink-3">· {now.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
    </div>
  )
}

function UserMenu() {
  const { profile, roles, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e) => !ref.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])
  const name = profile?.full_name || profile?.email || 'User'
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2.5 rounded-lg p-1 pr-2 transition hover:bg-surface-3" aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={name} size={32} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-[160px] truncate text-[13px] font-semibold text-ink">{name}</span>
          <span className="block max-w-[160px] truncate text-[11px] text-ink-3">{roles.map((r) => ROLE_LABELS[r] || r).join(', ') || '—'}</span>
        </span>
      </button>
      {open && (
        <div role="menu" className="fade-in absolute right-0 top-12 z-40 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            <p className="truncate text-xs text-ink-3">{profile?.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-bad hover:bg-bad-soft">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const { dark, toggle } = useTheme()
  const current = matchNav(pathname)

  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEffect(() => { document.title = current ? `${current.label} · GarmentHub` : 'GarmentHub' }, [current])

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <div className="hidden lg:block"><Sidebar /></div>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/40 dark:bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="slide-in relative z-10 h-full w-[248px]"><Sidebar onNavigate={() => setMobileOpen(false)} /></div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {IS_DEMO && <DemoBar />}
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/80 px-4 backdrop-blur sm:px-6">
          <IconButton icon={Menu} label="Open menu" onClick={() => setMobileOpen(true)} className="lg:hidden" />
          <div className="flex items-center gap-2 lg:hidden">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-brand-ink"><Scissors size={16} /></div>
          </div>
          <div className="min-w-0 flex-1">
            {current && (
              <p className="truncate text-sm text-ink-3">
                {current.group} <span className="mx-1 text-line-strong">/</span>
                <span className="font-semibold text-ink">{current.label}</span>
              </p>
            )}
          </div>
          <ShiftPill />
          <IconButton icon={dark ? Sun : Moon} label={dark ? 'Light mode' : 'Dark mode'} onClick={toggle} />
          <UserMenu />
        </header>

        <main className="flex-1 overflow-y-auto">
          <div className={cx('mx-auto max-w-7xl p-4 sm:p-6 lg:p-8')}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
