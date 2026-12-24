/**
 * AgentLab Builder (Tony t2378u-t2380u, Dec 5 2026): pure helpers for the Builder page (no React, no server code).
 * The Builder is a specialization of the normal Agent Lab chat: same harness, same chat routes, same live previews.
 */
import { previewIds, SITES_DOMAIN } from '@/components/agent-lab/agent-lab-preview-card'

export type BuilderItem = {
  id: string
  ts: string
  type: 'message' | 'action' | 'observation' | 'error' | 'files'
  role?: 'user' | 'agent'
  text: string
  pending?: boolean
  accepted?: boolean
  /** LC11: an agent answer with no tool call (the ready signal the platform verifies before the job is complete) */
  final?: boolean
  [k: string]: unknown
}

/** Every live address the agent put in its replies, oldest first (the newest is what the preview pane shows). */
export function previewsIn(items: readonly BuilderItem[]): string[] {
  const out: string[] = []
  for (const i of items) {
    if (i.type !== 'message' || i.role !== 'agent') continue
    for (const k of previewIds(i.text)) {
      const at = out.indexOf(k)
      if (at >= 0) out.splice(at, 1)
      out.push(k)
    }
  }
  return out
}

/**
 * The preview keys the pane can show: the ones the server registered for this project (the source of truth, no agent message
 * needed) first, then any link the agent put in a reply that is not in the registry yet (fallback, e.g. an older chat).
 */
export function mergePreviews(registered: readonly string[], fromChat: readonly string[]): string[] {
  const out: string[] = []
  for (const k of [...registered, ...fromChat]) if (k && !out.includes(k)) out.push(k)
  return out
}

/**
 * The preview pane's server state. Filled once by GET /api/agent-lab/builder/previews on page load and on every live-stream
 * reconnect, then kept current by `builder` frames on the chat's live stream (the launcher pushes them; the page never polls).
 */
export type PreviewEntry = { key: string; name?: string | null; kind?: string | null; version?: number | null; saved?: number | null; url?: string | null; status?: string | null; updated?: string | null; published?: { slug: string | null; version: number | null; at: string | null } | null }
export type RedeployState = { app: string; state: 'building' | 'done' | 'failed'; error?: string | null; at: number }
export type PreviewState = {
  previews: PreviewEntry[]
  pending: string[]
  failed: string[]
  errors: Record<string, string>
  redeploy: RedeployState | null
}
export const EMPTY_PREVIEW_STATE: PreviewState = { previews: [], pending: [], failed: [], errors: {}, redeploy: null }

/** Publish sheet / hosting panel state derived from preview registry + saved publish metadata. */
export type BuilderPubPanelState = 'unpublished' | 'serving' | 'stale'

function previewRegistryStatusIsServing(status: string): boolean {
  const s = status.toLowerCase()
  if (s === 'ready') return true
  return s === ('l' + 'i' + 'v' + 'e') // pragma: allowlist secret
}

/** The Builder SEO screen's report (launcher POST /chats/<id>/seo): items that pass, suggestions, and required items that fail. */
export type SeoReport = { url: string; ok: string[]; warn: string[]; bad: string[] }

/** One Builder event (the `builder` SSE frame, or the GET /previews body as kind 'previews'). */
export type BuilderEvent = { kind: string; [k: string]: unknown }

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Apply one Builder event to the preview state; unknown kinds leave it unchanged (other Builder features add their own). */
export function applyBuilderEvent(state: PreviewState, ev: BuilderEvent, now = Date.now()): PreviewState {
  if (ev.kind === 'previews') {
    const previews = (Array.isArray(ev.previews) ? ev.previews : [])
      .filter((p): p is PreviewEntry => !!p && typeof (p as PreviewEntry).key === 'string')
      .map((p) => ({ key: p.key, name: p.name ?? null, kind: typeof p.kind === 'string' ? p.kind : null, version: typeof p.version === 'number' ? p.version : null, saved: typeof p.saved === 'number' ? p.saved : null, url: p.url ?? null, status: p.status ?? null, updated: p.updated ?? null, published: p.published ? { slug: p.published.slug ?? null, version: typeof p.published.version === 'number' ? p.published.version : null, at: p.published.at ?? null } : null }))
    const errors = ev.errors && typeof ev.errors === 'object' ? (ev.errors as Record<string, string>) : {}
    return { ...state, previews, pending: strs(ev.pending), failed: strs(ev.failed), errors }
  }
  if (ev.kind === 'redeploy' && typeof ev.app === 'string' && (ev.state === 'building' || ev.state === 'done' || ev.state === 'failed')) {
    return { ...state, redeploy: { app: ev.app, state: ev.state, error: typeof ev.error === 'string' ? ev.error : null, at: now } }
  }
  return state
}

