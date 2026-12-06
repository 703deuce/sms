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
}

export type Contact = { id: string; name?: string | null; email?: string | null; phone: string; opted_out?: boolean }

export type TimelineEv = { id: string; type: string; summary: string; actor: string; at: string }

export type Branding = {
  business_name: string
  business_email?: string
  business_phone?: string
  business_address?: string
  accent?: string
  logo?: boolean | null
  footer?: string
}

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
}

export type Payment = { id: string; amount_cents: number; method: string; provider: string; provider_ref?: string | null; status: string; paid_at: string; note?: string | null; created_by: string }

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

export type CatalogItem = { id: string; name: string; description?: string | null; unit?: string | null; unit_price_cents: number; cost_cents?: number | null; taxable: boolean; tax_rate_id?: string | null; active: boolean }
export type TaxRate = { id: string; name: string; percent_bp: number; inclusive: boolean; active: boolean }
