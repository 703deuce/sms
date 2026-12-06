export type Contact = { id: string; name?: string | null; phone: string; email?: string | null; opted_out?: boolean }

export type PaymentStatus = "succeeded" | "pending" | "failed" | "refunded" | "partially_refunded" | "disputed" | "charged_back" | "canceled"

export type Refund = {
  id: string; payment_id: string; amount_cents: number; reason?: string | null
  status: "pending_approval" | "approved" | "succeeded" | "failed" | "rejected"
  requested_by: string; approved_by?: string | null; error?: string | null; source?: string; created_at: string; contact_id?: string | null
}

export type Dispute = {
  id: string; provider_dispute_id?: string | null; payment_id?: string | null; amount_cents: number; currency: string; reason?: string | null
  status: string; evidence_due_by?: string | null; created_at: string; contact_id?: string | null; contact?: Contact
}

export type TimelineEvent = { type: string; summary: string; actor: string; at: string }

export type Payment = {
  id: string; request_id?: string | null; contact_id?: string | null; contact?: Contact
  ref_kind?: string | null; ref_id?: string | null
  provider: string; provider_payment_id?: string | null
  amount_cents: number; tip_cents: number; fee_cents: number; fee_estimated: boolean; net_cents: number; refunded_cents: number; currency: string
  status: PaymentStatus; method: string; card_brand?: string | null; last4?: string | null; description?: string | null
  customer_name?: string | null; customer_email?: string | null; receipt_url?: string | null; receipt_sent_at?: string | null
  paid_at?: string | null; created_at: string; source?: string
  refunds?: Refund[]; disputes?: Dispute[]; timeline?: TimelineEvent[]; request?: PayRequest | null
}

export type PayRequest = {
  id: string; kind: "adhoc" | "invoice" | "setup" | string; ref_kind?: string | null; ref_id?: string | null
  contact_id?: string | null; contact?: Contact
  amount_cents: number; tip_cents: number; currency: string; description?: string | null
  status: "open" | "paid" | "expired" | "canceled" | "failed"; mode: string
  checkout_url?: string | null; short_code: string; url?: string; reusable: boolean; save_card: boolean
  sent_via?: string | null; sent_at?: string | null; expires_at?: string | null; paid_at?: string | null
  created_by: string; view_count: number; first_viewed_at?: string | null; created_at: string
  metadata?: { allow_tips?: boolean }
}

export type Merchant = {
  provider: string; status: "not_connected" | "connecting" | "active" | "expired" | "disconnected"
  account_name?: string | null; account_id?: string | null; charges_enabled: boolean; payouts_enabled: boolean; livemode?: boolean | null
  country?: string | null; currency?: string | null; trigger_state: string; connect_url?: string | null; last_error?: string | null
  pay_live: boolean; simulate: boolean
  processors: { id: string; label: string; collect: boolean; refund: boolean; payouts: boolean; note?: string }[]
}

export type Payout = { id: string; provider_payout_id?: string | null; amount_cents: number; currency: string; status: string; method?: string | null; arrival_date?: string | null; created_at: string }

export type Stats = {
  gross_cents: number; count: number; fees_cents: number; refunded_cents: number; tips_cents: number; net_cents: number; failed_count: number; pending_cents: number
  disputes: number; avg_cents: number; by_day: { day: string; gross_cents: number }[]
  open_requests: number; pending_refunds: number; open_disputes: number
  balance_available_cents: number; balance_pending_cents: number
  next_payout: { amount_cents: number; arrival_date?: string | null } | null
  merchant: { status: string; pay_live: boolean }
}

export type Report = {
  from: string; to: string; gross_cents: number; count: number; fees_cents: number; refunded_cents: number; tips_cents: number; net_cents: number
  failed_count: number; disputes: number; avg_cents: number; refund_rate: number; dispute_rate: number
  by_method: { method: string; count: number; amount_cents: number }[]
  by_day: { day: string; gross_cents: number; count: number }[]
  top_customers: { contact_id: string; name?: string | null; amount_cents: number; count: number }[]
}

export type SavedCard = { id: string; contact_id: string; brand?: string | null; last4?: string | null; exp?: string | null; created_at: string }

export type PublicPay = {
  business: string; customer_first_name?: string | null; kind: string; amount_cents: number; currency: string; description?: string | null
  status: "open" | "paid" | "expired" | "canceled" | "failed"; expires_at?: string | null; allow_tips: boolean; tip_presets: number[]
  save_card: boolean; reusable: boolean; mode: "live" | "simulate" | "unavailable"; token: string
  payment: { amount_cents: number; method: string; card_brand?: string | null; last4?: string | null; receipt_url?: string | null; paid_at?: string | null } | null
}