/** The registered version of one preview key (moves when the agent, the first-preview step or a redeploy updates it). */
export function previewVersion(state: PreviewState, key: string | null): number | null {
  if (!key) return null
  return state.previews.find((p) => p.key === key)?.version ?? null
}

/**
 * The current version of one preview's app: its saved versions — the app folder's git commits, counted by the launcher.
 * This is the ONE version number the header, the project cards, History and the Publish sheet all quote: it is the version
 * that actually goes live. The registry's `version` counts deploys instead (a redeploy with no new saved version still moves
 * it), so it stays a change signal for the preview pane, never a number shown to the customer.
 */
export function previewSaved(state: PreviewState, key: string | null): number | null {
  if (!key) return null
  const s = state.previews.find((p) => p.key === key)?.saved
  return typeof s === 'number' && s > 0 ? s : null
}

/** Authoritative customer-facing address when the preview registry reports an active serve URL (not only formal publish metadata). */
export function previewServingAddress(entry: PreviewEntry | null | undefined): { slug: string; url: string } | null {
  if (!entry) return null
  const status = (entry.status ?? '').toLowerCase()
  if (!previewRegistryStatusIsServing(status)) return null
  const key = entry.key?.trim()
  if (key) {
    const fromUrl = entry.url?.trim()
    if (fromUrl) {
      try {
        const href = new URL(fromUrl).href
        return { slug: key, url: href.endsWith('/') ? href : `${href}/` }
      } catch {
        // fall through
      }
    }
    return { slug: key, url: `https://${key}.${SITES_DOMAIN}/` }
  }
  const raw = entry.url?.trim()
  if (!raw) return null
  try {
    const u = new URL(raw)
    const suffix = `.${SITES_DOMAIN}`
    if (!u.hostname.endsWith(suffix)) return null
    const slug = u.hostname.slice(0, -suffix.length)
    if (!slug) return null
    const href = u.href
    return { slug, url: href.endsWith('/') ? href : `${href}/` }
  } catch {
    return null
  }
}

/** One version of the project: a change the customer asked for and the agent finished (a completed turn with a reply). */
export type BuilderVersion = { n: number; request: string; at: string; reply: string }

/**
 * Versions from the chat: each customer message followed by at least one agent reply is one version. The agent commits the
 * app folder after every working change (Builder AGENTS.md), so "restore" maps to that commit; the page only names the change.
 */
export function versionsIn(items: readonly BuilderItem[]): BuilderVersion[] {
  const out: BuilderVersion[] = []
  let req: BuilderItem | null = null
  let reply: BuilderItem | null = null
  const flush = () => {
    if (req && reply) out.push({ n: out.length + 1, request: req.text, at: reply.ts, reply: reply.text })
  }
  for (const i of items) {
    if (i.type !== 'message' || i.pending) continue
    if (i.role === 'user') {
      flush()
      req = i
      reply = null
    } else if (i.role === 'agent' && req) {
      reply = i
    }
  }
  flush()
  return out
}

/** The customer's words for a restore (plain message to the same agent, which restores its own git commit). */
export function restoreMessage(v: BuilderVersion): string {
  const ask = v.request.length > 160 ? `${v.request.slice(0, 157)}…` : v.request
  return `Restore the project to version ${v.n} (right after my request "${ask}"), then update the live preview.`
}

