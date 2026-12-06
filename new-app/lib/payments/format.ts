import type { Payment, PayRequest } from "./types"

export { money, shortDate, relativeTime, statusLabel } from "@/lib/billing/format"

const ET = "America/New_York"

/** "Dec 6, 3:05 AM" in the business's time (Eastern). */
export function dateTime(iso?: string | null) {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16)
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: ET }).format(d)
}

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", diners: "Diners", jcb: "JCB", unionpay: "UnionPay" }

export function methodLabel(p: Pick<Payment, "method" | "card_brand" | "last4">) {
  const last = p.last4 ? ` ${p.last4}` : ""
  if (p.method === "card") return `${p.card_brand ? BRANDS[p.card_brand] ?? p.card_brand : "Card"}${last}`
  if (p.method === "ach") return `Bank${last}`
  if (p.method === "cash") return "Cash"
  if (p.method === "check") return "Check"
  return p.method ? p.method[0].toUpperCase() + p.method.slice(1) : "Other"
}

export function customerName(x: { contact?: { name?: string | null; phone?: string } | null; customer_name?: string | null }) {
  return x.contact?.name || x.customer_name || x.contact?.phone || "Customer not linked"
}

export function requestKindLabel(r: Pick<PayRequest, "kind" | "reusable">) {
  if (r.kind === "setup") return "Save a card"
  if (r.reusable) return "Reusable link"
  if (r.kind === "invoice") return "Invoice"
  return "Payment link"
}

/** The business-facing words for a payment status. */
export const PAY_STATUS_LABEL: Record<string, string> = {
  succeeded: "Paid", pending: "Processing", failed: "Failed", refunded: "Refunded", partially_refunded: "Partly refunded",
  disputed: "Disputed", charged_back: "Charged back", canceled: "Canceled",
  open: "Waiting", paid: "Paid", expired: "Expired",
  pending_approval: "Needs approval", approved: "Approved", rejected: "Rejected",
  needs_response: "Needs response", warning_needs_response: "Needs response", under_review: "Under review", won: "Won", lost: "Lost",
  in_transit: "On the way", paid_out: "Paid out",
}
export const payStatus = (s: string) => PAY_STATUS_LABEL[s] ?? (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : s)

export function feeText(p: Pick<Payment, "fee_cents" | "fee_estimated">, fmt: (n: number) => string) {
  return `${fmt(p.fee_cents)}${p.fee_estimated ? " est." : ""}`
}
