import { harnessAppDb, harnessAppDbEdit, harnessChats } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/

/** Builder Database pane: the tables and first rows of a Builder project's own app databases. */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    return Response.json({ dbs: await harnessAppDb(chat) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/**
 * Builder data editor: POST {chat, db, table, op: update|insert|delete, key?, values?}. One row, matched by the table's primary
 * key, in this chat's own app database (launcher -> appdb-host edit; no free SQL). Tables without a primary key are refused there.
 */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { chat?: string; db?: string; table?: string; op?: string; key?: unknown; values?: unknown } | null
    if (!b || typeof b.chat !== 'string' || !CHAT_ID.test(b.chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === b.chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined)
    if (typeof b.db !== 'string' || !/^[a-z0-9_]{1,63}$/.test(b.db) || typeof b.table !== 'string' || !b.table || !['update', 'insert', 'delete'].includes(b.op ?? '')) return Response.json({ error: 'Unknown table or action' }, { status: 400 })
    const r = await harnessAppDbEdit(b.chat, { db: b.db, table: b.table, op: b.op as 'update' | 'insert' | 'delete', key: obj(b.key), values: obj(b.values) })
    return Response.json(r, { status: r.ok ? 200 : 409 })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
