'use client'
import { HarborPulseDot } from '../harbor-ui'

/**
 * Item 6: the security check of each app's CURRENT version (its latest saved commit): known-vulnerable npm packages (npm audit of
 * the lockfile) and secrets committed in the code (gitleaks). The server scans each new version once and pushes a `security`
 * event on the live stream when it is done; this panel fetches on open and on that event (no polling). "Ask the agent to fix"
 * sends the findings as a normal message; the agent decides how.
 */
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { SecurityResult } from '@/lib/server/agent-lab-harness'

/** Short human summary + the text sent to the agent (pure, tested). */
export function securitySummary(r: SecurityResult): { ok: boolean; line: string; ask: string | null } {
  if (r.state === 'scanning') return { ok: true, line: 'Checking this version…', ask: null }
  if (r.error) return { ok: false, line: `The check could not run: ${r.error}`, ask: null }
  const deps = r.deps?.items ?? []
  const leaks = r.secrets?.items ?? []
  const serious = deps.filter((d) => d.severity === 'critical' || d.severity === 'high')
  const parts: string[] = []
  if (deps.length) parts.push(`${deps.length} vulnerable package${deps.length === 1 ? '' : 's'}${serious.length ? ` (${serious.length} high or critical)` : ''}`)
  if (leaks.length) parts.push(`${leaks.length} possible secret${leaks.length === 1 ? '' : 's'} in the code`)
  const problems = [r.deps?.error, r.secrets?.error].filter(Boolean) as string[]
  if (!parts.length) return { ok: !problems.length, line: problems.length ? `Partly checked: ${problems.join('; ')}` : 'No known problems in this version.', ask: null }
  const ask = [
    `The security check of ${r.app} (version ${r.commit.slice(0, 8)}) found:`,
    ...deps.slice(0, 15).map((d) => `- ${d.severity ?? 'unknown'}: ${d.name}${d.range ? ` ${d.range}` : ''}: ${d.title ?? ''}${d.fix ? ' (a fix is available)' : ''}`),
    ...leaks.slice(0, 10).map((l) => `- possible secret (${l.rule}) in ${l.file}${l.lines.length ? ` line ${l.lines.join(', ')}` : ''}`),
    'Please fix what matters (update or replace the packages; move secrets out of the code into Secrets) and tell me what you changed.',
  ].join('\n')
  return { ok: false, line: parts.join(', '), ask }
}

export function SecurityPanel({ chat, running, signal, onAsk }: { chat: string; running: boolean; signal: unknown; onAsk: (text: string) => void }) {
  const [apps, setApps] = useState<SecurityResult[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/security?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      const d = (await r.json().catch(() => ({}))) as { apps?: SecurityResult[]; error?: string }
      if (!r.ok) throw new Error(d.error || `Security check unavailable (${r.status})`)
      setApps(d.apps ?? [])
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }, [chat])
  useEffect(() => {
    if (!running) void load()
  }, [load, running, signal])
  if (err) return <p className="px-3 pt-3 text-xs text-destructive">{err}</p>
  if (apps === null) {
    return (
      <section className="px-3 pt-3 text-xs text-muted-foreground" data-builder="security">
        Loading security check…
      </section>
    )
  }
  if (!apps.length) {
    return (
      <section className="px-3 pt-3 text-xs text-muted-foreground" data-builder="security">
        No apps in this project yet. Security results appear after the first build.
      </section>
    )
  }
  return (
    <section className="flex flex-col gap-1.5 px-3 pt-3" data-builder="security">
      <h3 className="text-xs font-medium text-muted-foreground">Security check</h3>
      {apps.map((r) => {
        const s = securitySummary(r)
        return (
          <div key={`${r.app}-${r.commit}`} className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs" data-security-app={r.app} data-security-state={r.state}>
            {r.state === 'scanning' ? <HarborPulseDot /> : s.ok ? <ShieldCheck className="mt-0.5 size-3.5 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-3.5 text-amber-600" />}
            <div className="min-w-0 flex-1">
              <div>{apps.length > 1 ? <span className="font-medium">{r.app}: </span> : null}{s.line}</div>
              {s.ask ? <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap text-[11px] text-muted-foreground">{s.ask.split('\n').slice(1, -1).join('\n')}</pre> : null}
            </div>
            {s.ask ? (
              <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={running} onClick={() => onAsk(s.ask as string)} data-security-fix>
                Ask the agent to fix
              </Button>
            ) : null}
          </div>
        )
      })}
    </section>
  )
}
