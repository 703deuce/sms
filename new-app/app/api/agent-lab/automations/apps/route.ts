import catalog from '@/lib/agent-lab/connections-catalog.json'
import { automationsFetch } from '@/lib/server/automations'

export const dynamic = 'force-dynamic'

type App = { slug: string; name: string; description?: string; categories?: string[]; connect: string; logo?: string }
type TrigInfo = { count: number; instant: number }

const ALL = (catalog as { apps: App[] }).apps.filter((a) => !['composio', 'test_app'].includes(a.slug))
/** Familiar apps first when nobody has searched yet. */
const POPULAR = ['gmail', 'slack', 'googlesheets', 'hubspot', 'googlecalendar', 'metaads', 'facebook', 'notion', 'airtable', 'stripe', 'shopify', 'github', 'salesforce', 'trello', 'asana', 'calendly', 'typeform', 'mailchimp', 'twilio', 'zoom', 'openai', 'googledrive', 'dropbox', 'quickbooks', 'jira', 'linear', 'discord', 'telegram', 'whatsapp', 'instagram', 'linkedin', 'youtube', 'zendesk', 'intercom', 'clickup', 'monday', 'outlook', 'googledocs', 'docusign', 'microsoft']
const RANK = new Map(POPULAR.map((s, i) => [s, i]))

let index: { at: number; map: Record<string, TrigInfo> } | null = null
let loading: Promise<void> | null = null
/** Which apps have triggers (and which are instant). One cached call to the service; the directory never waits more than a moment for it. */
async function triggerIndex(): Promise<Record<string, TrigInfo> | null> {
  if (index && Date.now() - index.at < 6 * 3600_000) return index.map
  if (!loading) {
    loading = (async () => {
      try {
        const r = await automationsFetch('/v1/composio/trigger-index', { timeoutMs: 60_000 })
        if (r.ok) index = { at: Date.now(), map: ((await r.json()) as { toolkits: Record<string, TrigInfo> }).toolkits ?? {} }
      } catch {
        /* try again on the next request */
      } finally {
        loading = null
      }
    })()
  }
  await Promise.race([loading, new Promise((res) => setTimeout(res, 4000))])
  return index?.map ?? null
}

const pretty = (c: string) => c.replace(/\b\w/g, (m) => m.toUpperCase()).replace(/\bAi\b/g, 'AI').replace(/\bCrm\b/g, 'CRM').replace(/\bSms\b/g, 'SMS')

/**
 * The app directory feed. Every app the customer can connect (the Composio catalog the Connections page lists).
 * q = search, category = one category, triggers=1 = only apps with triggers, slugs = restrict to these (e.g. connected),
 * pin = float these to the top, offset/limit = paging, facets=1 = category counts for the current search.
 */
export async function GET(req: Request) {
  const u = new URL(req.url)
  const q = (u.searchParams.get('q') ?? '').trim().toLowerCase()
  const category = (u.searchParams.get('category') ?? '').trim().toLowerCase()
  const only = (u.searchParams.get('triggers') ?? '') === '1'
  const split = (k: string) => (u.searchParams.get(k) ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  const slugs = split('slugs')
  const pin = new Set(split('pin'))
  const limit = Math.min(Number(u.searchParams.get('limit') ?? 48) || 48, 200)
  const offset = Math.max(Number(u.searchParams.get('offset') ?? 0) || 0, 0)
  const trig = await triggerIndex()

  let base = ALL
  if (slugs.length) {
    const set = new Set(slugs)
    base = base.filter((a) => set.has(a.slug.toLowerCase()))
  }
  if (only && trig) base = base.filter((a) => (trig[a.slug.toLowerCase()]?.count ?? 0) > 0)
  let ranked: App[]
  if (q) {
    ranked = base
      .map((a) => {
        const n = a.name.toLowerCase(), s = a.slug.toLowerCase()
        const score = n.startsWith(q) ? 0 : s.startsWith(q) ? 1 : n.includes(q) || s.includes(q) ? 2 : (a.categories ?? []).some((c) => c.toLowerCase().includes(q)) ? 3 : (a.description ?? '').toLowerCase().includes(q) ? 4 : 9
        return { a, score }
      })
      .filter((x) => x.score < 9)
      .sort((x, y) => x.score - y.score || (RANK.get(x.a.slug) ?? 999) - (RANK.get(y.a.slug) ?? 999) || x.a.name.localeCompare(y.a.name))
      .map((x) => x.a)
  } else {
    ranked = [...base].sort((x, y) => {
      const px = pin.has(x.slug.toLowerCase()) ? 0 : 1, py = pin.has(y.slug.toLowerCase()) ? 0 : 1
      return px - py || (RANK.get(x.slug) ?? 999) - (RANK.get(y.slug) ?? 999) || ((trig?.[y.slug.toLowerCase()]?.instant ?? 0) > 0 ? 1 : 0) - ((trig?.[x.slug.toLowerCase()]?.instant ?? 0) > 0 ? 1 : 0) || x.name.localeCompare(y.name)
    })
  }
  const facets = u.searchParams.get('facets') === '1'
    ? (() => {
        const m = new Map<string, number>()
        for (const a of ranked) for (const c of new Set(a.categories ?? [])) m.set(c, (m.get(c) ?? 0) + 1)
        return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([category, count]) => ({ category, label: pretty(category), count }))
      })()
    : undefined
  const filtered = category ? ranked.filter((a) => (a.categories ?? []).some((c) => c.toLowerCase() === category)) : ranked
  const items = filtered.slice(offset, offset + limit).map((a) => {
    const t = trig?.[a.slug.toLowerCase()]
    return {
      slug: a.slug, name: a.name, description: a.description ?? '', categories: a.categories ?? [], connect: a.connect,
      triggers: t?.count ?? 0, instant: (t?.instant ?? 0) > 0,
    }
  })
  return Response.json({ total: filtered.length, items, facets, triggers_ready: !!trig })
}
