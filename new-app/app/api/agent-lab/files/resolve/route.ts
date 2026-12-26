import { resolveWorkspaceFileRedirect } from '@/lib/server/agent-lab-file-resolve'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  return resolveWorkspaceFileRedirect(request, q.get('conversation') ?? '', q.get('file') ?? '')
}
