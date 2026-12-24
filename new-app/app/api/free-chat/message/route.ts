import type { NextRequest } from 'next/server'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  deriveScopedChatId,
  FREE_CHAT_MAX_CHARS,
  getOrCreateSession,
  isValidUuid,
  recordTurnUsage,
  sanitizeHistory,
  setSessionCookie,
  streamFreeChatTurn,
  type FreeChatMediaAttachment,
  type FreeChatTextAttachment,
} from '@/lib/server/free-chat'
import type { PromptImage } from '@/lib/server/agent-lab-harness'
import { normalizeFreeChatDepth, sanitizeSiteDomain, type FreeChatDepth, type FreeChatFocus } from '@/lib/free-chat-types'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

const execFileAsync = promisify(execFile)
const ENC = new TextEncoder()
const VALID_FOCUS = new Set<FreeChatFocus>(['web', 'discussions', 'academic', 'videos', 'site'])
const VALID_DEPTH = new Set<FreeChatDepth>(['speed', 'standard', 'balanced', 'deep'])
const MAX_UPLOAD_FILES = 5
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_AUDIO_BYTES = 15 * 1024 * 1024
const MAX_VIDEO_BYTES = 20 * 1024 * 1024
const MAX_FILE_TEXT_CHARS = 24_000
const MAX_TOTAL_TEXT_CHARS = 48_000
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mpeg', 'mpg', 'avi'])
const AUDIO_EXTS = new Set(['wav', 'mp3', 'm4a', 'ogg', 'flac', 'aac'])
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml',
  'html', 'htm', 'css', 'scss', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'cs', 'php',
  'sh', 'bash', 'zsh', 'sql', 'env', 'ini', 'toml', 'log', 'svg',
])

function fileExt(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : ''
}

function extractPdfTextFallback(buf: Buffer): string {
  const latin = buf.toString('latin1')
  const chunks: string[] = []
  const re = /\(([^()\\]|\\.)*\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(latin)) !== null && chunks.length < 2000) {
    const inner = m[0]
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\t/g, ' ')
      .replace(/\\([()\\])/g, '$1')
    if (/[A-Za-z0-9]/.test(inner)) chunks.push(inner)
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim()
}

async function extractPdfText(buf: Buffer): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'fc-pdf-'))
  try {
    const pdfPath = join(dir, 'doc.pdf')
    await writeFile(pdfPath, buf)
    const { stdout } = await execFileAsync('pdftotext', ['-layout', pdfPath, '-'], {
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
    })
    const cleaned = stdout.trim()
    if (cleaned) return cleaned
  } catch {
    // Fallback below if pdftotext is unavailable or PDF is unusual
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
  return extractPdfTextFallback(buf)
}

