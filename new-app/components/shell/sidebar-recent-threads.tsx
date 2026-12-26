'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Check,
  ChevronRight,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  FREE_CHAT_OPEN_SEARCH_EVENT,
  FREE_CHAT_THREADS_EVENT,
  deleteFreeChatThread,
  getActiveFreeChatThreadId,
  listFreeChatThreads,
  renameFreeChatThread,
  requestNewFreeChatThread,
  requestSelectFreeChatThread,
  restoreFreeChatThread,
  setFreeChatThreadPinned,
  type FreeChatThread,
} from '@/lib/free-chat-threads'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { conversationsListUrl, fetchAgentLabConversations } from '@/lib/agent-lab-conversations-cache'

export const AGENT_THREADS_CHANGED_EVENT = 'transovo:agent-threads-changed'
export const AGENT_NEW_THREAD_EVENT = 'transovo:agent-new-thread'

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

type DateGroupLabel = 'Pinned' | 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older'

function dateGroupForThread(t: FreeChatThread, now: Date): DateGroupLabel {
  if (t.pinned) return 'Pinned'
  const d = new Date(t.updatedAt || '')
  if (Number.isNaN(d.getTime())) return 'Older'
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 86_400_000
  const startOf7d = startOfToday - 7 * 86_400_000
  const ts = d.getTime()
  if (ts >= startOfToday) return 'Today'
  if (ts >= startOfYesterday) return 'Yesterday'
  if (ts >= startOf7d) return 'Previous 7 Days'
  return 'Older'
}

const GROUP_ORDER: DateGroupLabel[] = ['Pinned', 'Today', 'Yesterday', 'Previous 7 Days', 'Older']

