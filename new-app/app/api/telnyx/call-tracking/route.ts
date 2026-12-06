import { createPublicKey, verify } from 'node:crypto'
import { ctFetch } from '@/lib/server/calltrack'

export const dynamic = 'force-dynamic'

/**
 * Telnyx Call Control webhook for the "Transovo Call Tracking" application.
 * Ed25519 signature over "{telnyx-timestamp}|{raw body}" (headers telnyx-signature-ed25519 + telnyx-timestamp, account
 * public key TELNYX_PUBLIC_KEY), verified on the exact raw bytes with a 5 minute replay window, same as the messaging
 * webhook. The call tracking service then dedupes by event id and runs the call state machine.
 */
const REPLAY_WINDOW_S = 300
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function verifyTelnyx(raw: Buffer, sigB64: string | null, ts: string | null): string | null {
  const pk = process.env.TELNYX_PUBLIC_KEY?.trim()
  if (!pk) return 'TELNYX_PUBLIC_KEY not configured'
  if (!sigB64 || !ts) return 'missing signature headers'
  const t = Number(ts)
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > REPLAY_WINDOW_S) return 'timestamp outside replay window'
  try {
    const raw32 = Buffer.from(pk, 'base64')
    if (raw32.length !== 32) return 'public key must be 32 bytes'
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, raw32]), format: 'der', type: 'spki' })
    const msg = Buffer.concat([Buffer.from(`${ts}|`), raw])
    return verify(null, msg, key, Buffer.from(sigB64, 'base64')) ? null : 'signature mismatch'
  } catch {
    return 'signature check failed'
  }
}

export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer())
  const bad = verifyTelnyx(raw, req.headers.get('telnyx-signature-ed25519'), req.headers.get('telnyx-timestamp'))
  if (bad) {
    console.warn(`[telnyx call-tracking] rejected webhook: ${bad}`)
    return Response.json({ error: 'invalid signature' }, { status: 401 })
  }
  const r = await ctFetch('/v1/webhooks/telnyx-voice', {
    method: 'POST',
    body: raw.toString('utf8'),
    headers: { 'Content-Type': 'application/json', 'X-Transovo-Verified': 'ed25519' },
    timeoutMs: 8_000,
  })
  if (!r.ok) {
    console.warn(`[telnyx call-tracking] service returned ${r.status}`)
    return Response.json({ error: 'Call tracking service unavailable' }, { status: 503 })
  }
  return Response.json({ ok: true })
}
