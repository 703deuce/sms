'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type EditKind = 'text' | 'email' | 'tel' | 'number' | 'date' | 'select' | 'checkbox' | 'url'

/** Attio-style attribute row: label on the left, value on the right, click to edit in place, Enter saves, Esc cancels. */
export function EditableRow({
  label,
  value,
  display,
  kind = 'text',
  options,
  placeholder = 'Empty',
  onSave,
  readOnly,
}: {
  label: string
  value: string
  display?: React.ReactNode
  kind?: EditKind
  options?: { value: string; label: string }[]
  placeholder?: string
  onSave?: (v: string) => Promise<void>
  readOnly?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null)
  useEffect(() => setDraft(value), [value])
  useEffect(() => {
    if (editing) ref.current?.focus()
  }, [editing])
  // One save per edit: Enter disables the input, which blurs it and used to save a second time (two "Updated tags" entries).
  const inFlight = useRef(false)
  async function commit(v = draft) {
    if (inFlight.current) return
    if (v === value) return setEditing(false)
    inFlight.current = true
    setBusy(true)
    setErr(null)
    try {
      await onSave?.(v)
      setEditing(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 1200)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  const empty = !value
  return (
    <div className="group grid grid-cols-[112px_1fr] items-start gap-3 py-[7px]">
      <dt className="truncate pt-[5px] text-[12.5px] text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        {editing && !readOnly ? (
          kind === 'select' ? (
            <select
              ref={ref}
              value={draft}
              disabled={busy}
              onChange={(e) => void commit(e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
              className="h-8 w-full rounded-md border border-primary/50 bg-white px-2 text-[13.5px] outline-none ring-3 ring-primary/15"
            >
              <option value="">—</option>
              {options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              ref={ref}
              type={kind === 'tel' ? 'tel' : kind}
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => void commit()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commit()
                if (e.key === 'Escape') {
                  inFlight.current = true // the blur that follows must not save the cancelled edit
                  setTimeout(() => { inFlight.current = false }, 0)
                  setDraft(value)
                  setEditing(false)
                }
              }}
              className="h-8 w-full rounded-md border border-primary/50 bg-white px-2 text-[13.5px] outline-none ring-3 ring-primary/15"
            />
          )
        ) : kind === 'checkbox' ? (
          <input type="checkbox" checked={value === 'true'} disabled={readOnly || busy} onChange={(e) => void commit(String(e.target.checked))} className="mt-1.5 size-3.5 accent-primary" aria-label={label} />
        ) : (
          <button
            type="button"
            disabled={readOnly}
            onClick={() => setEditing(true)}
            className={cn(
              '-mx-2 flex min-h-8 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left text-[13.5px] transition-colors',
              !readOnly && 'hover:bg-secondary',
              empty ? 'text-muted-foreground/60' : 'text-foreground',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{empty ? placeholder : display ?? value}</span>
            {busy ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : saved ? <Check className="size-3.5 text-success" /> : null}
          </button>
        )}
        {err ? <p className="mt-1 text-[12px] text-destructive">{err}</p> : null}
      </dd>
    </div>
  )
}
