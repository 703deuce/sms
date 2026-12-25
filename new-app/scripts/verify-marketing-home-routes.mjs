/**
 * Compare every new-app/app page route against a frozen inventory taken from
 * PR #1082 (ee8cb81e). Asserts that each old path still resolves to the same
 * page file or a redirect. Allowed changes:
 *   - `/` used to redirect to /app/home and now renders the public marketing home
 *   - `/ai-clips` is now a 308 permanentRedirect to `/ai-clipper`
 *   - `/video-editing` is now a 308 permanentRedirect to `/video-editor`
 * New paths `/ai-clipper` and `/video-editor` are the marketing pages.
 * `/app` now renders the authenticated Home dashboard (not a clips redirect).
 * `/app/home` remains the Home alias, redirecting through routes.app() to `/app`.
 * New workspaces and compatibility routes added since the frozen inventory are
 * explicitly listed in ALLOWED_NEW; unknown additions still fail the guard.
 * `/app/studio` is the AI Studio workspace (frontend/ai-studio).
 * `/app/youtube-video` is the YouTube Video workspace.
 *
 * Usage (from new-app/): node scripts/verify-marketing-home-routes.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.join(__dirname, '..', 'app')
const fixturePath = path.join(__dirname, '..', 'tests/fixtures/app-page-routes-before.json')

console.log('[marketing-home-routes] Step 1: initialize new-app route guard and fixture paths')

const PAGE_RE = /^page\.(tsx|ts|jsx|js)$/
const REDIRECT_RE = /(?:permanentRedirect|redirect)\(\s*(?:['"]([^'"]+)['"]|`([^`$]+))/g

const ALLOWED_CHANGES = {
  '/': {
    from: { file: 'new-app/app/page.tsx', redirectTo: '/app/home' },
    to: { file: 'new-app/app/(marketing)/page.tsx', redirectTo: null },
  },
  '/app': {
    from: { file: 'new-app/app/app/page.tsx', redirectTo: '/app/clips' },
    to: { file: 'new-app/app/app/page.tsx', redirectTo: null },
  },
  '/app/home': {
    from: { file: 'new-app/app/app/home/page.tsx', redirectTo: '/app/clips' },
    to: { file: 'new-app/app/app/home/page.tsx', redirectTo: null },
  },
  '/ai-clips': {
    from: { file: 'new-app/app/(marketing)/ai-clips/page.tsx', redirectTo: null },
    to: { file: 'new-app/app/(marketing)/ai-clips/page.tsx', redirectTo: '/ai-clipper' },
  },
  '/video-editing': {
    from: { file: 'new-app/app/(marketing)/video-editing/page.tsx', redirectTo: null },
    to: { file: 'new-app/app/(marketing)/video-editing/page.tsx', redirectTo: '/video-editor' },
  },
}

const ALLOWED_NEW = {
  '/ai-clipper': { file: 'new-app/app/(marketing)/ai-clipper/page.tsx', redirectTo: null },
  '/video-editor': { file: 'new-app/app/(marketing)/video-editor/page.tsx', redirectTo: null },
  '/app/studio': { file: 'new-app/app/app/studio/page.tsx', redirectTo: null },
  '/app/ad-studio': { file: 'new-app/app/app/ad-studio/page.tsx', redirectTo: null },
  '/app/motion-studio': { file: 'new-app/app/app/motion-studio/page.tsx', redirectTo: null },
  '/app/motion-studio/new': { file: 'new-app/app/app/motion-studio/new/page.tsx', redirectTo: null },
  '/app/motion-studio/[projectId]': { file: 'new-app/app/app/motion-studio/[projectId]/page.tsx', redirectTo: null }, // pragma: allowlist secret
  '/app/clips/motion': { file: 'new-app/app/app/clips/motion/page.tsx', redirectTo: null },
  '/app/youtube-video': { file: 'new-app/app/app/youtube-video/page.tsx', redirectTo: null },
  '/app/captions': { file: 'new-app/app/app/captions/page.tsx', redirectTo: null },
  // Additional legitimate workspaces and compatibility aliases added after the frozen inventory.
  '/app/ai-video/[projectId]': { file: 'new-app/app/app/ai-video/[projectId]/page.tsx', redirectTo: null },
  '/app/ai-video/new': { file: 'new-app/app/app/ai-video/new/page.tsx', redirectTo: null },
  '/app/ai-video/templates': { file: 'new-app/app/app/ai-video/templates/page.tsx', redirectTo: null },
  '/app/dashboard': { file: 'new-app/app/app/dashboard/page.tsx', redirectTo: null }, // routes.app() alias
  '/app/editor/[...path]': { file: 'new-app/app/app/editor/[...path]/page.tsx', redirectTo: null }, // dynamic editor redirect
  '/app/streaming': { file: 'new-app/app/app/streaming/page.tsx', redirectTo: '/app/streamer' },
  '/app/video-editor': { file: 'new-app/app/app/video-editor/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/edit/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/edit/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/script': { file: 'new-app/app/app/video-editor/[projectId]/script/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/studio/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/studio/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/new': { file: 'new-app/app/app/video-editor/new/page.tsx', redirectTo: null },
  '/app/clips/community-templates/[publicationId]': { file: 'new-app/app/app/clips/(drive)/community-templates/[publicationId]/page.tsx', redirectTo: null },
  '/app/clips/user-templates/[templateId]': { file: 'new-app/app/app/clips/(drive)/user-templates/[templateId]/page.tsx', redirectTo: null },
  '/app/clips/video-templates': { file: 'new-app/app/app/clips/(drive)/video-templates/page.tsx', redirectTo: null },
  '/app/clips/video-templates/[id]': { file: 'new-app/app/app/clips/(drive)/video-templates/[id]/page.tsx', redirectTo: null },
  '/app/clips/video-templates/moderation': { file: 'new-app/app/app/clips/(drive)/video-templates/moderation/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/chat/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/chat/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/generate/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/generate/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/story/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/story/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/templates/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/templates/[clipId]/page.tsx', redirectTo: null },
  '/app/video-editor/[projectId]/text/[clipId]': { file: 'new-app/app/app/video-editor/[projectId]/text/[clipId]/page.tsx', redirectTo: null },
  '/app/youtube-video/edit/[projectId]/[clipId]': { file: 'new-app/app/app/youtube-video/edit/[projectId]/[clipId]/page.tsx', redirectTo: null },
  '/clips': { file: 'new-app/app/(marketing)/clips/page.tsx', redirectTo: null }, // previous Clips home, kept when / became the platform home (GB-154)
  '/app/agent-lab/estimates': { file: 'new-app/app/app/agent-lab/estimates/page.tsx', redirectTo: null },
  '/app/agent-lab/invoices': { file: 'new-app/app/app/agent-lab/invoices/page.tsx', redirectTo: null },
  '/app/agent-lab/estimates/new': { file: 'new-app/app/app/agent-lab/estimates/new/page.tsx', redirectTo: null },
  '/app/agent-lab/estimates/[id]': { file: 'new-app/app/app/agent-lab/estimates/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/invoices/new': { file: 'new-app/app/app/agent-lab/invoices/new/page.tsx', redirectTo: null },
  '/app/agent-lab/invoices/[id]': { file: 'new-app/app/app/agent-lab/invoices/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/invoices/settings': { file: 'new-app/app/app/agent-lab/invoices/settings/page.tsx', redirectTo: null },
  '/app/agent-lab/estimates/reports': { file: 'new-app/app/app/agent-lab/estimates/reports/page.tsx', redirectTo: null },
  '/app/agent-lab/invoices/reports': { file: 'new-app/app/app/agent-lab/invoices/reports/page.tsx', redirectTo: null },
  '/e/[token]': { file: 'new-app/app/e/[token]/page.tsx', redirectTo: null },
  '/i/[token]': { file: 'new-app/app/i/[token]/page.tsx', redirectTo: null },
  '/app/agent-lab/payments': { file: 'new-app/app/app/agent-lab/payments/page.tsx', redirectTo: null },
  '/app/agent-lab/payments/reports': { file: 'new-app/app/app/agent-lab/payments/reports/page.tsx', redirectTo: null },
  '/app/agent-lab/payments/settings': { file: 'new-app/app/app/agent-lab/payments/settings/page.tsx', redirectTo: null },
  '/pay/[token]': { file: 'new-app/app/pay/[token]/page.tsx', redirectTo: null },
  '/r/[code]': { file: 'new-app/app/r/[code]/page.tsx', redirectTo: null },
  '/r/b/[slug]': { file: 'new-app/app/r/b/[slug]/page.tsx', redirectTo: null },
  '/app/agent-lab/receptionist/calls': { file: 'new-app/app/app/agent-lab/receptionist/calls/page.tsx', redirectTo: null },
  '/app/agent-lab/receptionist/follow-up': { file: 'new-app/app/app/agent-lab/receptionist/follow-up/page.tsx', redirectTo: null },
  '/app/agent-lab/receptionist/greeting': { file: 'new-app/app/app/agent-lab/receptionist/greeting/page.tsx', redirectTo: null },
  '/app/agent-lab/receptionist/knowledge': { file: 'new-app/app/app/agent-lab/receptionist/knowledge/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking': { file: 'new-app/app/app/agent-lab/call-tracking/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/calls': { file: 'new-app/app/app/agent-lab/call-tracking/calls/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/conversions': { file: 'new-app/app/app/agent-lab/call-tracking/conversions/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/forms': { file: 'new-app/app/app/agent-lab/call-tracking/forms/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/install': { file: 'new-app/app/app/agent-lab/call-tracking/install/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/numbers': { file: 'new-app/app/app/agent-lab/call-tracking/numbers/page.tsx', redirectTo: null },
  '/app/agent-lab/call-tracking/settings': { file: 'new-app/app/app/agent-lab/call-tracking/settings/page.tsx', redirectTo: null },
  '/free-chat': { file: 'new-app/app/(marketing)/free-chat/page.tsx', redirectTo: null },
  '/ai-images': { file: 'new-app/app/(marketing)/ai-images/page.tsx', redirectTo: null },
  '/builder': { file: 'new-app/app/(marketing)/builder/page.tsx', redirectTo: null },
  '/images': { file: 'new-app/app/images/(studio)/page.tsx', redirectTo: null },
  '/images/s/[id]': { file: 'new-app/app/images/s/[id]/page.tsx', redirectTo: null },
  // Routes present on this branch since PR #1082 inventory freeze (agent-lab, booking, chat, etc.)
  '/app/agent-lab': { file: 'new-app/app/app/agent-lab/page.tsx', redirectTo: null },
  '/app/agent-lab/activity': { file: 'new-app/app/app/agent-lab/activity/page.tsx', redirectTo: null },
  '/app/agent-lab/agent-calendar': { file: 'new-app/app/app/agent-lab/agent-calendar/page.tsx', redirectTo: null },
  '/app/agent-lab/assignments': { file: 'new-app/app/app/agent-lab/assignments/page.tsx', redirectTo: null },
  '/app/agent-lab/automations': { file: 'new-app/app/app/agent-lab/automations/page.tsx', redirectTo: null },
  '/app/agent-lab/automations/[id]': { file: 'new-app/app/app/agent-lab/automations/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/automations/templates': { file: 'new-app/app/app/agent-lab/automations/templates/page.tsx', redirectTo: null },
  '/app/agent-lab/automations/templates/[slug]': { file: 'new-app/app/app/agent-lab/automations/templates/[slug]/page.tsx', redirectTo: null },
  '/app/agent-lab/brain': { file: 'new-app/app/app/agent-lab/brain/page.tsx', redirectTo: null },
  '/app/agent-lab/builder': { file: 'new-app/app/app/agent-lab/builder/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar': { file: 'new-app/app/app/agent-lab/calendar/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/availability': { file: 'new-app/app/app/agent-lab/calendar/availability/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/booking': { file: 'new-app/app/app/agent-lab/calendar/booking/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/booking/[id]': { file: 'new-app/app/app/agent-lab/calendar/booking/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/meetings': { file: 'new-app/app/app/agent-lab/calendar/meetings/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/meetings/[id]': { file: 'new-app/app/app/agent-lab/calendar/meetings/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/calendar/settings': { file: 'new-app/app/app/agent-lab/calendar/settings/page.tsx', redirectTo: null },
  '/app/agent-lab/calls': { file: 'new-app/app/app/agent-lab/calls/page.tsx', redirectTo: '/app/agent-lab/call-tracking/calls' },
  '/app/agent-lab/companies': { file: 'new-app/app/app/agent-lab/companies/page.tsx', redirectTo: null },
  '/app/agent-lab/companies/[id]': { file: 'new-app/app/app/agent-lab/companies/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/compliance': { file: 'new-app/app/app/agent-lab/compliance/page.tsx', redirectTo: null },
  '/app/agent-lab/computer': { file: 'new-app/app/app/agent-lab/computer/page.tsx', redirectTo: null },
  '/app/agent-lab/connections': { file: 'new-app/app/app/agent-lab/connections/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts': { file: 'new-app/app/app/agent-lab/contacts/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts/[id]': { file: 'new-app/app/app/agent-lab/contacts/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts/fields': { file: 'new-app/app/app/agent-lab/contacts/fields/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts/lists': { file: 'new-app/app/app/agent-lab/contacts/lists/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts/segments': { file: 'new-app/app/app/agent-lab/contacts/segments/page.tsx', redirectTo: null },
  '/app/agent-lab/contacts/settings': { file: 'new-app/app/app/agent-lab/contacts/settings/page.tsx', redirectTo: null },
  '/app/agent-lab/deals': { file: 'new-app/app/app/agent-lab/deals/page.tsx', redirectTo: null },
  '/app/agent-lab/deals/[id]': { file: 'new-app/app/app/agent-lab/deals/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/files': { file: 'new-app/app/app/agent-lab/files/page.tsx', redirectTo: null },
  '/app/agent-lab/goals': { file: 'new-app/app/app/agent-lab/goals/page.tsx', redirectTo: null },
  '/app/agent-lab/improvements': { file: 'new-app/app/app/agent-lab/improvements/page.tsx', redirectTo: null },
  '/app/agent-lab/inbox': { file: 'new-app/app/app/agent-lab/inbox/page.tsx', redirectTo: null },
  '/app/agent-lab/memory': { file: 'new-app/app/app/agent-lab/memory/page.tsx', redirectTo: null },
  '/app/agent-lab/needs-you': { file: 'new-app/app/app/agent-lab/needs-you/page.tsx', redirectTo: null },
  '/app/agent-lab/permissions': { file: 'new-app/app/app/agent-lab/permissions/page.tsx', redirectTo: null },
  '/app/agent-lab/phone-numbers': { file: 'new-app/app/app/agent-lab/phone-numbers/page.tsx', redirectTo: null },
  '/app/agent-lab/receptionist': { file: 'new-app/app/app/agent-lab/receptionist/page.tsx', redirectTo: null },
  '/app/agent-lab/reports': { file: 'new-app/app/app/agent-lab/reports/page.tsx', redirectTo: null },
  '/app/agent-lab/responsibilities': { file: 'new-app/app/app/agent-lab/responsibilities/page.tsx', redirectTo: '/app/agent-lab/automations?tab=responsibilities' },
  '/app/agent-lab/reviews': { file: 'new-app/app/app/agent-lab/reviews/page.tsx', redirectTo: null },
  '/app/agent-lab/rules': { file: 'new-app/app/app/agent-lab/rules/page.tsx', redirectTo: null },
  '/app/agent-lab/security': { file: 'new-app/app/app/agent-lab/security/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]': { file: 'new-app/app/app/agent-lab/security/[id]/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/activity': { file: 'new-app/app/app/agent-lab/security/[id]/activity/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/agents': { file: 'new-app/app/app/agent-lab/security/[id]/agents/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/assets': { file: 'new-app/app/app/agent-lab/security/[id]/assets/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/findings': { file: 'new-app/app/app/agent-lab/security/[id]/findings/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/findings/[fid]': { file: 'new-app/app/app/agent-lab/security/[id]/findings/[fid]/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/graph': { file: 'new-app/app/app/agent-lab/security/[id]/graph/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/monitoring': { file: 'new-app/app/app/agent-lab/security/[id]/monitoring/page.tsx', redirectTo: null },
  '/app/agent-lab/security/[id]/traffic': { file: 'new-app/app/app/agent-lab/security/[id]/traffic/page.tsx', redirectTo: null },
  '/app/agent-lab/sequences': { file: 'new-app/app/app/agent-lab/sequences/page.tsx', redirectTo: null },
  '/app/agent-lab/skills': { file: 'new-app/app/app/agent-lab/skills/page.tsx', redirectTo: null },
  '/app/agent-lab/sms': { file: 'new-app/app/app/agent-lab/sms/page.tsx', redirectTo: null },
  '/app/agent-lab/sms/grow': { file: 'new-app/app/app/agent-lab/sms/grow/page.tsx', redirectTo: null },
  '/app/agent-lab/sms/new': { file: 'new-app/app/app/agent-lab/sms/new/page.tsx', redirectTo: null },
  '/app/agent-lab/sms/settings': { file: 'new-app/app/app/agent-lab/sms/settings/page.tsx', redirectTo: null },
  '/app/agent-lab/tasks': { file: 'new-app/app/app/agent-lab/tasks/page.tsx', redirectTo: null },
  '/app/agent-lab/team': { file: 'new-app/app/app/agent-lab/team/page.tsx', redirectTo: null },
  '/app/agent-lab/your-agent': { file: 'new-app/app/app/agent-lab/your-agent/page.tsx', redirectTo: null },
  '/app/audio-to-video': { file: 'new-app/app/app/audio-to-video/page.tsx', redirectTo: null },
  '/app/edit-my-footage': { file: 'new-app/app/app/edit-my-footage/page.tsx', redirectTo: null },
  '/app/edit-my-footage/[projectId]': { file: 'new-app/app/app/edit-my-footage/[projectId]/page.tsx', redirectTo: null },
  '/app/motion-studio/[projectId]/live': { file: 'new-app/app/app/motion-studio/[projectId]/live/page.tsx', redirectTo: null }, // pragma: allowlist secret
  '/app/video-home': { file: 'new-app/app/app/video-home/page.tsx', redirectTo: null },
  '/book/[business]': { file: 'new-app/app/book/[business]/page.tsx', redirectTo: null },
  '/book/[business]/[slug]': { file: 'new-app/app/book/[business]/[slug]/page.tsx', redirectTo: null },
  '/book/manage/[token]': { file: 'new-app/app/book/manage/[token]/page.tsx', redirectTo: null },
  '/chat': { file: 'new-app/app/chat/page.tsx', redirectTo: null },
  '/join/[slug]': { file: 'new-app/app/join/[slug]/page.tsx', redirectTo: null },
  '/join/confirm/[token]': { file: 'new-app/app/join/confirm/[token]/page.tsx', redirectTo: null },
  '/portal': { file: 'new-app/app/portal/page.tsx', redirectTo: null },
  '/portal/[token]': { file: 'new-app/app/portal/[token]/page.tsx', redirectTo: null },
  '/pricing': { file: 'new-app/app/(marketing)/pricing/page.tsx', redirectTo: null },
  '/privacy': { file: 'new-app/app/(marketing)/privacy/page.tsx', redirectTo: null },
  '/settings': { file: 'new-app/app/settings/page.tsx', redirectTo: '/app/settings' },
  '/terms': { file: 'new-app/app/(marketing)/terms/page.tsx', redirectTo: null },
  '/world': { file: 'new-app/app/world/page.tsx', redirectTo: null },
}


const LEGACY_SLUG_REDIRECTS = {
  '/ai-clips': '/ai-clipper',
  '/video-editing': '/video-editor',
}

function isRouteGroup(name) {
  return name.startsWith('(') && name.endsWith(')')
}

function isIntercept(name) {
  return name.startsWith('@')
}

function fileToRoute(relFromApp) {
  const parts = relFromApp.split(/[\\/]/).slice(0, -1)
  const segs = parts.filter((p) => !isRouteGroup(p) && !isIntercept(p))
  return segs.length ? `/${segs.join('/')}` : '/'
}

function detectRedirect(text) {
  if (!text.includes('export default')) return null
  const stripped = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  if (/return\s*\(\s*</.test(stripped) || /return\s+</.test(stripped)) return null
  // Conditional redirects (feature flags, etc.) still "resolve" to this page file.
  if (/\bif\s*\(/.test(stripped)) return null
  const matches = [...text.matchAll(REDIRECT_RE)]
  if (matches.length !== 1) return null
  const m = matches[0]
  return m[1] || m[2] || null
}

function walkPages(root) {
  const routes = {}
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.next') continue
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        stack.push(full)
        continue
      }
      if (!PAGE_RE.test(ent.name)) continue
      const rel = path.relative(root, full).split(path.sep).join('/')
      const url = fileToRoute(rel)
      const text = fs.readFileSync(full, 'utf8')
      const rec = { file: `new-app/app/${rel}`, redirectTo: detectRedirect(text) }
      if (routes[url]) {
        throw new Error(`Duplicate route ${url}: ${routes[url].file} vs ${rec.file}`)
      }
      routes[url] = rec
    }
  }
  return routes
}

function sameRecord(a, b) {
  return a.file === b.file && (a.redirectTo ?? null) === (b.redirectTo ?? null)
}

function sortRoutes(routes) {
  return Object.fromEntries(Object.entries(routes).sort(([a], [b]) => a.localeCompare(b)))
}

console.log('[marketing-home-routes] Step 2: load the frozen pre-home route inventory')
const before = JSON.parse(fs.readFileSync(fixturePath, 'utf8'))
console.log('[marketing-home-routes] Step 3: walk and inventory current new-app pages')
const after = sortRoutes(walkPages(appRoot))
console.log(`[marketing-home-routes] Inventoried ${Object.keys(before.routes).length} baseline routes and ${Object.keys(after).length} current routes`)

const failures = []
const rows = []

console.log('[marketing-home-routes] Step 4: verify each existing route and documented exception')
for (const [url, prev] of Object.entries(before.routes).sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`[marketing-home-routes] Checking existing route: ${url}`)
  const next = after[url]
  const allowed = ALLOWED_CHANGES[url]
  if (!next) {
    failures.push(`Missing after path ${url} (was ${prev.file}${prev.redirectTo ? ' → ' + prev.redirectTo : ''})`)
    rows.push({ url, before: fmt(prev), after: 'MISSING', status: 'FAIL' })
    continue
  }
  if (allowed) {
    const fromOk = sameRecord(prev, allowed.from)
    const toOk = sameRecord(next, allowed.to)
    if (!fromOk) {
      failures.push(`Allowed-change fixture mismatch for ${url}: before was ${JSON.stringify(prev)}, expected ${JSON.stringify(allowed.from)}`)
    }
    if (!toOk) {
      failures.push(`Allowed change for ${url} did not match expected home page. Got ${JSON.stringify(next)}, expected ${JSON.stringify(allowed.to)}`)
    }
    rows.push({
      url,
      before: fmt(prev),
      after: fmt(next),
      status: fromOk && toOk ? 'ALLOWED' : 'FAIL',
    })
    continue
  }
  if (!sameRecord(prev, next)) {
    failures.push(`Path ${url} changed: ${fmt(prev)} → ${fmt(next)}`)
    rows.push({ url, before: fmt(prev), after: fmt(next), status: 'FAIL' })
  } else {
    rows.push({ url, before: fmt(prev), after: fmt(next), status: 'SAME' })
  }
}

console.log('[marketing-home-routes] Step 5: verify every new route is explicitly allowed')
const newPaths = Object.keys(after).filter((u) => !(u in before.routes))
for (const url of newPaths.sort()) {
  console.log(`[marketing-home-routes] Checking new route: ${url}`)
  const expected = ALLOWED_NEW[url]
  if (expected) {
    const ok = sameRecord(after[url], expected)
    if (!ok) {
      failures.push(`Allowed new path ${url} did not match. Got ${JSON.stringify(after[url])}, expected ${JSON.stringify(expected)}`)
    }
    rows.push({ url, before: '—', after: fmt(after[url]), status: ok ? 'NEW' : 'FAIL' })
  } else {
    failures.push(`Unexpected new path ${url}: ${fmt(after[url])}`)
    rows.push({ url, before: '—', after: fmt(after[url]), status: 'FAIL' })
  }
}

function fmt(rec) {
  if (!rec) return '—'
  const short = rec.file.replace(/^new-app\/app\//, '')
  return rec.redirectTo ? `${short}  redirect→  ${rec.redirectTo}` : short
}

function col(s, n) {
  const t = String(s)
  return t.length >= n ? t.slice(0, n - 1) + '…' : t.padEnd(n)
}

let out = ''
out += '# Marketing home route check\n'
out += `\nBefore inventory: ${before.generatedFrom} (${Object.keys(before.routes).length} page routes)\n`
out += `After tree:      ${appRoot} (${Object.keys(after).length} page routes)\n`
out += '\nAllowed changes: `/` from `app/page.tsx` redirect `/app/home` → `app/(marketing)/page.tsx` (public home); `/ai-clips` → 308 `/ai-clipper`; `/video-editing` → 308 `/video-editor`.\n'
out += 'Authenticated home: `/app` renders the dashboard; `/app/home` is its alias and permanently redirects to `/app` through `routes.app()`.\n\n'
out += '| Status  | Path | Before | After |\n'
out += '|---------|------|--------|-------|\n'
for (const r of rows) {
  out += `| ${r.status.padEnd(7)} | \`${r.url}\` | ${r.before} | ${r.after} |\n`
}
out += '\n'

const appHome = after['/app']
const homeAlias = after['/app/home']
const required = [
  '/',
  '/ai-clips',
  '/video-editing',
  '/ai-clipper',
  '/video-editor',
  '/app',
  '/app/home',
  '/app/clips',
  '/app/clips/new',
  '/app/clips/[projectId]',
  '/app/clips/[projectId]/edit/[clipId]',
  '/app/clips/[projectId]/studio/[clipId]',
  '/app/clips/[projectId]/script',
  '/app/streamer',
  '/app/rooms',
  '/app/record',
  '/app/help',
  '/share/clips/[linkId]',
  '/share/p/[slug]',
  '/share/renders/[slug]',
  '/s/[token]',
  '/ai-producer-agent/clean-take',
  '/ai-producer-agent/multi-source',
]
console.log('[marketing-home-routes] Step 6: verify every required deep link')
for (const p of required) {
  console.log(`[marketing-home-routes] Checking required deep link: ${p}`)
  if (!after[p]) failures.push(`Required deep link missing after change: ${p}`)
}
console.log('[marketing-home-routes] Step 7: verify real Home dashboard and Home alias semantics')
if (!appHome || appHome.redirectTo !== null) {
  failures.push(`/app must render the Home dashboard without redirecting, got ${JSON.stringify(appHome)}`)
}
if (!homeAlias || homeAlias.redirectTo !== null) {
  failures.push(`/app/home must resolve to the Home page without redirecting to clips, got ${JSON.stringify(homeAlias)}`)
}
if (homeAlias) {
  const aliasSource = fs.readFileSync(path.join(appRoot, 'app/home/page.tsx'), 'utf8')
  const pointsToAppHome = /permanentRedirect\s*\(\s*withQuery\s*\(\s*routes\.app\s*\(\s*\)/.test(aliasSource)
  if (!pointsToAppHome) {
    failures.push('/app/home must permanently redirect through routes.app() to the Home dashboard')
  }
}

out += '## Legacy slug redirects (308)\n\n'
out += '| From | To | File | Detected target | Status |\n'
out += '| --- | --- | --- | --- | --- |\n'
console.log('[marketing-home-routes] Step 8: check legacy marketing slugs still use 308 redirects')
for (const [from, to] of Object.entries(LEGACY_SLUG_REDIRECTS)) {
  console.log(`[marketing-home-routes] Checking permanent redirect: ${from} -> ${to}`)
  const rec = after[from]
  const text = rec ? fs.readFileSync(path.join(appRoot, rec.file.replace(/^new-app\/app\//, '')), 'utf8') : ''
  const usesPermanent = /permanentRedirect\s*\(/.test(text)
  const ok = Boolean(rec) && rec.redirectTo === to && usesPermanent
  if (!ok) {
    failures.push(`Legacy slug ${from} should permanentRedirect to ${to}, got ${JSON.stringify(rec)} permanentRedirect=${usesPermanent}`)
  }
  out += `| \`${from}\` | \`${to}\` | ${rec ? rec.file.replace(/^new-app\/app\//, '') : 'MISSING'} | ${rec?.redirectTo ?? '—'} | ${ok ? 'PASS' : 'FAIL'} |\n`
}
out += '\n'

console.log(`[marketing-home-routes] Step 9: report ${failures.length} verification failures`)
if (failures.length) {
  out += '## FAIL\n'
  for (const f of failures) out += `- ${f}\n`
  process.stdout.write(out)
  process.exit(1)
}

out += '## PASS\n'
out += `All ${Object.keys(before.routes).length} previously existing page paths still resolve to the same page or a documented redirect (home at \`/\`, plus legacy slug 308s).\n`
out += `${newPaths.length} new path(s) (${Object.keys(ALLOWED_NEW).join(', ')} allowed).\n`
console.log('[marketing-home-routes] PASS: all preserved and documented routes verified')
process.stdout.write(out)
