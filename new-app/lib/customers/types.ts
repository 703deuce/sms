export type Lifecycle = 'lead' | 'prospect' | 'customer' | 'past' | 'other'
export type Actor = 'owner' | 'agent' | 'system'

export type Contact = {
  id: string
  phone: string
  name: string | null
  email: string | null
  tags: string[]
  opted_out: boolean
  source: string | null
  first_name: string | null
  last_name: string | null
  title: string | null
  company_id: string | null
  company_name: string | null
  lifecycle: Lifecycle
  lead_source: string | null
  source_number: string | null
  source_campaign: string | null
  owner: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  custom: Record<string, unknown>
  last_activity_at: string
  archived_at: string | null
  open_deals: number
  open_deals_cents: number
  created_at: string
  updated_at: string
  /** Model-decided lead score (null until scored). Reasons are plain language. */
  score: number | null
  score_band: 'hot' | 'warm' | 'cold' | null
  score_reasons: string[]
  score_next_step: string | null
  scored_at: string | null
}

export type Company = {
  id: string
  name: string
  domain: string | null
  phone: string | null
  industry: string | null
  size: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  owner: string | null
  custom: Record<string, unknown>
  people: number
  open_deals_cents: number
  created_at: string
  updated_at: string
}

export type Stage = {
  id: string
  name: string
  position: number
  probability: number
  kind: 'open' | 'won' | 'lost'
  color: string
  rot_days: number | null
  count: number
  total_cents: number
}
export type Pipeline = { id: string; name: string; stages: Stage[] }

export type Deal = {
  id: string
  pipeline_id: string
  stage_id: string
  stage_name: string | null
  probability: number | null
  name: string
  amount_cents: number
  contact_id: string | null
  contact_name: string | null
  contact_phone: string | null
  company_id: string | null
  company_name: string | null
  owner: string | null
  expected_close: string | null
  status: 'open' | 'won' | 'lost'
  position: number
  stage_changed_at: string
  last_activity_at: string | null
  /** Set when the deal is archived (hidden from board, lists and reports; restorable). */
  archived_at: string | null
  created_at: string
  updated_at: string
  custom: Record<string, unknown>
  /** The linked contact's lead score (null until scored). */
  contact_score: number | null
  contact_score_band: 'hot' | 'warm' | 'cold' | null
  contact_scored_at: string | null
  /** Earliest open task on the deal, merged into list payloads by the CRM service (null when nothing is booked). */
  next_task_title?: string | null
  next_task_due_at?: string | null
}

/** One stage segment of a deal's life, from GET /deals/{id} stage_history: the stage entered, and when. */
export type StageHistoryEntry = { stage_id: string | null; stage_name: string; entered_at: string }

export type Task = {
  id: string
  title: string
  notes: string | null
  due_at: string | null
  done_at: string | null
  priority: 'low' | 'normal' | 'high'
  assignee: 'owner' | 'agent'
  contact_id: string | null
  contact_name: string | null
  deal_id: string | null
  deal_name: string | null
  company_name: string | null
  created_by: Actor
  created_at: string
}

export type Field = {
  id: string
  object: 'contact' | 'company' | 'deal'
  key: string
  label: string
  type: 'text' | 'number' | 'currency' | 'date' | 'select' | 'multiselect' | 'checkbox' | 'url' | 'email' | 'phone'
  options: string[]
}

export type TimelineItem = {
  id: string
  type: 'activity' | 'note' | 'sms' | 'call' | 'task'
  kind?: string
  title: string
  body?: string | null
  actor?: string
  at: string
  direction?: 'in' | 'out'
  status?: string | null
  duration_s?: number | null
  our_number?: string | null
  conversation_id?: string
  /** activity payload, e.g. an email's subject/body/status or a logged call's outcome */
  data?: Record<string, unknown> | null
  /** estimate and invoice events link to the document */
  href?: string | null
  /** bus event type, e.g. invoice.paid */
  event?: string
}

export type ContactDetail = {
  contact: Contact
  company: Company | null
  deals: Deal[]
  tasks: Task[]
  fields: Field[]
  timeline: TimelineItem[]
  lists?: { id: string; name: string }[]
}

