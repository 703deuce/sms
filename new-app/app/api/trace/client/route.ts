/**
 * Browser error intake for the platform trace (Platform Supervisor prerequisite A).
 * Accepts a small JSON report from components/trace-bridge.tsx and prints one scrubbed `[trace]` row
 * (src=browser). Size-capped and rate-limited per process; never stores anything else. TRACE_OFF=1 turns it off.
 */
import { NextResponse } from 'next/server'
import { emitTrace, TRACE_HEADER, traceOff, validRequestId } from '@/lib/trace/core'

export const dynamic = 'force-dynamic'

const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 120
const bucket = { start: 0, n: 0 }

export async function POST(req: Request) {
  if (traceOff()) return new NextResponse(null, { status: 204 })
  const now = Date.now()
  if (now - bucket.start > WINDOW_MS) {
    bucket.start = now
    bucket.n = 0
  }
  bucket.n += 1
  if (bucket.n > MAX_PER_WINDOW) return new NextResponse(null, { status: 204 })
  try {
    const text = (await req.text()).slice(0, 4000)
    const body = JSON.parse(text || '{}') as Record<string, unknown>
    const kind = String(body.kind || 'error').slice(0, 40)
    emitTrace({
      src: 'browser',
      kind: 'error',
      name: `browser ${kind} ${String(body.page || '').slice(0, 80)}`,
      status: 'error',
      requestId: validRequestId(req.headers.get(TRACE_HEADER)),
      detail: String(body.message || ''),
      data: {
        page: String(body.page || '').slice(0, 200),
        stack: String(body.stack || ''),
        last_request_id: validRequestId(typeof body.last_request_id === 'string' ? body.last_request_id : null) || undefined,
        ua: (req.headers.get('user-agent') || '').slice(0, 160),
      },
    })
  } catch {
    /* malformed report: ignore */
  }
  return new NextResponse(null, { status: 204 })
}
