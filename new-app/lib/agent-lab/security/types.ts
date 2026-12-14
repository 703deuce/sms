/** UI shapes from sec-api /v1/ui/* (kept in sync with crates/sec-api/src/ui.rs). */

export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'low' | 'info' | string
export type SecurityLifecycle = 'suspected' | 'confirmed' | 'repaired' | 'verified' | 'regression' | string

export type SecurityFindingListItem = {
  id: string
  project_id: string
  title: string
  severity: SecuritySeverity
  lifecycle: SecurityLifecycle
  class: string
  area: string
  endpoint: string
  plain: string
  evidence_count: number
  verified_evidence: number
  found_at?: string
  updated_at?: string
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