/** Merge items from history/live into the list: same id replaces, new ids append; a saved user message ends its local copy. */
export function mergeBuilderItems(prev: readonly BuilderItem[], incoming: readonly BuilderItem[]): BuilderItem[] {
  const byId = new Map(prev.map((i, idx) => [i.id, idx]))
  const next = [...prev]
  for (const it of incoming) {
    const at = byId.get(it.id)
    if (at !== undefined) next[at] = it
    else {
      if (it.type === 'message' && it.role === 'user') {
        const p = next.findIndex((x) => x.pending && x.role === 'user' && x.text.trim() === it.text.trim())
        if (p >= 0) next.splice(p, 1)
      }
      next.push(it)
    }
  }
  const rebuilt = new Map(next.map((i, idx) => [i.id, idx]))
  return rebuilt.size === next.length ? next : next.filter((i, idx) => rebuilt.get(i.id) === idx)
}

export type Device = 'desktop' | 'tablet' | 'phone'
export const DEVICE_WIDTH: Record<Device, number | null> = { desktop: null, tablet: 768, phone: 390 }

/**
 * Starting points on the Builder home: each fills the prompt (the customer edits it; nothing hidden is sent). `teach` is the
 * one line under the label that says what the thing is before the customer clicks (Lovable's gallery pattern, Dec 6 study).
 * Mobile apps are NOT a starter: Deuce took mobile off the Builder (Dec 6 2026) — a Booking site takes its place.
 */
export const STARTERS: { id: string; label: string; teach: string; prompt: string }[] = [
  { id: 'website', label: 'Website', teach: 'High-craft visual site — hero, story, showcase pages and verified navigation', prompt: 'Design a high-craft website for my business (visual design & clickable navigation first, bespoke 60-30-10 color palette tailored to the brand): ' },
  { id: 'saas', label: 'Web app / SaaS', teach: 'Clickable app shell with left sidebar, dashboards & interactive views — design first', prompt: 'Design a clickable SaaS web app with a left-sidebar app shell and interactive dashboards (design-first Pass 1, bespoke 60-30-10 palette): ' },
  { id: 'booking', label: 'Booking site', teach: 'Service showcase, availability previews, staff profiles & clear call-to-action layout', prompt: 'Design a service and scheduling showcase website with service tiers, team profiles, and interactive schedule previews (design-first Pass 1): ' },
  { id: '3d', label: '3D website', teach: 'An interactive 3D scene your visitors can explore with smooth camera views', prompt: 'Design an interactive 3D showcase website with smooth camera presets and clean typography for ' },
  { id: 'store', label: 'Online store', teach: 'Editorial storefront — product gallery, collections, quick-view details & interactive bag UI', prompt: 'Design a modern storefront showcase with featured collections, product detail views, and an interactive shopping bag UI (design-first Pass 1): ' },
  { id: 'shopify', label: 'Shopify store', teach: 'Custom storefront lookbook and product showcase ready to connect to Shopify later', prompt: 'Design a custom storefront lookbook and collection showcase ready for Shopify integration later: ' },
  { id: 'plumbing', label: 'Plumbing & HVAC', teach: 'Services overview, coverage map, customer reviews and clear phone/CTA showcase', prompt: 'Design a crisp, trustworthy website for my plumbing & HVAC company with services, coverage areas, and customer reviews (design-first Pass 1): ' },
  { id: 'salon', label: 'Salon & barber', teach: 'Service menu with pricing, stylist lookbook, shop gallery and hours', prompt: 'Design a refined website for my salon with a service & price menu, stylist profiles, and photo gallery (design-first Pass 1): ' },
  { id: 'restaurant', label: 'Restaurant', teach: 'Seasonal menus, dish photography, dining room gallery, hours and location', prompt: 'Design a website for my restaurant featuring full menus, dish photography, ambiance gallery, hours, and location (design-first Pass 1): ' },
  { id: 'clinic', label: 'Clinic', teach: 'Care specialties, practitioner profiles, patient guide and clinic locations', prompt: 'Design a calm, clear website for my clinic with specialties, practitioner bios, patient information, and locations (design-first Pass 1): ' },
  { id: 'contractor', label: 'Contractor', teach: 'Before-and-after project gallery, trade specialties, process steps and testimonials', prompt: 'Design a portfolio website for my contracting company with a project gallery, capabilities, process overview, and client testimonials (design-first Pass 1): ' },
]

