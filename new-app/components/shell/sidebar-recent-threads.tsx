'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { MessageSquare, Plus, Trash2, X, ChevronRight } from 'lucide-react'
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  FREE_CHAT_THREADS_EVENT,
  deleteFreeChatThread,
  getActiveFreeChatThreadId,
  listFreeChatThreads,
  requestNewFreeChatThread,
  requestSelectFreeChatThread,
  type FreeChatThread,
} from '@/lib/free-chat-threads'

export const AGENT_THREADS_CHANGED_EVENT = 'transovo:agent-threads-changed'

type AgentConv = {
  id: string
  title?: string
  status?: string
  updatedAt?: string | null
  createdAt?: string | null
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60_000)
  if (diffMin < 1) return 'now'
  if (diffMin < 60) return `${diffMin}m`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `${diffH}h`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function SidebarRecentThreads() {
  const pathname = (usePathname() ?? '').replace(/\/+$/, '') || '/'
  const searchParams = useSearchParams()
  const router = useRouter()
  const { isMobile, setOpenMobile } = useSidebar()

  const onFreeChat = pathname === '/chat' || pathname.startsWith('/chat/')
  const onAgentLab = pathname === '/app/agent-lab'

  const [freeThreads, setFreeThreads] = useState<FreeChatThread[]>([])
  const [activeFreeId, setActiveFreeId] = useState<string | null>(null)
  const [agentThreads, setAgentThreads] = useState<AgentConv[]>([])
  const [allOpen, setAllOpen] = useState(false)

  const currentAgentId = searchParams?.get('agent') || null
  const currentConvId = searchParams?.get('c') || null

  // Sync /chat threads from localStorage (event-driven, zero polling)
  const refreshFreeThreads = useCallback(() => {
    setFreeThreads(listFreeChatThreads())
    setActiveFreeId(getActiveFreeChatThreadId())
  }, [])

  useEffect(() => {
    if (!onFreeChat) return
    refreshFreeThreads()
    window.addEventListener(FREE_CHAT_THREADS_EVENT, refreshFreeThreads)
    window.addEventListener('storage', refreshFreeThreads)
    return () => {
      window.removeEventListener(FREE_CHAT_THREADS_EVENT, refreshFreeThreads)
      window.removeEventListener('storage', refreshFreeThreads)
    }
  }, [onFreeChat, refreshFreeThreads])

  // Sync /app/agent-lab threads for the active agent (event-driven, zero polling)
  const refreshAgentThreads = useCallback(async () => {
    try {
      const [convRes, mapRes] = await Promise.all([
        fetch('/api/agent-lab/conversations', { cache: 'no-store' }),
        fetch('/api/agent-lab/gb14/agents/conversation-map', { cache: 'no-store' }),
      ])
      if (!convRes.ok) return
      const convData = (await convRes.json()) as { conversations?: AgentConv[] }
      const mapData = mapRes.ok
        ? ((await mapRes.json()) as { map?: Record<string, string>; default_id?: string })
        : { map: {}, default_id: 'admin' }
      const targetAgent = currentAgentId || mapData.default_id || 'admin'
      const cmap = mapData.map || {}
      const defId = mapData.default_id || 'admin'
      const filtered = (convData.conversations ?? []).filter(
        (c) => (cmap[c.id] ?? defId) === targetAgent,
      )
      setAgentThreads(filtered)
    } catch {
      /* ignore network hiccups */
    }
  }, [currentAgentId])

  useEffect(() => {
    if (!onAgentLab) return
    void refreshAgentThreads()
    const onChanged = () => void refreshAgentThreads()
    window.addEventListener(AGENT_THREADS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(AGENT_THREADS_CHANGED_EVENT, onChanged)
  }, [onAgentLab, refreshAgentThreads])

  if (!onFreeChat && !onAgentLab) return null

  const closePhone = () => {
    if (isMobile) setOpenMobile(false)
  }

  if (onFreeChat) {
    const visible = freeThreads.slice(0, 5)
    return (
      <>
        <SidebarGroup data-nav-group="recent-chats" className="group-data-[collapsible=icon]:hidden">
          <div className="flex items-center justify-between px-2 pb-1">
            <SidebarGroupLabel className="px-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Chats
            </SidebarGroupLabel>
            <button
              type="button"
              onClick={() => {
                requestNewFreeChatThread()
                closePhone()
              }}
              title="New chat"
              aria-label="New chat"
              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
          <SidebarMenu>
            {visible.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs text-muted-foreground">
                Your recent chats appear here.
              </p>
            ) : (
              visible.map((t) => (
                <SidebarMenuItem key={t.id}>
                  <SidebarMenuButton
                    isActive={activeFreeId === t.id}
                    onClick={() => {
                      requestSelectFreeChatThread(t.id)
                      closePhone()
                    }}
                    className="h-8 gap-2 rounded-md px-2.5 text-xs font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-foreground"
                  >
                    <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                    <span className="min-w-0 flex-1 truncate">{t.title || 'Untitled chat'}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{formatShortTime(t.updatedAt)}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))
            )}
            {freeThreads.length > 5 ? (
              <SidebarMenuItem>
                <button
                  type="button"
                  onClick={() => setAllOpen(true)}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-sidebar-accent"
                >
                  <span>See all ({freeThreads.length})</span>
                  <ChevronRight className="size-3.5" />
                </button>
              </SidebarMenuItem>
            ) : null}
          </SidebarMenu>
        </SidebarGroup>

        {allOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
            <div className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">All Recent Chats</h2>
                <button
                  type="button"
                  onClick={() => setAllOpen(false)}
                  aria-label="Close all chats"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {freeThreads.map((t) => (
                  <div
                    key={t.id}
                    className="group flex items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-muted/70"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        requestSelectFreeChatThread(t.id)
                        setAllOpen(false)
                        closePhone()
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium text-foreground">{t.title || 'Untitled chat'}</p>
                      <p className="text-xs text-muted-foreground">
                        {t.messages.length} message{t.messages.length === 1 ? '' : 's'} · {formatShortTime(t.updatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteFreeChatThread(t.id)}
                      aria-label="Delete chat"
                      className="rounded-md p-1.5 text-muted-foreground opacity-70 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </>
    )
  }

  // /app/agent-lab contextual threads for the active agent
  const visibleAgent = agentThreads.slice(0, 6)
  return (
    <>
      <SidebarGroup data-nav-group="recent-agent-threads" className="group-data-[collapsible=icon]:hidden">
        <div className="flex items-center justify-between px-2 pb-1">
          <SidebarGroupLabel className="px-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Threads
          </SidebarGroupLabel>
          <button
            type="button"
            onClick={() => {
              const sp = new URLSearchParams()
              if (currentAgentId) sp.set('agent', currentAgentId)
              sp.set('new', '1')
              router.push(`/app/agent-lab?${sp.toString()}`)
              closePhone()
            }}
            title="New thread"
            aria-label="New thread"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        <SidebarMenu>
          {visibleAgent.length === 0 ? (
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">No threads for this agent yet.</p>
          ) : (
            visibleAgent.map((c) => {
              const sp = new URLSearchParams()
              if (currentAgentId) sp.set('agent', currentAgentId)
              sp.set('c', c.id)
              const href = `/app/agent-lab?${sp.toString()}`
              return (
                <SidebarMenuItem key={c.id}>
                  <SidebarMenuButton
                    isActive={currentConvId === c.id}
                    className="h-8 gap-2 rounded-md px-2.5 text-xs font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-foreground"
                    render={<Link href={href} prefetch={false} onClick={closePhone} />}
                  >
                    <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                    <span className="min-w-0 flex-1 truncate">{c.title || 'Agent thread'}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatShortTime(c.updatedAt ?? c.createdAt)}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })
          )}
          {agentThreads.length > 6 ? (
            <SidebarMenuItem>
              <button
                type="button"
                onClick={() => setAllOpen(true)}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-sidebar-accent"
              >
                <span>See all ({agentThreads.length})</span>
                <ChevronRight className="size-3.5" />
              </button>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarGroup>

      {allOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">All Agent Threads</h2>
              <button
                type="button"
                onClick={() => setAllOpen(false)}
                aria-label="Close all threads"
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {agentThreads.map((c) => {
                const sp = new URLSearchParams()
                if (currentAgentId) sp.set('agent', currentAgentId)
                sp.set('c', c.id)
                return (
                  <Link
                    key={c.id}
                    href={`/app/agent-lab?${sp.toString()}`}
                    prefetch={false}
                    onClick={() => {
                      setAllOpen(false)
                      closePhone()
                    }}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm hover:bg-muted/70"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">{c.title || 'Agent thread'}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatShortTime(c.updatedAt ?? c.createdAt)}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
