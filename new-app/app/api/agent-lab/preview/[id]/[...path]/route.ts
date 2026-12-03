import { proxyPreview } from '@/lib/server/agent-lab-preview'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

/** Live preview of a job's app/game/site/document (bin/al-preview.mjs on the agent server); sandboxed, see lib/server/agent-lab-preview.ts. */
async function handle(request: Request, ctx: { params: Promise<{ id: string; path: string[] }> }): Promise<Response> {
  try {
    const { id, path } = await ctx.params
    return await proxyPreview(request, id, path)
  } catch {
    return new Response('Preview unavailable', { status: 502 })
  }
}

export const GET = handle
export const HEAD = handle
export const POST = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
export const OPTIONS = handle
