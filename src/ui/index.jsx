/**
 * GarmentHub UI kit — the building blocks for every redesigned screen.
 * Colours come from design tokens (canvas, surface, line, ink, brand, good/warn/bad)
 * so everything works in light and dark mode.
 */
import { createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Loader2, Search, X } from 'lucide-react'

export const cx = (...c) => c.filter(Boolean).join(' ')

/* ---------- Buttons ---------- */
const BTN = {
  primary: 'bg-brand text-brand-ink hover:bg-brand-strong shadow-sm',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2 shadow-sm',
  ghost: 'text-ink-2 hover:bg-surface-3 hover:text-ink',
  danger: 'bg-bad text-white hover:opacity-90 shadow-sm',
  soft: 'bg-brand-soft text-brand hover:bg-brand/15',
}
const SIZE = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-5 text-base gap-2' }

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', icon: Icon, loading, className, children, ...props }, ref,
) {
  return (
    <button
      ref={ref}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-lg font-medium transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:pointer-events-none disabled:opacity-50',
        BTN[variant], SIZE[size], className,
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon && <Icon size={size === 'sm' ? 15 : 17} />}
      {children}
    </button>
  )
})

export function IconButton({ icon: Icon, label, className, size = 18, ...props }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cx(
        'inline-grid h-9 w-9 place-items-center rounded-lg text-ink-3 transition hover:bg-surface-3 hover:text-ink',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
        className,
      )}
      {...props}
    >
      <Icon size={size} />
    </button>
  )
}

/* ---------- Surfaces ---------- */
export function Card({ className, children, ...props }) {
  return <div className={cx('rounded-2xl border border-line bg-surface shadow-card', className)} {...props}>{children}</div>
}

export function CardHeader({ title, subtitle, actions, className }) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4', className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, eyebrow }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-brand">{eyebrow}</p>}
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, hint, icon: Icon, tone = 'brand' }) {
  const tones = { brand: 'bg-brand-soft text-brand', good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad' }
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-3">{label}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{value}</p>
          {hint && <p className="mt-0.5 truncate text-xs text-ink-3">{hint}</p>}
        </div>
        {Icon && <div className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones[tone])}><Icon size={19} /></div>}
      </div>
    </Card>
  )
}

/* ---------- Badges & small bits ---------- */
const BADGE = {
  neutral: 'bg-surface-3 text-ink-2',
  brand: 'bg-brand-soft text-brand',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
}
export function Badge({ tone = 'neutral', className, children, dot }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', BADGE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
export function Avatar({ name, color, size = 36, className }) {
  return (
    <span
      className={cx('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: color || '#6366f1' }}
      aria-hidden
    >
      {initials(name) || '?'}
    </span>
  )
}

/** Difficulty 1–5 shown as filled bars. Pass onChange to make it editable. */
export function WeightDots({ value = 0, onChange, size = 'md' }) {
  const h = size === 'sm' ? 'h-2.5 w-2' : 'h-4 w-3'
  const tone = value >= 5 ? 'bg-bad' : value >= 4 ? 'bg-warn' : value >= 3 ? 'bg-brand' : 'bg-good'
  return (
    <span className="inline-flex items-center gap-[3px]" role={onChange ? 'radiogroup' : undefined} aria-label={`Difficulty ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value
        const el = <span className={cx('block rounded-[3px] transition', h, on ? tone : 'bg-surface-3')} />
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n}`}
            onClick={() => onChange(n)} className="rounded p-[1px] hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
            {el}
          </button>
        ) : <span key={n}>{el}</span>
      })}
    </span>
  )
}

export function Spinner({ className }) {
  return <Loader2 className={cx('animate-spin text-brand', className)} size={22} />
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {Icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-surface-3 text-ink-3"><Icon size={22} /></div>}
      <p className="font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-3">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

const BAR = { brand: 'bg-brand', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', neutral: 'bg-ink-3' }
/** Horizontal progress bar; value 0–100. */
export function Progress({ value = 0, tone = 'brand', size = 'md', className }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-surface-3', size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-3' : 'h-2', className)}
      role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', BAR[tone])} style={{ width: `${v}%` }} />
    </div>
  )
}

/* ---------- Form controls ---------- */
const CONTROL =
  'w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 shadow-sm transition ' +
  'focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:bg-surface-2 disabled:text-ink-3'

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cx(CONTROL, 'h-10', className)} {...props} />
})
export const Select = forwardRef(function Select({ className, children, ...props }, ref) {
  return <select ref={ref} className={cx(CONTROL, 'h-10 pr-8', className)} {...props}>{children}</select>
})
export const Textarea = forwardRef(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cx(CONTROL, 'min-h-[84px] py-2', className)} {...props} />
})

export function Field({ label, hint, error, children, className, required }) {
  return (
    <label className={cx('block', className)}>
      {label && (
        <span className="mb-1.5 block text-[13px] font-medium text-ink-2">
          {label}{required && <span className="text-bad"> *</span>}
        </span>
      )}
      {children}
      {error ? <span className="mt-1 block text-xs text-bad">{error}</span>
        : hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

export function Switch({ checked, onChange, label, description }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
    >
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="block text-xs text-ink-3">{description}</span>}
      </span>
      <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand' : 'bg-line-strong')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }) {
  return (
    <div className={cx('relative', className)}>
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" />
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cx(
            'whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition',
            value === t.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-3 hover:text-ink',
          )}
        >
          {t.label}{t.count != null && <span className="ml-1.5 text-ink-3">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

/* ---------- Overlays ---------- */
function useOverlay(open, onClose) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
}

export function Dialog({ open, onClose, title, description, children, footer, width = 'max-w-lg' }) {
  useOverlay(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] dark:bg-black/60" onClick={onClose} />
      <div role="dialog" aria-modal="true" className={cx('fade-in relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl', width)}>
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
          <div>
            <h3 className="text-lg font-semibold text-ink">{title}</h3>
            {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2 -mt-1" />
        </div>
        <div className="overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'max-w-xl' }) {
  useOverlay(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] dark:bg-black/60" onClick={onClose} />
      <aside role="dialog" aria-modal="true" className={cx('slide-in relative z-10 flex h-full w-full flex-col border-l border-line bg-surface shadow-pop', width)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold text-ink">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-ink-3">{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2" />
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-6 py-3">{footer}</div>}
      </aside>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, text, confirmLabel = 'Delete', loading }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} width="max-w-md"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </>}>
      <p className="text-sm text-ink-2">{text}</p>
    </Dialog>
  )
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const idRef = useRef(0)
  const push = useCallback((message, tone = 'good') => {
    const id = ++idRef.current
    setItems((xs) => [...xs, { id, message, tone }])
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="fade-in pointer-events-auto flex items-center gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink shadow-pop">
            {t.tone === 'bad' ? <AlertTriangle size={17} className="text-bad" /> : <CheckCircle2 size={17} className="text-good" />}
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
