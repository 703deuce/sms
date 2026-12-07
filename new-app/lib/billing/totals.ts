import type { Line, TaxRate } from "./types"

/**
 * Live preview of the billing service's money math (transovo-billing src/totals.rs). The service result is what is
 * stored; this only keeps the editor's document in step while typing. Half-up rounding on integer cents.
 * Subtotal is BEFORE the document discount: Subtotal - Discount + Tax = Total.
 */
function halfUp(n: number, d: number) {
  if (d === 0) return 0
  const sign = n < 0 ? -1 : 1
  return sign * Math.floor((Math.abs(n) + Math.floor(Math.abs(d) / 2)) / Math.abs(d))
}

export function lineGross(l: Pick<Line, "quantity_milli" | "unit_price_cents">) {
  return halfUp(l.quantity_milli * l.unit_price_cents, 1000)
}

export function lineAmount(l: Line) {
  return Math.max(0, lineGross(l) - (l.discount_cents || 0))
}

export type Totals = { subtotal_cents: number; discount_cents: number; tax_cents: number; total_cents: number; deposit_cents: number; line_amounts: number[] }

export function computeTotals(lines: Line[], rates: TaxRate[], docDiscount: number, depositKind = "none", depositValue = 0, chosenGroup?: string | null): Totals {
  const byId = new Map(rates.filter((r) => r.active).map((r) => [r.id, r]))
  const amounts = lines.map(() => 0)
  const counted: { i: number; amount: number; bp: number; inclusive: boolean }[] = []
  lines.forEach((l, i) => {
    if (!l.name?.trim()) return
    // A line's amount is the line's own price, always — whether it counts
    // toward the document total is a separate question, answered by the
    // `counted` set below (mirrors totals.rs: an unchosen option group's
    // lines, and unselected add-ons, still show their real price).
    amounts[i] = lineAmount(l)
    if (l.optional && !l.selected) return
    if (l.option_group && l.option_group !== chosenGroup) return
    const amount = amounts[i]
    const r = l.tax_rate_id ? byId.get(l.tax_rate_id) : undefined
    counted.push({ i, amount, bp: r?.percent_bp ?? 0, inclusive: !!r?.inclusive })
  })
  const gross = counted.reduce((a, c) => a + c.amount, 0)
  const disc = Math.min(Math.max(0, docDiscount || 0), gross)
  let used = 0
  let net = 0
  let tax = 0
  counted.forEach((c, k) => {
    const share = disc > 0 && gross > 0 ? (k === counted.length - 1 ? disc - used : halfUp(disc * c.amount, gross)) : 0
    used += share
    const after = Math.max(0, c.amount - share)
    if (c.bp > 0 && after > 0) {
      if (c.inclusive) {
        const ex = halfUp(after * 10000, 10000 + c.bp)
        net += ex
        tax += after - ex
      } else {
        net += after
        tax += halfUp(after * c.bp, 10000)
      }
    } else net += after
  })
  const total = net + tax
  const deposit = depositKind === "percent" ? halfUp(total * Math.min(100, Math.max(0, depositValue)), 100) : depositKind === "fixed" ? Math.min(Math.max(0, depositValue), total) : 0
  return { subtotal_cents: net + disc, discount_cents: disc, tax_cents: tax, total_cents: total, deposit_cents: deposit, line_amounts: amounts }
}

export function taxLabel(r: TaxRate) {
  const pct = (r.percent_bp / 100).toFixed(3).replace(/\.?0+$/, "")
  return `${r.name} ${pct}%${r.inclusive ? " (included)" : ""}`
}