function groupThreads(threads: FreeChatThread[]): Array<{ label: DateGroupLabel; items: FreeChatThread[] }> {
  const now = new Date()
  const buckets = new Map<DateGroupLabel, FreeChatThread[]>()
  for (const t of threads) {
    const g = dateGroupForThread(t, now)
    const list = buckets.get(g) ?? []
    list.push(t)
    buckets.set(g, list)
  }
  return GROUP_ORDER.filter((g) => (buckets.get(g)?.length ?? 0) > 0).map((label) => ({
    label,
    items: buckets.get(label)!,
  }))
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
  const [agentThreadsHasMore, setAgentThreadsHasMore] = useState(false)
  const [agentThreadsLoadingMore, setAgentThreadsLoadingMore] = useState(false)
  const agentThreadsOffsetRef = useRef(0)
  const [allOpen, setAllOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [undoThread, setUndoThread] = useState<FreeChatThread | null>(null)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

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
    const onOpenSearch = () => {
      setAllOpen(true)
      window.setTimeout(() => searchInputRef.current?.focus(), 40)
    }
    window.addEventListener(FREE_CHAT_THREADS_EVENT, refreshFreeThreads)
    window.addEventListener('storage', refreshFreeThreads)
    window.addEventListener(FREE_CHAT_OPEN_SEARCH_EVENT, onOpenSearch)
    return () => {
      window.removeEventListener(FREE_CHAT_THREADS_EVENT, refreshFreeThreads)
      window.removeEventListener('storage', refreshFreeThreads)
      window.removeEventListener(FREE_CHAT_OPEN_SEARCH_EVENT, onOpenSearch)
    }
  }, [onFreeChat, refreshFreeThreads])

  useEffect(() => {
    if (!menuOpenId) return
    const onOutside = () => setMenuOpenId(null)
    window.addEventListener('click', onOutside)
    return () => window.removeEventListener('click', onOutside)
  }, [menuOpenId])

  useEffect(() => {
    if (!allOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAllOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [allOpen])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    }
  }, [])

  const handleDeleteWithUndo = useCallback((thread: FreeChatThread) => {
    setMenuOpenId(null)
    deleteFreeChatThread(thread.id)
    setUndoThread(thread)
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    undoTimerRef.current = setTimeout(() => {
      setUndoThread(null)
      undoTimerRef.current = null
    }, 5000)
  }, [])

  const handleUndoDelete = useCallback(() => {
    if (!undoThread) return
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    restoreFreeChatThread(undoThread)
    setUndoThread(null)
  }, [undoThread])

  const startRename = useCallback((t: FreeChatThread) => {
    setMenuOpenId(null)
    setRenamingId(t.id)
    setRenameDraft(t.title || '')
  }, [])

  const commitRename = useCallback(
    (id: string) => {
      if (renameDraft.trim()) renameFreeChatThread(id, renameDraft)
      setRenamingId(null)
    },
    [renameDraft],
  )

  const filteredModalThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return freeThreads
    return freeThreads.filter((t) => (t.title || 'Untitled chat').toLowerCase().includes(q))
  }, [freeThreads, searchQuery])

  const visibleGroups = useMemo(() => groupThreads(freeThreads.slice(0, 8)), [freeThreads])
  const modalGroups = useMemo(() => groupThreads(filteredModalThreads), [filteredModalThreads])

  // Sync /app/agent-lab last 5 chats only (event-driven, zero polling; Load more fetches 5 more each time)
  const agentMapRef = useRef<{ map: Record<string, string>; default_id: string }>({ map: {}, default_id: '' })
  const refreshAgentThreads = useCallback(async (reuse = false) => {
    try {
      const [convData, mapRes] = await Promise.all([
        fetchAgentLabConversations<AgentConv>(conversationsListUrl(), { reuse }),
        fetch('/api/agent-lab/gb14/agents/conversation-map', { cache: 'no-store' }),
      ])
      const mapData = mapRes.ok
        ? ((await mapRes.json()) as { map?: Record<string, string>; default_id?: string })
        : { map: {}, default_id: '' }
      const cmap = mapData.map || {}
      const defId = mapData.default_id || ''
      agentMapRef.current = { map: cmap, default_id: defId }
      const targetAgent = currentAgentId || defId || ''
      const allConvs = convData.conversations ?? []
      agentThreadsOffsetRef.current = typeof convData.nextOffset === 'number' ? convData.nextOffset : allConvs.length
      setAgentThreadsHasMore(Boolean(convData.hasMore))
      const filtered = targetAgent
        ? allConvs.filter((c) => (cmap[c.id] ?? defId) === targetAgent)
        : allConvs
      setAgentThreads(filtered.length > 0 || currentAgentId ? filtered : allConvs)
    } catch {
      /* ignore network hiccups */
    }
  }, [currentAgentId])

  const loadMoreAgentThreads = useCallback(async () => {
    if (agentThreadsLoadingMore || !agentThreadsHasMore) return
    setAgentThreadsLoadingMore(true)
    try {
      const offset = agentThreadsOffsetRef.current
      const convData = await fetchAgentLabConversations<AgentConv>(conversationsListUrl({ offset }))
      const nextSlice = convData.conversations ?? []
      agentThreadsOffsetRef.current = typeof convData.nextOffset === 'number' ? convData.nextOffset : offset + nextSlice.length
      setAgentThreadsHasMore(Boolean(convData.hasMore))
      const { map: cmap, default_id: defId } = agentMapRef.current
      const targetAgent = currentAgentId || defId || ''
      const filtered = targetAgent ? nextSlice.filter((c) => (cmap[c.id] ?? defId) === targetAgent) : nextSlice
      const additions = filtered.length > 0 || currentAgentId ? filtered : nextSlice
      setAgentThreads((prev) => {
        const seen = new Set(prev.map((c) => c.id))
        const fresh = additions.filter((c) => !seen.has(c.id))
        return fresh.length ? [...prev, ...fresh] : prev
      })
    } catch {
      /* ignore network hiccups */
    } finally {
      setAgentThreadsLoadingMore(false)
    }
  }, [agentThreadsLoadingMore, agentThreadsHasMore, currentAgentId])

  useEffect(() => {
    if (!onAgentLab) return
    // Defer slightly so the sidebar recent-threads request never competes with the open chat's first paint.
    const timer = window.setTimeout(() => void refreshAgentThreads(true), 150)
    const onChanged = () => void refreshAgentThreads()
    window.addEventListener(AGENT_THREADS_CHANGED_EVENT, onChanged)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener(AGENT_THREADS_CHANGED_EVENT, onChanged)
    }
  }, [onAgentLab, refreshAgentThreads])

  if (!onFreeChat && !onAgentLab) return null

  const closePhone = () => {
    if (isMobile) setOpenMobile(false)
  }

  if (onFreeChat) {
    return (
      <>
        <SidebarGroup data-nav-group="recent-chats" className="group-data-[collapsible=icon]:hidden">
          <div className="flex items-center justify-between px-2 pb-1">
            <SidebarGroupLabel className="px-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Chats
            </SidebarGroupLabel>
            <div className="flex items-center gap-0.5">
              {freeThreads.length > 0 && (
                <Button variant="ghost" size="icon-xs"
                  type="button"
                  onClick={() => {
                    setAllOpen(true)
                    window.setTimeout(() => searchInputRef.current?.focus(), 40)
                  }}
                  title="Search chats (⌘K)"
                  aria-label="Search chats"
                  data-testid="sidebar-search-chats-btn"
                  className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-sidebar-accent hover:text-sidebar-foreground max-md:size-11"
                >
                  <Search className="size-3.5" />
                </Button>
              )}
              <Button variant="ghost" size="icon-xs"
                type="button"
                onClick={() => {
                  requestNewFreeChatThread()
                  closePhone()
                }}
                title="New chat"
                aria-label="New chat"
                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-sidebar-accent hover:text-sidebar-foreground max-md:size-11"
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
          </div>

          {freeThreads.length === 0 ? (
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">
              Your recent chats appear here.
            </p>
          ) : (
            <div className="space-y-2.5">
              {visibleGroups.map((grp) => (
                <div key={grp.label} data-testid={`sidebar-group-${grp.label.toLowerCase().replace(/\s+/g, '-')}`}>
                  <div className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground/75">
                    {grp.label}
                  </div>
                  <SidebarMenu>
                    {grp.items.map((t) => (
                      <SidebarMenuItem key={t.id} className="group/row relative">
                        {renamingId === t.id ? (
                          <div className="flex items-center gap-1 px-2 py-1">
                            <Input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(t.id)
                                if (e.key === 'Escape') setRenamingId(null)
                              }}
                              onBlur={() => commitRename(t.id)}
                              aria-label="Rename chat"
                              className="h-7 min-w-0 flex-1 rounded-md border border-[#1652f0]/40 bg-white px-2 text-xs text-[#0b1f33] focus:outline-none max-md:h-11"
                            />
                            <Button variant="ghost" size="icon-xs"
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => commitRename(t.id)}
                              aria-label="Save name"
                              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-[#1652f0] text-white max-md:size-11"
                            >
                              <Check className="size-3" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center">
                            <SidebarMenuButton
                              isActive={activeFreeId === t.id}
                              onClick={() => {
                                requestSelectFreeChatThread(t.id)
                                closePhone()
                              }}
                              className="h-8 min-w-0 flex-1 gap-2 rounded-md pr-7 pl-2.5 max-md:h-11 max-md:pr-11 text-xs font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-foreground"
                            >
                              {t.pinned ? (
                                <Pin className="size-3 shrink-0 text-[#1652f0]" />
                              ) : (
                                <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                              )}
                              <span className="min-w-0 flex-1 truncate">{t.title || 'Untitled chat'}</span>
                              <span className="shrink-0 text-[10px] text-muted-foreground group-hover/row:hidden">
                                {formatShortTime(t.updatedAt)}
                              </span>
                            </SidebarMenuButton>
                            <Button variant="ghost" size="icon-xs"
                              type="button"
                              aria-label="Chat options"
                              data-testid="sidebar-thread-menu-btn"
                              onClick={(e) => {
                                e.stopPropagation()
                                setMenuOpenId((cur) => (cur === t.id ? null : t.id))
                              }}
                              className="absolute right-1 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 max-md:size-11 transition-opacity hover:bg-sidebar-accent hover:text-sidebar-foreground group-hover/row:opacity-100 focus-visible:opacity-100"
                            >
                              <MoreHorizontal className="size-3.5" />
                            </Button>
                          </div>
                        )}

                        {menuOpenId === t.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-8 right-1 z-40 w-36 max-md:top-11 overflow-hidden rounded-xl border border-[#dce5f0] bg-white p-1 shadow-[0_12px_28px_-10px_rgba(11,31,51,0.22)]"
                          >
                            <Button variant="ghost" size="sm"
                              type="button"
                              onClick={() => startRename(t)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium max-md:min-h-11 text-[#334155] hover:bg-[#f2f6ff] hover:text-[#0f3fc4] whitespace-normal"
                            >
                              <Pencil className="size-3.5" />
                              <span>Rename</span>
                            </Button>
                            <Button variant="ghost" size="sm"
                              type="button"
                              onClick={() => {
                                setFreeChatThreadPinned(t.id, !t.pinned)
                                setMenuOpenId(null)
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium max-md:min-h-11 text-[#334155] hover:bg-[#f2f6ff] hover:text-[#0f3fc4] whitespace-normal"
                            >
                              {t.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                              <span>{t.pinned ? 'Unpin' : 'Pin to top'}</span>
                            </Button>
                            <Button variant="ghost" size="sm"
                              type="button"
                              onClick={() => handleDeleteWithUndo(t)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium max-md:min-h-11 text-[#df1b41] hover:bg-[#fef2f2] whitespace-normal"
                            >
                              <Trash2 className="size-3.5" />
                              <span>Delete</span>
                            </Button>
                          </div>
                        )}
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </div>
              ))}
              {freeThreads.length > 8 && (
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => {
                    setAllOpen(true)
                    window.setTimeout(() => searchInputRef.current?.focus(), 40)
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-sidebar-accent h-auto"
                >
                  <span>See all ({freeThreads.length})</span>
                  <ChevronRight className="size-3.5" />
                </Button>
              )}
            </div>
          )}
        </SidebarGroup>

        {/* Undo delete toast */}
        {undoThread && (
          <div
            role="status"
            data-testid="chat-delete-undo-toast"
            className="fixed right-4 bottom-4 z-[90] flex items-center gap-3 rounded-xl border border-[#d6e0f0] bg-[#0b1f33] px-3.5 py-2.5 text-xs font-medium text-white shadow-lg"
          >
            <span className="max-w-[200px] truncate">Deleted “{undoThread.title || 'Untitled chat'}”</span>
            <Button variant="ghost" size="sm"
              type="button"
              onClick={handleUndoDelete}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1652f0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0f3fc4] h-auto"
            >
              <RotateCcw className="size-3" />
              Undo
            </Button>
          </div>
        )}

        {allOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f33]/40 p-4 backdrop-blur-[2px]"
            onClick={() => setAllOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="All Recent Chats"
              data-testid="all-recent-chats-modal"
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#dce5f0] bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">All Recent Chats</h2>
                <Button variant="ghost"
                  type="button"
                  onClick={() => setAllOpen(false)}
                  aria-label="Close all chats"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"
                >
                  <X className="size-4" />
                </Button>
              </div>
              <div className="border-b border-border/70 px-3.5 py-2.5">
                <div className="flex items-center gap-2 rounded-xl border border-[#d6e0f0] bg-[#f8fafd] px-3 py-1.5 focus-within:border-[#1652f0]/50 focus-within:bg-white">
                  <Search className="size-3.5 shrink-0 text-[#64748b]" aria-hidden />
                  <Input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search chats…"
                    aria-label="Filter recent chats"
                    data-testid="recent-chats-filter-input"
                    className="w-full bg-transparent text-xs text-[#0b1f33] placeholder:text-[#64748b] focus:outline-none max-md:min-h-11"
                  />
                  {searchQuery && (
                    <Button variant="ghost"
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear filter"
                      className="text-[#64748b] hover:text-[#0b1f33] max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-3">
                {modalGroups.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">No matching chats found.</p>
                ) : (
                  modalGroups.map((grp) => (
                    <div key={grp.label}>
                      <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        {grp.label}
                      </div>
                      <div className="space-y-0.5">
                        {grp.items.map((t) => (
                          <div
                            key={t.id}
                            className="group flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[#f4f7fc]"
                          >
                            <Button variant="ghost"
                              type="button"
                              onClick={() => {
                                requestSelectFreeChatThread(t.id)
                                setAllOpen(false)
                                closePhone()
                              }}
                              className="min-w-0 flex-1 text-left max-md:min-h-11 whitespace-normal"
                            >
                              <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
                                {t.pinned && <Pin className="size-3 shrink-0 text-[#1652f0]" />}
                                <span className="truncate">{t.title || 'Untitled chat'}</span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {t.messages.length} message{t.messages.length === 1 ? '' : 's'} · {formatShortTime(t.updatedAt)}
                              </p>
                            </Button>
                            <Button variant="ghost"
                              type="button"
                              onClick={() => setFreeChatThreadPinned(t.id, !t.pinned)}
                              aria-label={t.pinned ? 'Unpin chat' : 'Pin chat'}
                              className="rounded-md p-1.5 text-muted-foreground opacity-70 hover:bg-[#eaf1ff] hover:text-[#0f3fc4] max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"
                            >
                              {t.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                            </Button>
                            <Button variant="destructive"
                              type="button"
                              onClick={() => handleDeleteWithUndo(t)}
                              aria-label="Delete chat"
                              className="rounded-md p-1.5 text-muted-foreground opacity-70 hover:bg-destructive/10 hover:text-destructive max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </>
    )
  }

  // /app/agent-lab contextual threads for the active agent (starts with 5; Load more adds 5 each time)
  const visibleAgent = agentThreads
  return (
    <>
      <SidebarGroup data-nav-group="recent-agent-threads" className="group-data-[collapsible=icon]:hidden">
        <div className="flex items-center justify-between px-2 pb-1">
          <SidebarGroupLabel className="px-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Threads
          </SidebarGroupLabel>
          <Button variant="ghost" size="icon-xs"
            type="button"
            onClick={() => {
              if (onAgentLab) {
                const ev = new Event(AGENT_NEW_THREAD_EVENT, { cancelable: true })
                window.dispatchEvent(ev)
                if (ev.defaultPrevented) {
                  closePhone()
                  return
                }
              }
              const sp = new URLSearchParams()
              if (currentAgentId) sp.set('agent', currentAgentId)
              sp.set('new', '1')
              router.push(`/app/agent-lab?${sp.toString()}`)
              closePhone()
            }}
            title="New thread"
            aria-label="New thread"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-sidebar-accent hover:text-sidebar-foreground max-md:size-11"
          >
            <Plus className="size-3.5" />
          </Button>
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
          {agentThreadsHasMore ? (
            <SidebarMenuItem>
              <Button variant="ghost" size="sm"
                type="button"
                disabled={agentThreadsLoadingMore}
                onClick={() => void loadMoreAgentThreads()}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-sidebar-accent h-auto"
              >
                <span>{agentThreadsLoadingMore ? 'Loading…' : 'Load more'}</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarGroup>

      {allOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">All Agent Threads</h2>
              <Button variant="ghost"
                type="button"
                onClick={() => setAllOpen(false)}
                aria-label="Close all threads"
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"
              >
                <X className="size-4" />
              </Button>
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
