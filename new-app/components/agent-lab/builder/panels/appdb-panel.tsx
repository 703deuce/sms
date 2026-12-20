'use client'

import { useState } from 'react'
import { Database, Layers, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BuildStage } from '@/lib/agent-lab/builder-ux'
import { Input } from '@/components/ui/input'

/**
 * Built-In Zero-Signup Database UI (BLD-FEAT-003, V1 Locked Scope).
 * Powered directly by Transovo's built-in appdb — zero third-party signups or external DB keys needed.
 */
export function AppDbPanel({
  stage,
  onAdvanceStage,
  onAskAgent,
  children,
}: {
  stage: BuildStage
  onAdvanceStage: (s: BuildStage) => void
  onAskAgent: (prompt: string) => void
  children: React.ReactNode
}) {
  const [tableHint, setTableHint] = useState('')

  return (
    <div data-testid="panel-database" className="flex h-full flex-col overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                <Database className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">Built-In Database (appdb)</h2>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
                ● Ready · Zero Signup
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Every Transovo Builder project includes a private, zero-setup database for tables, rows, and schema — no external accounts required.
            </p>
          </div>
          {stage === 1 && (
            <Button
              type="button"
              size="sm"
              onClick={() => onAdvanceStage(2)}
              className="gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11"
            >
              <Layers className="size-3.5" />
              Advance to Stage 2 (Wire Data)
            </Button>
          )}
        </div>

        {/* Quick schema ask bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const clean = tableHint.trim()
            if (!clean) return
            onAskAgent(`Add a built-in appdb table and clean CRUD wiring for: ${clean}. Keep the UI interactive with zero login wall.`)
            setTableHint('')
          }}
          className="flex flex-wrap gap-2 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs"
        >
          <Input
            type="text"
            value={tableHint}
            onChange={(e) => setTableHint(e.target.value)}
            placeholder="Describe a table to add (e.g., appointments with client name, service, date, status)…"
            className="h-9 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 outline-none focus:border-blue-400 focus:bg-white max-md:min-h-11"
          />
          <Button type="submit" size="sm" disabled={!tableHint.trim()} className="gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11">
            <Sparkles className="size-3.5" />
            Add Table
          </Button>
        </form>

        {/* Live appdb tables & inline row editor */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {children}
        </div>
      </div>
    </div>
  )
}
