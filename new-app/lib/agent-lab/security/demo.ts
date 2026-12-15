/**
 * Builds the same replies the sec-api /v1/ui/* endpoints give, from the demo fixtures.
 * Shared by the API proxy route (demo fallback) and tests.
 */
import { DEMO_FINDINGS, DEMO_MONITORING, DEMO_PROJECTS, DEMO_TIMELINE } from './fixtures'
import type { Finding, Lifecycle, ProjectListItem, SecProject, Severity } from './types'

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info']
export const LIFECYCLE: Lifecycle[] = ['suspected', 'confirmed', 'repaired', 'verified', 'regression']
export const CLOSED: Lifecycle[] = ['false_positive', 'dismissed']

export function isOpen(f: Finding) {
  return f.lifecycle === 'confirmed' || f.lifecycle === 'regression' || f.lifecycle === 'suspected' || f.lifecycle === 'repaired'
}

export function countBy<K extends string>(items: Finding[], key: (f: Finding) => K, keys: readonly K[]): Record<K, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
  for (const f of items) {
    const k = key(f)
    if (k in out) out[k] += 1
  }
  return out
}

function listItem(p: SecProject): ProjectListItem {
  const fs = DEMO_FINDINGS.filter((f) => f.project_id === p.id)
  return {
    id: p.id, name: p.name, target: p.target, kind: p.kind, run_state: p.run_state, run_detail: p.run_detail,
    last_assessed_at: p.last_assessed_at, stack: p.stack,
    counts: {
      open: fs.filter((f) => f.lifecycle === 'confirmed' || f.lifecycle === 'regression' || f.lifecycle === 'repaired').length,
      critical_high: fs.filter((f) => (f.severity === 'critical' || f.severity === 'high') && isOpen(f)).length,
      verified: fs.filter((f) => f.lifecycle === 'verified').length,
      regression: fs.filter((f) => f.lifecycle === 'regression').length,
    },
  }
}

/** Returns the reply for a GET path (segments after /api/agent-lab/security/), or null for unknown paths. */
export function demoGet(path: string[]): Record<string, unknown> | null {
  const [a, id, sub] = path
  if (a === 'projects' && !id) return { items: DEMO_PROJECTS.map(listItem) }
  if (a === 'projects' && id) {
    const p = DEMO_PROJECTS.find((x) => x.id === id)
    if (!p) return null
    const findings = DEMO_FINDINGS.filter((f) => f.project_id === id)
    if (!sub) return { project: p, findings: findings.map(({ evidence, repair, verification, regression, transitions, ...rest }) => ({ ...rest, evidence_count: evidence.length, verified_evidence: evidence.filter((e) => e.server_verified && !e.superseded).length, has_repair: Boolean(repair), verification: verification?.result ?? null, regression: regression?.result ?? null, transitions: transitions.length })) }
    if (sub === 'timeline') return { project: { id: p.id, name: p.name, budget: p.budget, run_state: p.run_state }, items: DEMO_TIMELINE[id] ?? [] }
    if (sub === 'events') return { project_id: id, run_id: null, run_state: 'idle', run_status: null, items: [] }
    if (sub === 'monitoring') return { project: { id: p.id, name: p.name, run_state: p.run_state }, monitoring: DEMO_MONITORING[id] }
    return null
  }
  if (a === 'findings' && id) {
    const f = DEMO_FINDINGS.find((x) => x.id === id)
    if (!f) return null
    const p = DEMO_PROJECTS.find((x) => x.id === f.project_id)
    return { finding: f, project: p ? { id: p.id, name: p.name, target: p.target } : null }
  }
  return null
}

const ACTIONS: Record<string, string> = {
  target: 'Demo: the site address would be saved and the next run would use it.',
  assess: 'A new assessment would start now. In this demo nothing is sent to the app.',
  'approve-repair': 'The fix would be applied, deployed, then re-tested by a fresh attack before it can be marked Verified.',
  retest: 'A fresh attack would be run against this finding now.',
  'ack-alert': 'Alert marked as seen.',
  'monitoring-toggle': 'Monitoring setting saved.',
}

export function demoPost(path: string[]): Record<string, unknown> | null {
  const action = path[path.length - 1]
  const message = ACTIONS[action]
  return message ? { ok: true, message } : null
}
