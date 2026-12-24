import { routes } from './routes'

export type SidebarNavFlags = {
  recording: boolean
  soloRecording: boolean
  scriptEditor: boolean
  t2v: boolean
}
export type SidebarNavGroup =
  | 'home' | 'products' | 'library' | 'footer'
  | 'top' | 'agentSub' | 'communication' | 'customers' | 'business' | 'build'
export type SidebarNavIcon =
  | 'home' | 'clips' | 'streamer' | 'editor' | 'youtubeVideo' | 'captions' | 'record' | 'aiVideo'
  | 'studio' | 'motionStudio' | 'media' | 'brand' | 'templates' | 'exports' | 'learn' | 'settings' | 'agentLab' | 'freeChat' | 'imagesStudio' | 'world'
  | 'agentChat' | 'agentNeeds' | 'agentResponsibilities' | 'agentActivity' | 'agentCalendar' | 'callTracking'
  | 'agentAssignments' | 'agentPermissions' | 'agentConnections' | 'agentComputer' | 'agentFiles' | 'agentHome' | 'agentMemory'
  | 'agentGoals' | 'agentTeam' | 'agentBrain' | 'agentVault' | 'agentSkills' | 'agentRules' | 'agentImprovements' | 'agentBuilder' | 'agentCode'
  | 'security' | 'inbox' | 'sms' | 'receptionist' | 'phoneNumbers' | 'contacts' | 'deals' | 'crmTasks' | 'crmReports' | 'crmSequences' | 'reviews' | 'estimates' | 'invoices' | 'payments' | 'automations' | 'compliance'
export type SidebarNavItem = {
  id: string
  label: string
  href: string
  icon: SidebarNavIcon
  group: SidebarNavGroup
  /** Page is a placeholder that is not built yet; the menu shows a small "Soon" tag. */
  planned?: boolean
  /** Small sub-heading inside the Agent dropdown that this item sits under. */
  section?: string
}
export type CreateMenuItem = { id: string; label: string; href: string; icon: SidebarNavIcon }

/** Segments under /app/clips/ that are NOT project ids. */
export const RESERVED_CLIPS_SEGMENTS = new Set([
  'new', 'brand', 'templates', 'media', 'exports', 'trash', 'video', 'folders', 'p',
])

export const SIDEBAR_HIDDEN_HREFS = [
  '/app/sw',
  '/app/voice',
  '/app/rooms',
  '/app/clips/exports',
  '/app/clips?view=workspaces',
  '/app/clips/templates?tab=layouts&sub=mine',
  '/app/clips/templates?tab=ai-video',
  '/app/clips/brand?tab=templates',
] as const

