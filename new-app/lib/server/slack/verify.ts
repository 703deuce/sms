import { createHmac, timingSafeEqual } from 'node:crypto'

export const SLACK_MAX_TIMESTAMP_SKEW_SEC = 300

export type SlackVerifyInput = {
  rawBody: string
  timestamp: string | null | undefined
  signature: string | null | undefined
  signingSecret: string | null | undefined
  nowSec?: number
  maxSkewSec?: number
}

export type SlackVerifyResult =
  | { ok: true; timestampSec: number }
  | { ok: false; reason: 'missing_secret' | 'missing_headers' | 'invalid_timestamp' | 'stale_timestamp' | 'invalid_signature' }

/**
 * Verify Slack's HMAC-SHA256 request signature on the exact raw body before JSON/form parsing.
 * Spec: v0=HMAC_SHA256(signingSecret, "v0:" + X-Slack-Request-Timestamp + ":" + rawBody)
 * Rejects timestamps older/newer than maxSkewSec (default 300s = 5 minutes).
 */
export function verifySlackSignature(input: SlackVerifyInput): SlackVerifyResult {
  const secret = input.signingSecret?.trim()
  if (!secret) return { ok: false, reason: 'missing_secret' }

  const tsRaw = input.timestamp?.trim()
  const sigRaw = input.signature?.trim()
  if (!tsRaw || !sigRaw) return { ok: false, reason: 'missing_headers' }
  if (!/^[0-9]{9,12}$/.test(tsRaw)) return { ok: false, reason: 'invalid_timestamp' }

  const timestampSec = Number(tsRaw)
  if (!Number.isFinite(timestampSec)) return { ok: false, reason: 'invalid_timestamp' }

  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000)
  const maxSkewSec = input.maxSkewSec ?? SLACK_MAX_TIMESTAMP_SKEW_SEC
  if (Math.abs(nowSec - timestampSec) > maxSkewSec) {
    return { ok: false, reason: 'stale_timestamp' }
  }

  if (!sigRaw.startsWith('v0=')) return { ok: false, reason: 'invalid_signature' }

  const baseString = `v0:${tsRaw}:${input.rawBody}`
  const expected = `v0=${createHmac('sha256', secret).update(baseString, 'utf8').digest('hex')}`

  const actualBuf = Buffer.from(sigRaw, 'utf8')
  const expectedBuf = Buffer.from(expected, 'utf8')
  if (actualBuf.length !== expectedBuf.length) {
    return { ok: false, reason: 'invalid_signature' }
  }
  if (!timingSafeEqual(actualBuf, expectedBuf)) {
    return { ok: false, reason: 'invalid_signature' }
  }
  return { ok: true, timestampSec }
}

/** Build a valid Slack v0 HMAC signature (used in tests and live verification helpers). */
export function signSlackRequest(rawBody: string, signingSecret: string, timestampSec: number): string {
  const baseString = `v0:${timestampSec}:${rawBody}`
  return `v0=${createHmac('sha256', signingSecret).update(baseString, 'utf8').digest('hex')}`
}

export function extractSlackSignatureHeaders(request: Request): {
  timestamp: string | null
  signature: string | null
  retryNum: string | null
  retryReason: string | null
} {
  return {
    timestamp: request.headers.get('x-slack-request-timestamp'),
    signature: request.headers.get('x-slack-signature'),
    retryNum: request.headers.get('x-slack-retry-num'),
    retryReason: request.headers.get('x-slack-retry-reason'),
  }
}
