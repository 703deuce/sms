'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { Panel } from '@/components/app/page-primitives'
import { rtApi } from '@/lib/agent-lab/receptionist-api'
import { PreviewButton, useGptVoices } from '@/components/agent-lab/receptionist/voice-preview'

/** Settings → Voices: the GPT Live voices your agent speaks with on calls, each with a short static sample. */
export function AgentVoicesSettings() {
  const { voices, failed } = useGptVoices()
  const [current, setCurrent] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    rtApi<{ config?: { voice?: string } } & { voice?: string }>('config')
      .then((r) => { if (live) setCurrent(r?.config?.voice ?? r?.voice ?? null) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return (
    <Panel title="Call voices" description="The GPT Live voices your receptionist can speak with. Play a short sample of each.">
      {voices === null && !failed && <p className="text-sm text-muted-foreground">Loading voices…</p>}
      {failed && <p className="text-sm text-muted-foreground">Could not load the voices just now. Reload the page to try again.</p>}
      {voices && voices.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border" data-testid="gpt-voices">
          {voices.map((v) => (
            <li key={v.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <span className="text-[15px] font-medium">{v.label}</span>
                <span className="ml-2 text-sm text-muted-foreground">{[v.gender, v.accent].filter(Boolean).join(' · ')}</span>
              </div>
              {current === v.id && <span className="inline-flex items-center gap-1 text-sm text-primary"><Check className="size-4" />In use</span>}
              <PreviewButton id={v.id} enabled={Boolean(v.has_preview)} label={v.label} version={v.preview_version} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm">
        <Link className="text-primary hover:underline" href="/app/agent-lab/receptionist/greeting">Change the voice your receptionist uses</Link>
      </p>
    </Panel>
  )
}
