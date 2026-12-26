'use client'

import { useState } from 'react'
import { Check, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'
import type { TeamAgent } from '@/lib/agent-lab/team'
import { cn } from '@/lib/utils'

export type AgentGroupRoom = {
  id: string
  name: string
  agentIds: string[]
  agentNames: string[]
  createdAt: string
  pinned?: boolean
}

export function AgentGroupChatDialog({
  open,
  onOpenChange,
  agents,
  onCreateGroup,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agents: TeamAgent[]
  onCreateGroup: (group: AgentGroupRoom) => void
}) {
  const [name, setName] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleCreate = () => {
    const picked = agents.filter((a) => selectedIds.includes(a.id))
    const finalName = name.trim() || (picked.length ? picked.map((a) => a.name).join(' + ') : 'Multi-Bot Room')
    onCreateGroup({
      id: `group-${Date.now()}`,
      name: finalName,
      agentIds: picked.map((a) => a.id),
      agentNames: picked.length ? picked.map((a) => a.name) : ['Main Agent', 'Research Bot'],
      createdAt: new Date().toISOString(),
    })
    setName('')
    setSelectedIds([])
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] min-w-0 grid-cols-[minmax(0,1fr)] max-h-[calc(100dvh-1.5rem)] overflow-x-hidden overflow-y-auto sm:max-w-md [&>*]:min-w-0" data-testid="agent-group-chat-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-xs">
              <Users className="size-4" />
            </span>
            New Group Chat
          </DialogTitle>
          <DialogDescription className="text-xs">
            Bring several bots into one conversation room so they can collaborate and hand off tasks together.
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-3 py-1">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="group-room-name" className="text-xs font-medium">Room name</Label>
            <Input
              id="group-room-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Launch team, Growth & Code, Daily Ops…"
              className="h-8 w-full min-w-0 text-xs max-md:h-11"
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Bots in this room</Label>
              <Badge variant="secondary" className="text-[10px]">{selectedIds.length} selected</Badge>
            </div>
            <ScrollArea className="max-h-56 w-full min-w-0 overflow-hidden rounded-xl border border-border p-1.5 [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!w-full [&_[data-slot=scroll-area-viewport]>div]:!min-w-0">
              {agents.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-muted-foreground">
                  Your team agents did not load locally (API offline). You can still create a room preview below.
                </div>
              ) : (
                <div className="flex w-full min-w-0 flex-col gap-1">
                  {agents.map((a) => {
                    const checked = selectedIds.includes(a.id)
                    return (
                      <Button
                        key={a.id}
                        type="button"
                        variant="ghost"
                        onClick={() => toggleId(a.id)}
                        className={cn(
                          'h-auto w-full min-w-0 justify-start gap-2.5 rounded-lg px-2.5 py-2 text-left whitespace-normal max-md:min-h-11',
                          checked && 'bg-blue-50/80 ring-1 ring-blue-200 dark:bg-muted',
                        )}
                      >
                        <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} agentId={a.id} isDefault={a.is_default} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-foreground">{a.name}</p>
                          {a.role ? <p className="truncate text-[11px] text-muted-foreground">{a.role}</p> : null}
                        </div>
                        <span
                          className={cn(
                            'grid size-4 shrink-0 place-items-center rounded border',
                            checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-border bg-white dark:bg-background',
                          )}
                        >
                          {checked ? <Check className="size-3" /> : null}
                        </span>
                      </Button>
                    )
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="min-w-0">
          <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="bg-blue-600 text-white hover:bg-blue-700 max-md:h-11"
            onClick={handleCreate}
            data-testid="create-group-chat-submit"
          >
            Create group chat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
