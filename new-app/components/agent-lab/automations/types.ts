/** Per-step error handling. The service historically stored a bare string
 * ('stop' | 'continue' | 'fallback'); the full-engine format is an object with
 * an optional fallback path index and retry policy. Readers must accept both. */
export type OnError = 'stop' | 'continue' | 'fallback' | { mode: 'stop' | 'continue' | 'fallback'; path?: number; retry?: { attempts?: number; backoff_s?: number } }

export function onErrorMode(e: Step['on_error']): 'stop' | 'continue' | 'fallback' {
  if (!e) return 'stop'
  return typeof e === 'string' ? e : e.mode ?? 'stop'
}
export function onErrorRetry(e: Step['on_error']): { attempts?: number; backoff_s?: number } {
  return typeof e === 'object' && e ? e.retry ?? {} : {}
}

/** One named outcome of a wait (until_event / until_condition): steps that run when the run leaves the wait this way. */
export type WaitExit = { key: string; steps?: Step[] }

export type Step = {
  id: string
  type: string
  name?: string
  enabled?: boolean
  on_error?: OnError
  config: Record<string, any>
  fallback?: { steps: Step[] }
}

export type Trigger = { type: string; [k: string]: any }

export type Stats = { runs: number; active: number; completed: number; stopped: number; failed: number; last_run_at: string | null; next_run_at: string | null; sent: number }

export type Issue = { step_id: string; level: 'error' | 'warning'; message: string }

export type Automation = {
  id: string
  name: string
  description: string
  kind: 'automation' | 'drip'
  job: string
  status: 'draft' | 'active' | 'paused' | 'archived'
  version: number
  published_version: number
  dirty: boolean
  trigger: Trigger
  steps: Step[]
  exit: { event: string; label?: string; same_record?: boolean; when?: any }[]
  reentry: 'once' | 'after_days' | 'always'
  reentry_days: number
  quiet: { start?: string; end?: string; tz?: string }
  freq_hours: number
  /** Full-engine run controls (service stores them on the def; older defs may not carry them yet). */
  stop_on_response?: boolean
  concurrency?: 'one_per_contact' | 'allow' | string
  /** Per-automation timezone (IANA name); '' or absent = the business timezone. */
  tz?: string
  from_number?: string
  error_notify?: boolean
  summary: string
  stats: Stats
  step_count: number
  has_branches: boolean
  marketing: boolean
  template_id?: string | null
  /** Fill-in slot choices this automation was created with (slot id → option value); present on from-template automations. */
  slot_choices?: Record<string, string>
  /** True when a slotted template was used without choices: the builder asks the owner to confirm the defaults first. */
  slots_pending?: boolean
  issues?: Issue[]
  created_by: string
  created_at: string
  updated_at: string
}

export type GNode = {
  id: string
  type: string
  label: string
  summary: string
  enabled: boolean
  config: Record<string, any>
  parent: string | null
  index: number
  container: boolean
  on_error?: string
}
export type GEdge = { id: string; source: string; target: string; label?: string; kind?: "next" | "branch" | "else" | "loop" | "fallback" }
export type GraphData = { nodes: GNode[]; edges: GEdge[]; exit: Automation['exit'] }

export type StepRun = {
  id?: string
  step_id: string
  type: string
  path: string
  status: string
  attempt?: number
  iter?: number
  input: any
  output: any
  error?: string | null
  started_at: string
  duration_ms?: number
}

export type Run = {
  id: string
  automation_id: string
  automation_name?: string
  version: number
  contact_id: string
  contact?: { name?: string; phone?: string } | null
  status: 'active' | 'waiting' | 'completed' | 'stopped' | 'failed'
  step_path: string
  trigger_type: string
  is_test: boolean
  stop_reason?: string | null
  last_error?: string | null
  next_run_at?: string | null
  created_at: string
  finished_at?: string | null
  steps_done?: number
  steps?: StepRun[]
  graph?: GraphData
  trigger_data?: any
  waiting_for?: any
  vars?: any
}

export type TriggerDef = { type: string; label: string; group: string; description: string; record?: string | null; variables?: { key: string; label: string }[] }
export type FieldDef = { key: string; label: string; kind: string; options?: ({ value: string; label: string } | string)[]; required?: boolean; placeholder?: string; help?: string; description?: string }
export type StepDef = { type: string; label: string; group: string; icon: string; description: string; fields: FieldDef[]; defaults: Record<string, any>; outward: boolean }
export type BuiltinApp = { id: string; label: string; icon: string; blurb: string; triggers: string[]; actions: string[] }
export type Example = { kind: 'builtin' | 'app' | 'agent'; label: string; prompt: string }

export type Catalog = {
  triggers: TriggerDef[]
  apps: BuiltinApp[]
  examples: Example[]
  steps: StepDef[]
  variables: { key: string; label: string }[]
  contact_fields: { key: string; label: string; kind: string; options?: string[] }[]
  ops: { op: string; label: string }[]
  format_ops: { value: string; label: string }[]
  wait_modes: any[]
  reentry: { value: string; label: string }[]
  [k: string]: any
}

/** One option of a fill-in slot: the patch is applied by the service, never the page. */
export type TemplateSlotOption = { value: string; label: string; description?: string; requires?: string[]; patch?: unknown }
/** A fill-in slot on a template: the one decision the customer makes; everything else is built. */
export type TemplateSlot = { id: string; label: string; help?: string; kind: string; default: string; options: TemplateSlotOption[] }

export type Template = {
  slug: string
  name: string
  outcome: string
  category: string
  job: string
  channels: string[]
  definition?: unknown
  position?: number
  summary: string
  steps: number
  in_use: number
  /** Fill-in slots (flagship templates); absent/empty for the rest. */
  slots?: TemplateSlot[]
  /** Flagship templates: fully pre-set-up (copy, timings, branches) — pick, glance, turn on. May be absent until the service deploy lands; treat missing as false. */
  ready?: boolean
  /** Connected-app identifiers the template's app steps need. May be absent; treat missing as []. */
  requires?: string[]
}
export type Suggestion = { id: string; kind: string; title: string; outcome: string; summary: string; category: string; channels: string[]; requires?: string[]; ready?: boolean; prompt?: string; slug?: string }
