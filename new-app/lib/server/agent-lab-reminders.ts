import { redactSecrets, runnerJson } from '@/lib/server/agent-lab'

/**
 * The agent server stamps an event when it is CREATED but stores it when it is DONE, so a slow reply can be saved after
 * events that carry later stamps (an injected job result, hook events). Asking only for `timestamp >= newest seen`
 * then skipped it until a page reload. Ask for a trailing window instead; the client already drops items it has.
 */
export const OVERLAP_MS = 180_000
export function earlier(ts: string | null): string | null {
  if (!ts) return null
  const zoned = /[zZ]|[+-]\d\d:?\d\d$/.test(ts)
  const ms = Date.parse(zoned ? ts : `${ts}Z`)
  if (!Number.isFinite(ms)) return ts
  const iso = new Date(ms - OVERLAP_MS).toISOString()
  return zoned ? iso : iso.replace('Z', '')
}

type ReminderNote = { id: number; kind: string; title: string; body?: string | null; created_at: string }

/** The agent server stamps events in its own zone (America/New_York, no offset); reminders are stored in UTC. */
function serverLocal(isoUtc: string): string {
  const d = new Date(isoUtc)
  if (Number.isNaN(d.getTime())) return isoUtc
  const s = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(d)
  return `${s.replace(' ', 'T')}.000000`
}

/**
 * chattest-batch 2026-11-28: a reminder fired (routine_fires + notification 560 at 7:13 PM ET) but only reached the
 * notifications bell; the chat it was set from never showed it. The chat now shows its own reminders as agent messages.
 */
export async function reminderItems(id: string, sinceLocal: string | null) {
  // ecom-audit3: `message_failed` = the runner could not deliver one of Rick's messages to this chat (it used to fail
  // silently into a .failed spool file). Shown in the chat as an error line asking him to send it again.
  const data = await runnerJson<{ items: ReminderNote[] }>(`/notifications?conversation_id=${encodeURIComponent(id)}&kinds=reminder,message_failed`, { timeoutMs: 5_000 }).catch(() => null)
  return (data?.items ?? [])
    .map((n) =>
      n.kind === 'message_failed'
        ? {
            id: `note-${n.id}`,
            ts: serverLocal(n.created_at),
            type: 'error' as const,
            isError: true,
            text: redactSecrets(`${n.title}${n.body ? ` ${n.body}` : ''}`),
          }
        : {
            id: `note-${n.id}`,
            ts: serverLocal(n.created_at),
            type: 'message' as const,
            role: 'agent' as const,
            text: redactSecrets(/^late reminder/i.test(n.title) ? `\u23F0 ${n.title}` : `\u23F0 Reminder: ${n.title}`),
          },
    )
    .filter((n) => !sinceLocal || n.ts >= sinceLocal)
}

