/**
 * Pure helpers & types for Transovo Builder V1 (Locked Scope):
 * Builder 11/10 UI/UX (BLD-UX-001..016) + Wave 1 Core (BLD-FEAT-001..009) with built-in appdb.
 * Zero React, zero server code, zero polling, zero regex on free text.
 */

export type BuildStage = 1 | 2 | 3

export type BuildStageMeta = {
  stage: BuildStage
  shortLabel: string
  pillLabel: string
  title: string
  description: string
  nextCta: string | null
  nextStage: BuildStage | null
}

export const BUILD_STAGES: Record<BuildStage, BuildStageMeta> = {
  1: {
    stage: 1,
    shortLabel: 'Stage 1: UI',
    pillLabel: '1. UI Preview',
    title: 'Design-First UI Preview',
    description:
      'Interactive layout, navigation, and responsive screens with fast sample data and zero login wall.',
    nextCta: 'UI looks good? Advance to Stage 2 (Built-in DB & Vault)',
    nextStage: 2,
  },
  2: {
    stage: 2,
    shortLabel: 'Stage 2: Data',
    pillLabel: '2. Built-in DB & APIs',
    title: 'Built-In Database & Vault APIs',
    description:
      'Use Transovo’s zero-signup built-in database (appdb) and encrypted API keys in Vault without locking your preview.',
    nextCta: 'Data wired? Advance to Stage 3 (Add User Login)',
    nextStage: 3,
  },
  3: {
    stage: 3,
    shortLabel: 'Stage 3: Auth',
    pillLabel: '3. Login & Auth',
    title: 'User Login & Access Control',
    description:
      'Built-in appdb user authentication with an owner-only Preview-as-Signed-In toggle so you never get locked out while editing.',
    nextCta: null,
    nextStage: null,
  },
}

export function normalizeBuildStage(v: unknown): BuildStage {
  if (v === 2 || v === '2') return 2
  if (v === 3 || v === '3') return 3
  return 1
}

export type WorkspacePanel =
  | 'preview'
  | 'code'
  | 'database'
  | 'auth'
  | 'vault'
  | 'forms'
  | 'domains'
  | 'github'
  | 'seo'
  | 'history'
  | 'security'

export const VALID_PANELS: ReadonlySet<WorkspacePanel> = new Set<WorkspacePanel>([
  'preview',
  'code',
  'database',
  'auth',
  'vault',
  'forms',
  'domains',
  'github',
  'seo',
  'history',
  'security',
])

export function parsePanelParam(raw: string | null | undefined): WorkspacePanel {
  if (!raw) return 'preview'
  const clean = raw.trim().toLowerCase()
  if (clean === 'secrets') return 'vault'
  if (clean === 'appdb') return 'database'
  if (VALID_PANELS.has(clean as WorkspacePanel)) return clean as WorkspacePanel
  return 'preview'
}

export type MoreMenuItem = {
  id: WorkspacePanel
  label: string
  shortLabel: string
  description: string
  group: 'build' | 'publish' | 'safety'
}

export const MORE_MENU_GROUPS: {
  id: 'build' | 'publish' | 'safety'
  label: string
  items: MoreMenuItem[]
}[] = [
  {
    id: 'build',
    label: 'Build & Data',
    items: [
      { id: 'database', label: 'Built-In Database', shortLabel: 'Database', description: 'Zero-signup appdb tables, rows & schema', group: 'build' },
      { id: 'auth', label: 'Users & Auth', shortLabel: 'Users & Auth', description: 'Stage-3 login providers, users & preview bypass', group: 'build' },
      { id: 'vault', label: 'Vault (API Keys)', shortLabel: 'Vault', description: 'Encrypted Preview & Production secrets', group: 'build' },
      { id: 'forms', label: 'Forms Inbox', shortLabel: 'Forms', description: 'Visitor inquiries from your live site', group: 'build' },
    ],
  },
  {
    id: 'publish',
    label: 'Publish & Export',
    items: [
      { id: 'domains', label: 'Domains & Hosting', shortLabel: 'Domains', description: 'Live subdomain, rollback & custom DNS', group: 'publish' },
      { id: 'github', label: 'GitHub & Export', shortLabel: 'GitHub', description: 'Repo sync & clean standalone ZIP', group: 'publish' },
      { id: 'seo', label: 'SEO & Social Preview', shortLabel: 'SEO', description: 'Search readiness & link preview check', group: 'publish' },
    ],
  },
  {
    id: 'safety',
    label: 'Control & Safety',
    items: [
      { id: 'history', label: 'Versions & Rollback', shortLabel: 'History', description: 'Visual timeline & 1-click restore preview', group: 'safety' },
      { id: 'security', label: 'Security Check', shortLabel: 'Security', description: 'Pre-publish safety scan & fixes', group: 'safety' },
    ],
  },
]

