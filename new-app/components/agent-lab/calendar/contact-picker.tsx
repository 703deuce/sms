'use client'

import { useEffect, useRef, useState } from 'react'
import { UserRound, X } from 'lucide-react'
import { cal } from '@/lib/calendar/client'
import type { CalContact } from '@/lib/calendar/types'
import { cn } from '@/lib/utils'
import { contactLabel, prettyPhone } from '@/lib/customers/format'
import { inputCls } from './cal-frame'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** Search the CRM contact list (the same people as SMS and CRM) and pick one. */
export function ContactPicker({
  value,
  onChange,
  placeholder = 'Search contacts by name, phone or email',
}: {
  value: { id: string; label: string } | null
  onChange: (c: { id: string; label: string; contact: CalContact } | null) => void
  placeholder?: string
}) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<CalContact[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    if (!open) return
    const n = ++seq.current
    setBusy(true)
    const t = setTimeout(async () => {
      try {
        const r = await cal<{ items: CalContact[] }>(`contacts?q=${encodeURIComponent(q.trim())}`)
        if (n === seq.current) setHits(r.items ?? [])
      } catch {
        if (n === seq.current) setHits([])
      } finally {
        if (n === seq.current) setBusy(false)
      }
    }, 180)
    return () => clearTimeout(t)
  }, [q, open])

  if (value) {
    return (
      <div className="flex h-11 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm">
        <UserRound className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{value.label}</span>
        <Button variant="custom" type="button" aria-label="Remove contact" className="text-muted-foreground hover:text-foreground" onClick={() => onChange(null)}>
          <X className="size-4" />
        </Button>
      </div>
    )
  }
  return (
    <div className="relative">
      <Input
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        aria-label="Contact"
        className={inputCls}
      />
      {open && (
        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-[var(--radius-panel)] border border-border bg-background shadow-md">
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">{busy ? 'Searching…' : 'No contacts match.'}</p>
          ) : (
            <ul className="divide-y divide-border">
              {hits.map((c) => (
                <li key={c.id}>
                  <Button variant="custom"
                    type="button"
                    className={cn('flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted/50')}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange({ id: c.id, label: contactLabel(c), contact: c })
                      setOpen(false)
                      setQ('')
                    }}
                  >
                    <span className="font-medium">{contactLabel(c)}</span>
                    <span className="text-meta text-muted-foreground">
                      {[c.name ? prettyPhone(c.phone) : null, c.email].filter(Boolean).join(' · ')}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
