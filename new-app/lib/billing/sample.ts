import type { Estimate, Invoice, Line } from "./types"

const L = (n: number, name: string, description: string, qty: number, unit: number, extra: Partial<Line> = {}): Line => ({
  id: `sl${n}`, name, description, quantity_milli: qty * 1000, quantity: qty, unit_price_cents: unit, amount_cents: qty * unit, optional: false, selected: true, option_group: "", ...extra,
})

export const SAMPLE_LINES: Line[] = [
  L(1, "Water heater replacement", "50 gallon gas unit, haul-away of the old tank, new flex connectors", 1, 185000, { kind: "material" }),
  L(2, "Labor, master plumber", "Two technicians, permit pull and inspection", 6, 12500, { kind: "labor" }),
  L(3, "Shut-off valve upgrade", "Quarter-turn ball valves on supply lines", 3, 8500, { kind: "material" }),
  L(4, "Extended 5-year warranty", "Parts and labor", 1, 39000, { optional: true, selected: false, kind: "other" }),
]

const CONTACT = { id: "c1", name: "Jordan Ellis", phone: "+1 703 555 0142", email: "jordan.ellis@example.com" }

export function sampleDoc(kind: "estimate" | "invoice", opts: { sections?: boolean; receipt?: boolean } = {}): Estimate & Invoice {
  const lines = SAMPLE_LINES
  const sub = lines.filter((l) => !l.optional || l.selected).reduce((a, l) => a + l.amount_cents, 0)
  const tax = Math.round(sub * 0.06)
  const total = sub + tax
  const base = {
    id: "sample", number: kind === "estimate" ? "EST-0042" : "INV-0108", contact_id: "c1", contact: CONTACT, currency: "usd", title: "Water heater replacement",
    subtotal_cents: sub, discount_cents: 0, tax_cents: tax, total_cents: total, lines, created_at: new Date().toISOString(), updated_at: "", view_count: 0, public_token: "", created_by: "owner",
    notes: "Access to the utility room is needed from 8 AM. We will protect floors and clean up.",
  }
  if (kind === "estimate") {
    return {
      ...base, status: "sent", deposit_kind: "percent", deposit_value: 25, deposit_cents: Math.round(total / 4), expires_at: new Date(Date.now() + 12 * 86_400_000).toISOString(),
      terms: "50% is due at signing, the balance on completion. Pricing is valid for 30 days.",
      sections: opts.sections ? [
        { id: "s1", kind: "intro", title: "About us", body: "Family owned since 2009, licensed in Virginia and Maryland.\n- 1,900 water heaters installed\n- Same-week scheduling" },
        { id: "s2", kind: "scope", title: "Scope of work", body: "We drain and remove the existing tank, install the new unit, replace all shut-offs and test under pressure." },
        { id: "s3", kind: "pricing", title: "Investment" },
        { id: "s4", kind: "terms", title: "Terms", body: "50% is due at signing, the balance on completion." },
        { id: "s5", kind: "signature", title: "Approval" },
      ] : [],
    } as unknown as Estimate & Invoice
  }
  return {
    ...base, status: opts.receipt ? "paid" : "open", amount_paid_cents: opts.receipt ? total : 0, amount_due_cents: opts.receipt ? 0 : total, terms: "net_15",
    issue_date: new Date().toISOString().slice(0, 10), due_date: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10), paid_at: opts.receipt ? new Date().toISOString() : null,
    payments: opts.receipt ? [{ id: "p1", amount_cents: total, method: "card", provider: "stripe", status: "succeeded", paid_at: new Date().toISOString(), created_by: "customer" }] : [],
    footer: "",
  } as unknown as Estimate & Invoice
}