export function panelLabel(panel: WorkspacePanel): string {
  if (panel === 'preview') return 'Preview'
  if (panel === 'code') return 'Code'
  for (const g of MORE_MENU_GROUPS) {
    const found = g.items.find((i) => i.id === panel)
    if (found) return found.label
  }
  return 'More'
}

export type PromptChip = { id: string; label: string; prompt: string; is3d?: boolean }

export const PROMPT_CHIP_SETS: PromptChip[][] = [
  [
    {
      id: 'saas-crm',
      label: 'Client Portal SaaS',
      prompt: 'Build a modern B2B client portal web app with a left-sidebar navigation shell, active projects dashboard, invoice status table, and deliverables timeline using clean Harbor light styling.',
    },
    {
      id: 'boutique-studio',
      label: 'Local Studio Site',
      prompt: 'Design an editorial website for an urban pilates and wellness studio with a serene hero, weekly class schedule preview, instructor profiles, and membership tiers.',
    },
    {
      id: 'booking-salon',
      label: 'Service Booking UI',
      prompt: 'Create a boutique dog grooming website called Paws & Polish with an interactive service menu, gallery of happy pups, pricing cards, and a clean appointment picker preview.',
    },
    {
      id: 'interactive-3d-site',
      label: 'Interactive 3D Site',
      is3d: true,
      prompt: 'Build an interactive 3D product and brand website with a real-time WebGL hero stage, smooth mouse-orbit showcase, studio lighting, finish switcher, and editorial feature sections.',
    },
  ],
  [
    {
      id: 'analytics-app',
      label: 'Revenue Dashboard',
      prompt: 'Build a SaaS revenue analytics web app with a left-sidebar app shell, MRR trend chart, cohort retention grid, and top accounts view using crisp light-mode cards.',
    },
    {
      id: 'coffee-shop',
      label: 'Roastery & Menu',
      prompt: 'Design a specialty coffee roastery website with single-origin tasting notes, seasonal drink menu, brew guide cards, and neighborhood cafe hours.',
    },
    {
      id: 'portfolio-arch',
      label: 'Design Portfolio',
      prompt: 'Create an architectural studio portfolio with an editorial hero, filterable project gallery, case study detail drawers, and studio philosophy section.',
    },
    {
      id: 'store-ceramic',
      label: 'Artisan Storefront',
      prompt: 'Build a minimalist ceramics storefront with category filters, tactile product cards, quick-view drawer, and an interactive slide-out shopping bag preview.',
    },
  ],
  [
    {
      id: 'ops-tracker',
      label: 'Field Ops App',
      prompt: 'Build a field service dispatch web app with a left-sidebar navigation shell, technician schedule board, job status pills, and equipment checklist view.',
    },
    {
      id: 'dental-clinic',
      label: 'Modern Clinic Site',
      prompt: 'Design a welcoming family dental clinic website with clear treatments overview, doctor bios, patient reviews, insurance FAQ, and location map card.',
    },
    {
      id: 'event-summit',
      label: 'Conference Landing',
      prompt: 'Create a flagship AI & Design Summit landing page with speaker lineup cards, multi-track agenda tabs, venue highlights, and pass comparison tiers.',
    },
    {
      id: 'fitness-tracker',
      label: 'Habit & Goal App',
      prompt: 'Build a personal habit and weekly focus web app with a left-sidebar shell, streak rings, daily check-in cards, and weekly progress summary.',
    },
  ],
]

