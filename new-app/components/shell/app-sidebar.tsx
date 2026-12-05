'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Activity,
  Bot,
  Brain,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Captions,
  Clapperboard,
  Film as MotionStudioIcon,
  Download,
  Film,
  FlaskConical,
  GraduationCap,
  History,
  Folder,
  KeyRound,
  House,
  Images,
  Inbox,
  LayoutTemplate,
  ListChecks,
  MessageSquare,
  LayoutDashboard,
  Monitor,
  Palette,
  Phone,
  Plug,
  Radio,
  Scissors,
  Settings,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Video,
  WandSparkles,
  Hammer,
  type LucideIcon,
} from 'lucide-react'
import { LogoMark } from '@/components/brand/logo-mark'
import { DriveWorkspaceSwitcher } from '@/components/drive/drive-workspace-switcher'
import { ClipsProjectsNav } from '@/components/shell/clips-projects-nav'
import { SidebarCreateMenu } from '@/components/shell/sidebar-create-menu'
import { useClipsWorkspace } from '@/components/providers/clips-workspace-provider'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'
import { useAgents } from '@/components/agent-lab/team/use-team'
import { agentHref } from '@/lib/agent-lab/team'
import { isScriptEditorEnabled } from '@/lib/features/script-editor'
import { isT2vFeatureEnabled } from '@/lib/features/t2v'
import { useRecordingEnabled, useSoloRecordingEnabled } from '@/lib/recording/use-recording-enabled'
import {
  VIDEO_NAV_HIDDEN,
  activeAgentNavId,
  activeSidebarId,
  createMenuItems,
  visibleSidebarNav,
  type SidebarNavGroup,
  type SidebarNavIcon,
  type SidebarNavItem,
} from '@/lib/sidebar-nav'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar'

const HEAVY_NAV_HREF_NO_PREFETCH = new Set([
  '/app/streamer',
  '/app/exports',
  '/app/record',
  '/app/video-editor',
  '/app/rooms',
  '/app/rooms/new',
])

const ICONS: Record<SidebarNavIcon, LucideIcon> = {
  home: House,
  clips: Scissors,
  streamer: Radio,
  editor: Clapperboard,
  youtubeVideo: Film,
  record: Video,
  aiVideo: Sparkles,
  studio: WandSparkles,
  motionStudio: MotionStudioIcon,
  captions: Captions,
  media: Images,
  brand: Palette,
  templates: LayoutTemplate,
  exports: Download,
  learn: GraduationCap,
  settings: Settings,
  agentLab: Bot,
  agentChat: MessageSquare,
  agentNeeds: Inbox,
  agentResponsibilities: ListChecks,
  agentActivity: Activity,
  agentCalendar: CalendarDays,
  agentCalls: Phone,
  agentAssignments: BriefcaseBusiness,
  agentPermissions: ShieldCheck,
  agentConnections: Plug,
  agentComputer: Monitor,
  agentFiles: Folder,
  agentHome: LayoutDashboard,
  agentMemory: Brain,
  agentGoals: Target,
  agentTeam: Users,
  agentBrain: BookOpen,
  agentVault: KeyRound,
  agentSkills: Sparkles,
  agentRules: ScrollText,
  agentImprovements: History,
  agentBuilder: Hammer,
}

const navButtonClass =
  'relative h-9 max-md:h-11 gap-3 rounded-md px-2.5 text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-foreground data-[active=true]:before:absolute data-[active=true]:before:left-0 data-[active=true]:before:inset-y-2 data-[active=true]:before:w-0.5 data-[active=true]:before:rounded-full data-[active=true]:before:bg-primary [&>span:last-child]:whitespace-nowrap [&>span:last-child]:overflow-visible'

