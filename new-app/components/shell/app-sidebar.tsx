'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Activity,
  Bot,
  Brain,
  ChevronRight,
  Contact,
  KanbanSquare,
  ListTodo,
  FileText,
  Receipt,
  CreditCard,
  Hash,
  Headset,
  MessagesSquare,
  MessageSquareText,
  Star,
  Workflow,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Captions,
  ChartColumn,
  Clapperboard,
  Film as MotionStudioIcon,
  Download,
  Film,
  FlaskConical,
  Globe,
  GraduationCap,
  HelpCircle,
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
  PhoneIncoming,
  Plug,
  Radio,
  Repeat,
  Scissors,
  Settings,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Video,
  WandSparkles,
  Code2,
  Hammer,
  type LucideIcon,
} from 'lucide-react'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { LogoMark } from '@/components/brand/logo-mark'
import { Wordmark } from '@/components/brand/wordmark'
import { DriveWorkspaceSwitcher } from '@/components/drive/drive-workspace-switcher'
import { ClipsProjectsNav } from '@/components/shell/clips-projects-nav'
import { SidebarCreateMenu } from '@/components/shell/sidebar-create-menu'
import { SidebarRecentThreads } from '@/components/shell/sidebar-recent-threads'
import { requestOpenProModal } from '@/lib/free-chat-threads'
import { useClipsWorkspace } from '@/components/providers/clips-workspace-provider'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'
import { useAgents } from '@/components/agent-lab/team/use-team'
import { agentHref } from '@/lib/agent-lab/team'
import { isScriptEditorEnabled } from '@/lib/features/script-editor'
import { isT2vFeatureEnabled } from '@/lib/features/t2v'
import { useRecordingEnabled, useSoloRecordingEnabled } from '@/lib/recording/use-recording-enabled'
import {
  AGENT_PAGES,
  AGENT_PARENT,
  NAV_GROUP_LABELS,
  VIDEO_NAV_HIDDEN,
  activeAgentNavId,
  activeSidebarId,
  createMenuItems,
  isFreeChatRoute,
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
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'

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
  freeChat: Sparkles,
  imagesStudio: Images,
  world: Globe,
  agentChat: MessageSquare,
  agentNeeds: Inbox,
  agentResponsibilities: ListChecks,
  agentActivity: Activity,
  agentCalendar: CalendarDays,
  callTracking: PhoneIncoming,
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
  agentCode: Code2,
  security: ShieldAlert,
  inbox: MessagesSquare,
  sms: MessageSquareText,
  receptionist: Headset,
  phoneNumbers: Hash,
  compliance: ShieldCheck,
  contacts: Contact,
  deals: KanbanSquare,
  crmTasks: ListTodo,
  crmReports: ChartColumn,
  crmSequences: Repeat,
  reviews: Star,
  estimates: FileText,
  invoices: Receipt,
  payments: CreditCard,
  automations: Workflow,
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
            prefetch={false}
            onClick={() => {
              if (item.id === 'ad-studio') console.info('[nav:ad-studio] navigate', { href: item.href })
              closeOnPhone()
            }}
          />
        }
      >
        <Icon className="size-5" />
        <span>{item.label}</span>
        {item.planned && <SoonTag />}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/** Small "Soon" tag on menu items whose page is still a placeholder. Hidden when the menu is collapsed to icons. */
function SoonTag() {
  return (
    <span
      data-nav-soon
      className="ml-auto rounded-sm bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium uppercase leading-none tracking-wide text-muted-foreground group-data-[collapsible=icon]:hidden"
    >
      Soon
    </span>
  )
}

/**
 * The Agent dropdown: one row that opens and closes the agent's pages (Chat first, then small sub-headings).
 * Opens by itself when the current page is one of them.
 */