export type StarterCategory = 'all' | 'websites' | 'saas' | 'local' | 'stores-3d'

export const STARTER_CATEGORIES: { id: StarterCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'websites', label: 'Websites' },
  { id: 'saas', label: 'SaaS & Web Apps' },
  { id: 'local', label: 'Local Businesses' },
  { id: 'stores-3d', label: 'Stores & 3D' },
]

export function starterCategoryFor(starterId: string): StarterCategory {
  const id = starterId.toLowerCase()
  if (id.includes('saas') || id.includes('app') || id.includes('dashboard') || id.includes('portal') || id.includes('tool')) return 'saas'
  if (id.includes('book') || id.includes('local') || id.includes('restaurant') || id.includes('salon') || id.includes('clinic') || id.includes('service')) return 'local'
  if (id.includes('store') || id.includes('shop') || id.includes('3d') || id.includes('commerce') || id.includes('game')) return 'stores-3d'
  return 'websites'
}

export const WORKSPACE_QUICK_CHIPS: { id: string; label: string; ask: string; is3d?: boolean }[] = [
  { id: 'add-3d-hero', label: 'Add 3D Hero', is3d: true, ask: 'Add an interactive WebGL 3D hero showcase to the top of the page with real 3D models, studio lighting, smooth orbit interaction, and responsive mobile framing.' },
  { id: 'refine-hero', label: 'Elevate hero layout', ask: 'Refine the hero section with stronger editorial typography, balanced whitespace, and a clearer primary call to action.' },
  { id: 'mobile-polish', label: 'Polish mobile view', ask: 'Audit and refine the mobile layout at 390px so spacing, typography, and tap targets feel effortless.' },
  { id: 'harbor-palette', label: 'Refresh color palette', ask: 'Harmonize the color palette and card surfaces with crisp light-mode contrast and subtle depth.' },
  { id: 'add-section', label: 'Add testimonials', ask: 'Add a clean customer testimonials and social proof section that matches the site design.' },
  { id: 'interactive-nav', label: 'Add sub-page views', ask: 'Make all navigation links switch cleanly between rich, realistic interactive views.' },
]

export type WakeStage = 'waking_sandbox' | 'hydrating_preview' | 'preview_ready' | 'error_safe'

export const WAKE_STAGE_STEPS: { id: WakeStage; label: string }[] = [
  { id: 'waking_sandbox', label: 'Waking preview sandbox' },
  { id: 'hydrating_preview', label: 'Loading styles & layout' },
  { id: 'preview_ready', label: 'Rendering live page' },
]

export type RuntimeErrorItem = {
  id: string
  source: 'build' | 'runtime' | 'asset'
  summary: string
  detail: string
  route?: string
  file?: string
  line?: number
  at: number
}

