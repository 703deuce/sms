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
  | 'studio' | 'motionStudio' | 'media' | 'brand' | 'templates' | 'exports' | 'learn' | 'settings' | 'agentLab'
  | 'agentChat' | 'agentNeeds' | 'agentResponsibilities' | 'agentActivity' | 'agentCalendar' | 'callTracking'
  | 'agentAssignments' | 'agentPermissions' | 'agentConnections' | 'agentComputer' | 'agentFiles' | 'agentHome' | 'agentMemory'
  | 'agentGoals' | 'agentTeam' | 'agentBrain' | 'agentVault' | 'agentSkills' | 'agentRules' | 'agentImprovements' | 'agentBuilder'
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

/** The Agent dropdown row itself. It only opens and closes the sub-pages below; it is not a page. */
export const AGENT_PARENT: SidebarNavItem = { id: 'agent', label: 'Agent', href: '/app/agent-lab', icon: 'agentLab', group: 'top' }

/**
 * Pages under the Agent dropdown (Tony t2727u): Chat first, then the agent's own pages, grouped by a small sub-heading.
 * Agent-specific setup (brain, rules, permissions, skills, ...) lives here, not under Settings.
 */
export const AGENT_PAGES: SidebarNavItem[] = [
  // The existing chat route: opens the agent conversation view with no chat id or ?c= in the link.
  { id: 'agent-chat', label: 'Chat', href: '/app/agent-lab', icon: 'agentChat', group: 'agentSub' },
  { id: 'agent-needs-you', label: 'Needs you', href: '/app/agent-lab/needs-you', icon: 'agentNeeds', group: 'agentSub' },
  { id: 'agent-activity', label: 'Activity', href: '/app/agent-lab/activity', icon: 'agentActivity', group: 'agentSub' },
  { id: 'agent-responsibilities', label: 'Responsibilities', href: '/app/agent-lab/automations?tab=responsibilities', icon: 'agentResponsibilities', group: 'agentSub', section: 'Work' },
  { id: 'agent-assignments', label: 'Assignments', href: '/app/agent-lab/assignments', icon: 'agentAssignments', group: 'agentSub', section: 'Work' },
  { id: 'agent-goals', label: 'Goals', href: '/app/agent-lab/goals', icon: 'agentGoals', group: 'agentSub', section: 'Work' },
  // Click proof Dec 9: the agent's own calendar (work done and coming up, agent filter, Call follow-ups) was only linked
  // from the chat side panel and Team, so people landed on the bookings Calendar instead. It gets its own Work entry.
  { id: 'agent-work-calendar', label: 'Agent calendar', href: '/app/agent-lab/agent-calendar', icon: 'agentCalendar', group: 'agentSub', section: 'Work' },
  { id: 'agent-your-agent', label: 'Your agent', href: '/app/agent-lab/your-agent', icon: 'agentMemory', group: 'agentSub', section: 'Team & knowledge' },
  { id: 'agent-team', label: 'Team', href: '/app/agent-lab/team', icon: 'agentTeam', group: 'agentSub', section: 'Team & knowledge' },
  { id: 'agent-brain', label: 'Business brain', href: '/app/agent-lab/brain', icon: 'agentBrain', group: 'agentSub', section: 'Team & knowledge' },
  { id: 'agent-rules', label: 'Rules', href: '/app/agent-lab/rules', icon: 'agentRules', group: 'agentSub', section: 'Team & knowledge' },
  { id: 'agent-improvements', label: 'Improvements', href: '/app/agent-lab/improvements', icon: 'agentImprovements', group: 'agentSub', section: 'Team & knowledge' },
  { id: 'agent-permissions', label: 'Permissions', href: '/app/agent-lab/permissions', icon: 'agentPermissions', group: 'agentSub', section: 'Access & tools' },
  { id: 'agent-skills', label: 'Skills', href: '/app/agent-lab/skills', icon: 'agentSkills', group: 'agentSub', section: 'Access & tools' },
  { id: 'agent-computer', label: 'Computer', href: '/app/agent-lab/computer', icon: 'agentComputer', group: 'agentSub', section: 'Access & tools' },
  // t904u-t905u: Files, Memory & skills and Pages are off the menu (their pages stay, by URL; Files is in the chat header).
  // Vault opens the chat's existing Vault panel.
  { id: 'agent-vault', label: 'Vault', href: '/app/agent-lab?panel=vault', icon: 'agentVault', group: 'agentSub', section: 'Access & tools' },
]

