import { resolveWorkspaceFileRedirect } from '@/lib/server/agent-lab-file-resolve'

export const dynamic = 'force-dynamic'

/** Older links that point straight at a workspace path: redirect to the authenticated, encrypted file URL. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string; file: string[] }> }) {
  const { id, file } = await ctx.params
  return resolveWorkspaceFileRedirect(request, id, file.join('/'))
}
