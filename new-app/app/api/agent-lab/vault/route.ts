import { AgentLabError, agentLabErrorResponse, agentLabFetch, agentLabJson } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/**
 * Agent Lab vault: the agent server's encrypted secrets store (OpenHands FileSecretsStore, encrypted with its
 * OH_SECRET_KEY). Values are write-only from here: this route lists names and descriptions, adds or replaces a
 * value, and deletes; it never returns, logs or echoes a value. Conversations receive vault entries as lazy
 * LookupSecret references, so MCP servers can use `${NAME}` without the value passing through the page.
 *
 * Credentials are stored by KIND, shaped the way the agent's flows expect (the panel makes the customer pick
 * the type first; nobody has to know the naming conventions):
 *  - api:   one entry `NAME` — used by the agent via vault-call; the entry's description carries the API host
 *           the key may be sent to.
 *  - login: `LOGIN_<HOST>_USER` / `_PASS` / optional `_TOTP` — typed into sites by the sign-in flow (vaultd).
 *  - card:  `CARD_<LABEL>_NUMBER` / `_EXP` / `_CVC` (+ optional `_NAME` / `_ZIP` / `_LIMIT`) — used only by
 *           the checkout flow after the customer's approval. Lists show brand + last 4 only, derived here.
 * The legacy `{ name, value, description }` POST still works for a plain key.
 */
const NAME = /^[A-Z][A-Z0-9_]{1,63}$/
const MAX_VALUE = 20_000

type SecretsList = { secrets?: { name: string; description?: string | null }[] }
type SecretRow = { name: string; description: string }

async function listSecrets(): Promise<SecretRow[]> {
  const data = await agentLabJson<SecretsList>('/api/settings/secrets')
  return (data.secrets ?? []).map((s) => ({ name: s.name, description: s.description ?? '' }))
}

async function putSecret(name: string, value: string, description: string): Promise<void> {
  const res = await agentLabFetch('/api/settings/secrets', {
    method: 'PUT',
    body: JSON.stringify({ name, value, description: description || null }),
  })
  // never forward the server's error body: a validation error can echo the submitted value
  if (!res.ok) throw new AgentLabError(`Could not save the secret (agent server ${res.status})`, res.status >= 500 ? 502 : 400)
}

async function deleteSecret(name: string): Promise<boolean> {
  const res = await agentLabFetch(`/api/settings/secrets/${encodeURIComponent(name)}`, { method: 'DELETE' })
  if (res.status === 404) return false
  if (!res.ok) throw new AgentLabError(`Delete failed (agent server ${res.status})`, 502)
  return true
}

/** Read one value server-side. Used ONLY to derive display facts (card brand/last 4); the value never leaves. */
async function readSecretValue(name: string): Promise<string | null> {
  const res = await agentLabFetch(`/api/settings/secrets/${encodeURIComponent(name)}`)
  if (!res.ok) return null
  return (await res.text()).trim()
}

/** Customer-typed label/site -> the store's key shape (same rule as vaultd.norm). */
function normKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

function hostsOf(description: string): string[] {
  const out = new Set<string>()
  for (const m of description.matchAll(/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(?::\d{1,5})?/gi)) out.add(m[1].toLowerCase())
  return [...out]
}

function brandOf(num: string): { brand: string; last4: string } {
  const d = num.replace(/\D/g, '')
  const last4 = d.slice(-4)
  if (d.startsWith('4')) return { brand: 'Visa', last4 }
  if (/^(5[1-5]|2[2-7])/.test(d)) return { brand: 'Mastercard', last4 }
  if (/^3[47]/.test(d)) return { brand: 'Amex', last4 }
  if (/^(60|65)/.test(d)) return { brand: 'Discover', last4 }
  return { brand: 'Card', last4 }
}

type VaultItem =
  | { kind: 'api'; name: string; description: string; hosts: string[] }
  | { kind: 'login'; id: string; site: string; fields: string[] }
  | { kind: 'card'; id: string; label: string; brand: string | null; last4: string | null; limit: string | null; fields: string[] }
  | { kind: 'other'; name: string; description: string }

async function groupedItems(rows: SecretRow[]): Promise<VaultItem[]> {
  const items: VaultItem[] = []
  const cards = new Map<string, { fields: string[]; numberName: string | null; limitName: string | null }>()
  const logins = new Map<string, { fields: string[]; site: string }>()
  for (const row of rows) {
    const card = row.name.match(/^CARD_([A-Z0-9_]+?)_(NUMBER|EXP|CVC|NAME|ZIP|LIMIT)$/)
    if (card) {
      const g = cards.get(card[1]) ?? { fields: [], numberName: null, limitName: null }
      g.fields.push(card[2].toLowerCase())
      if (card[2] === 'NUMBER') g.numberName = row.name
      if (card[2] === 'LIMIT') g.limitName = row.name
      cards.set(card[1], g)
      continue
    }
    const login = row.name.match(/^LOGIN_([A-Z0-9_]+)_(USER|PASS|TOTP)$/)
    if (login) {
      const g = logins.get(login[1]) ?? { fields: [], site: login[1] }
      g.fields.push(login[2].toLowerCase())
      const siteMatch = row.description.match(/ for (.+)$/)
      if (siteMatch) g.site = siteMatch[1]
      logins.set(login[1], g)
      continue
    }
    if (row.name.startsWith('SITES_')) {
      items.push({ kind: 'other', name: row.name, description: row.description })
      continue
    }
    items.push({ kind: 'api', name: row.name, description: row.description, hosts: hostsOf(row.description) })
  }
  for (const [label, g] of cards) {
    let brand: string | null = null
    let last4: string | null = null
    if (g.numberName) {
      const value = await readSecretValue(g.numberName).catch(() => null)
      if (value) ({ brand, last4 } = brandOf(value))
    }
    const limit = g.limitName ? await readSecretValue(g.limitName).catch(() => null) : null
    items.push({ kind: 'card', id: label, label, brand, last4, limit, fields: g.fields.sort() })
  }
  for (const [id, g] of logins) items.push({ kind: 'login', id, site: g.site, fields: g.fields.sort() })
  return items
}