export async function POST(request: NextRequest) {
  const { session, ip } = getOrCreateSession(request)

  let body: { message?: unknown; chatId?: unknown; history?: unknown; focus?: unknown; depth?: unknown; siteDomain?: unknown; webSearch?: unknown; timezone?: unknown } = {}
  const uploadedImages: PromptImage[] = []
  const uploadedMedia: FreeChatMediaAttachment[] = []
  const uploadedAttachments: FreeChatTextAttachment[] = []

  const contentType = request.headers.get('content-type') || ''
  if (contentType.includes('multipart/form-data')) {
    let form: FormData
    try {
      form = await request.formData()
    } catch {
      return Response.json({ error: 'Invalid upload form data.' }, { status: 400 })
    }
    body = {
      message: form.get('message') ?? '',
      chatId: form.get('chatId') ?? '',
      history: form.get('history') ?? '',
      focus: form.get('focus') ?? 'web',
      depth: form.get('depth') ?? 'balanced',
      siteDomain: form.get('siteDomain') ?? '',
      webSearch: form.get('webSearch') ?? 'true',
      timezone: form.get('timezone') ?? '',
    }
    const rawFiles = form.getAll('files').filter((v): v is File => v instanceof File && v.size > 0)
    if (rawFiles.length > MAX_UPLOAD_FILES) {
      return Response.json({ error: `You can attach up to ${MAX_UPLOAD_FILES} files per message.` }, { status: 400 })
    }
    let totalChars = 0
    for (const f of rawFiles) {
      const safeName = (f.name || 'attachment').slice(0, 120)
      if (f.size > MAX_UPLOAD_BYTES) {
        return Response.json({ error: `"${safeName}" exceeds the 20 MB upload limit.` }, { status: 400 })
      }
      const ext = fileExt(safeName)
      const mime = (f.type || '').toLowerCase()
      const buf = Buffer.from(await f.arrayBuffer())
      if (IMAGE_MIME_TYPES.has(mime) || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
        if (f.size > MAX_IMAGE_BYTES) {
          return Response.json({ error: `Image "${safeName}" exceeds the 5 MB image limit.` }, { status: 400 })
        }
        const mediaType = IMAGE_MIME_TYPES.has(mime)
          ? mime
          : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : `image/${ext}`
        uploadedImages.push({
          type: 'image',
          mediaType,
          data: buf.toString('base64'),
          name: safeName,
        })
      } else if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) {
        if (f.size > MAX_VIDEO_BYTES) {
          return Response.json({ error: `Video "${safeName}" exceeds the 20 MB video limit.` }, { status: 400 })
        }
        const mediaMime = mime.startsWith('video/') ? mime : ext === 'mov' ? 'video/quicktime' : `video/${ext === 'm4v' ? 'mp4' : ext}`
        uploadedMedia.push({ kind: 'video', name: safeName, mimeType: mediaMime, data: buf.toString('base64') })
      } else if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) {
        if (f.size > MAX_AUDIO_BYTES) {
          return Response.json({ error: `Audio "${safeName}" exceeds the 15 MB audio limit.` }, { status: 400 })
        }
        const mediaMime = mime.startsWith('audio/') ? mime : ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' ? 'audio/mp4' : `audio/${ext}`
        uploadedMedia.push({ kind: 'audio', name: safeName, mimeType: mediaMime, data: buf.toString('base64') })
      } else if (mime === 'application/pdf' || ext === 'pdf') {
        const extracted = await extractPdfText(buf)
        const clipped = (extracted || '[PDF had no extractable text layer]').slice(
          0,
          Math.min(MAX_FILE_TEXT_CHARS, Math.max(0, MAX_TOTAL_TEXT_CHARS - totalChars)),
        )
        totalChars += clipped.length
        uploadedAttachments.push({ name: safeName, mimeType: 'application/pdf', text: clipped })
      } else if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml' || TEXT_EXTENSIONS.has(ext)) {
        const decoded = buf.toString('utf8').replace(/\u0000/g, '').trim()
        const clipped = decoded.slice(0, Math.min(MAX_FILE_TEXT_CHARS, Math.max(0, MAX_TOTAL_TEXT_CHARS - totalChars)))
        totalChars += clipped.length
        uploadedAttachments.push({ name: safeName, mimeType: mime || 'text/plain', text: clipped || '[Empty file]' })
      } else {
        return Response.json(
          { error: `Unsupported file type for "${safeName}". Upload images, videos (MP4/WebM/MOV), audio (WAV/MP3/M4A/OGG), PDFs, or text/CSV/JSON/code files.` },
          { status: 400 },
        )
      }
    }
  } else {
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
  }

  const hasAttachments = uploadedImages.length > 0 || uploadedMedia.length > 0 || uploadedAttachments.length > 0
  const raw =
    typeof body.message === 'string' && body.message.trim()
      ? body.message.trim()
      : hasAttachments
        ? 'Please analyze the attached file(s) and summarize what you see.'
        : ''
  if (!raw) {
    return Response.json({ error: 'Please enter a message or attach a file.' }, { status: 400 })
  }
  if (raw.length > FREE_CHAT_MAX_CHARS) {
    return Response.json(
      { error: `Message is too long (max ${FREE_CHAT_MAX_CHARS} characters in free chat).` },
      { status: 400 },
    )
  }

  const focus: FreeChatFocus =
    typeof body.focus === 'string' && VALID_FOCUS.has(body.focus as FreeChatFocus)
      ? (body.focus as FreeChatFocus)
      : 'web'
  const depth: FreeChatDepth =
    typeof body.depth === 'string' && VALID_DEPTH.has(body.depth.trim().toLowerCase() as FreeChatDepth)
      ? normalizeFreeChatDepth(body.depth)
      : 'balanced'
  const siteDomain = focus === 'site' && typeof body.siteDomain === 'string' ? sanitizeSiteDomain(body.siteDomain) : ''

  const webSearch = body.webSearch === false || body.webSearch === 'false' ? false : true
  const timezone = typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 64) : ''
  const { session: updatedSession } = recordTurnUsage(session, ip)
  const clientChatId = isValidUuid(body.chatId) ? body.chatId.trim().toLowerCase() : null
  // Each sidebar thread gets its own harness session — never reuse the visitor cookie chat id for turns.
  const effectiveClientChatId = clientChatId ?? crypto.randomUUID()
  const scopedHarnessChatId = deriveScopedChatId(updatedSession.vid, effectiveClientChatId)
  const boundedHistory = sanitizeHistory(body.history)

  const streamAbort = new AbortController()
  const onReqAbort = () => streamAbort.abort()
  request.signal.addEventListener('abort', onReqAbort, { once: true })

  let cleanupTimers: (() => void) | null = null

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(ENC.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
          streamAbort.abort()
        }
      }

      const keepalive = setInterval(() => send('ping', {}), 10_000)

      let pendingDelta: string | null = null
      let deltaTimer: ReturnType<typeof setTimeout> | undefined
      const flushDelta = () => {
        deltaTimer = undefined
        if (pendingDelta !== null) {
          send('delta', { text: pendingDelta })
          pendingDelta = null
        }
      }

      cleanupTimers = () => {
        clearInterval(keepalive)
        if (deltaTimer) clearTimeout(deltaTimer)
        request.signal.removeEventListener('abort', onReqAbort)
      }

      const close = () => {
        if (closed) return
        closed = true
        cleanupTimers?.()
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      send('meta', {
        chatId: effectiveClientChatId,
        used: updatedSession.used,
        unlimited: true,
      })

      void streamFreeChatTurn({
        chatId: scopedHarnessChatId,
        message: raw,
        history: boundedHistory.length ? boundedHistory : undefined,
        focus,
        depth,
        siteDomain,
        webSearch,
        timezone,
        images: uploadedImages.length ? uploadedImages : undefined,
        media: uploadedMedia.length ? uploadedMedia : undefined,
        attachments: uploadedAttachments.length ? uploadedAttachments : undefined,
        signal: streamAbort.signal,
        onActivity: (activity) => send('activity', activity),
        onSources: (sources, citations) => send('sources', citations ? { sources, citations } : { sources }),
        onImages: (images) => send('images', { images }),
        onVideos: (videos) => send('videos', { videos }),
        onWidget: (widget) => send('widget', { widget }),
        onDelta: (fullText) => {
          pendingDelta = fullText
          if (!deltaTimer) deltaTimer = setTimeout(flushDelta, 45)
        },
      })
        .then((result) => {
          flushDelta()
          send('done', {
            text: result.text,
            sources: result.sources,
            citations: result.citations,
            images: result.images,
            videos: result.videos,
            widget: result.widget,
            followUps: result.followUps,
            elapsedMs: result.elapsedMs,
            calculations: result.calculations ?? [],
            searchCount: result.searchCount ?? 0,
            fetchCount: result.fetchCount ?? 0,
            used: updatedSession.used,
            unlimited: true,
          })
          close()
        })
        .catch((err) => {
          flushDelta()
          if (!streamAbort.signal.aborted) {
            const msg = err instanceof Error ? err.message : 'Something went wrong.'
            console.error('[free-chat] turn error:', msg)
            send('error', { message: 'Could not complete that answer right now. Please try again.' })
          }
          close()
        })
    },
    cancel() {
      streamAbort.abort()
      cleanupTimers?.()
    },
  })

  const res = new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
  setSessionCookie(res, updatedSession)
  return res
}
