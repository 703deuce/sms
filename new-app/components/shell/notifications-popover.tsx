'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bell } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { useNotifications, type AgentNotification } from '@/components/agent-lab/agent-lab-extras'
import { agentFileUrl } from '@/lib/agent-lab/file-url'
import { chatHref, displayName } from '@/lib/agent-lab/ops'
import { formatWhen } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Repeating notices of one type (a disk alert every hour: "Disk 94.5% used", "Disk 94.1% used", …) collapse into one row: the
 *  newest of them, with how many there were. The type is the kind plus the title with its numbers taken out. */
type NotificationGroup = { key: string; latest: AgentNotification; ids: number[]; count: number; unread: boolean }
export function groupNotifications(items: AgentNotification[]): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>()
  const order: string[] = []
  for (const n of items) {
    const typeKey = n.conversationId && n.kind !== "alert" ? `id:${n.id}` : `${n.kind}:${(n.title || '').toLowerCase().replace(/[\d.,:%]+/g, '#').replace(/\s+/g, ' ').trim()}`
    const g = groups.get(typeKey)
    if (g) {
      g.ids.push(n.id)
      g.count += 1
      if (!n.read) g.unread = true
      if ((Date.parse(n.createdAt) || 0) > (Date.parse(g.latest.createdAt) || 0)) g.latest = n
    } else {
      groups.set(typeKey, { key: typeKey, latest: n, ids: [n.id], count: 1, unread: !n.read })
      order.push(typeKey)
    }
  }
  return order.map((k) => groups.get(k)!)
}

const KIND_LABEL: Record<string, string> = { run_done: 'Finished', reminder: 'Reminder', alert: 'Alert', info: 'Note', ask: 'Needs you' }

/**
 * The one bell in the app header. It used to read /api/notifications (the old Clips video feed, always empty here) and
 * linked to /app/streamer, so it never showed the agent's notifications. It now reads the Agent Lab feed
 * (/api/agent-lab/notifications, the same one the chat used), marks read, and opens the chat a notification belongs to.
 */
export function NotificationsPopover() {
  const router = useRouter()
  const { items, unread, markRead } = useNotifications(() => {})
  const [open, setOpen] = useState(false)
  // One count text for the badge, the label and the header, so they never disagree (1412 unread shows as 99+ everywhere).
  const groups = useMemo(() => groupNotifications(items), [items])
  // The badge counts unread notices by type (one disk alert, not dozens); older unread beyond the loaded page still count.
  const loadedUnread = items.filter((n) => !n.read).length
  const shownUnread = groups.filter((g) => g.unread).length + Math.max(0, unread - loadedUnread)
  const unreadText = shownUnread > 99 ? '99+' : String(shownUnread)

  const openItem = (g: NotificationGroup) => {
    const n = g.latest
    if (g.unread) void markRead(g.ids)
    setOpen(false)
    if (n.conversationId) router.push(chatHref(n.conversationId))
    else if (n.kind === 'ask') router.push('/app/agent-lab?panel=vault')
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative text-muted-foreground max-md:size-11" aria-label={shownUnread ? `Notifications, ${unreadText} unread` : 'Notifications'}>
            <Bell />
            {shownUnread > 0 && (
              <span aria-hidden className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {unreadText}
              </span>
            )}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-[min(94vw,24rem)] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
          <p className="text-sm font-semibold">
            Notifications{shownUnread ? <span className="ml-1.5 font-normal text-muted-foreground">{unreadText} unread</span> : null}
          </p>
          <Button variant="link" size="sm" className="max-md:h-11" onClick={() => void markRead()} disabled={!shownUnread}>
            Mark all read
          </Button>
        </div>
        <ul className="flex max-h-[min(70vh,28rem)] flex-col overflow-x-hidden overflow-y-auto" data-testid="notifications-list">
          {items.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing yet. Finished work, reminders and alerts show up here.</li>
          ) : (
            groups.slice(0, 50).map((g) => { const n = g.latest; const read = !g.unread; return (
              <li key={g.key} className="shrink-0 border-b last:border-0" data-testid="notification-row">
                <Button variant="ghost" type="button" onClick={() => openItem(g)} className="flex h-auto min-h-14 w-full min-w-0 shrink-0 items-start justify-start gap-3 rounded-none px-4 py-3 text-left leading-snug hover:bg-muted whitespace-normal">
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', read ? 'bg-border' : 'bg-primary')} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className={cn('min-w-0 flex-1 truncate text-sm', !read && 'font-medium')}>{displayName(n.title) || n.title}</span>
                      {g.count > 1 ? <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground" title={`${g.count} notices of this type`}>×{g.count}</span> : null}
                      <span className="shrink-0 text-xs text-muted-foreground">{KIND_LABEL[n.kind] ?? n.kind}</span>
                    </span>
                    {n.body && n.body !== n.title ? <span className="line-clamp-2 break-words text-xs leading-relaxed text-muted-foreground">{n.body}</span> : null}
                    <span className="text-xs text-muted-foreground">{g.count > 1 ? `Latest ${formatWhen(n.createdAt)} · ${g.count - 1} earlier` : formatWhen(n.createdAt)}</span>
                  </span>
                </Button>
                {n.files.length ? (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 px-9 pb-3 text-xs">
                    {n.files.slice(0, 4).map((f, i) => (
                      <a key={f} className="inline-flex min-h-8 items-center underline" href={agentFileUrl(f)} target="_blank" rel="noreferrer">
                        {n.fileNames?.[i] || (f.startsWith('/') ? f.split('/').pop() : 'File')}
                      </a>
                    ))}
                  </div>
                ) : null}
              </li>
            )})
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
