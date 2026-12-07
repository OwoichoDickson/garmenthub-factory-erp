import { ShieldAlert } from 'lucide-react'

export default function AccessDenied({ message }) {
  return (
    <div className="grid min-h-[60vh] place-items-center fade-in">
      <div className="glass-card max-w-md p-8 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-bad-soft text-bad ring-1 ring-bad/30">
          <ShieldAlert size={28} />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-ink">Access denied</h2>
        <p className="mt-1.5 text-sm text-ink-3">
          {message || "You don't have permission to view this page. Contact an administrator if you think this is a mistake."}
        </p>
      </div>
    </div>
  )
}
