import { fileOwnerScope, resolveBuilderPrincipal } from '@/lib/server/builder-auth'
import { agentLabErrorResponse, agentLabFetch, jobDir, redactSecrets, runnerFetch, safeWorkspacePath } from '@/lib/server/agent-lab'
import { requireAgentConversationAccess } from '@/lib/server/agent-lab-workers'
import { pathFromToken } from '@/lib/server/agent-lab-files'
import { harnessFileBytes, harnessFileStream, isHarnessChat } from '@/lib/server/agent-lab-harness'
import { HostFileError } from '@/lib/server/agent-lab-host-files'

export const dynamic = 'force-dynamic'

const OFFICE_PREVIEW = new Set(['docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'pptx', 'ppt', 'odp'])

/** Ask transovo-filepreview (Rust, agent server) for a PDF rendition of an Office document. */
async function officePreviewPdf(path: string, name: string, signal: AbortSignal): Promise<Response> {
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!token) return Response.json({ error: 'AgentLab is not configured' }, { status: 503 })
  const u = new URL(process.env.AGENT_LAB_URL?.trim() || 'http://127.0.0.1:8000')
  const base = process.env.AGENT_LAB_FILEPREVIEW_URL?.trim().replace(/\/+$/, '') || `http://${u.hostname}:6210`
  let res: Response
  try {
    res = await fetch(`${base}/v1/preview?path=${encodeURIComponent(path)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    })
  } catch {
    return Response.json({ error: 'Preview unavailable' }, { status: 502 })
  }
  if (!res.ok) return Response.json({ error: `Preview not available (${res.status})` }, { status: res.status === 404 ? 404 : 502 })
  const pdfName = name.replace(/\.[^.]+$/, '') + '.pdf'
  return new Response(res.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${pdfName}"`,
      'Cache-Control': 'private, no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

const TYPES: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
  srt: 'text/plain; charset=utf-8', vtt: 'text/vtt', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8',
  json: 'application/json',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ppt: 'application/vnd.ms-powerpoint',
}

/** `/workspace/jobs/<chat id>/…` -> the chat id. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Resolve a safe relative path (e.g. out/report.md) when scoped to an authorized conversation id (BE-275-02). */
async function resolveScopedRelativePath(request: Request, url: URL, raw: string): Promise<string | null> {
  const rel = raw.trim().replace(/^\.\//, '')
  if (!rel || rel.startsWith('/') || rel.includes('\\') || rel.includes('\0')) return null
  const segs = rel.split('/')
  if (segs.some((s) => !s || s === '.' || s === '..')) return null
  let chatId = (url.searchParams.get('conversation') || url.searchParams.get('c') || url.searchParams.get('chat') || '').trim()
  if (!UUID_RE.test(chatId)) {
    const ref = request.headers.get('referer') || ''
    try {
      const ru = new URL(ref)
      const rc = (ru.searchParams.get('c') || ru.searchParams.get('conversation') || ru.searchParams.get('chat') || '').trim()
      if (UUID_RE.test(rc)) chatId = rc
    } catch {
      /* ignore invalid referer */
    }
  }
  if (!UUID_RE.test(chatId)) return null
  const access = await requireAgentConversationAccess(request, chatId)
  if (!access.ok) return null
  const dir = jobDir(chatId)
  if (!dir) return null
  return safeWorkspacePath(`${dir}/${rel}`)
}

function chatOf(path: string): string | null {
  return /^\/workspace\/jobs\/([^/]+)\//.exec(path)?.[1] ?? null
}

/**
 * Streams one file from the agent's project folder (Range supported so videos can seek).
 * A chat on the stock harness is read through its own host (workspaceFiles, as the customer's user, one byte window at a time);
 * older chats still come from the old agent server.
 */
export async function GET(request: Request) {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) return Response.json({ error: 'Authentication required' }, { status: 401 })
  const expectedScope = fileOwnerScope(principal)
  try {
    const url = new URL(request.url)
    // f=<opaque token> (preferred) or safe workspace-relative path scoped to an authorized conversation (BE-275-02); path= still works for older links.
    const rawF = url.searchParams.get('f')
    let path = rawF ? pathFromToken(rawF, expectedScope) : safeWorkspacePath(url.searchParams.get('path'))
    if (!path && rawF) {
      path = await resolveScopedRelativePath(request, url, rawF)
    }
    if (!path) return Response.json({ error: 'Invalid path' }, { status: 400 })
    const isText = /\.(srt|vtt|md|txt|json)$/i.test(path)
    const ext = path.split('.').pop()?.toLowerCase() ?? ''
    const name = (path.split('/').pop() ?? 'file').replace(/[^\w.\-]/g, '_')
    const out = new Headers()
    out.set('Content-Type', TYPES[ext] ?? 'application/octet-stream')
    // no-transform + identity: a proxy or Next must not gzip media (gzip drops Content-Length and Accept-Ranges, and the player stays black).
    out.set('Cache-Control', 'private, no-store, no-transform')
    out.set('Content-Encoding', 'identity')
    out.set('X-Accel-Buffering', 'no')
    out.set('Content-Disposition', `${url.searchParams.get('download') ? 'attachment' : 'inline'}; filename="${name}"`)
    if ((ext === 'html' || ext === 'htm' || ext === 'svg') && !url.searchParams.get('download')) {
      // Agent-made HTML/SVG opened in a tab must never run script on transovo.ai: sandbox gives it an opaque origin.
      if (ext === 'html' || ext === 'htm') out.set('Content-Type', 'text/html; charset=utf-8')
      out.set('Content-Security-Policy', 'sandbox')
    }
    out.set('X-Content-Type-Options', 'nosniff')

    // preview=pdf (Dec 14 2026): an Office document rendered to PDF by the Rust preview service on the agent server
    // (transovo-filepreview, :6210), so DOCX/XLSX/PPTX show inline in the chat like a PDF. PDFs pass straight through.
    if (url.searchParams.get('preview') === 'pdf' && !url.searchParams.get('download')) {
      if (ext !== 'pdf' && OFFICE_PREVIEW.has(ext)) {
        return officePreviewPdf(path, name, request.signal)
      } else if (ext !== 'pdf') {
        return Response.json({ error: 'No preview for this file type' }, { status: 415 })
      }
    }

    const chat = chatOf(path)
    // A first play of video/audio often has no Range. 200 media is gzipped by the edge (even with no-transform),
    // which drops Accept-Ranges and Content-Length and leaves the player black. 206 responses are not gzipped, so
    // a missing Range on media is served as a full-file range.
    const range = !isText && /^(video|audio)\//.test(TYPES[ext] ?? '') ? (request.headers.get('range') || 'bytes=0-') : request.headers.get('range')
    if (chat && (await isHarnessChat(chat).catch(() => false))) {
      try {
        if (isText) {
          // Text files pass through the same secret filter as chat messages (whole file, capped).
          const bytes = await harnessFileBytes(chat, path, request.signal)
          return new Response(redactSecrets(new TextDecoder().decode(bytes)), { status: 200, headers: out })
        }
        const s = await harnessFileStream(chat, path, { range, ifNoneMatch: request.headers.get('if-none-match'), signal: request.signal })
        for (const [k, v] of Object.entries(s.headers)) out.set(k, v)
        return new Response(s.body, { status: s.status, headers: out })
      } catch (err) {
        if (err instanceof HostFileError) {
          if (err.status === 404 || err.status === 413) {
            return Response.json({ error: err.message }, { status: err.status })
          }
          // BE-275-02: transient 502 from sleeping/busy chat host -> fall back to runner direct /files stream
          console.warn(`[agent-lab file] ${chat}: ${err.message}; trying runner fallback`)
          const fb = await runnerFetch(`/files?path=${encodeURIComponent(path)}`, { timeoutMs: 30_000 }).catch(() => null)
          if (fb && fb.ok) {
            if (isText) {
              const text = redactSecrets(await fb.text())
              return new Response(text, { status: 200, headers: out })
            }
            for (const h of ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
              const v = fb.headers.get(h)
              if (v) out.set(h, v)
            }
            return new Response(fb.body, { status: fb.status, headers: out })
          }
          return Response.json({ error: `File not available (${err.message})` }, { status: fb?.status === 404 ? 404 : 502 })
        }
        throw err
      }
    }

    const headers: Record<string, string> = {}
    if (range && !isText) headers.Range = range
    const res = await agentLabFetch(`/api/file/download?path=${encodeURIComponent(path)}`, { headers, timeoutMs: 300_000 })
    if (!res.ok) return Response.json({ error: `File not available (${res.status})` }, { status: res.status === 404 ? 404 : 502 })
    for (const h of ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const v = res.headers.get(h)
      if (v) out.set(h, v)
    }
    if (isText && res.status === 200) {
      // Text files pass through the same secret filter as chat messages.
      const text = redactSecrets(await res.text())
      out.delete('content-length')
      out.delete('content-range')
      out.delete('accept-ranges')
      return new Response(text, { status: 200, headers: out })
    }
    return new Response(res.body, { status: res.status, headers: out })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
