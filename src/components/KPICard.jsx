import { TrendingDown, TrendingUp } from 'lucide-react'
import { Card, cx } from '../ui'

// Older pages pass colour names; map them onto the design tokens.
const THEMES = {
  blue: 'bg-brand-soft text-brand',
  violet: 'bg-brand-soft text-brand',
  green: 'bg-good-soft text-good',
  amber: 'bg-warn-soft text-warn',
  red: 'bg-bad-soft text-bad',
  slate: 'bg-surface-3 text-ink-2',
}

export default function KPICard({ label, value, icon: Icon, theme = 'blue', trend, hint }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-3">{label}</p>
          <p className="mt-1 truncate text-2xl font-bold tracking-tight text-ink">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
        </div>
        {Icon && <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', THEMES[theme] || THEMES.blue)}><Icon size={18} /></span>}
      </div>
      {trend != null && (
        <div className={cx('mt-2 flex items-center gap-1 text-xs', trend >= 0 ? 'text-good' : 'text-bad')}>
          {trend >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          {trend >= 0 ? '+' : ''}{trend}% <span className="text-ink-3">vs last period</span>
        </div>
      )}
    </Card>
  )
}