/**
 * Platform menu (Tony t2724u/t2726u), in order. Items with `planned` open a placeholder page until they are built.
 * Responsibilities moved into Automations (its Responsibilities tab); the Agent menu keeps a link to it. Assignments and Goals stay.
 */
export const PLATFORM_NAV: SidebarNavItem[] = [
  { id: 'agent-home', label: 'Dashboard', href: '/app', icon: 'agentHome', group: 'top' },
  AGENT_PARENT,
  { id: 'inbox', label: 'Inbox', href: '/app/agent-lab/inbox', icon: 'inbox', group: 'communication' },
  { id: 'sms', label: 'SMS', href: '/app/agent-lab/sms', icon: 'sms', group: 'communication' },
  { id: 'receptionist', label: 'AI Receptionist', href: '/app/agent-lab/receptionist', icon: 'receptionist', group: 'communication' },
  { id: 'automations', label: 'Automations', href: '/app/agent-lab/automations', icon: 'automations', group: 'communication' },
  { id: 'phone-numbers', label: 'Phone numbers', href: '/app/agent-lab/phone-numbers', icon: 'phoneNumbers', group: 'communication' },
  // Calls are part of Call tracking now (the old Calls log is its Calls tab): one call area.
  { id: 'call-tracking', label: 'Call tracking', href: '/app/agent-lab/call-tracking', icon: 'callTracking', group: 'communication' },
  { id: 'compliance', label: 'Compliance', href: '/app/agent-lab/compliance', icon: 'compliance', group: 'communication' },
  { id: 'contacts', label: 'Contacts', href: '/app/agent-lab/contacts', icon: 'contacts', group: 'customers' },
  { id: 'deals', label: 'Deals', href: '/app/agent-lab/deals', icon: 'deals', group: 'customers' },
  { id: 'crm-tasks', label: 'Tasks', href: '/app/agent-lab/tasks', icon: 'crmTasks', group: 'customers' },
  { id: 'crm-reports', label: 'Reports', href: '/app/agent-lab/reports', icon: 'crmReports', group: 'customers' },
  { id: 'crm-sequences', label: 'Sequences', href: '/app/agent-lab/sequences', icon: 'crmSequences', group: 'customers' },
  { id: 'agent-calendar', label: 'Calendar', href: '/app/agent-lab/calendar', icon: 'agentCalendar', group: 'customers' },
  { id: 'reviews', label: 'Reviews', href: '/app/agent-lab/reviews', icon: 'reviews', group: 'customers' },
  { id: 'estimates', label: 'Estimates', href: '/app/agent-lab/estimates', icon: 'estimates', group: 'business' },
  { id: 'invoices', label: 'Invoices', href: '/app/agent-lab/invoices', icon: 'invoices', group: 'business' },
  { id: 'payments', label: 'Payments', href: '/app/agent-lab/payments', icon: 'payments', group: 'business' },
  // Tony t2378u/t2380u: the website / app builder (chat + live preview), on the same Agent Lab plumbing.
  { id: 'agent-builder', label: 'Builder', href: '/app/agent-lab/builder', icon: 'agentBuilder', group: 'build' },
  { id: 'security', label: 'Security', href: '/app/agent-lab/security', icon: 'security', group: 'build' },
  { id: 'agent-connections', label: 'Connections', href: '/app/agent-lab/connections', icon: 'agentConnections', group: 'build' },
]

/** Every Agent Lab menu item in display order (platform menu with the Agent pages after the Agent row). */
export const AGENT_NAV: SidebarNavItem[] = PLATFORM_NAV.flatMap((i) => (i.id === AGENT_PARENT.id ? [i, ...AGENT_PAGES] : [i]))

/** The menu as shown: Agent Lab pages first, then whatever products are not hidden, then the footer. */
export function visibleSidebarNav(f: SidebarNavFlags): SidebarNavItem[] {
  const base = buildSidebarNav(f).filter((i) => i.id !== 'agent-lab' && !(VIDEO_NAV_HIDDEN && VIDEO_NAV_IDS.has(i.id)))
  return [...AGENT_NAV, ...base]
}

/** Which Agent Lab menu item is active for a path (null outside Agent Lab). */
export function activeAgentNavId(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/app' || p === '/app/home' || p === '/app/dashboard') return 'agent-home'
  if (p === '/app/agent-lab') return 'agent-chat'
  const hit = AGENT_NAV.find((i) => i.href !== '/app/agent-lab' && i.href !== '/app' && (p === i.href || p.startsWith(`${i.href}/`)))
  return hit?.id ?? null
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
export function isBuilderRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/app/agent-lab/builder'
}
