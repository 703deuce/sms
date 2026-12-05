import { harnessChats, reasonStatus } from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse, redactSecrets } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/** Builder projects: the harness chats that were started on the Builder page (launcher profile "builder"), newest first. */
export async function GET() {
  try {
    const projects = (await harnessChats())
      .filter((c) => c.profile === 'builder')
      .map((c) => ({ id: c.id, title: redactSecrets(c.title || 'New project'), status: reasonStatus(c.turn), createdAt: c.createdAt ?? null, updatedAt: c.updatedAt ?? c.createdAt ?? null }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, 60)
    return Response.json({ projects })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
