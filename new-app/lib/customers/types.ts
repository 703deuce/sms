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
  created_at: string
  updated_at: string
  custom: Record<string, unknown>
}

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
