import 'server-only'
import { createCipheriv, createDecipheriv, createHash, createHmac } from 'node:crypto'
import { jobDir, safeWorkspacePath } from '@/lib/server/agent-lab'
import { attachmentPaths, cleanUploadedFilename } from '@/lib/agent-lab/repeat'

/**
 * Opaque file links (chattest-batch 2026-11-28). A file link the customer sees must not show the server folder or the
 * job id, so `/api/agent-lab/file?f=<token>` carries the path encrypted (AES-256-GCM, key derived from the server-only
 * AGENT_LAB_TOKEN). The same path always gives the same token, so links stay stable across polls.
 */
function keys(): { enc: Buffer; mac: Buffer } | null {
  const secret = process.env.AGENT_LAB_TOKEN?.trim()
  if (!secret) return null
  const enc = createHash('sha256').update(`agent-lab-file-link:enc:${secret}`).digest()
  const mac = createHash('sha256').update(`agent-lab-file-link:iv:${secret}`).digest()
  return { enc, mac }
}

export function fileToken(path: string, ownerScope?: string): string | null {
  const safe = safeWorkspacePath(path)
  const k = keys()
  if (!safe || !k) return null
  const payload = ownerScope ? JSON.stringify({ p: safe, o: ownerScope }) : safe
  const iv = createHmac('sha256', k.mac).update(payload).digest().subarray(0, 12)
  const c = createCipheriv('aes-256-gcm', k.enc, iv)
  const body = Buffer.concat([c.update(payload, 'utf8'), c.final()])
  return Buffer.concat([iv, body, c.getAuthTag()]).toString('base64url')
}

export function pathFromToken(token: string | null, expectedOwnerScope?: string): string | null {
  const k = keys()
  if (!token || !k || token.length > 2000) return null
  try {
    const raw = Buffer.from(token, 'base64url')
    if (raw.length < 12 + 16 + 1) return null
    const iv = raw.subarray(0, 12)
    const tag = raw.subarray(raw.length - 16)
    const d = createDecipheriv('aes-256-gcm', k.enc, iv)
    d.setAuthTag(tag)
    const decoded = Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString('utf8')
    if (decoded.startsWith('{')) {
      const parsed = JSON.parse(decoded) as { p?: string; o?: string }
      if (parsed.o && expectedOwnerScope && parsed.o !== expectedOwnerScope) return null
      return parsed.p ? safeWorkspacePath(parsed.p) : null
    }
    return safeWorkspacePath(decoded)
  } catch {
    return null
  }
}

/** The page link for a workspace file, or null when the path is not one the browser may read. */
export function fileLink(path: string, download = false, ownerScope?: string): string | null {
  const t = fileToken(path, ownerScope)
  return t ? `/api/agent-lab/file?f=${t}${download ? '&download=1' : ''}` : null
}

/** Exact encrypted links for the files a customer attached to a stored message. */
export function sentAttachmentLinks(text: string): { name: string; url: string; downloadUrl: string }[] {
  return attachmentPaths(text).flatMap((path) => {
    const url = fileLink(path)
    const downloadUrl = fileLink(path, true)
    return url && downloadUrl ? [{ name: cleanUploadedFilename(path), url, downloadUrl }] : []
  })
}

/** A plain title from a file name: "pricing-sheet.pdf" -> "Pricing sheet (PDF)". */
export function friendlyFileTitle(path: string): string {
  const base = (path.split('/').pop() ?? 'file').replace(/\.helper-[0-9a-f]{8}(-\d+)?(?=\.[^.]+$|$)/i, '')
  const dot = base.lastIndexOf('.')
  const stem = (dot > 0 ? base.slice(0, dot) : base).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const ext = dot > 0 ? base.slice(dot + 1).toUpperCase() : ''
  const title = stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : 'File'
  return ext ? `${title} (${ext})` : title
}

const DELIVERABLE_DIRS = '(?:out|helpers/[0-9a-f-]{36}/out|connector-files|inputs)'
// A markdown link whose target is a job-folder path: [Title](out/x.pdf), [Title](/workspace/jobs/<id>/out/x.pdf)
const MD_LINK = /\[([^\]\n]{1,200})\]\(\s*<?((?:\/workspace\/jobs\/[0-9a-f-]{36}\/)?(?:\.\/)?[^)\s>]+)>?\s*\)/g
// A bare path in text: out/x.pdf, `out/x.pdf`, /workspace/jobs/<id>/out/x.pdf
const BARE_PATH = new RegExp(
  '`?((?:/workspace/jobs/[0-9a-f-]{36}/)' + DELIVERABLE_DIRS + '/[^\\s`)\\]"\'<>]+|(?<![\\w/.:-])' + DELIVERABLE_DIRS + '/[^\\s`)\\]"\'<>]+)`?',
  'g',
)

function resolveFor(conversationId: string, raw: string): string | null {
  const dir = jobDir(conversationId)
  if (!dir) return null
  let p = raw.trim().replace(/^\.\//, '').replace(/[.,;:!?]+$/, '')
  try {
    p = decodeURIComponent(p)
  } catch {
    /* keep as is */
  }
  if (/^https?:|^\/api\//i.test(p)) return null
  const abs = p.startsWith('/workspace/') ? p : `${dir}/${p}`
  return safeWorkspacePath(abs)
}

/**
 * Rewrite job-folder paths in an agent reply into opaque download links with a friendly title, so a file the agent made
 * always shows as a clickable link and never as a server path.
 */
export function linkifyAgentFiles(text: string, conversationId: string): string {
  if (!text || !jobDir(conversationId)) return text
  const placeholders: string[] = []
  let out = text.replace(MD_LINK, (m, title: string, target: string) => {
    const path = resolveFor(conversationId, target)
    if (!path || !/\.[A-Za-z0-9]{1,8}$/.test(path)) return m
    const url = fileLink(path)
    if (!url) return m
    const label = /[/\\]|\.[A-Za-z0-9]{2,5}$/.test(title.trim()) ? friendlyFileTitle(title.trim()) : title.trim()
    placeholders.push(`[${label}](${url})`)
    return `\u0000${placeholders.length - 1}\u0000`
  })
  out = out.replace(BARE_PATH, (m, target: string) => {
    const path = resolveFor(conversationId, target)
    if (!path || !/\.[A-Za-z0-9]{1,8}$/.test(path)) return m
    const url = fileLink(path)
    return url ? `[${friendlyFileTitle(path)}](${url})` : m
  })
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => placeholders[Number(i)] ?? '')
}