export function buildFallbackQrSvg(url: string): string {
  const size = 21
  const cells: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))
  const placeFinder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        cells[oy + y][ox + x] = x === 0 || y === 0 || x === 6 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4)
      }
    }
  }
  placeFinder(0, 0)
  placeFinder(size - 7, 0)
  placeFinder(0, size - 7)
  for (let i = 8; i < size - 8; i++) {
    cells[6][i] = i % 2 === 0
    cells[i][6] = i % 2 === 0
  }
  let h1 = 2166136261
  let h2 = 0x811c9dc5
  for (let i = 0; i < url.length; i++) {
    h1 ^= url.charCodeAt(i)
    h1 = Math.imul(h1, 16777619)
    h2 ^= url.charCodeAt(url.length - 1 - i)
    h2 = Math.imul(h2, 16777619)
  }
  const isReserved = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8) || x === 6 || y === 6
  let state = (h1 ^ h2) >>> 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isReserved(x, y)) continue
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      cells[y][x] = ((state >>> 24) & 1) === 1
    }
  }
  const rects: string[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (cells[y][x]) rects.push(`<rect x="${x + 2}" y="${y + 2}" width="1" height="1" rx="0.18"/>`)
    }
  }
  const vb = size + 4
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${url.replace(/"/g, '&quot;')}"><rect width="${vb}" height="${vb}" fill="#FFFFFF" rx="2"/><g fill="#0F172A">${rects.join('')}</g></svg>`
}

export function cleanDomainInput(raw: string): string {
  let s = raw.trim().toLowerCase()
  if (s.startsWith('https://')) s = s.slice(8)
  else if (s.startsWith('http://')) s = s.slice(7)
  const slash = s.indexOf('/')
  if (slash >= 0) s = s.slice(0, slash)
  const port = s.indexOf(':')
  if (port >= 0) s = s.slice(0, port)
  while (s.endsWith('.')) s = s.slice(0, -1)
  return s
}

export function isValidCustomDomain(domain: string): { ok: boolean; reason?: string } {
  const d = cleanDomainInput(domain)
  if (!d || !d.includes('.')) return { ok: false, reason: 'Enter a valid domain such as mybusiness.com.' }
  if (d === 'transovo.ai' || d.endsWith('.transovo.ai')) {
    return { ok: false, reason: 'System domains under transovo.ai cannot be added as custom domains.' }
  }
  const labels = d.split('.')
  if (labels.length < 2 || labels[labels.length - 1].length < 2) {
    return { ok: false, reason: 'Domain must include a valid top-level extension (like .com or .io).' }
  }
  for (const label of labels) {
    if (!label || label.length > 63 || label.startsWith('-') || label.endsWith('-')) {
      return { ok: false, reason: 'Domain labels can only use letters, numbers, and interior hyphens.' }
    }
    for (let i = 0; i < label.length; i++) {
      const c = label.charCodeAt(i)
      const ok = (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 45
      if (!ok) return { ok: false, reason: 'Domain contains unsupported characters.' }
    }
  }
  return { ok: true }
}

export type ThreeDShowcaseCard = {
  id: '3d-product-stage' | '3d-spatial-saas'
  title: string
  subtitle: string
  tag: string
  prompt: string
  finishes: { id: string; label: string; accent: string; glow: string }[]
}

export const THREE_D_SHOWCASE_CARDS: ThreeDShowcaseCard[] = [
  {
    id: '3d-product-stage',
    title: '3D Product Launch Stage',
    subtitle: 'Real-time WebGL hero, smooth mouse orbit, studio HDRI reflections & interactive finish switcher.',
    tag: 'Interactive Website',
    prompt: 'Build a flagship interactive 3D product launch website with a real-time WebGL orbiting product stage, studio lighting, interactive finish switcher, and crisp editorial spec sections.',
    finishes: [
      { id: 'harbor', label: 'Harbor Blue', accent: '#2563EB', glow: 'rgba(37,99,235,0.22)' },
      { id: 'slate', label: 'Titanium Slate', accent: '#334155', glow: 'rgba(51,65,85,0.20)' },
      { id: 'emerald', label: 'Studio Sage', accent: '#059669', glow: 'rgba(5,150,105,0.20)' },
    ],
  },
  {
    id: '3d-spatial-saas',
    title: '3D Spatial SaaS Showcase',
    subtitle: 'Layered isometric WebGL data canvas, depth-reactive hero cards & clean Harbor light web app shell.',
    tag: 'SaaS Web App',
    prompt: 'Build a modern SaaS web app and marketing site featuring an interactive 3D spatial hero with floating isometric data layers, smooth scroll depth, and a left-sidebar live workspace preview.',
    finishes: [
      { id: 'cobalt', label: 'Cobalt Glass', accent: '#1D4ED8', glow: 'rgba(29,78,216,0.20)' },
      { id: 'indigo', label: 'Indigo Prism', accent: '#4F46E5', glow: 'rgba(79,70,229,0.20)' },
      { id: 'cyan', label: 'Arctic Cyan', accent: '#0284C7', glow: 'rgba(2,132,199,0.20)' },
    ],
  },
]