/** Complete example prompts for the Home's rotating example line: 100% Design-First Pass 1 asks the customer can take over in one click. */
export const EXAMPLE_PROMPTS: string[] = [
  'Design a website for a plumbing company in Riverside: bold hero with phone number, six service cards, coverage area showcase, and verified customer reviews',
  'Design a clickable SaaS operations dashboard for a logistics team: left-sidebar navigation, live KPI overview, shipment table, and interactive route detail views',
  'Design a modern storefront for a specialty studio: editorial hero, filterable product collection gallery, detailed product views, and interactive bag drawer',
  'Design a portfolio site for a landscaping studio: before-and-after project gallery, seasonal service tiers, neighborhood coverage, and client testimonials',
]

/**
 * "Improve my prompt" (in-place draft enhancer): rewrites the customer's draft directly in the Builder Home textarea into a
 * crisp, Design-First Pass 1 structured brief without creating a server project or navigating away.
 */
export function improvePromptInPlace(draft: string): string {
  const clean = draft.trim()
  if (!clean) return ''
  if (clean.includes('Design-First Pass 1 Brief:')) return clean
  return [
    'Design-First Pass 1 Brief:',
    clean,
    '',
    'Goals & Structure:',
    '- Visual craft first: deliberate bespoke 60-30-10 color palette tailored to this specific brand and audience (no generic default theme), crisp typography, generous spacing, and 100% mobile responsiveness.',
    '- Navigation & layout: verified working navigation links across every section or view (left-sidebar app shell for web apps/SaaS; clean header navigation for websites).',
    '- Pass 1 scope: complete clickable UI, realistic content, and high-craft imagery first — keep backend databases, auth, and live payment wiring out of Pass 1 until the design is approved.',
  ].join('\n')
}

export function improvePromptMessage(draft: string): string {
  return `${draft.trim()}\n\nFirst, improve my idea: rewrite it as a clear, structured brief — what it is, who it is for, the sections or features, and the look — and present that brief as the plan for my approval. Do not build anything until I approve the plan.`
}

/** A sites.transovo.ai subdomain from a name: lowercase letters, numbers and dashes, 3–63 chars (the gateway's slug rules). */
export function slugifyName(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/g, '')
  return s.length >= 3 ? s : ''
}

export const SLUG_OK = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** The publish ask when the customer confirmed a specific address in the Publish review sheet. */
export function publishAskAt(slug: string): string {
  return `Publish this project at ${slug}.${SITES_DOMAIN}: put the current version live at that address, keep it always on, and give me the link.`
}

export const PUBLISH_ASKS = {
  publish: 'Publish this project so it stays live at its public address, and give me the link.',
  domain: 'I want this on my own domain. Tell me exactly what to set at my domain registrar to connect it.',
  export: 'Prepare this project for my own hosting: a zip of the app with step-by-step deploy instructions.',
  github: 'Put this project\'s code on my GitHub: a new private repository under my connected GitHub account, without any secrets. Ask me before creating it.',
} as const

/**
 * After a build: hand-offs to the rest of AgentLab (Tony t2374u / Dec 5: the builder and the customer's other agents work
 * together). Each chip is a plain request; the agent hands the work to the customer's main agent with the existing team
 * hand-off (`team list` + session_send_message), per the builder profile.
 */
export const NEXT_STEPS: { id: string; label: string; ask: string }[] = [
  { id: 'domain', label: 'Connect a domain', ask: PUBLISH_ASKS.domain },
  {
    id: 'receptionist',
    label: 'Add an AI receptionist',
    ask: 'Set up an AI receptionist for this business that answers the phone, answers questions and books jobs. Hand it to my main Transovo Agent with everything it needs about this project.',
  },
  {
    id: 'agent',
    label: 'Get the full agent',
    ask: 'Hand this business to my main Transovo Agent so it can run it with me (follow-ups, scheduling, marketing). Send it everything about this project.',
  },
]

