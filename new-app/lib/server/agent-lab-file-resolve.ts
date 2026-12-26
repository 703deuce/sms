import 'server-only'
import { agentLabErrorResponse, jobDir, safeWorkspacePath } from '@/lib/server/agent-lab'
import { fileLink } from '@/lib/server/agent-lab-files'
import { fileOwnerScope } from '@/lib/server/builder-auth'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'
import { harnessFiles, isHarnessChat } from '@/lib/server/agent-lab-harness'
import { cleanUploadedFilename } from '@/lib/agent-lab/repeat'

/** Turn a workspace-relative file name into the encrypted file URL, after checking the caller may read that chat. */
export async function resolveWorkspaceFileRedirect(request: Request, conversation: string, file: string): Promise<Response> {
  try {
    const access = await requireAgentConversationAccess(request, conversation)
    if (!access.ok) return access.response
    const dir = jobDir(conversation)
    if (!dir || !file) return Response.json({ error: 'Invalid path' }, { status: 400 })
    let rel = file.startsWith('./') ? file.slice(2) : file
    let path = safeWorkspacePath(dir + '/' + rel)
    if (!path || !path.startsWith(dir + '/')) return Response.json({ error: 'Invalid path' }, { status: 400 })

    // An uploaded file is shown without its storage prefix: match that display name to the stored upload.
    const bare = !rel.includes('/')
    const uploadName = rel.startsWith('inputs/') ? rel.slice('inputs/'.length) : bare ? rel : null
    if (uploadName !== null && (access.chat || (await isHarnessChat(conversation).catch(() => false)))) {
      const files = await harnessFiles(conversation)
      const exact = files.find((f) => f.name === rel)
      if (exact) {
        path = safeWorkspacePath(exact.path)
      } else {
        const uploads = files
          .filter((f) => f.name.startsWith('inputs/') && cleanUploadedFilename(f.name) === uploadName)
          .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
        const other = bare ? files.find((f) => f.name.split('/').pop() === rel) : undefined
        const match = uploads[0] ?? other
        if (!match) return Response.json({ error: 'File not found' }, { status: 404 })
        path = safeWorkspacePath(match.path)
        rel = match.name
      }
    }
    if (!path) return Response.json({ error: 'Invalid path' }, { status: 400 })
    const download = new URL(request.url).searchParams.get('download') === '1'
    const link = fileLink(path, download, fileOwnerScope(access.principal))
    if (!link) return Response.json({ error: 'File not available' }, { status: 404 })
    return new Response(null, { status: 307, headers: { Location: link, 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