export type ContactList = {
  id: string
  name: string
  description: string | null
  color: string | null
  created_by: Actor
  created_at: string
  updated_at: string
  archived_at: string | null
  count: number
  reachable: number
  audience: string
}

export type SegmentRule = { field: string; op: string; value?: string | number }
export type SegmentFilter = { match: 'all' | 'any'; rules: SegmentRule[] }
export type Segment = {
  id: string
  name: string
  description: string | null
  filter: SegmentFilter
  created_by: Actor
  created_at: string
  updated_at: string
  count: number
  reachable: number
  audience: string
}

/** Lead scoring (Dec 6 2026): the model decides the score from the contact's data. */
export type ScoreBand = 'hot' | 'warm' | 'cold'
export type LeadScore = {
  contact_id: string
  score: number
  band: ScoreBand
  reasons: string[]
  next_step: string
  scored_at: string
  model?: string
  name?: string | null
  phone?: string
}

/** Reporting dashboards (Dec 6 2026): computed by the CRM service, rendered here. */
export type ReportsData = {
  range_days: number
  pipeline: { stages: { stage_id: string; stage_name: string; probability: number; count: number; value_cents: number; weighted_cents: number }[]; open_deals: number; pipeline_cents: number; weighted_cents: number }
  win_loss: { won_count: number; won_cents: number; lost_count: number; lost_cents: number; win_rate_pct: number; lost_reasons: { reason: string; count: number }[]; monthly: { month: string; won: number; lost: number; won_cents: number; lost_cents: number }[] }
  activity: { by_kind: { kind: string; count: number }[]; tasks_done: number; tasks_overdue: number; tasks_due_today: number; tasks_open: number; avg_first_response_hours: number | null }
  velocity: { avg_days_to_win: number | null; avg_days_to_close: number | null; avg_days_in_stage: number | null; slowest_stage: { stage: string; avg_days: number; deals: number } | null }
  growth: { monthly: { month: string; new_contacts: number }[]; lifecycle: { lifecycle: string; count: number }[]; top_sources: { source: string; count: number }[] }
  stale: { deal_id: string; deal_name: string; amount_cents: number; stage_name: string; contact_name: string | null; quiet_days: number }[]
  hottest: LeadScore[]
}

/** Per-page Composio connections for the CRM page (Dec 6 2026). */
export type CrmIntegration = {
  toolkit: string
  name: string
  purpose: string
  connected: boolean | null
  status: 'connected' | 'not_connected' | 'unknown' | 'unsupported'
  supported?: boolean
  connectable?: boolean
  source?: string
  note?: string
}

export type ExternalHistory = {
  contact_id: string
  email: string | null
  note?: string
  sources: {
    stripe?: { ok: boolean; found?: boolean; charges?: number; paid_cents?: number; currency?: string; last_charge_at?: string | null; error?: string }
    shopify?: { ok: boolean; found?: boolean; orders?: number; total_cents?: number; currency?: string; last_order_at?: string | null; error?: string }
    gmail?: { ok: boolean; found?: boolean; total_estimate?: number; recent?: { id: string; subject?: string | null; date?: string | null; snippet?: string | null }[]; error?: string }
  }
}

/** Sequences / cadences (Dec 6 2026): ordered follow-up steps on a contact or deal. */
export type SequenceStep =
  | { type: 'wait'; days: number; hours: number }
  | { type: 'text'; body: string; goal?: string }
  | { type: 'email'; subject: string; body: string; goal?: string }
  | { type: 'task'; title: string; assignee: 'owner' | 'agent'; due_in_days: number }

export type Sequence = {
  id: string
  name: string
  description: string
  steps: SequenceStep[]
  active: boolean
  created_by: Actor
  created_at: string
  updated_at: string
  enrolled_active?: number
  enrolled_total?: number
}

export type SequenceEnrollment = {
  id: string
  sequence_id: string
  contact_id: string
  deal_id: string | null
  status: 'active' | 'paused' | 'completed' | 'cancelled'
  steps: SequenceStep[]
  step_index: number
  current_step: string | null
  next_step_at: string | null
  started_at: string
  completed_at: string | null
  last_error: string | null
  sequence_name: string | null
  contact_name: string | null
  contact_phone: string | null
  deal_name: string | null
}
