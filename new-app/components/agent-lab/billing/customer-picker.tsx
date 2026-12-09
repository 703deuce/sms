"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { billing } from "@/lib/billing/client"
import type { Contact } from "@/lib/billing/types"
import { inputCls } from "./ui"
import { contactLabel, prettyPhone, realPhone } from "@/lib/customers/format"

/** Customer combobox: lists CRM contacts on focus, filters as you type (name, phone, email), and searches the CRM for more. */
export function CustomerPicker({ contacts, selected, text, onText, onPick, disabled }: {
  contacts: Contact[]
  selected?: Contact | null
  text: string
  onText: (v: string) => void
  onPick: (c: Contact) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [remote, setRemote] = useState<Contact[]>([])
  const box = useRef<HTMLDivElement>(null)
  const needle = text.trim().toLowerCase()

  useEffect(() => {
    if (!needle || selected) { setRemote([]); return }
    const t = setTimeout(() => {
      billing<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(text.trim())}`).then((r) => setRemote(r.items || [])).catch(() => setRemote([]))
    }, 200)
    return () => clearTimeout(t)
  }, [needle, selected, text])

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [])

  const list = useMemo(() => {
    const local = needle
      ? contacts.filter((c) => [c.name, realPhone(c.phone), c.email].some((f) => (f || "").toLowerCase().includes(needle)))
      : contacts
    const seen = new Set(local.map((c) => c.id))
    return [...local, ...remote.filter((c) => !seen.has(c.id))].slice(0, 50)
  }, [contacts, remote, needle])

  return (
    <div ref={box} className="relative">
      <input id="billing-customer" role="combobox" aria-expanded={open} aria-controls="billing-customer-list" aria-autocomplete="list" autoComplete="off"
        className={`${inputCls} h-11`} placeholder="Search name, email or +phone" disabled={disabled}
        value={selected ? [contactLabel(selected), selected.name ? prettyPhone(selected.phone) || selected.email : null].filter(Boolean).join("  ") : text}
        onFocus={() => setOpen(true)}
        onChange={(e) => { onText(e.target.value); setOpen(true) }}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter" && open && list.length === 1) { e.preventDefault(); onPick(list[0]); setOpen(false) } }} />
      {open ? (
        <ul id="billing-customer-list" role="listbox" className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
          {list.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">No matching contacts. Type a full +phone number to add a new customer.</li> : null}
          {list.map((c) => (
            <li key={c.id} role="option" aria-selected={selected?.id === c.id}
              className="flex min-h-11 cursor-pointer flex-col justify-center rounded-md px-3 py-1.5 text-sm hover:bg-accent"
              onMouseDown={(e) => { e.preventDefault(); onPick(c); setOpen(false) }}>
              <span className="font-medium">{contactLabel(c)}</span>
              <span className="text-meta text-muted-foreground">{[prettyPhone(c.phone), c.email].filter(Boolean).join("  ·  ")}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
