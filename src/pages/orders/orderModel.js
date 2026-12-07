import { lineProgress, orderHealth } from '../../lib/production'

/**
 * Everything the screens need about one order: per-line progress (overall and per team),
 * totals, health and the slowest operation.
 */
export function summarizeOrder(order, data, catalog) {
  const lines = data.lines
    .filter((l) => l.order_id === order.id)
    .map((line) => {
      const ops = catalog.activeOps(line.product_id)
      const splits = data.splits.filter((s) => s.order_line_id === line.id)
      return {
        line,
        product: catalog.productById[line.product_id],
        ops,
        splits,
        prog: lineProgress(line, ops, data.progress),
        teamProg: Object.fromEntries(splits.map((s) => [s.team_id, lineProgress(line, ops, data.progress, { teamId: s.team_id, target: s.quantity })])),
      }
    })
    .sort((a, b) => (a.product?.sort_order ?? 0) - (b.product?.sort_order ?? 0))

  const totalQty = lines.reduce((s, l) => s + l.line.quantity, 0)
  const completed = lines.reduce((s, l) => s + l.prog.completed, 0)
  const pct = totalQty ? Math.round((completed / totalQty) * 100) : 0
  const points = lines.reduce((s, l) => s + l.prog.points, 0)

  // Slowest operation across the order, by % of its line's target.
  let slowest = null
  for (const l of lines) {
    const b = l.prog.bottleneck
    if (b && (!slowest || b.done / l.line.quantity < slowest.done / slowest.target)) {
      slowest = { product: l.product, op: b.op, done: b.done, target: l.line.quantity }
    }
  }
  return { order, lines, totalQty, completed, pct, points, health: orderHealth(order, pct), slowest }
}
