import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, Eye, Factory, CalendarRange, Timer, Package, Shirt, ArrowLeftRight, BookOpen,
  Users, UsersRound, CalendarCheck, ShoppingCart, UserSquare, Truck, Wallet, Zap, BarChart3,
  ShieldCheck, Upload, ClipboardList, Layers, Scissors, ClipboardCheck, PenLine, Gauge, Warehouse, BellRing, History,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { navForRoles } from '../auth/roles'
import { cx } from '../ui'

export const ICONS = {
  LayoutDashboard, Eye, Factory, CalendarRange, Timer, Package, Shirt, ArrowLeftRight, BookOpen,
  Users, UsersRound, CalendarCheck, ShoppingCart, UserSquare, Truck, Wallet, Zap, BarChart3,
  ShieldCheck, Upload, ClipboardList, Layers, ClipboardCheck, PenLine, Gauge, Warehouse, BellRing, History,
}

function groupBy(items) {
  const out = []
  const idx = {}
  for (const it of items) {
    if (!(it.group in idx)) { idx[it.group] = out.length; out.push({ group: it.group, items: [] }) }
    out[idx[it.group]].items.push(it)
  }
  return out
}

export default function Sidebar({ onNavigate }) {
  const { roles } = useAuth()
  const groups = groupBy(navForRoles(roles))

  return (
    <aside className="flex h-full w-[248px] flex-col border-r border-line bg-surface">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-brand-ink shadow-sm">
          <Scissors size={18} />
        </div>
        <div className="leading-tight">
          <p className="text-[15px] font-bold tracking-tight text-ink">GarmentHub</p>
          <p className="text-[11px] font-medium text-ink-3">Factory ERP</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2" aria-label="Main">
        {groups.map(({ group, items }) => (
          <div key={group}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{group}</p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = ICONS[item.icon] || LayoutDashboard
                return (
                  <NavLink
                    key={item.key}
                    to={item.path}
                    end={item.path === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) => cx(
                      'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition',
                      isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-surface-3 hover:text-ink',
                    )}
                  >
                    <Icon size={17} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <p className="border-t border-line px-5 py-3 text-[11px] text-ink-3">
        Powered by <span className="font-semibold text-ink-2">Vantix Innovations</span>&trade;
      </p>
    </aside>
  )
}
