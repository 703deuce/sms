import { cleanUploadedFilename } from '@/lib/agent-lab/repeat'
/**
 * Page link for an Agent Lab file. The server hands out opaque file ids (chattest-batch 2026-11-28) so links never show
 * the server folder or the job id; a raw /workspace path (an older reply or cached list) still works.
 */
export function agentFileUrl(idOrPath: string, download = false): string {
  const p = String(idOrPath || '')
  const q = p.startsWith('/') ? `path=${encodeURIComponent(p)}` : `f=${encodeURIComponent(p)}`
  return `/api/agent-lab/file?${q}${download ? '&download=1' : ''}`
}

export type ListedAgentFile = { name: string; path: string; id?: string; url?: string }

/** The server-issued opaque id of a listed file. Display names are never file ids. */
export function workspaceFileUrl(file: ListedAgentFile, download = false): string {
  const id = file.path || file.id || ''
  if (id) return agentFileUrl(id, download)
  if (file.url) return file.url + (download ? '&download=1' : '')
  return ''
}

function decode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i
const FILE_DIRS = ['out/', 'inputs/', 'uploads/', 'helpers/', 'connector-files/']

export type WorkspaceFileRef = { conversation: string | null; file: string }

/** Parse an explicit link target (never free text) that names a file in an agent's workspace. */
export function parseWorkspaceFileRef(href: string | undefined | null, origin?: string): WorkspaceFileRef | null {
  if (!href) return null
  let p = href.trim()
  if (!p || p.startsWith('#') || p.startsWith('//')) return null
  if (p.startsWith('http://') || p.startsWith('https://')) {
    try {
      const u = new URL(p)
      const local = u.hostname === 'transovo.ai' || u.hostname === 'www.transovo.ai' || (origin && u.origin === origin)
      if (!local || !u.pathname.startsWith('/workspace/')) return null
      p = u.pathname
    } catch { return null }
  }
  if (p.startsWith('file://')) p = p.slice('file://'.length)
  else if (p.startsWith('sandbox:')) p = p.slice('sandbox:'.length)
  else if (p.includes(':') && !p.startsWith('/')) {
    const colon = p.indexOf(':')
    const slash = p.indexOf('/')
    if (slash < 0 || colon < slash) return null
  }
  const cut = [p.indexOf('#'), p.indexOf('?')].filter((i) => i >= 0)
  if (cut.length) p = p.slice(0, Math.min(...cut))
  p = decode(p)
  if (p.startsWith('./')) p = p.slice(2)
  let conversation: string | null = null
  if (p.startsWith('/workspace/jobs/')) {
    const rest = p.slice('/workspace/jobs/'.length)
    const slash = rest.indexOf('/')
    if (slash < 0) return null
    conversation = rest.slice(0, slash)
    if (!UUID.test(conversation)) return null
    p = rest.slice(slash + 1)
  } else if (p.startsWith('/')) {
    return null
  }
  if (!p || p.includes('\0') || p.split('/').some((s) => s === '..' || s === '.')) return null
  if (conversation) return { conversation, file: p }
  const base = p.split('/').pop() ?? ''
  const dot = base.lastIndexOf('.')
  const hasExt = dot > 0 && dot < base.length - 1 && base.length - dot <= 9
  if (!hasExt) return null
  if (FILE_DIRS.some((d) => p.startsWith(d)) || !p.includes('/')) return { conversation: null, file: p }
  return { conversation: null, file: p }
}

export function findWorkspaceFile<T extends ListedAgentFile>(files: readonly T[], name: string, uploadedOnly = false): T | undefined {
  const exact = files.find((f) => f.name === name)
  if (exact) return exact
  const candidates = uploadedOnly ? files.filter((f) => f.name.startsWith('inputs/') || f.name.includes('/inputs/')) : files
  if (name.includes('/')) return undefined
  // Newest first: the listing is ordered by the server, but sort a copy so a re-uploaded name opens the latest upload.
  const matches = candidates.filter((f) => {
    const base = f.name.split('/').pop() ?? f.name
    if (base === name) return true
    return (f.name.startsWith('inputs/') || f.name.includes('/inputs/')) && cleanUploadedFilename(base) === name
  })
  matches.sort((a, b) => {
    const x = (a as T & { modifiedAt?: string }).modifiedAt ?? ''
    const y = (b as T & { modifiedAt?: string }).modifiedAt ?? ''
    return y.localeCompare(x)
  })
  return matches[0]
}

/** Resolve a reply's link target to the opaque file URL. Null means it is not a workspace file link. */
export function resolveWorkspaceFileLink(
  href: string | undefined | null,
  ctx: { conversation: string | null; files: readonly ListedAgentFile[]; origin?: string },
): string | null {
  const ref = parseWorkspaceFileRef(href, ctx.origin)
  if (!ref) return null
  const conversation = ref.conversation ?? ctx.conversation
  if (!conversation) return null
  if (conversation === ctx.conversation) {
    const found = findWorkspaceFile(ctx.files, ref.file)
    if (found) return workspaceFileUrl(found)
  }
  // A bare relative name is a file only when the conversation actually lists it.
  if (!ref.conversation && !ref.file.includes('/')) return null
  const q = new URLSearchParams({ conversation, file: ref.file })
  return '/api/agent-lab/files/resolve?' + q.toString()
}
