/**
 * AgentLab Builder (Tony t2378u-t2380u, Dec 5 2026): pure helpers for the Builder page (no React, no server code).
 * The Builder is a specialization of the normal Agent Lab chat: same harness, same chat routes, same live previews.
 */
import { previewIds } from '@/components/agent-lab/agent-lab-preview-card'

export type BuilderItem = {
  id: string
  ts: string
  type: 'message' | 'action' | 'observation' | 'error' | 'files'
  role?: 'user' | 'agent'
  text: string
  pending?: boolean
  accepted?: boolean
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

/** Starting points on the Builder home: each fills the prompt (the customer edits it; nothing hidden is sent). */
export const STARTERS: { id: string; label: string; prompt: string }[] = [
  { id: 'website', label: 'Website', prompt: 'Build me a website for my business: ' },
  { id: 'saas', label: 'Web app / SaaS', prompt: 'Build me a web app where people can sign up and ' },
  { id: 'mobile', label: 'Mobile app', prompt: 'Build me a phone app that ' },
  { id: '3d', label: '3D website', prompt: 'Build me an interactive 3D website for ' },
  { id: 'store', label: 'Online store', prompt: 'Build me an online store that sells ' },
  { id: 'shopify', label: 'Shopify store', prompt: 'Connect to my Shopify store and build me a storefront for ' },
]

/**
 * Publish menu. "Ours" = AgentLab hosting (we host it at <name>.sites.transovo.ai). "Theirs" = export + deploy to their own
 * host; each provider link is an affiliate slot (Tony t2378u). Until real affiliate links are set, the plain sign-up page is used.
 */
export const HOSTING_PARTNERS: { id: string; name: string; url: string }[] = [
  { id: 'hostinger', name: 'Hostinger', url: process.env.NEXT_PUBLIC_BUILDER_AFF_HOSTINGER || 'https://www.hostinger.com/' },
  { id: 'bluehost', name: 'Bluehost', url: process.env.NEXT_PUBLIC_BUILDER_AFF_BLUEHOST || 'https://www.bluehost.com/' },
  { id: 'vercel', name: 'Vercel', url: process.env.NEXT_PUBLIC_BUILDER_AFF_VERCEL || 'https://vercel.com/' },
  { id: 'netlify', name: 'Netlify', url: process.env.NEXT_PUBLIC_BUILDER_AFF_NETLIFY || 'https://www.netlify.com/' },
]
export const SHOPIFY_PARTNER_URL = process.env.NEXT_PUBLIC_BUILDER_AFF_SHOPIFY || 'https://www.shopify.com/'

export const PUBLISH_ASKS = {
  publish: 'Publish this project so it stays live at its public address, and give me the link.',
  domain: 'I want this on my own domain. Tell me exactly what to set at my domain registrar to connect it.',
  export: 'Prepare this project for my own hosting: a zip of the app with step-by-step deploy instructions.',
} as const

/** After a build: hand-offs to the rest of AgentLab (Tony t2374u: the builder leads people to the full agent). */
export const NEXT_STEPS: { id: string; label: string; ask?: string; href?: string }[] = [
  { id: 'domain', label: 'Connect a domain', ask: PUBLISH_ASKS.domain },
  { id: 'receptionist', label: 'Add an AI receptionist', href: '/app/agent-lab' },
  { id: 'agent', label: 'Get the full agent', href: '/app/agent-lab' },
]
