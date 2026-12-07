import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '../ui'

export default function Pagination({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total === 0) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  return (
    <div className="flex flex-col items-center justify-between gap-3 px-1 pt-4 sm:flex-row">
      <p className="text-xs text-ink-3">
        Showing <span className="font-medium text-ink-2">{from}–{to}</span> of <span className="font-medium text-ink-2">{total}</span>
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label="Previous page" onClick={() => onPage(page - 1)} disabled={page <= 1} />
          <span className="px-2 text-sm text-ink-2">Page {page} of {pages}</span>
          <IconButton icon={ChevronRight} label="Next page" onClick={() => onPage(page + 1)} disabled={page >= pages} />
        </div>
      )}
    </div>
  )
}
