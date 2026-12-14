/**
 * Transovo Security — UI types. Shapes match the sec-api /v1/ui/* read endpoints
 * (Rust sec-api) so the pages work the same on demo data and live data.
 */

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'
export type Lifecycle = 'suspected' | 'confirmed' | 'repaired' | 'verified' | 'regression' | 'false_positive' | 'dismissed'
export type RunState = 'idle' | 'assessing' | 'repairing' | 'monitoring'
export type AreaKey = 'login' | 'data_access' | 'payments' | 'file_uploads' | 'dependencies' | 'secrets'
export type CoverageOutcome = 'reported' | 'no_issue_found' | 'ruled_out' | 'not_applicable' | 'needs_follow_up' | 'untested'
export type EvidenceRole = 'supporting' | 'repro' | 'counter' | 'fix_proof' | 'regression'

/** Legacy aliases used by the published-report card view */
export type SecuritySeverity = Severity | string
export type SecurityLifecycle = Lifecycle | string

export type CoverageItem = {
  surface: string
  check: string
  outcome: CoverageOutcome
  note: string
  evidence_id?: string
  finding_id?: string
}

export type CoverageArea = {
  area: AreaKey
  label: string
  blurb: string
  items: CoverageItem[]
}

export type RunBudget = {
  cap_usd: number
  spent_usd: number
  time_cap_min: number
  time_spent_min: number
  requests: number
  requests_cap: number
  blocked_offscope: number
}

export type SecProject = {
  id: string
  name: string
  target: string
  kind: 'builder_app' | 'website' | 'api'
  stack: string[]
  run_state: RunState
  run_detail: string
  last_assessed_at: string | null
  summary: { checked: string; found: string; fixed: string }
  coverage: CoverageArea[]
  budget: RunBudget
  engine_pin: string
}

export type Evidence = {
  id: string
  kind: 'http_exchange' | 'command_output' | 'screenshot' | 'test_result'
  source: 'proxy_capture' | 'browser_operator' | 'worker_tool' | 'agent_claim'
  role: EvidenceRole
  server_verified: boolean
  superseded?: boolean
  captured_at: string
  title: string
  url?: string
  method?: string
  status?: number
  request?: string
  response?: string
  output?: string
  /** Exact bytes the claim relies on; the server checks they occur in the captured request/response. */
  quote?: string
}

export type Repair = {
  status: 'proposed' | 'applied' | 'deployed'
  summary: string
  files: string[]
  diff: string
  pr_url?: string
  applied_at?: string
}

export type Verification = {
  result: 'fixed' | 'reproduced' | 'pending'
  retested_at?: string
  note: string
  evidence_ids: string[]
}

export type RegressionCheck = {
  result: 'passed' | 'failed' | 'pending'
  ran_at?: string
  note: string
  flows: { name: string; result: 'passed' | 'failed' | 'pending' }[]
}

export type Transition = { from: Lifecycle | 'new'; to: Lifecycle; at: string; actor: string; reason: string }

export type Finding = {
  id: string
  project_id: string
  title: string
  severity: Severity
  lifecycle: Lifecycle
  class: string
  area: AreaKey
  asset: string
  endpoint: string
  plain: string
  impact: string
  how_found: string
  cvss?: { score: number; vector: string }
  found_at: string
  updated_at: string
  evidence: Evidence[]
  counterevidence?: string
  repair?: Repair
  verification?: Verification
  regression?: RegressionCheck
  transitions: Transition[]
}

export type SecurityFindingListItem = Pick<
  Finding,
  'id' | 'project_id' | 'title' | 'severity' | 'lifecycle' | 'class' | 'endpoint' | 'plain'
> & {
  area: string
  evidence_count: number
  verified_evidence: number
  found_at?: string
  updated_at?: string
}

export type TimelineKind =
  | 'run_started' | 'discovered' | 'tested' | 'ruled_out' | 'suspected' | 'confirmed' | 'repair' | 'verified'
  | 'regression' | 'blocked' | 'budget' | 'run_finished' | 'monitor' | 'false_positive'

export type TimelineEvent = {
  id: string
  at: string
  kind: TimelineKind
  title: string
  detail: string
  evidence_id?: string
  finding_id?: string
  cost_usd?: number
}

export type MonitorCheck = {
  name: string
  schedule: string
  last_result: 'pass' | 'alert' | 'running' | 'paused'
  last_run_at: string | null
  detail: string
}

export type MonitorAlert = {
  id: string
  at: string
  kind: 'new_finding' | 'regression' | 'drift' | 'canary'
  title: string
  detail: string
  finding_id?: string
  acknowledged: boolean
}

export type Monitoring = {
  enabled: boolean
  status: 'watching' | 'paused' | 'off'
  since: string | null
  last_check_at: string | null
  next_check_at: string | null
  checks: MonitorCheck[]
  alerts: MonitorAlert[]
}

export type ProjectListItem = Pick<SecProject, 'id' | 'name' | 'target' | 'kind' | 'run_state' | 'run_detail' | 'last_assessed_at' | 'stack'> & {
  counts: { open: number; critical_high: number; verified: number; regression: number }
}

export type SecurityProject = {
  id: string
  name: string
  target?: string
  run_state?: string
  budget?: Record<string, unknown>
  coverage?: unknown[]
  findings?: SecurityFindingListItem[]
  found?: string
}

export type SecurityReport = {
  id: string
  project_id: string
  title: string
  body: string
  state: string
  blocked_detail?: string
  created_at: string
  published_at?: string | null
  finding_ids: string[]
}

export type SecurityReportResponse = {
  report: SecurityReport
  project: { id: string; name: string; target?: string }
  findings: SecurityFindingListItem[]
}

export type SecurityProjectsResponse = {
  items: Array<{
    id: string
    name: string
    target?: string
    finding_count?: number
    open_count?: number
    run_state?: string
  }>
}

/** Every API reply says whether it came from demo data, so the UI can label it. */
export type WithDemo<T> = T & { demo?: boolean }