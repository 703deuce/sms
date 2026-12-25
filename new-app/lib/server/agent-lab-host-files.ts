/**
 * Files of a harness chat, read through the host's own stock file API (`workspaceFiles`: list / stat / readBytes), so every read
 * runs inside the chat's own host as the customer's user. Nothing here uses a shell, a folder permission or the old agent API.
 * Self-contained on purpose (web APIs only; the caller hands in the connected Remote) so it can be tested without the app.
 *
 * Big files are never read whole: `readBytes` answers one byte window at a time (the host caps a window at 2 MiB and a whole-file
 * read at 32 MiB), so a download or a video's Range request is a stream of windows. Memory stays at one window.
 */

type Failure = { ok: false; error?: { message?: string; code?: string } }
type Result<T> = { ok: true; value: T } | Failure
type Listing = { path: string; entries: ReadonlyArray<{ name: string; type: 'file' | 'directory' | 'other'; size?: number }>; truncated: boolean }
type Stat = { absolutePath: string; version: string; bytes?: number }
type Bytes = Stat & { offset: number; data: Uint8Array; eof: boolean }

/** The slice of the stock Remote this file uses (`remote.workspaceFiles`). */
export type WorkspaceFilesRemote = {
  workspaceFiles: {
    list(sessionId: string, path: string, signal?: AbortSignal): Promise<Result<Listing>>
    stat(sessionId: string, path: string, signal?: AbortSignal): Promise<Result<Stat>>
    readBytes(sessionId: string, path: string, options: { range?: { offset?: number; length?: number } }, signal?: AbortSignal): Promise<Result<Bytes>>
  }
}

export class HostFileError extends Error {
  constructor(message: string, public status = 502) {
    super(message)
  }
}

/**
 * The host's answer for a file read, mapped to what the caller should tell the browser. M6d (Dec 5 2026): every failure that was
 * not "not found" used to be a 502 with no reason, so a link to a folder (an agent message naming `out/site/`) or to a file
 * outside the chat's folder looked like a server fault. Only a real host fault stays 502, and it carries the host's error code.
 */
function need<T>(r: Result<T>, what: string): T {
  if (r.ok) return r.value
  const code = r.error?.code ?? ''
  if (code.endsWith('not-found') || code.endsWith('outside-workspace')) throw new HostFileError('File not found', 404)
  if (code.endsWith('not-regular-file')) throw new HostFileError('That is a folder, not a file', 404)
  if (code.endsWith('too-large')) throw new HostFileError('File too large to preview', 413)
  throw new HostFileError(`${what} failed (${code || r.error?.message || 'host error'})`, 502)
}

/** One window per host read; the host's cap is 2 MiB, so this keeps a safe margin and bounds memory per request. */
export const WINDOW = 1024 * 1024

/** Folders a customer's files live in (same as the old panel): out/, connector-files/, and a background job's own out/ and connector-files/. */
const ROOT_DIRS = ['out', 'connector-files'] as const
const SKIP_DIRS = new Set(['node_modules', 'frames', 'log', 'work'])
const SKIP_FILES = new Set(['AGENTS.md'])
const MAX_FILES = 300
const MAX_LISTS = 80

export type ListedFile = { path: string; name: string; size: number }

/** Every file under the deliverable folders of one chat, as workspace-relative paths (no dotfiles, no internal folders). */
export async function listChatFiles(remote: WorkspaceFilesRemote, sessionId: string, signal?: AbortSignal): Promise<ListedFile[]> {
  const out: ListedFile[] = []
  // Include customer uploads in inputs/ alongside agent deliverables in out/ and connector-files/.
  const queue: string[] = ['inputs', ...ROOT_DIRS]
  let lists = 0
  // A background job keeps its finished files under helpers/<id>/out/ (and apps' returns under connector-files/).
  try {
    lists++
    const helpers = need(await remote.workspaceFiles.list(sessionId, 'helpers', signal), 'Listing')
    for (const e of helpers.entries) {
      if (e.type === 'directory' && !e.name.startsWith('.')) for (const d of ROOT_DIRS) queue.push(`helpers/${e.name}/${d}`)
    }
  } catch {
    /* no helpers folder */
  }
  while (queue.length && lists < MAX_LISTS && out.length < MAX_FILES) {
    const dir = queue.shift()!
    let listing: Listing
    try {
      lists++
      listing = need(await remote.workspaceFiles.list(sessionId, dir, signal), 'Listing')
    } catch {
      continue // the folder does not exist (yet)
    }
    for (const e of listing.entries) {
      if (e.name.startsWith('.')) continue
      const rel = `${dir}/${e.name}`
      if (e.type === 'directory') {
        if (!SKIP_DIRS.has(e.name)) queue.push(rel)
      } else if (e.type === 'file' && !SKIP_FILES.has(e.name)) {
        out.push({ path: rel, name: e.name, size: e.size ?? 0 })
        if (out.length >= MAX_FILES) break
      }
    }
  }
  return out
}