function AgentDropdown({ activeId, hrefFor }: { activeId: string | null; hrefFor: (href: string) => string }) {
  const Icon = ICONS[AGENT_PARENT.icon]
  const { isMobile, setOpenMobile } = useSidebar()
  const inside = activeId !== null && AGENT_PAGES.some((i) => i.id === activeId)
  const [open, setOpen] = useState(inside)
  useEffect(() => {
    if (inside) setOpen(true)
  }, [inside])
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false)
  }
  let lastSection: string | undefined
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="group/agent">
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip={AGENT_PARENT.label}
          isActive={inside && !open}
          data-nav-id={AGENT_PARENT.id}
          aria-expanded={open}
          aria-controls="agent-nav-pages"
          className={navButtonClass}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon className="size-5" />
          <span>{AGENT_PARENT.label}</span>
          <ChevronRight className={cn('ml-auto size-4 shrink-0 transition-transform group-data-[collapsible=icon]:hidden', open && 'rotate-90')} />
        </SidebarMenuButton>
        <CollapsibleContent id="agent-nav-pages">
          <SidebarMenuSub>
            {AGENT_PAGES.map((i) => {
              const SubIcon = ICONS[i.icon]
              const heading = i.section && i.section !== lastSection ? i.section : null
              lastSection = i.section
              return (
                <SidebarMenuSubItem key={i.id}>
                  {heading && (
                    <p data-nav-subheading className="px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted">
                      {heading}
                    </p>
                  )}
                  <SidebarMenuSubButton
                    isActive={activeId === i.id}
                    aria-current={activeId === i.id ? 'page' : undefined}
                    data-nav-id={i.id}
                    render={<Link href={hrefFor(i.href)} prefetch={false} title={i.label} onClick={closeOnPhone} />}
                  >
                    <SubIcon className="size-3.5" />
                    <span>{i.label}</span>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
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
              render={<Link href={agentHref(a.id)} prefetch={false} title={a.role || a.name} onClick={() => setOpenMobile(false)} />}
            >
              <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} agentId={a.id} isDefault={a.is_default} size="sm" running={a.running} className="-ml-0.5" />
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
  const { isMobile, setOpenMobile } = useSidebar()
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
  const footerSettings = group('footer').find((i) => i.id === 'settings')
  const footerLearn = group('footer').find((i) => i.id === 'learn')

  const footerBody = (
    <>
      {isFreeChatRoute(pathname ?? '') && (
        <Button variant="ghost"
          type="button"
          onClick={() => {
            requestOpenProModal('builder')
            if (isMobile) setOpenMobile(false)
          }}
          data-testid="sidebar-builder-pro-card"
          className="group mb-1 flex w-full flex-col rounded-xl border border-[#d6e3fb] bg-gradient-to-br from-[#f2f6ff] via-white to-[#eef8ff] p-2.5 text-left shadow-2xs transition-all hover:border-[#1652f0]/40 hover:shadow-xs group-data-[collapsible=icon]:hidden h-auto whitespace-normal"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0b1f33] group-hover:text-[#0f3fc4]">
              <Hammer className="size-3.5 text-[#1652f0]" aria-hidden />
              Transovo Builder
            </span>
            <ChevronRight className="size-3.5 text-[#1652f0] transition-transform group-hover:translate-x-0.5" aria-hidden />
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#52657a]">
            Turn ideas into live websites &amp; apps in minutes.
          </p>
        </Button>
      )}
      <SidebarMenu data-nav-group="footer">
        {footerSettings && <NavItemRow item={footerSettings} active={activeAgentId === footerSettings.id || activeId === footerSettings.id} />}
        {footerLearn && (
          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              tooltip={footerLearn.label}
              isActive={activeId === footerLearn.id}
              aria-current={activeId === footerLearn.id ? 'page' : undefined}
              data-nav-id={footerLearn.id}
              className="h-7 max-md:h-9 gap-2 rounded-md px-2.5 text-xs text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
              render={<Link href={footerLearn.href} prefetch={false} title={footerLearn.label} onClick={() => isMobile && setOpenMobile(false)} />}
            >
              <HelpCircle className="size-4" />
              <span>{footerLearn.label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
      </SidebarMenu>
      {(pathname ?? '').startsWith('/images') ? (
        <Link
          href="/app/agent-lab/builder"
          prefetch={false}
          data-testid="sidebar-images-discovery-card"
          className="group block rounded-xl border border-[#1652f0]/20 bg-gradient-to-br from-[#f4f8ff] via-white to-[#eef5ff] p-3 text-xs shadow-2xs transition hover:border-[#1652f0]/40 hover:shadow-xs group-data-[collapsible=icon]:hidden"
        >
          <p className="flex items-center gap-1.5 font-semibold text-[#0b1f33]">
            <Sparkles className="size-3.5 shrink-0 text-[#1652f0]" />
            <span>Free Unlimited Images</span>
          </p>
          <p className="mt-1 leading-relaxed text-[#475569]">
            Build apps &amp; autonomous agents with Transovo Builder{' '}
            <span className="inline-block font-semibold text-[#1652f0] transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </p>
        </Link>
      ) : (
        testMode &&
        !isFreeChatRoute(pathname ?? '') && (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs group-data-[collapsible=icon]:hidden">
            <p className="flex items-center gap-1.5 font-medium text-warning">
              <FlaskConical className="size-3.5" />
              Test mode
            </p>
            <p className="mt-0.5 text-muted-foreground">All features unlocked. No billing.</p>
          </div>
        )
      )}
    </>
  )

  return (
    <Sidebar collapsible={collapsible} className="border-r border-sidebar-border" data-testid="app-sidebar" data-collapsible-mode={collapsible}>
      <SidebarHeader className="gap-2 p-2">
        {/* Brand (Tony t2751u): "Transovo AI" wordmark when open, the "T" monogram when collapsed to icons. */}
        <a href="/app" aria-label="Transovo AI home" className="flex h-8 items-center rounded-md px-2 max-md:min-w-11 max-md:h-11 max-md:min-h-11 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <Wordmark className="text-[1.15rem] group-data-[collapsible=icon]:hidden" />
          <LogoMark className="hidden size-7 shrink-0 group-data-[collapsible=icon]:grid" />
        </a>
        {!VIDEO_NAV_HIDDEN && (
          <div data-nav-id="workspace-switcher" className="flex items-center gap-2 max-md:[&_button]:min-h-11">
            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <DriveWorkspaceSwitcher />
            </div>
          </div>
        )}
        {!VIDEO_NAV_HIDDEN && <SidebarCreateMenu items={createMenuItems(flags)} />}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup data-nav-group="top">
          <SidebarMenu>
            {group('top').map((i) => (
              <NavItemRow key={i.id} item={i} active={activeAgentId === i.id} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarSeparator className="mx-3 w-auto group-data-[collapsible=icon]:hidden" />
        <SidebarRecentThreads />
        {(['communication', 'customers', 'business', 'build'] as const).map((g) =>
          group(g).length > 0 ? (
            <SidebarGroup key={g} data-nav-group={g}>
              <SidebarGroupLabel>{NAV_GROUP_LABELS[g]}</SidebarGroupLabel>
              <SidebarMenu>
                {group(g).map((i) => (
                  <NavItemRow key={i.id} item={i} active={activeAgentId === i.id} />
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ) : null,
        )}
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
