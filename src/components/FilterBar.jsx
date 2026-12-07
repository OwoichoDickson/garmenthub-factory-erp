import { CalendarRange, X } from 'lucide-react'
import { titleCase } from '../lib/format'
import { SearchInput, Select } from '../ui'

/**
 * Filter row for the older list screens: search, dropdown filters, optional
 * From/To date range and a year dropdown. Callers reset pagination on change.
 */
export default function FilterBar({
  search, onSearch, year, years, onYear, filters = [], values = {}, onFilter,
  dateRange, dateFrom, dateTo, onDateFrom, onDateTo, onClearDates,
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {onSearch && <SearchInput value={search} onChange={onSearch} className="min-w-[200px] flex-1" />}

      {dateRange && (
        <div className="flex h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink">
          <CalendarRange size={15} className="shrink-0 text-ink-3" />
          <input type="date" className="bg-transparent text-ink focus:outline-none" value={dateFrom} onChange={(e) => onDateFrom(e.target.value)} aria-label="From date" />
          <span className="text-xs text-ink-3">to</span>
          <input type="date" className="bg-transparent text-ink focus:outline-none" value={dateTo} onChange={(e) => onDateTo(e.target.value)} aria-label="To date" />
          {(dateFrom || dateTo) && (
            <button onClick={onClearDates} className="rounded p-0.5 text-ink-3 hover:text-ink" aria-label="Clear dates"><X size={14} /></button>
          )}
        </div>
      )}

      {filters.map((f) => (
        <Select key={f.name} className="!w-auto" value={values[f.name] ?? ''} onChange={(e) => onFilter(f.name, e.target.value)} aria-label={titleCase(f.name)}>
          <option value="">All {titleCase(f.name).toLowerCase()}</option>
          {f.options.map((o) => <option key={o} value={o}>{titleCase(o)}</option>)}
        </Select>
      ))}

      {onYear && years?.length > 0 && (
        <Select className="!w-auto" value={year} onChange={(e) => onYear(e.target.value)} aria-label="Year">
          <option value="all">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
      )}
    </div>
  )
}