function NavItemRow({ item, active }: { item: SidebarNavItem; active: boolean }) {
  const Icon = ICONS[item.icon]
  const { isMobile, setOpenMobile } = useSidebar()
  // On a phone the menu is a slide-over: close it on pick (a same-page link such as ?panel=files does not change the path).
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false)
  }
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={item.id === 'ad-studio' ? undefined : item.label}
        isActive={active}
        aria-current={active ? 'page' : undefined}
        data-nav-id={item.id}
        className={navButtonClass}
        render={
          <Link
            href={item.href}
            title={item.label}
            prefetch={HEAVY_NAV_HREF_NO_PREFETCH.has(item.href) ? false : undefined}
            onClick={() => {
              if (item.id === 'ad-studio') console.info('[nav:ad-studio] navigate', { href: item.href })
              closeOnPhone()
            }}
          />
        }
      >
        <Icon className="size-5" />
        <span>{item.label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/** Phone menu only (t906u): the agents at the top. Desktop keeps them on the dashboard and in the chat's left column (t907u). */
function PhoneAgentsNav() {
  const { data } = useAgents()
  const { setOpenMobile } = useSidebar()
  const pathname = usePathname()
  const search = useSearchParams()
  const onChat = (pathname ?? '').replace(/\/+$/, '') === '/app/agent-lab'
  const current = onChat ? search?.get('agent') || null : null
  const agents = data?.items ?? []
  if (!agents.length) return null
  return (
    <SidebarGroup data-nav-group="agents">
      <SidebarGroupLabel>Agents</SidebarGroupLabel>
      <SidebarMenu>
        {agents.map((a) => (
          <SidebarMenuItem key={a.id}>
            <SidebarMenuButton
              isActive={current === a.id}
              data-nav-id={`agent-${a.id}`}
              className={navButtonClass}
              render={<Link href={agentHref(a.id)} title={a.role || a.name} onClick={() => setOpenMobile(false)} />}
            >
              <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} size="sm" running={a.running} className="-ml-0.5" />
              <span>{a.name}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}

export function AppSidebar({
  recordingNavEnabled = false,
  t2vNavEnabled = false,
  collapsible = 'icon',
}: {
  recordingNavEnabled?: boolean
  t2vNavEnabled?: boolean
  /** TIMELINE_LAYOUT5: 'offcanvas' on the clip editor = no icon column; the editor's menu button slides it in. */
  collapsible?: 'icon' | 'offcanvas'
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { testMode } = useClipsWorkspace()
  const { isMobile } = useSidebar()
  const recordingEnabledClient = useRecordingEnabled()
  const soloRecordingEnabled = useSoloRecordingEnabled()
  const recordingEnabled = recordingNavEnabled || recordingEnabledClient
  const t2vEnabled = t2vNavEnabled || isT2vFeatureEnabled()
  const scriptEditorEnabled = isScriptEditorEnabled()

  useEffect(() => {
    console.info('[nav:ai-video-flag]', { enabled: t2vEnabled })
  }, [t2vEnabled])

  useEffect(() => {
    console.info('[editor:flag]', { enabled: scriptEditorEnabled })
  }, [scriptEditorEnabled])

  const flags = {
    recording: recordingEnabled,
    soloRecording: soloRecordingEnabled,
    scriptEditor: scriptEditorEnabled,
    t2v: t2vEnabled,
  }
  // Menu links that open a chat panel (?panel=vault) keep the open chat's agent and c, so the chat does not switch.
  const onChat = (pathname ?? '').replace(/\/+$/, '') === '/app/agent-lab'
  const keepChat = (href: string) => {
    if (!onChat || !href.startsWith('/app/agent-lab?panel=')) return href
    const sp = new URLSearchParams(href.split('?')[1])
    for (const k of ['agent', 'c']) {
      const v = searchParams?.get(k)
      if (v) sp.set(k, v)
    }
    return `/app/agent-lab?${sp.toString()}`
  }
  const items = visibleSidebarNav(flags).map((i) => ({ ...i, href: keepChat(i.href) }))
  const activeId = activeSidebarId(pathname ?? '', searchParams)
  const activeAgentId = activeAgentNavId(pathname ?? '')
  const group = (g: SidebarNavGroup) => items.filter((i) => i.group === g)

  const footerBody = (
    <>
      <SidebarMenu data-nav-group="footer">
        {group('footer').map((i) => (
          <NavItemRow key={i.id} item={i} active={activeId === i.id} />
        ))}
      </SidebarMenu>
      {testMode && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs group-data-[collapsible=icon]:hidden">
          <p className="flex items-center gap-1.5 font-medium text-warning">
            <FlaskConical className="size-3.5" />
            Test mode
          </p>
          <p className="mt-0.5 text-muted-foreground">All features unlocked. No billing.</p>
        </div>
      )}
    </>
  )

  return (
    <Sidebar collapsible={collapsible} className="border-r border-sidebar-border" data-testid="app-sidebar" data-collapsible-mode={collapsible}>
      <SidebarHeader className="gap-2 p-2">
        <div data-nav-id="workspace-switcher" className="flex items-center gap-2 max-md:[&_button]:min-h-11">
          <LogoMark className="size-7 shrink-0" />
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <DriveWorkspaceSwitcher />
          </div>
        </div>
        {!VIDEO_NAV_HIDDEN && <SidebarCreateMenu items={createMenuItems(flags)} />}
      </SidebarHeader>
      <SidebarContent>
        {/* Agents: top of the phone menu only (t906u); on desktop they are on the dashboard and in the chat's left column (t907u). */}
        {isMobile ? (
          <>
            <PhoneAgentsNav />
            <SidebarSeparator className="mx-3 w-auto" />
          </>
        ) : null}
        <SidebarGroup data-nav-group="agent">
          <SidebarGroupLabel>Agent</SidebarGroupLabel>
          <SidebarMenu>
            {group('agent').map((i) => (
              <NavItemRow key={i.id} item={i} active={activeAgentId === i.id} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarSeparator className="mx-3 w-auto" />
        <SidebarGroup data-nav-group="agentSetup">
          <SidebarMenu>
            {group('agentSetup').map((i) => (
              <NavItemRow key={i.id} item={i} active={activeAgentId === i.id} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
        {!VIDEO_NAV_HIDDEN && (
          <SidebarGroup data-nav-group="home">
            <SidebarMenu>
              <ClipsProjectsNav active={activeId === 'home'} />
            </SidebarMenu>
          </SidebarGroup>
        )}
        {group('products').length > 0 && (
          <SidebarGroup data-nav-group="products">
            <SidebarMenu>
              {group('products').map((i) => (
                <NavItemRow key={i.id} item={i} active={activeId === i.id} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {group('library').length > 0 && (
          <SidebarGroup data-nav-group="library">
            <SidebarGroupLabel>Library</SidebarGroupLabel>
            <SidebarMenu>
              {group('library').map((i) => (
                <NavItemRow key={i.id} item={i} active={activeId === i.id} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {isMobile ? (
          <div data-sidebar="footer" className="mt-auto flex flex-col gap-2 p-2">
            {footerBody}
          </div>
        ) : null}
      </SidebarContent>
      {/* Phone: Learn, Settings and Test mode scroll with the rest (a pinned footer hid everything after Computer, t904u).
          Desktop keeps the pinned footer. */}
      {isMobile ? null : <SidebarFooter>{footerBody}</SidebarFooter>}
      <SidebarRail />
    </Sidebar>
  )
}
