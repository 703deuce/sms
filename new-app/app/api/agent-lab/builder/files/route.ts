import { harnessChats, harnessFiles } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import { fileToken } from '@/lib/server/agent-lab-files'

export const dynamic = 'force-dynamic'

const CHAT_ID = /^[0-9a-f-]{36}$/
const SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|\.expo|\.cache)(\/|$)/

/**
 * Builder Code mode file tree: the project's files under out/ with their path inside the project (the tree needs real folders),
 * each opened through the same opaque file link as the Files panel. Builder chats only.
 */
export async function GET(req: Request) {
  try {
    const chat = new URL(req.url).searchParams.get('chat') ?? ''
    if (!CHAT_ID.test(chat)) return Response.json({ error: 'Unknown project' }, { status: 400 })
    const found = (await harnessChats()).find((c) => c.id === chat)
    if (!found || found.profile !== 'builder') return Response.json({ error: 'Unknown project' }, { status: 404 })
    const prefix = `/workspace/jobs/${chat}/`
    const files = (await harnessFiles(chat)).flatMap((f) => {
      if (!f.path.startsWith(`${prefix}out/`)) return []
      const rel = f.path.slice(prefix.length)
      if (SKIP.test(rel) || rel.split('/').some((p) => p.startsWith('.'))) return []
      const t = fileToken(f.path)
      return t ? [{ id: t, url: `/api/agent-lab/file?f=${t}`, name: f.name, path: rel, size: f.size }] : []
    })
    return Response.json({ files: files.sort((a, b) => a.path.localeCompare(b.path)) })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