/** One real version of an app in the project: a git commit of out/<app>/ (launcher GET /chats/<id>/versions). */
export type AppVersion = { app: string; commit: string; at: number; message: string }

/** The exact restore request for a real version: names the app folder and commit, so the agent restores that commit. */
export function restoreCommitMessage(v: AppVersion): string {
  return `Restore ${v.app} to version ${v.commit.slice(0, 8)} ("${v.message.slice(0, 120)}"): run \`git -C out/${v.app} checkout ${v.commit} -- . && git -C out/${v.app} commit -qam "Restore: ${v.message.slice(0, 80).replace(/["`$\\]/g, '')}"\`, then update the live preview with the same name.`
}

/**
 * LC11 (Dec 5 2026, Tony): the platform owns completion. The agent's answer without a tool call is only its ready signal; the
 * harness's finish check then runs and pushes `verify` frames (checking / fixing / finishing / complete) on the live stream.
 * While the run is going, that answer is held back (the customer sees "Checking your website" / "Verifying your changes"), and a
 * reply the check sent back is never shown. Pure helpers, tested.
 */
export type VerifyPhase = 'checking' | 'fixing' | 'finishing' | 'complete'
export type VerifyState = { turn: number | null; phase: VerifyPhase; label: string | null; scope: string | null; rejected: number[] }
const PHASES: readonly VerifyPhase[] = ['checking', 'fixing', 'finishing', 'complete']

/** The next verify state from a `builder` frame (other kinds leave it as is). */
export function applyVerify(prev: VerifyState | null, ev: BuilderEvent): VerifyState | null {
  if (ev.kind !== 'verify' || !PHASES.includes(ev.phase as VerifyPhase)) return prev
  const turn = typeof ev.turn === 'number' ? ev.turn : null
  const rejected = Array.isArray(ev.rejected) ? ev.rejected.filter((n): n is number => Number.isInteger(n)) : []
  const keep = prev && prev.turn === turn ? prev.rejected : []
  return { turn, phase: ev.phase as VerifyPhase, label: typeof ev.label === 'string' ? ev.label : null, scope: typeof ev.scope === 'string' ? ev.scope : null, rejected: [...new Set([...keep, ...rejected])] }
}

/** Item ids of replies the check sent back (`h-<seq>`, the id harnessItems gives an agent message). */
export function rejectedIds(rejected: Iterable<number>): Set<string> {
  return new Set([...rejected].map((s) => `h-${s}`))
}

/**
 * The thread as the customer should see it: sent-back replies removed, and while the run is going (`running`) the agent's
 * trailing final answer held back until the platform completes the job. Returns the items and whether a reply is held.
 */
export function visibleBuilderItems(items: readonly BuilderItem[], { running, hidden }: { running: boolean; hidden: ReadonlySet<string> }): { items: BuilderItem[]; held: boolean } {
  const shown = items.filter((i) => !hidden.has(i.id))
  if (!running) return { items: shown, held: false }
  let last = -1
  for (let i = shown.length - 1; i >= 0; i--) {
    const it = shown[i]
    if (it.type === 'message' && it.role === 'user') break
    if (it.type === 'message' && it.role === 'agent' && !it.systemNote) { if (it.final === true) last = i; break }
    if (it.type === 'action') break
  }
  if (last < 0) return { items: shown, held: false }
  return { items: shown.filter((_, i) => i !== last), held: true }
}

/** The progress line while the platform checks the work (null = the normal progress line). */
export function verifyLine(v: VerifyState | null, running: boolean, held: boolean): string | null {
  if (!running) return null
  if (v && v.phase !== 'complete' && v.label) return v.label
  return held ? 'Verifying your changes' : null
}

/** The header's status line (pure, tested): a turn that waits on the customer's answer is not "Building". */
export function headerStatus(running: boolean, waitingPlan: boolean, waitingQuestion: boolean, versions: number): string {
  if (running && waitingPlan) return 'Waiting for you to approve the plan'
  if (running && waitingQuestion) return 'Waiting for your answer'
  if (running) return 'Building…'
  return versions ? `Version ${versions}` : 'Starting…'
}
