/**
 * Delivery integrity for AgentLab chats (Phase 1, Dec 7 2026): the pure, shared logic that keeps the live view and the
 * authoritative session history from ever disagreeing about an agent reply.
 *
 * The session log is the one source of truth: an append-only, per-session sequenced record (seq strictly increasing).
 * A rendered final item's id is `h-<seq>`, so every rendered final resolves to exactly one log record by construction.
 * The finish check (plugin:agentlab/builder `verify` records) may send a reply back; such a reply was never the
 * delivered answer. History already filters those seqs (rejectedReplySeqs in lib/server/agent-lab-harness). This module
 * gives the LIVE path the same discipline, as a hold: an agent reply item is buffered server-side and released only
 * when the turn's verdict is known (a `verify` record that does not reject it, the `complete` record, or turn end).
 * A rejected reply is dropped from the hold and never emitted. Progress, tool steps and files are never held.
 *
 * No imports: usable from the server route, the chat client, and plain tests alike.
 */

/** The session seq an item id (`h-<seq>` or a step id `h-<seq>-t<i>`) belongs to, or null for non-log items. */
export function seqOfItemId(id: string): number | null {
  const m = /^h-(\d+)(?:-t\d+)?$/.exec(id)
  return m ? Number(m[1]) : null
}

/** Item ids of replies the finish check sent back (`h-<seq>`, the id harnessItems gives an agent message). */
export function rejectedItemIds(rejected: Iterable<number>): Set<string> {
  return new Set([...rejected].map((s) => `h-${s}`))
}

/** A draft's identity: one model attempt within one chat session. Frames carry the host's attemptId + revision. */
export function draftKey(sessionId: string, attemptId: string | null | undefined): string {
  return `${sessionId}::${attemptId ?? 'none'}`
}

export type HoldItem = { id: string; type?: string; role?: string; systemNote?: boolean }
export type HoldResult<T> = { emit: T[]; droppedIds: string[] }

/** Only a plain agent reply is held. Steps, files, user messages and system notes stream freely. */
function isHoldable(item: HoldItem): boolean {
  return item.type === 'message' && item.role === 'agent' && !item.systemNote
}

/**
 * The live hold: rolling rejected-seq state plus the buffered, not-yet-verdicted agent replies of the current turn.
 * The route feeds every durable event's mapped items through `ingest`, every `verify` record through `verify`, and
 * turn boundaries through `turnEnd` / `turnStart`. Whatever `ingest` does not emit and no later call releases is
 * never sent to the page — that is the guarantee that replaces optimistic rendering of unchecked replies.
 */
export function createLiveHold<T extends HoldItem>() {
  const rejected = new Set<number>()
  const pending = new Map<number, T[]>()
  const releaseWhere = (keep: (seq: number) => boolean): HoldResult<T> => {
    const emit: T[] = []
    const droppedIds: string[] = []
    for (const [seq, items] of [...pending.entries()].sort((a, b) => a[0] - b[0])) {
      if (rejected.has(seq)) {
        droppedIds.push(...items.map((i) => i.id))
        pending.delete(seq)
      } else if (keep(seq)) {
        emit.push(...items)
        pending.delete(seq)
      }
    }
    return { emit, droppedIds }
  }
  return {
    /** The rolling rejected-seq set, for passing to harnessItems so live mapping filters exactly like history. */
    get rejectedSeqs(): ReadonlySet<number> {
      return rejected
    },
    /** Seqs currently buffered awaiting a verdict (tests / diagnostics). */
    get pendingSeqs(): number[] {
      return [...pending.keys()]
    },
    /** Split one event's mapped items: holdable replies are buffered, everything else is emitted at once. */
    ingest(items: T[]): HoldResult<T> {
      const emit: T[] = []
      const droppedIds: string[] = []
      for (const item of items) {
        const seq = seqOfItemId(item.id)
        if (isHoldable(item) && seq !== null) {
          if (rejected.has(seq)) {
            droppedIds.push(item.id)
            continue
          }
          const held = pending.get(seq)
          if (held) held.push(item)
          else pending.set(seq, [item])
        } else {
          emit.push(item)
        }
      }
      return { emit, droppedIds }
    },
    /**
     * A finish-check verdict landed: record its rejected seqs (dropping any buffered copies at once), and on the
     * turn's `complete` record release everything still buffered — the check is over and history will show the rest.
     */
    verify(rejectedSeqs: readonly number[], phase?: string | null): HoldResult<T> {
      for (const s of rejectedSeqs) if (Number.isInteger(s)) rejected.add(s)
      if (phase === 'complete') return releaseWhere(() => true)
      return releaseWhere(() => false)
    },
    /** The turn ended: no verdict can still arrive for its replies in this stream, so release what was not rejected. */
    turnEnd(): HoldResult<T> {
      return releaseWhere(() => true)
    },
    /** A new turn started: a previous turn's buffered replies can no longer be verdicted; release the unrejected. */
    turnStart(): HoldResult<T> {
      return releaseWhere(() => true)
    },
  }
}

export type LiveHold<T extends HoldItem = HoldItem> = ReturnType<typeof createLiveHold<T>>
