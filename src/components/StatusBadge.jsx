import { titleCase } from '../lib/format'
import { Badge } from '../ui'

const MAP = {
  active: 'good', present: 'good', completed: 'good', paid: 'good', in_stock: 'good', delivered: 'good',
  confirmed: 'brand', shipped: 'brand', in_progress: 'brand',
  on_leave: 'warn', late: 'warn', half_day: 'warn', low_stock: 'warn', partial: 'warn', pending: 'warn',
  delayed: 'bad', absent: 'bad', terminated: 'bad', out_of_stock: 'bad', unpaid: 'bad', cancelled: 'bad',
  inactive: 'neutral',
  stock_in: 'good', production_output: 'good', stock_out: 'bad', sale: 'brand', production_use: 'warn', adjustment: 'neutral',
  wholesale: 'brand', retail: 'neutral',
}

export default function StatusBadge({ value }) {
  if (value == null || value === '') return <span className="text-ink-3">—</span>
  const tone = MAP[value] || 'neutral'
  return <Badge tone={tone} dot={tone !== 'neutral'}>{titleCase(value)}</Badge>
}
