'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cal, useCal } from '@/lib/calendar/client'
import type { Meeting } from '@/lib/calendar/types'
import { CalFrame, inputCls } from './cal-frame'
import { Input } from '@/components/ui/input'

export function MeetingsPage() {
  const { data, error, reload } = useCal<{ items: Meeting[] }>('meetings', ['meeting'])
  const [url, setUrl] = useState('')
  async function join() {
    try {
      await cal('meetings', { method: 'POST', body: { meeting_url: url } })
      toast.success('The meeting bot is on its way')
      setUrl('')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not join')
    }
  }
  const items = data?.items ?? []
  return (
    <CalFrame
      title="Meetings"
      subtitle="The Telnyx meeting bot joins Google Meet, Zoom or Teams, transcribes, and writes a summary."
      actions={
        <div className="flex gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a meeting link" className={inputCls + ' w-64'} />
          <Button onClick={() => void join()} disabled={!url.trim()}>Join now</Button>
        </div>
      }
    >
      {error && <p className="text-sm text-destructive">{error}</p>}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No meeting sessions yet. Turn the bot on for an appointment, or paste a link.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((m) => (
            <li key={m.id}>
              <Link href={`/app/agent-lab/calendar/meetings/${m.id}`} className="flex items-center gap-4 px-2 py-3.5 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{m.appointment_title || m.platform.replaceAll('_', ' ')}</div>
                  <div className="text-meta text-muted-foreground">{m.platform.replaceAll('_', ' ')} · {m.status.replaceAll('_', ' ')}</div>
                </div>
                {m.summary_text && <span className="hidden max-w-sm truncate text-sm text-muted-foreground md:block">{m.summary_text}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CalFrame>
  )
}

export function MeetingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, error } = useCal<Meeting>(id ? `meetings/${id}` : null, ['meeting'])
  if (error) return <CalFrame title="Meeting"><p className="text-sm text-destructive">{error}</p></CalFrame>
  if (!data) return <CalFrame title="Meeting"><div className="skeleton-shimmer h-40" /></CalFrame>
  const items = Array.isArray(data.action_items) ? data.action_items : []
  return (
    <CalFrame title={data.appointment_title || 'Meeting'} subtitle={`${data.platform.replaceAll('_', ' ')} · ${data.status.replaceAll('_', ' ')}`}>
      <div className="grid gap-10 lg:grid-cols-[1fr_280px]">
        <div>
          <h2 className="text-section-title">Transcript</h2>
          <div className="mt-3 divide-y divide-border border-y border-border">
            {(data.transcript ?? []).length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">The transcript will appear here after the bot is in the meeting.</p>
            ) : (
              (data.transcript ?? []).map((s) => (
                <p key={s.seq} className="py-2 text-sm">
                  <span className="font-medium">{s.speaker_label || 'Speaker'}: </span>
                  {s.text}
                </p>
              ))
            )}
          </div>
        </div>
        <aside className="flex flex-col gap-6">
          <section>
            <h2 className="text-section-title">Summary</h2>
            <p className="mt-2 text-sm text-muted-foreground whitespace-pre-wrap">{data.summary_text || 'The summary is written when the meeting ends.'}</p>
          </section>
          <section>
            <h2 className="text-section-title">Action items</h2>
            {items.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">None yet.</p>
            ) : (
              <ul className="mt-2 list-disc pl-5 text-sm">
                {items.map((it, i) => (
                  <li key={i}>{typeof it === 'string' ? it : JSON.stringify(it)}</li>
                ))}
              </ul>
            )}
          </section>
          <a href={data.meeting_url} target="_blank" rel="noreferrer" className="text-sm text-primary">Open meeting link</a>
        </aside>
      </div>
    </CalFrame>
  )
}
