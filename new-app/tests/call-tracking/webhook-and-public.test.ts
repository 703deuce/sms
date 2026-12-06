import { generateKeyPairSync, sign } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctFetch = vi.fn()
vi.mock('@/lib/server/calltrack', () => ({ ctFetch: (...a: unknown[]) => ctFetch(...a) }))

import { POST as webhook } from '@/app/api/telnyx/call-tracking/route'
import { POST as sessionPost, OPTIONS } from '@/app/api/ct/session/route'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const raw32 = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
const body = JSON.stringify({ data: { id: 'e1', event_type: 'call.initiated', payload: { call_control_id: 'c1' } } })

function signed(ts: number, text = body, key = privateKey) {
  const sig = sign(null, Buffer.from(`${ts}|${text}`), key).toString('base64')
  return new Request('https://transovo.ai/api/telnyx/call-tracking', {
    method: 'POST',
    body: text,
    headers: { 'telnyx-signature-ed25519': sig, 'telnyx-timestamp': String(ts) },
  })
}

beforeEach(() => {
  ctFetch.mockReset()
  ctFetch.mockResolvedValue(Response.json({ ok: true }))
  process.env.TELNYX_PUBLIC_KEY = raw32
})

describe('Telnyx call tracking webhook', () => {
  const now = () => Math.floor(Date.now() / 1000)
  it('forwards a correctly signed event to the service', async () => {
    const r = await webhook(signed(now()))
    expect(r.status).toBe(200)
    expect(ctFetch).toHaveBeenCalledTimes(1)
    expect(ctFetch.mock.calls[0][0]).toBe('/v1/webhooks/telnyx-voice')
    expect((ctFetch.mock.calls[0][1] as { body: string }).body).toBe(body)
  })
  it('rejects a wrong signature, a tampered body and a stale timestamp', async () => {
    const other = generateKeyPairSync('ed25519').privateKey
    expect((await webhook(signed(now(), body, other))).status).toBe(401)
    const t = now()
    const req = signed(t)
    const tampered = new Request(req.url, { method: 'POST', body: body.replace('c1', 'c2'), headers: req.headers })
    expect((await webhook(tampered)).status).toBe(401)
    expect((await webhook(signed(now() - 3600))).status).toBe(401)
    expect(ctFetch).not.toHaveBeenCalled()
  })
  it('rejects everything when no public key is configured', async () => {
    delete process.env.TELNYX_PUBLIC_KEY
    expect((await webhook(signed(now()))).status).toBe(401)
  })
  it('answers 503 so Telnyx retries when the service is down', async () => {
    ctFetch.mockResolvedValue(Response.json({ error: 'down' }, { status: 502 }))
    expect((await webhook(signed(now()))).status).toBe(503)
  })
})

describe('public DNI endpoints', () => {
  const post = (origin: string) =>
    new Request('https://transovo.ai/api/ct/session', {
      method: 'POST',
      body: JSON.stringify({ key: 'ct_x' }),
      headers: { origin, 'content-type': 'text/plain', 'x-forwarded-for': '203.0.113.9', 'user-agent': 'ua' },
    })
  it('sets CORS only for the origin the service allows and hides allow_origin', async () => {
    ctFetch.mockResolvedValue(Response.json({ number: '+15715550101', allow_origin: 'https://www.acme.com' }))
    const r = await sessionPost(post('https://www.acme.com'))
    expect(r.headers.get('access-control-allow-origin')).toBe('https://www.acme.com')
    expect(await r.json()).toEqual({ number: '+15715550101' })
    const init = ctFetch.mock.calls[0][1] as { headers: Record<string, string> }
    expect(init.headers['x-ct-origin']).toBe('https://www.acme.com')
    expect(init.headers['x-ct-ip']).toBe('203.0.113.9')
  })
  it('gives no CORS header to an unregistered site', async () => {
    ctFetch.mockResolvedValue(Response.json({ error: 'this site is not registered for that key' }, { status: 403 }))
    const r = await sessionPost(post('https://evil.example'))
    expect(r.status).toBe(403)
    expect(r.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('answers the preflight and rejects bad bodies', async () => {
    expect(OPTIONS(new Request('https://transovo.ai/api/ct/session', { method: 'OPTIONS', headers: { origin: 'https://www.acme.com' } })).status).toBe(204)
    const bad = new Request('https://transovo.ai/api/ct/session', { method: 'POST', body: 'nope', headers: { origin: 'https://www.acme.com' } })
    expect((await sessionPost(bad)).status).toBe(400)
  })
})
