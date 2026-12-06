'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bell } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { useNotifications, type AgentNotification } from '@/components/agent-lab/agent-lab-extras'
import { agentFileUrl } from '@/lib/agent-lab/file-url'
import { chatHref, displayName } from '@/lib/agent-lab/ops'
import { formatWhen } from '@/lib/format'
import { cn } from '@/lib/utils'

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
  const unreadText = unread > 99 ? '99+' : String(unread)

  const openItem = (n: AgentNotification) => {
    if (!n.read) void markRead([n.id])
    setOpen(false)
    if (n.conversationId) router.push(chatHref(n.conversationId))
    else if (n.kind === 'ask') router.push('/app/agent-lab?panel=vault')
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative text-muted-foreground max-md:size-11" aria-label={unread ? `Notifications, ${unreadText} unread` : 'Notifications'}>
            <Bell />
            {unread > 0 && (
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
            Notifications{unread ? <span className="ml-1.5 font-normal text-muted-foreground">{unreadText} unread</span> : null}
          </p>
          <Button variant="link" size="sm" className="max-md:h-11" onClick={() => void markRead()} disabled={!unread}>
            Mark all read
          </Button>
        </div>
        <ul className="max-h-[min(70vh,28rem)] overflow-y-auto">
          {items.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing yet. Finished work, reminders and alerts show up here.</li>
          ) : (
            items.slice(0, 50).map((n) => (
              <li key={n.id} className="border-b last:border-0">
                <button type="button" onClick={() => openItem(n)} className="flex min-h-14 w-full gap-3 px-4 py-3 text-left hover:bg-muted">
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-border' : 'bg-primary')} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className={cn('min-w-0 flex-1 truncate text-sm', !n.read && 'font-medium')}>{displayName(n.title) || n.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{KIND_LABEL[n.kind] ?? n.kind}</span>
                    </span>
                    {n.body && n.body !== n.title ? <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{n.body}</span> : null}
                    <span className="text-[11px] text-muted-foreground">{formatWhen(n.createdAt)}</span>
                  </span>
                </button>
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
            ))
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
