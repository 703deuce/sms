import 'server-only'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { decryptIntegrationSecret, encryptIntegrationSecret } from '@/lib/integrations/framework/secrets'

const PREFIX = 'enc:v1:'
const SLACK_PREFIX = 'senc:v1:'

function fallbackKey(): Buffer {
  const material =
    process.env.INTEGRATION_SECRET_KEY?.trim() ||
    process.env.AGENT_LAB_SECRET?.trim() ||
    process.env.AGENT_LAB_TOKEN?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'transovo-slack-dev-fallback-key'
  return createHash('sha256').update(`transovo-slack-v1:${material}`).digest()
}

/**
 * Encrypt a Slack secret at rest with AES-256-GCM.
 * Reuses the shared INTEGRATION_SECRET_KEY helper when configured, and always
 * encrypts with a server-derived AES-256-GCM key even if that env var is unset
 * so raw tokens are never stored in plaintext.
 */
export function encryptSlackSecret(plaintext: string): string {
  const trimmed = plaintext.trim()
  if (!trimmed) throw new Error('Secret value cannot be empty')
  if (trimmed.startsWith(PREFIX) || trimmed.startsWith(SLACK_PREFIX)) return trimmed

  if (process.env.INTEGRATION_SECRET_KEY?.trim()) {
    const enc = encryptIntegrationSecret(trimmed)
    if (enc && enc.startsWith(PREFIX)) return enc
  }

  const key = fallbackKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${SLACK_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`
}

export function decryptSlackSecret(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null
  if (ciphertext.startsWith(PREFIX)) {
    return decryptIntegrationSecret(ciphertext)
  }
  if (ciphertext.startsWith(SLACK_PREFIX)) {
    const body = ciphertext.slice(SLACK_PREFIX.length)
    const [ivHex, tagHex, dataHex] = body.split(':')
    if (!ivHex || !tagHex || !dataHex) throw new Error('Corrupt encrypted Slack secret')
    const decipher = createDecipheriv('aes-256-gcm', fallbackKey(), Buffer.from(ivHex, 'hex'))
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ])
    return dec.toString('utf8')
  }
  // Legacy plaintext fallback should never happen for new writes
  return ciphertext
}

/** Generate an opaque, URL-safe install ID for manual webhook URLs. */
export function generateSlackInstallId(): string {
  return `slk_${randomBytes(16).toString('base64url')}`
}

export type SlackOAuthState = {
  customerId: string
  nonce: string
  iat: number
  returnTo?: string
}

const STATE_MAX_AGE_MS = 10 * 60 * 1000

export function signSlackOAuthState(customerId: string, returnTo?: string): string {
  const payload: SlackOAuthState = {
    customerId,
    nonce: randomBytes(12).toString('base64url'),
    iat: Date.now(),
    ...(returnTo ? { returnTo } : {}),
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = createHmac('sha256', fallbackKey()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySlackOAuthState(state: string | null | undefined, nowMs = Date.now()): SlackOAuthState | null {
  if (!state) return null
  const dot = state.lastIndexOf('.')
  if (dot <= 0) return null
  const encoded = state.slice(0, dot)
  const sig = state.slice(dot + 1)
  if (!encoded || !sig) return null

  const expected = createHmac('sha256', fallbackKey()).update(encoded).digest('base64url')
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SlackOAuthState
    if (!parsed.customerId || typeof parsed.iat !== 'number') return null
    if (Math.abs(nowMs - parsed.iat) > STATE_MAX_AGE_MS) return null
    return parsed
  } catch {
    return null
  }
}

/** Scrub Slack tokens/secrets from any error text before logging or returning. */
export function redactSlackSecrets(text: string): string {
  return text
    .replace(/xox[bpoas]-[A-Za-z0-9-]+/g, '[REDACTED_SLACK_TOKEN]')
    .replace(/xapp-[A-Za-z0-9-]+/g, '[REDACTED_SLACK_APP_TOKEN]')
    .replace(/s?enc:v1:[0-9a-f:]+/gi, '[REDACTED_ENC_SECRET]')
}
