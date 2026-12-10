export type Line = {
  id?: string
  name: string
  description?: string | null
  quantity?: number
  quantity_milli: number
  unit_price_cents: number
  discount_cents?: number
  tax_rate_id?: string | null
  amount_cents: number
  optional?: boolean
  selected?: boolean
  option_group?: string | null
  catalog_item_id?: string | null
  cost_cents?: number | null
  kind?: string | null
  photo_id?: string | null
  photo_url?: string | null
  qty_editable?: boolean
}

export type Contact = { id: string; name?: string | null; email?: string | null; phone: string; opted_out?: boolean }

export type TimelineEv = { id: string; type: string; summary: string; actor: string; at: string }

export type Branding = {
  business_name: string
  business_email?: string
  business_phone?: string
  business_address?: string
  accent?: string
  accent_custom?: boolean
  logo?: boolean | null
  logo_tone?: "dark" | "light"
  cover?: boolean
  footer?: string
  template?: string
  font_heading?: string
  font_body?: string
  font_heading_custom?: boolean
  font_body_custom?: boolean
  financing_text?: string
  financing_url?: string
  tips_enabled?: boolean
  tip_options?: number[]
}

export type Section = { id: string; kind: "cover" | "intro" | "scope" | "pricing" | "terms" | "signature" | "text" | "notes"; title: string; sub?: string; body?: string }
export type Tracking = { views: number; last_viewed_at?: string | null; total_seconds: number; sessions: number; sections: { section_id: string; seconds: number; views: number; title?: string }[] }
export type Comment = { id: string; author_kind: "customer" | "business"; author_name?: string | null; body: string; section_id?: string | null; resolved: boolean; created_at: string }
export type Installment = { id: string; position: number; due_date: string; amount_cents: number; paid_cents: number; status: string }

export type Estimate = {
  id: string
  number: string
  contact_id: string
  deal_id?: string | null
  title?: string | null
  status: string
  currency: string
  subtotal_cents: number
  discount_cents: number
  tax_cents: number
  total_cents: number
  deposit_kind: string
  deposit_value: number
  deposit_cents: number
  chosen_option_group?: string | null
  expires_at?: string | null
  notes?: string | null
  terms?: string | null
  public_token: string
  public_url?: string
  sent_at?: string | null
  first_viewed_at?: string | null
  view_count: number
  accepted_at?: string | null
  accepted_name?: string | null
  declined_reason?: string | null
  invoice_id?: string | null
  created_by: string
  created_at: string
  updated_at: string
  lines: Line[]
  contact?: Contact
  timeline?: TimelineEv[]
  branding?: Branding
  template_id?: string | null
  sections?: Section[]
  revision?: number
  approval_status?: string
  approved_by?: string | null
  financing_on?: boolean
  duplicated_from?: string | null
  deposit_invoice_id?: string | null
  cost_cents?: number
  cost_known?: boolean
  profit_cents?: number
  margin_bp?: number
  tracking?: Tracking
  comments_count?: number
  revisions_count?: number
  signature_svg?: string | null
}

export type Payment = { void_reason?: string | null; voided_at?: string | null; tip_cents?: number; receipt_sent_at?: string | null; id: string; amount_cents: number; method: string; provider: string; provider_ref?: string | null; status: string; paid_at: string; note?: string | null; created_by: string }

export type Invoice = {
  id: string
  number: string
  contact_id: string
  estimate_id?: string | null
  deal_id?: string | null
  appointment_id?: string | null
  title?: string | null
  status: string
  currency: string
  subtotal_cents: number
  discount_cents: number
  tax_cents: number
  total_cents: number
  amount_paid_cents: number
  amount_due_cents: number
  terms: string
  issue_date?: string | null
  due_date?: string | null
  public_token: string
  public_url?: string
  sent_at?: string | null
  first_viewed_at?: string | null
  view_count: number
  paid_at?: string | null
  voided_at?: string | null
  notes?: string | null
  footer?: string | null
  created_by: string
  created_at: string
  updated_at: string
  lines: Line[]
  contact?: Contact
  payments?: Payment[]
  timeline?: TimelineEv[]
  branding?: Branding
  pay_live?: boolean
  /** True only when the business can take online payment right now (its own Stripe is active). Undefined on older servers: treat as available. */
  payments_available?: boolean
  test_pay?: boolean
  template_id?: string | null
  short_code?: string | null
  short_url?: string | null
  send_at?: string | null
  send_channels?: string[]
  autopay?: boolean
  late_fee_applied_at?: string | null
  tips_enabled?: boolean
  reminders_paused?: boolean
  is_deposit?: boolean
  installments?: Installment[]
  tip_total_cents?: number
  milestones?: { sent?: string | null; delivered?: string | null; opened?: string | null; viewed?: string | null; paid?: string | null; scheduled_for?: string | null }
  /** the estimate's terms, carried over when it was converted */
  terms_text?: string | null
  /** live deposit invoices for the same estimate, credited against this (final) invoice */
  deposit_credit_cents?: number
  deposit_invoices?: { id: string; number: string; total_cents: number; status: string }[]
}

