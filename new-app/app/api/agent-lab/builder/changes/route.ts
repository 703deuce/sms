import { requireBuilderAccess } from '@/lib/server/builder-auth'
import { BUILDER_CODE_OPS, harnessBuilderChanges, harnessBuilderCode, type BuilderCodeOp } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'



/**
 * Builder Code mode: GET ?chat=<id> = changed files per agent turn (+ keep/undo state); GET ?chat&seq&index = one file's diff.
 * Changes are already applied (the agent never waits for review); everything here works after the fact.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams
    const chat = q.get('chat') ?? ''
    const auth = await requireBuilderAccess(req, chat)
    if (!auth.ok) return auth.response
    const seq = Number(q.get('seq'))
    const index = Number(q.get('index'))
    const app = q.get('app') ?? ''
    const commit = q.get('commit') ?? ''
    const path = q.get('path') ?? ''
    if (q.has('commit')) {
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(app) || !/^[0-9a-f]{40}$/.test(commit) || !path.startsWith(`out/${app}/`) || path.includes('..')) return Response.json({ error: 'Unknown version' }, { status: 400 })
      return Response.json(await harnessBuilderChanges(chat, { app, commit, path }))
    }
    const diff = q.has('seq') && Number.isInteger(seq) && Number.isInteger(index) && seq >= 0 && index >= 0 ? { seq, index } : undefined
    return Response.json(await harnessBuilderChanges(chat, diff))
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** POST {chat, op, ...}: keep | undo | restore-turn | edit | notes | theme (see the launcher's BUILDER CODE MODE section). */
export function resolveBuilderCodeOp(body: { op?: unknown; action?: unknown }): BuilderCodeOp | null {
  const raw =
    typeof body.op === 'string' && body.op.trim()
      ? body.op.trim()
      : typeof body.action === 'string' && body.action.trim()
        ? body.action.trim()
        : ''
  const opRaw = raw === 'restore-saved' ? 'restore-commit' : raw
  return BUILDER_CODE_OPS.includes(opRaw as BuilderCodeOp) ? (opRaw as BuilderCodeOp) : null
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as ({ chat?: string; op?: string; action?: string } & Record<string, unknown>) | null
    if (!body || typeof body.chat !== 'string') return Response.json({ error: 'Unknown project' }, { status: 400 })
    const auth = await requireBuilderAccess(req, body.chat)
    if (!auth.ok) return auth.response
    const opRaw = resolveBuilderCodeOp(body)
    if (!opRaw) return Response.json({ error: 'Unknown action' }, { status: 400 })
    const { chat, op: _op, action: _action, ...rest } = body
    return Response.json(await harnessBuilderCode(chat, opRaw, rest))
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