export async function GET() {
  try {
    const secrets = await listSecrets()
    const items = await groupedItems(secrets)
    return Response.json({ secrets, items })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

function bad(error: string): Response {
  return Response.json({ error }, { status: 400 })
}

function str(body: Record<string, unknown>, key: string): string {
  return typeof body[key] === 'string' ? (body[key] as string).trim() : ''
}

/** Add or replace a credential. Kind-shaped bodies preferred; legacy `{ name, value, description }` still works. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const kind = typeof body.kind === 'string' ? body.kind : ''

    if (kind === 'login') {
      const site = str(body, 'site')
      const username = str(body, 'username')
      const password = typeof body.password === 'string' ? body.password : ''
      const totp = str(body, 'totp')
      const key = normKey(site)
      if (!key) return bad('Website is required (for example github.com)')
      if (!username) return bad('Username or email is required')
      if (!password) return bad('Password is required')
      if (password.length > MAX_VALUE || username.length > MAX_VALUE) return bad('Value is too long')
      const written = [`LOGIN_${key}_USER`, `LOGIN_${key}_PASS`]
      await putSecret(written[0], username, `Login username for ${site}`)
      await putSecret(written[1], password, `Login password for ${site}`)
      if (totp) {
        await putSecret(`LOGIN_${key}_TOTP`, totp, `Login 2FA seed for ${site}`)
        written.push(`LOGIN_${key}_TOTP`)
      }
      return Response.json({ ok: true, kind, names: written })
    }

    if (kind === 'card') {
      const labelRaw = str(body, 'label')
      const label = normKey(labelRaw)
      const digits = str(body, 'number').replace(/\D/g, '')
      const exp = str(body, 'exp').replace(/\s/g, '')
      const cvc = str(body, 'cvc').replace(/\D/g, '')
      if (!label) return bad('Give the card a label (for example Main)')
      if (!/^\d{12,19}$/.test(digits)) return bad('Card number looks incomplete')
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp)) return bad('Expiry must be MM/YY')
      if (!/^\d{3,4}$/.test(cvc)) return bad('Security code must be 3-4 digits')
      const base = `CARD_${label}`
      const written = [`${base}_NUMBER`, `${base}_EXP`, `${base}_CVC`]
      await putSecret(written[0], digits, `Card number for ${labelRaw}`)
      await putSecret(written[1], exp, `Card expiry for ${labelRaw}`)
      await putSecret(written[2], cvc, `Card security code for ${labelRaw}`)
      const cardName = str(body, 'cardName')
      const zip = str(body, 'zip')
      const limit = str(body, 'limit')
      if (cardName) {
        await putSecret(`${base}_NAME`, cardName, `Name on card for ${labelRaw}`)
        written.push(`${base}_NAME`)
      }
      if (zip) {
        await putSecret(`${base}_ZIP`, zip, `Card billing ZIP for ${labelRaw}`)
        written.push(`${base}_ZIP`)
      }
      if (limit) {
        if (!/^\d+(\.\d{1,2})?$/.test(limit)) return bad('Spend limit must be an amount (for example 250)')
        await putSecret(`${base}_LIMIT`, limit, `Card spend limit for ${labelRaw}`)
        written.push(`${base}_LIMIT`)
      }
      return Response.json({ ok: true, kind, names: written })
    }

    // kind 'api' or the legacy plain-key body
    const name = str(body, 'name').toUpperCase()
    const value = typeof body.value === 'string' ? body.value.trim() : ''
    if (!NAME.test(name)) return bad('Name must be UPPER_SNAKE_CASE (letters, digits, _), 2-64 chars')
    if (!value) return bad('Value is required')
    if (value.length > MAX_VALUE) return bad('Value is too long')
    let description = str(body, 'description').slice(0, 300)
    if (kind === 'api') {
      const host = str(body, 'host').replace(/^https?:\/\//, '').split('/')[0]
      const note = str(body, 'note').slice(0, 200)
      description = [note, host ? `API host: ${host}` : ''].filter(Boolean).join(' · ').slice(0, 300)
    }
    await putSecret(name, value, description)
    return Response.json({ ok: true, name })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Delete one entry (`?name=NAME`) or a whole card/login group (`?kind=card|login&id=LABEL`). */
export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url)
    const kind = url.searchParams.get('kind') ?? ''
    const id = normKey(url.searchParams.get('id') ?? '')
    if ((kind === 'card' || kind === 'login') && id) {
      const rows = await listSecrets()
      const prefix = kind === 'card' ? `CARD_${id}_` : `LOGIN_${id}_`
      const names = rows.map((r) => r.name).filter((n) => n.startsWith(prefix))
      if (!names.length) return Response.json({ error: 'Nothing stored with that label' }, { status: 404 })
      const deleted: string[] = []
      for (const n of names) if (await deleteSecret(n)) deleted.push(n)
      return Response.json({ ok: true, deleted })
    }
    const name = (url.searchParams.get('name') ?? '').trim()
    if (!NAME.test(name)) return Response.json({ error: 'Invalid name' }, { status: 400 })
    const res = await agentLabFetch(`/api/settings/secrets/${encodeURIComponent(name)}`, { method: 'DELETE' })
    if (!res.ok) throw new AgentLabError(res.status === 404 ? 'No secret with that name' : `Delete failed (agent server ${res.status})`, res.status === 404 ? 404 : 502)
    return Response.json({ ok: true })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