export function clipsProjectId(pathname: string): string | null {
  const m = /^\/app\/clips\/([^/?#]+)/.exec(pathname)
  if (!m) return null
  return RESERVED_CLIPS_SEGMENTS.has(m[1]) ? null : m[1]
}

export function recordHref(f: SidebarNavFlags): string | null {
  if (f.soloRecording) return '/app/record'
  if (f.recording) return '/app/rooms/new'
  return null
}

export function createMenuItems(f: SidebarNavFlags): CreateMenuItem[] {
  const rec = recordHref(f)
  return [
    { id: 'create-clip', label: 'Clip', href: '/app/clips/new', icon: 'clips' },
    { id: 'create-stream', label: 'Stream clip', href: '/app/streamer', icon: 'streamer' },
    { id: 'create-editor', label: 'Editor project', href: f.scriptEditor ? routes.videoEditor() : routes.videoEditorNew(), icon: 'editor' },
    { id: 'create-youtube-video', label: 'YouTube Video', href: routes.youtubeVideo(), icon: 'youtubeVideo' },
    ...(rec ? [{ id: 'create-record', label: 'Recording', href: rec, icon: 'record' as const }] : []),
    ...(f.t2v ? [{ id: 'create-ai-video', label: 'AI Video', href: routes.aiVideoNew(), icon: 'aiVideo' as const }] : []),
    { id: 'create-studio', label: 'AI Studio', href: '/app/studio', icon: 'studio' as const },
    { id: 'create-motion-studio', label: 'Motion Studio', href: '/app/motion-studio/new?type=documentary', icon: 'motionStudio' as const },
  ]
}

export function buildSidebarNav(f: SidebarNavFlags): SidebarNavItem[] {
  const rec = recordHref(f)
  const items: (SidebarNavItem | null)[] = [
    { id: 'home', label: 'Home', href: routes.app(), icon: 'home', group: 'home' },
    { id: 'clips', label: 'Clips', href: '/app/clips/new', icon: 'clips', group: 'products' },
    { id: 'streamer', label: 'Streamer', href: '/app/streamer', icon: 'streamer', group: 'products' },
    { id: 'editor', label: 'Editor', href: routes.videoEditor(), icon: 'editor', group: 'products' },
    { id: 'youtube-video', label: 'YouTube Video', href: routes.youtubeVideo(), icon: 'youtubeVideo', group: 'products' },
    { id: 'captions', label: 'AI Captions', href: '/app/captions', icon: 'captions', group: 'products' },
    rec ? { id: 'record', label: 'Record', href: rec, icon: 'record', group: 'products' } : null,
    f.t2v ? { id: 'ai-video', label: 'AI Video', href: routes.aiVideoNew(), icon: 'aiVideo', group: 'products' } : null,
    { id: 'studio', label: 'Studio', href: '/app/studio', icon: 'studio', group: 'products' },
    { id: 'ad-studio', label: 'Ad Studio', href: '/app/ad-studio', icon: 'studio', group: 'products' },
    { id: 'motion-studio', label: 'Motion Studio', href: '/app/motion-studio', icon: 'motionStudio', group: 'products' },
    { id: 'agent-lab', label: 'Agent Lab', href: '/app/agent-lab', icon: 'agentLab', group: 'products' },
    { id: 'media', label: 'Media', href: '/app/clips/media', icon: 'media', group: 'library' },
    { id: 'brand', label: 'Brand kit', href: '/app/clips/brand', icon: 'brand', group: 'library' },
    { id: 'templates', label: 'Templates', href: '/app/clips/templates', icon: 'templates', group: 'library' },
    { id: 'exports', label: 'Exports', href: '/app/exports', icon: 'exports', group: 'library' },
    { id: 'learn', label: 'Learn', href: '/app/help', icon: 'learn', group: 'footer' },
    { id: 'settings', label: 'Settings', href: '/app/settings', icon: 'settings', group: 'footer' },
  ]
  return items.filter((x): x is SidebarNavItem => x !== null)
}

/**
 * Video-editing products are hidden from the menu while Agent Lab is the product. Their pages are not deleted and
 * still open by URL; flip this to false to bring the items (and the Create menu and clip projects) back.
 */
export const VIDEO_NAV_HIDDEN = true

const VIDEO_NAV_IDS = new Set([
  'home', 'clips', 'streamer', 'editor', 'youtube-video', 'captions', 'record', 'ai-video', 'studio', 'ad-studio',
  'motion-studio', 'media', 'brand', 'templates', 'exports',
])

/** Group headings in the sidebar, in order. The top group has no heading. */
export const NAV_GROUP_LABELS: Partial<Record<SidebarNavGroup, string>> = {
  communication: 'Communication',
  customers: 'Customers',
  business: 'Business',
  build: 'Build',
}

/**
 * Phase 2 surfaces (Deuce t123u/t124u, Dec 19 2026): Agents and World are hidden from every main navigation menu
 * and mode bar (left sidebar + mobile drawer, top headers, /chat composer mode tabs). No pages, routes, components,
 * or APIs are removed; they still open by URL. Flip this to true in Phase 2 to restore every entry in one line.
 */
export const SHOW_PHASE2_NAV_SURFACES = false

/** Nav ids that belong to Phase 2 and stay hidden while SHOW_PHASE2_NAV_SURFACES is false. World stays hidden. Agents is shown again (John, Dec 24 2026). */
export const PHASE2_NAV_IDS: ReadonlySet<string> = new Set(['world'])

/** Hidden from the main side menu only. Pages stay reachable by URL (John, Dec 24 2026). */
export const MAIN_MENU_HIDDEN_IDS: ReadonlySet<string> = new Set(['free-chat', 'images'])

/** True when a Phase 2 surface (Agents / World) may appear in navigation and mode bars. */
export function isPhase2NavVisible(): boolean {
  return SHOW_PHASE2_NAV_SURFACES
}

/** Top-level Agents item (no bloated dropdown; internals live inside Agent Settings). */
export const AGENT_PARENT: SidebarNavItem = { id: 'agent', label: 'Agents', href: '/app/agent-lab', icon: 'agentLab', group: 'top' }

/** Legacy agent sub-pages removed from the main sidebar (all routes remain alive by URL; core internals moved into Agent Settings). */
export const AGENT_PAGES: SidebarNavItem[] = []

/**
 * Ultra-lean unified Transovo main menu (John Jones, Dec 18 2026):
 * 4 top-level items (Chat, Agents, Images, Builder) + Settings in the footer.
 * Cleanly maps 1:1 to web and the upcoming mobile app.
 */
export const PLATFORM_NAV: SidebarNavItem[] = [
  { id: 'free-chat', label: 'Chat', href: '/chat', icon: 'freeChat', group: 'top' },
  AGENT_PARENT,
  { id: 'agent-code', label: 'Code', href: '/app/agent-lab/code', icon: 'agentCode', group: 'top' },
  { id: 'images', label: 'Images', href: '/images', icon: 'imagesStudio', group: 'top' },
  { id: 'agent-builder', label: 'Builder', href: '/app/agent-lab/builder', icon: 'agentBuilder', group: 'top' },
  { id: 'world', label: 'World', href: '/world', icon: 'world', group: 'top' },
]

/** Every primary menu item in display order. */
export const AGENT_NAV: SidebarNavItem[] = PLATFORM_NAV

/** The menu as shown: ultra-lean top nav + Settings in footer. */
export function visibleSidebarNav(f: SidebarNavFlags): SidebarNavItem[] {
  const base = buildSidebarNav(f).filter(
    (i) => i.id !== 'agent-lab' && i.id !== 'learn' && !(VIDEO_NAV_HIDDEN && VIDEO_NAV_IDS.has(i.id)),
  )
  const top = (SHOW_PHASE2_NAV_SURFACES ? AGENT_NAV : AGENT_NAV.filter((i) => !PHASE2_NAV_IDS.has(i.id)))
    .filter((i) => !MAIN_MENU_HIDDEN_IDS.has(i.id))
  return [...top, ...base]
}

/** Which unified sidebar item is active for a path. */
export function activeAgentNavId(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/chat' || p.startsWith('/chat/')) return 'free-chat'
  if (p === '/images' || p.startsWith('/images/')) return 'images'
  if (p === '/world' || p.startsWith('/world/')) return 'world'
  if (p === '/app/agent-lab/code' || p.startsWith('/app/agent-lab/code/')) return 'agent-code'
  if (p === '/app/agent-lab/builder' || p.startsWith('/app/agent-lab/builder/')) return 'agent-builder'
  if (p === '/app/agent-lab/security' || p.startsWith('/app/agent-lab/security/')) return 'security'
  if (p === '/app/settings' || p.startsWith('/app/settings/')) return 'settings'
  if (p === '/app/agent-lab' || p.startsWith('/app/agent-lab/')) return 'agent'
  return null
}

/** Exactly one id (or null) is active for any URL. Order matters. */
export function activeSidebarId(pathname: string, search: URLSearchParams | string = ''): string | null {
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/app/ad-studio' || p.startsWith('/app/ad-studio/')) return 'ad-studio'
  if (p === '/app/motion-studio' || p.startsWith('/app/motion-studio/')) return 'motion-studio'
  if (p === '/app/agent-lab' || p.startsWith('/app/agent-lab/')) return 'agent-lab'
  if (p === '/app/studio' || p.startsWith('/app/studio/')) return 'studio'
  if (p === '/app/youtube-video' || p.startsWith('/app/youtube-video/')) return 'youtube-video'
  if (p === '/app/captions' || p.startsWith('/app/captions/')) return 'captions'
  if (p === '/app/clips/new') return 'clips'
  if (p.startsWith('/app/clips/video/templates') || p.startsWith('/app/ai-video/templates')) return 'templates'
  if (p.startsWith('/app/clips/templates')) return 'templates' // every ?tab= / &sub=
  if (p.startsWith('/app/clips/brand')) return 'brand' // kit and ?tab=templates and ?id=
  if (p.startsWith('/app/clips/media')) return 'media'
  if (p === '/app/exports' || p.startsWith('/app/exports/') || p.startsWith('/app/clips/exports')) return 'exports'
  if (
    p.startsWith('/app/ai-video') ||
    p.startsWith('/app/clips/video/') ||
    /^\/app\/clips\/[^/]+\/video(\/|$)/.test(p)
  )
    return 'ai-video'
  if (p === '/app/clips' && sp.get('kind') === 'video') return 'ai-video'
  if (p.startsWith('/app/streamer')) return 'streamer'
  if (p.startsWith('/app/record') || p.startsWith('/app/rooms')) return 'record'
  if (
    p.startsWith('/app/video-editor') ||
    p.startsWith('/app/editor') ||
    /^\/app\/clips\/[^/]+\/(edit|studio|script|story|templates|generate|chat)(\/|$)/.test(p)
  )
    return 'editor'
  if (p === '/app' || p === '/app/home' || p === '/app/dashboard') return 'home'
  if (p === '/app/clips' || p === '/app/clips/trash' || clipsProjectId(p)) return 'clips'
  if (p.startsWith('/app/help') || p.startsWith('/app/learn')) return 'learn'
  if (p.startsWith('/app/settings')) return 'settings'
  return null
}

export function isClipEditRoute(pathname: string): boolean {
  return /^\/app\/(clips|video-editor)\/[^/]+\/(edit|story|templates|generate|chat)\/[^/]+(?:\/|$)/.test(pathname)
}

/** The Chat page itself (not Needs you, Responsibilities, …): fill the area beside the side menu. */
export function isAgentChatRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/app/agent-lab'
}

/** The Builder page (chat + live preview) also fills the area beside the side menu. */
/** The Code agent workspace (projects + coding chat + files/diffs/preview) fills the area beside the side menu. */
export function isCodeRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/app/agent-lab/code' || p.startsWith('/app/agent-lab/code/')
}

export function isBuilderRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/app/agent-lab/builder'
}

export function isFreeChatRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/chat' || p.startsWith('/chat/')
}

export function isImagesStudioRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/images' || p.startsWith('/images/')
}

export function isWorldRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/world' || p.startsWith('/world/')
}