export type FileStream = {
  status: 200 | 206 | 304 | 416
  headers: Record<string, string>
  /** Null for 304/416. */
  body: ReadableStream<Uint8Array> | null
  size: number
}

/** `bytes=a-b`, `bytes=a-`, `bytes=-n` against a file of `size` bytes; null when the header is not one satisfiable range. */
function parseRange(header: string, size: number): { start: number; end: number } | 'invalid' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return header.trim().startsWith('bytes=') ? 'invalid' : null
  let start: number
  let end: number
  if (m[1] === '') {
    const n = Number(m[2])
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  return start >= size || start > end ? 'invalid' : { start, end }
}

/**
 * Stream one file (or one Range of it) from the chat's host. `absPath` is the file's absolute path inside the host (the chat's folder).
 * @param range - the request's Range header, if any.
 * @param ifNoneMatch - the request's If-None-Match, if any (the host's version token is the ETag).
 * @param within - folder the resolved file must be inside (the chat's folder, with a trailing slash).
 */
export async function streamChatFile(
  remote: WorkspaceFilesRemote, sessionId: string, absPath: string,
  opts: { range?: string | null; ifNoneMatch?: string | null; signal?: AbortSignal; within?: string } = {},
): Promise<FileStream> {
  const { signal } = opts
  const st = need(await remote.workspaceFiles.stat(sessionId, absPath, signal), 'Reading the file')
  // The host resolves links: a file that is really somewhere else (a link out of the chat's folder) is not served.
  if (opts.within && !st.absolutePath.startsWith(opts.within)) throw new HostFileError('File not found', 404)
  let size = st.bytes
  if (size === undefined) {
    const first = need(await remote.workspaceFiles.readBytes(sessionId, absPath, { range: { offset: 0, length: 1 } }, signal), 'Reading the file')
    size = first.bytes ?? 0
  }
  const etag = `"${st.version.replace(/"/g, '')}"`
  const base: Record<string, string> = { 'Accept-Ranges': 'bytes', ETag: etag }
  if (opts.ifNoneMatch && opts.ifNoneMatch === etag) return { status: 304, headers: base, body: null, size }
  let start = 0
  let end = size - 1
  let status: 200 | 206 = 200
  if (opts.range) {
    const r = parseRange(opts.range, size)
    if (r === 'invalid') return { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` }, body: null, size }
    if (r) {
      start = r.start
      end = r.end
      status = 206
    }
  }
  const length = size === 0 ? 0 : end - start + 1
  const headers: Record<string, string> = { ...base, 'Content-Length': String(length) }
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const readAt = (offset: number) => {
    const want = Math.min(WINDOW, end - offset + 1)
    return remote.workspaceFiles.readBytes(sessionId, absPath, { range: { offset, length: want } }, signal).then((r) => ({ want, w: need(r, 'Reading the file') }))
  }
  let next = start
  // One window is always read ahead while the previous one is being sent, which roughly doubles the speed of a long download.
  let ahead: ReturnType<typeof readAt> | null = length > 0 ? readAt(start) : null
  ahead?.catch(() => {})
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!ahead || next > end) {
        controller.close()
        return
      }
      try {
        const { want, w } = await ahead
        const data = w.data.length > want ? w.data.subarray(0, want) : w.data
        if (data.length === 0) {
          controller.close()
          return
        }
        next += data.length
        ahead = next <= end ? readAt(next) : null
        ahead?.catch(() => {})
        controller.enqueue(new Uint8Array(data)) // own copy: the host's buffer is not ours to keep
        if (next > end) controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
    cancel() {
      ahead = null
    },
  })
  return { status, headers, body, size }
}

/** A whole small file as bytes (for text that must pass the secret filter); refuses anything over `limit`. */
export async function readChatFileBytes(remote: WorkspaceFilesRemote, sessionId: string, absPath: string, limit = 8 * WINDOW, signal?: AbortSignal, within?: string): Promise<Uint8Array> {
  const s = await streamChatFile(remote, sessionId, absPath, { signal, within })
  if (s.size > limit) throw new HostFileError('File too large to preview', 413)
  const chunks: Uint8Array[] = []
  if (s.body) {
    const reader = s.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
  }
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of chunks) {
    all.set(c, at)
    at += c.length
  }
  return all
}
