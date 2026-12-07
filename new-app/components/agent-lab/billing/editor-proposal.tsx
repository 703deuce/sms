"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { billing } from "@/lib/billing/client"
import type { Section } from "@/lib/billing/types"
import { areaCls, inputCls } from "./ui"
import { ArrowDown, ArrowUp, BookOpen, Plus, Trash2 } from "lucide-react"
import { ConfirmDialog } from "@/components/app/confirm-dialog"

type Block = { id: string; name: string; kind: string; title?: string | null; body: string }

const KIND_LABEL: Record<string, string> = { cover: "Cover", intro: "About us", scope: "Scope of work", pricing: "Pricing", terms: "Terms", signature: "Signature", text: "Text", notes: "Notes" }
const ADDABLE: Section["kind"][] = ["intro", "scope", "text", "terms"]

export function starterSections(title: string): Section[] {
  return [
    { id: "cover", kind: "cover", title: title || "Proposal", sub: "Prepared just for you" },
    { id: "intro", kind: "intro", title: "About us", body: "" },
    { id: "scope", kind: "scope", title: "Scope of work", body: "" },
    { id: "pricing", kind: "pricing", title: "Investment" },
    { id: "terms", kind: "terms", title: "Terms", body: "" },
    { id: "signature", kind: "signature", title: "Approval" },
  ]
}

export function ProposalTab({ sections, onChange, title, financingOn, onFinancing, disabled }: {
  sections: Section[]
  onChange: (s: Section[]) => void
  title: string
  financingOn: boolean
  onFinancing: (v: boolean) => void
  disabled?: boolean
}) {
  const [blocks, setBlocks] = useState<Block[]>([])
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => { void billing<{ blocks: Block[] }>("content-blocks").then((r) => setBlocks(r.blocks)).catch(() => {}) }, [])
  const set = (i: number, p: Partial<Section>) => onChange(sections.map((s, n) => (n === i ? { ...s, ...p } : s)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= sections.length) return
    const next = [...sections]; [next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const uid = () => `s${Math.random().toString(36).slice(2, 7)}`

  if (sections.length === 0) {
    return (
      <section className="rounded-[var(--radius-card)] border border-dashed border-border p-6">
        <div className="text-section-title">Make this a proposal</div>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">Add a cover, an introduction, the scope of work, terms, and a signature around your pricing. Customers see each section and you see which ones they read.</p>
        <Button type="button" className="mt-4 h-11" disabled={disabled} onClick={() => onChange(starterSections(title))}>Start from the standard proposal</Button>
      </section>
    )
  }

  return (
    <section className="space-y-4">
      <ul className="space-y-3">
        {sections.map((s, i) => (
          <li key={s.id} className="rounded-[var(--radius-card)] border border-border p-3">
            <div className="flex items-center gap-2">
              <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{KIND_LABEL[s.kind] ?? s.kind}</span>
              <Input className="h-11 flex-1" value={s.title} disabled={disabled} onChange={(e) => set(i, { title: e.target.value })} placeholder="Section title" aria-label="Section title" />
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30" disabled={disabled || i === 0} aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp className="size-4" /></button>
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30" disabled={disabled || i === sections.length - 1} aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown className="size-4" /></button>
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-destructive" disabled={disabled} aria-label="Remove section" onClick={() => onChange(sections.filter((_, n) => n !== i))}><Trash2 className="size-4" /></button>
            </div>
            {s.kind === "cover" ? <Input className="mt-2 h-11" value={s.sub || ""} disabled={disabled} onChange={(e) => set(i, { sub: e.target.value })} placeholder="Subtitle" aria-label="Cover subtitle" /> : null}
            {["intro", "scope", "terms", "text", "notes"].includes(s.kind) ? <textarea className={`${areaCls} mt-2 min-h-28`} value={s.body || ""} disabled={disabled} onChange={(e) => set(i, { body: e.target.value })} placeholder="Write here. Start a line with a dash for a bullet." aria-label={`${s.title} text`} /> : null}
            {s.kind === "pricing" ? <p className="mt-2 text-meta text-muted-foreground">Your line items and totals appear here. Edit them on the Items tab.</p> : null}
            {s.kind === "signature" ? <p className="mt-2 text-meta text-muted-foreground">The customer types or draws their signature here to accept.</p> : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {ADDABLE.map((k) => <Button key={k} type="button" variant="outline" size="sm" className="h-11" disabled={disabled} onClick={() => {
          const at = sections.findIndex((x) => x.kind === "pricing")
          const next = [...sections]; next.splice(k === "terms" ? (sections.findIndex((x) => x.kind === "signature") < 0 ? next.length : sections.findIndex((x) => x.kind === "signature")) : at < 0 ? next.length : at, 0, { id: uid(), kind: k, title: KIND_LABEL[k], body: "" })
          onChange(next)
        }}><Plus className="size-4" /> {KIND_LABEL[k]}</Button>)}
        {!sections.some((s) => s.kind === "cover") ? <Button type="button" variant="outline" size="sm" className="h-11" disabled={disabled} onClick={() => onChange([{ id: "cover", kind: "cover", title: title || "Proposal", sub: "" }, ...sections])}><Plus className="size-4" /> Cover</Button> : null}
      </div>
      {blocks.length > 0 ? (
        <label className="flex items-center gap-2 text-sm"><BookOpen className="size-4 text-muted-foreground" />
          <select className={`${inputCls} h-11 max-w-xs`} defaultValue="" aria-label="Insert from content library" disabled={disabled} onChange={(e) => {
            const b = blocks.find((x) => x.id === e.target.value)
            e.currentTarget.selectedIndex = 0
            if (!b) return
            const at = sections.findIndex((x) => x.kind === "pricing")
            const next = [...sections]; next.splice(at < 0 ? next.length : at, 0, { id: uid(), kind: (["intro", "scope", "terms"].includes(b.kind) ? b.kind : "text") as Section["kind"], title: b.title || b.name, body: b.body })
            onChange(next)
          }}>
            <option value="">Insert from the content library</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      ) : null}
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm"><span>Show the financing line on this proposal</span>
        <input type="checkbox" className="size-5" checked={financingOn} disabled={disabled} onChange={(e) => onFinancing(e.target.checked)} /></label>
      <Button type="button" variant="ghost" size="sm" className="h-11" disabled={disabled} onClick={() => setConfirmReset(true)}>Back to the standard layout</Button>
      <ConfirmDialog open={confirmReset} title="Back to the standard layout?" description="This removes all proposal sections from this estimate. The line items and totals stay as they are." confirmLabel="Remove sections" destructive onClose={() => setConfirmReset(false)} onConfirm={() => { setConfirmReset(false); onChange([]) }} />
    </section>
  )
}
