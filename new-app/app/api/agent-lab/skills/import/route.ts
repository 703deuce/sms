import { ZipArchive } from 'archiver'
import { PassThrough } from 'node:stream'
import { agentLabErrorResponse, redactSecrets, runnerFetch } from '@/lib/server/agent-lab'
import { clientIp, rateLimit, rateLimitedResponse } from '@/lib/server/agent-lab-rate-limit'
import { requireSiteAccess } from '@/lib/site-access'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BYTES = 40 * 1024 * 1024
const MAX_FILES = 6000

/** Folder upload: the browser sends each file with its relative path; zip them so the runner sees one archive. */
async function zipFolder(files: File[], paths: string[]): Promise<Buffer> {
  const archive = new ZipArchive({ zlib: { level: 6 } })
  const out = new PassThrough()
  const chunks: Buffer[] = []
  out.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<void>((resolve, reject) => {
    out.on('end', () => resolve())
    archive.on('error', reject)
  })
  archive.pipe(out)
  for (let i = 0; i < files.length; i++) {
    const rel = String(paths[i] || files[i].name).replace(/\\/g, '/').replace(/^\/+/, '')
    if (!rel || rel.split('/').includes('..')) continue
    archive.append(Buffer.from(await files[i].arrayBuffer()), { name: rel })
  }
  await archive.finalize()
  await done
  return Buffer.concat(chunks)
}

/**
 * Skills page import of a ZIP or a folder (GitHub links go through the gb14 proxy as small JSON).
 * Forwards to the runner's /gb14/skill-library/import as base64 JSON; the runner validates SKILL.md frontmatter,
 * checks names, and keeps the skill private to this workspace.
 */
export async function POST(request: Request) {
  const denied = await requireSiteAccess(request)
  if (denied) return denied
  try {
    if (!rateLimit(`${clientIp(request)}:skill-import`, 6)) return rateLimitedResponse()
    const form = await request.formData().catch(() => null)
    if (!form) return Response.json({ error: 'Invalid upload' }, { status: 400 })
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    if (!files.length) return Response.json({ error: 'Choose a ZIP file or a folder' }, { status: 400 })
    if (files.length > MAX_FILES) return Response.json({ error: 'Too many files' }, { status: 413 })
    const total = files.reduce((n, f) => n + f.size, 0)
    if (total > MAX_BYTES) return Response.json({ error: 'Upload is too large (40 MB max)' }, { status: 413 })
    const mode = String(form.get('mode') || 'zip')
    let zip: Buffer
    let filename: string
    if (mode === 'folder') {
      const paths = form.getAll('paths').map(String)
      zip = await zipFolder(files, paths)
      filename = `${(paths[0] || 'folder').split('/')[0] || 'folder'}.zip`
    } else {
      zip = Buffer.from(await files[0].arrayBuffer())
      filename = files[0].name
    }
    if (zip.length > MAX_BYTES) return Response.json({ error: 'Upload is too large (40 MB max)' }, { status: 413 })
    const parse = (k: string) => {
      try {
        return JSON.parse(String(form.get(k) || 'null'))
      } catch {
        return null
      }
    }
    const res = await runnerFetch('/gb14/skill-library/import', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'zip',
        zip: zip.toString('base64'),
        filename: filename.slice(0, 120),
        renames: parse('renames') || {},
        acknowledge: form.get('acknowledge') === 'true',
        agents: parse('agents') || ['*'],
      }),
      timeoutMs: 180_000,
    })
    return new Response(redactSecrets(await res.text()), {
      status: res.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