/** One channel result from a send, remind or receipt call. status "sent" means it really went out. */
export type Delivery = { channel: "sms" | "email"; status: string; to?: string; error?: string | null; dry_run?: boolean }

/** An expense: what a job cost. Totals are exact integer-cent sums computed by the service. */
export type Expense = {
  id: string
  contact_id?: string | null
  deal_id?: string | null
  invoice_id?: string | null
  appointment_id?: string | null
  category: string
  vendor?: string | null
  description: string
  amount_cents: number
  tax_cents: number
  expense_date: string
  receipt_url?: string | null
  status: "active" | "archived"
  source: string
  external_id?: string | null
  created_by: string
  created_at: string
  updated_at: string
  contact_name?: string | null
  invoice_number?: string | null
}

export type ExpenseSummary = {
  total_cents: number
  tax_cents: number
  count: number
  by_category: { category: string; total_cents: number; count: number }[]
  revenue_cents?: number
  profit_cents?: number
}

/** A repeating invoice schedule: the service generates a fresh invoice from the template each run. */
export type RecurringSchedule = {
  id: string
  template_invoice_id: string
  template_number?: string | null
  contact_name?: string | null
  interval: "day" | "week" | "month" | "year"
  every_n: number
  next_run_at: string
  auto_send: boolean
  end_at?: string | null
  status: "active" | "paused" | "cancelled" | "ended"
  occurrences: number
  max_occurrences?: number | null
}

export type Stats = {
  outstanding_cents: number
  past_due_cents: number
  paid_30d_cents: number
  avg_days_to_pay: number
  estimates_draft: number
  estimates_open: number
  invoices_open: number
}

export type CatalogItem = { id: string; name: string; description?: string | null; unit?: string | null; unit_price_cents: number; cost_cents?: number | null; taxable: boolean; tax_rate_id?: string | null; active: boolean; kind?: string | null }
export type TaxRate = { id: string; name: string; percent_bp: number; inclusive: boolean; active: boolean }

/** Client portal (slice 3): magic-link login, full history. Served by GET /v1/portal/{token}. */
export type PortalEstimate = {
  id: string
  number: string
  title?: string | null
  status: string
  total_cents: number
  currency: string
  expires_at?: string | null
  created_at: string
  public_token: string
  url: string
}

export type PortalInvoice = {
  id: string
  number: string
  title?: string | null
  status: string
  currency: string
  total_cents: number
  amount_paid_cents: number
  amount_due_cents: number
  due_date?: string | null
  created_at: string
  paid_at?: string | null
  public_token: string
  url: string
  payments?: Payment[]
}

export type PortalPayment = {
  id: string
  invoice_id: string
  invoice_number: string
  amount_cents: number
  method: string
  status: string
  paid_at: string
}

export type PortalData = {
  contact: Contact
  business: Branding
  summary: { total_due_cents: number; open_count: number; paid_cents: number; paid_count: number; estimates_open: number }
  estimates: PortalEstimate[]
  invoices: PortalInvoice[]
  payments: PortalPayment[]
  payments_available?: boolean
  expires_at: string
}

/** An issued portal link, as the owner sees it (GET /v1/portal/tokens). */
export type PortalToken = {
  id: string
  contact_id: string
  created_at: string
  expires_at: string
  last_used_at?: string | null
  used_count: number
  revoked_at?: string | null
  contact_name?: string | null
  contact_email?: string | null
}
