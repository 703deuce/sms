'use client'

import Link from 'next/link'
import { Activity, AlertCircle, ArrowUpRight, CheckCircle2, Clock, Folder, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'

export type ActivityEntry = {
  id: string
  title: string
  detail?: string
  status: 'running' | 'done' | 'needs-you'
  at?: string
}

export function AgentActivityPanel({
  agentName,
  agentId,
  entries,
  onClose,
}: {
  agentName: string
  agentId?: string | null
  entries: ActivityEntry[]
  onClose: () => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-card" data-testid="agent-activity-panel">
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Activity className="size-4 shrink-0 text-blue-600" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">Activity</p>
            <p className="truncate text-[10.5px] text-muted-foreground">{agentName} · live steps &amp; runs</p>
          </div>
        </div>
        <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="Close activity">
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 border-b border-border/70 bg-[#f8fafc] p-2.5 dark:bg-muted/30">
        <Button
          size="xs"
          variant="outline"
          className="h-8 justify-between bg-white text-[11px] dark:bg-background"
          render={<Link href={`/app/agent-lab/activity${agentId ? `?agent=${encodeURIComponent(agentId)}` : ''}`} />}
        >
          <span>Full Activity</span>
          <ArrowUpRight className="size-3 text-muted-foreground" />
        </Button>
        <Button
          size="xs"
          variant="outline"
          className="h-8 justify-between bg-white text-[11px] dark:bg-background"
          render={<Link href="/app/agent-lab/needs-you" />}
        >
          <span>Needs You</span>
          <ArrowUpRight className="size-3 text-muted-foreground" />
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1.5 p-2.5">
          {entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
              <Clock className="mx-auto mb-2 size-5 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">No recent activity yet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Tool calls, file edits, approvals, and background runs will stream here in real time.
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <div key={entry.id} className="rounded-lg border border-border/80 bg-[#fbfcfe] p-2.5 dark:bg-muted/20">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {entry.status === 'done' ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                    ) : entry.status === 'needs-you' ? (
                      <AlertCircle className="size-3.5 shrink-0 text-amber-600" />
                    ) : (
                      <Activity className="size-3.5 shrink-0 animate-pulse text-blue-600" />
                    )}
                    <span className="truncate text-xs font-medium text-foreground">{entry.title}</span>
                  </div>
                  {entry.at ? <span className="shrink-0 text-[10px] text-muted-foreground">{entry.at}</span> : null}
                </div>
                {entry.detail ? (
                  <p className="mt-1 pl-5 text-[11px] leading-snug text-muted-foreground">{entry.detail}</p>
                ) : null}
              </div>
            ))
          )}
        </div>
      </ScrollArea>

      <Separator />
      <div className="flex items-center justify-between px-3 py-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Folder className="size-3" /> Brought from Code
        </span>
        <Badge variant="secondary" className="h-4 px-1.5 text-[9.5px]">{entries.length} events</Badge>
      </div>
    </div>
  )
}
