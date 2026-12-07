"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { billingUpload } from "@/lib/billing/client"
import { money } from "@/lib/billing/format"
import type { CatalogItem, Line, TaxRate } from "@/lib/billing/types"
import { lineAmount, taxLabel } from "@/lib/billing/totals"
import { inputCls } from "./ui"
import { MoneyInput, QtyInput } from "./money-input"
import { ImagePlus, Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"

export function emptyLine(): Line {
  return { name: "", quantity_milli: 1000, quantity: 1, unit_price_cents: 0, amount_cents: 0, optional: false, selected: true, option_group: "", description: "", kind: "other" }
}

const KINDS = [["material", "Material"], ["labor", "Service"], ["other", "Other"]] as const

export function ItemsTab({ lines, catalog, taxRates = [], isEst, discountCents, currency, disabled, onChange, onDiscount }: {
  lines: Line[]
  catalog: CatalogItem[]
  taxRates?: TaxRate[]
  isEst: boolean
  discountCents: number
  currency: string
  disabled?: boolean
  onChange: (lines: Line[]) => void
  onDiscount: (cents: number) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [catalogKind, setCatalogKind] = useState("all")
  const setLine = (i: number, p: Partial<Line>) => {
    const next = lines.map((l, n) => (n === i ? { ...l, ...p } : l)).map((l) => ({ ...l, amount_cents: lineAmount(l) }))
    onChange(next)
  }
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= lines.length) return
    const next = [...lines]; [next[i], next[j]] = [next[j], next[i]]
    onChange(next); setOpen(null)
  }

  // internal numbers: never sent to the customer
  const active = lines.filter((l) => l.name.trim() && (!l.optional || l.selected) && !l.option_group)
  const revenue = active.reduce((a, l) => a + l.amount_cents, 0) - discountCents
  const withCost = active.filter((l) => l.cost_cents != null)
  const cost = withCost.reduce((a, l) => a + Math.round((l.quantity_milli / 1000) * (l.cost_cents ?? 0)), 0)
  const profit = revenue - cost
  const margin = revenue > 0 && withCost.length ? Math.round((profit / revenue) * 1000) / 10 : null
  const byKind = (k: string) => active.filter((l) => (l.kind || "other") === k).reduce((a, l) => a + l.amount_cents, 0)

  async function photo(i: number, file?: File | null) {
    if (!file) return
    try {
      const r = await billingUpload("photo", file)
      setLine(i, { photo_id: r.id, photo_url: r.url })
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed") }
  }

  // Options first (Billing fix 4) and Services / Materials grouping (fix 5):
  // the list renders in blocks — one per option group on estimates — and each
  // block sub-groups by kind when it mixes services and materials. Editing
  // always works on the original line indexes, so nothing about the saved
  // document changes shape.
  const optionGroupsPresent: string[] = isEst ? [...new Set(lines.map((l) => (l.option_group || "").trim()).filter(Boolean))] : []
  const addOption = () => {
    const existing = new Set(optionGroupsPresent)
    let n = existing.size + 1
    while (existing.has(`Option ${n}`)) n++
    onChange([...lines, { ...emptyLine(), option_group: `Option ${n}` }])
  }
  type Indexed = { l: Line; i: number }
  type Sub = { key: string; subheading?: string; items: Indexed[] }
  type Block = { key: string; heading?: string; subs: Sub[] }
  const indexed = lines.map((l, i) => ({ l, i }))
  // Within any one section (the whole list, the Included lines, or one option
  // group), lines sub-group under Services / Materials headings when that
  // section mixes both kinds among its named lines — the same rule the
  // customer document applies (fix 5). A single-kind section stays flat, and
  // ordering controls keep working on the original line indexes throughout.
  const kindSubs = (items: Indexed[]): Sub[] => {
    const named = items.filter((x) => x.l.name.trim())
    const both = named.some((x) => (x.l.kind || "other") === "labor") && named.some((x) => (x.l.kind || "other") === "material")
    if (!both) return [{ key: "__flat", items }]
    return ([["labor", "Services"], ["material", "Materials"], ["other", "Other"]] as const)
      .map(([k, label]) => ({ key: k, subheading: label, items: items.filter((x) => (x.l.kind || "other") === k) }))
      .filter((s) => s.items.length > 0)
  }
  let blocks: Block[]
  if (optionGroupsPresent.length > 0) {
    blocks = [
      { key: "__base", heading: "Included in every option", items: indexed.filter((x) => !(x.l.option_group || "").trim()) },
      ...optionGroupsPresent.map((g) => ({ key: g, heading: g, items: indexed.filter((x) => (x.l.option_group || "").trim() === g) })),
    ].filter((b) => b.items.length > 0).map((b) => ({ key: b.key, heading: b.heading, subs: kindSubs(b.items) }))
  } else {
    blocks = [{ key: "__all", subs: kindSubs(indexed) }]
  }
  const renderLine = (l: Line, i: number) => (
        <li key={l.id ?? i} className="space-y-2 py-3">
          <div className="flex gap-2">
            <Input className="h-11 flex-1" value={l.name} placeholder="Name" aria-label="Line name" disabled={disabled} onChange={(e) => setLine(i, { name: e.target.value })} />
            <div className="flex">
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30" disabled={disabled || i === 0} aria-label="Move up" onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30" disabled={disabled || i === lines.length - 1} aria-label="Move down" onClick={() => move(i, 1)}>↓</button>
              <button type="button" className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-destructive" disabled={disabled} aria-label="Remove line" onClick={() => onChange(lines.filter((_, n) => n !== i))}><Trash2 className="size-4" /></button>
            </div>
          </div>
          <Input className="h-11" value={l.description || ""} placeholder="Description" aria-label="Line description" disabled={disabled} onChange={(e) => setLine(i, { description: e.target.value })} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <label className="text-meta text-muted-foreground">Quantity<QtyInput className="mt-1 h-11" value={l.quantity_milli} disabled={disabled} onValue={(m) => setLine(i, { quantity_milli: m })} aria-label="Quantity" /></label>
            <label className="text-meta text-muted-foreground">Price<MoneyInput className="mt-1 h-11" value={l.unit_price_cents} disabled={disabled} onValue={(c) => setLine(i, { unit_price_cents: c ?? 0 })} aria-label="Price" /></label>
            <label className="text-meta text-muted-foreground">Tax
              <select className={`${inputCls} mt-1 h-11`} value={l.tax_rate_id || ""} aria-label="Tax" disabled={disabled} onChange={(e) => setLine(i, { tax_rate_id: e.target.value || null })}>
                <option value="">No tax</option>
                {taxRates.filter((r) => r.active || r.id === l.tax_rate_id).map((r) => <option key={r.id} value={r.id}>{taxLabel(r)}</option>)}
              </select>
            </label>
            <label className="text-meta text-muted-foreground">Type
              <select className={`${inputCls} mt-1 h-11`} value={l.kind || "other"} disabled={disabled} onChange={(e) => setLine(i, { kind: e.target.value })}>{KINDS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            </label>
            <div className="flex items-end text-right text-sm tabular-nums"><span className="ml-auto pb-3 font-medium">{money(l.amount_cents, currency)}</span></div>
          </div>
          <button type="button" className="text-meta text-primary underline-offset-4 hover:underline" disabled={disabled} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{open === i ? "Fewer options" : "More options"}</button>
          {open === i ? (
            <div className="grid gap-3 rounded-[var(--radius-card)] bg-muted/40 p-3 sm:grid-cols-2">
              {isEst ? (
                <>
                  <label className="text-meta text-muted-foreground">Package or option group<Input className="mt-1 h-11" value={l.option_group || ""} placeholder="Good, Better, Best" disabled={disabled} onChange={(e) => setLine(i, { option_group: e.target.value })} /></label>
                  <label className="flex h-11 items-center justify-between gap-2 self-end text-sm"><span>Optional add-on</span><Switch checked={!!l.optional} disabled={disabled} onCheckedChange={(v) => setLine(i, { optional: v, selected: v ? !!l.selected : true })} /></label>
                  <label className="flex h-11 items-center justify-between gap-2 text-sm"><span>Customer can change quantity</span><Switch checked={!!l.qty_editable} disabled={disabled} onCheckedChange={(v) => setLine(i, { qty_editable: v })} /></label>
                </>
              ) : null}
              <label className="text-meta text-muted-foreground">Line discount<MoneyInput className="mt-1 h-11" value={l.discount_cents ?? 0} disabled={disabled} onValue={(c) => setLine(i, { discount_cents: c ?? 0 })} aria-label="Line discount" /></label>
              <label className="text-meta text-muted-foreground">Your cost per unit (never shown to the customer)<MoneyInput className="mt-1 h-11" allowEmpty value={l.cost_cents ?? null} disabled={disabled} onValue={(c) => setLine(i, { cost_cents: c })} aria-label="Your cost per unit" /></label>
              <div className="sm:col-span-2">
                <div className="text-meta text-muted-foreground">Photo</div>
                <div className="mt-1 flex items-center gap-3">
                  {l.photo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.photo_url} alt="" className="size-14 rounded-lg object-cover" /> : null}
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm transition-colors duration-300 ease-out-soft hover:bg-muted/50 focus-within:ring-[3px] focus-within:ring-ring/50">
                    <ImagePlus className="size-4" /> {l.photo_url ? "Replace" : "Add photo"}
                    <input type="file" accept="image/png,image/jpeg,image/gif" className="sr-only" onChange={(e) => void photo(i, e.target.files?.[0])} />
                  </label>
                  {l.photo_url ? <Button type="button" variant="ghost" size="sm" className="h-11" onClick={() => setLine(i, { photo_id: null, photo_url: null })}><X className="size-4" /> Remove</Button> : null}
                </div>
              </div>
            </div>
          ) : null}
        </li>
  )

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {catalog.length > 0 ? (
          <>
            <select className={`${inputCls} h-11 w-36`} value={catalogKind} aria-label="Filter the catalog by kind" disabled={disabled} onChange={(e) => setCatalogKind(e.target.value)}>
              <option value="all">All kinds</option>
              <option value="labor">Services</option>
              <option value="material">Materials</option>
              <option value="other">Other</option>
            </select>
            <select className={`${inputCls} h-11 max-w-xs flex-1`} defaultValue="" aria-label="Add from catalog" disabled={disabled} onChange={(e) => {
              const item = catalog.find((c) => c.id === e.target.value)
              e.currentTarget.selectedIndex = 0
              if (!item) return
              onChange([...lines, { ...emptyLine(), name: item.name, description: item.description || "", unit_price_cents: item.unit_price_cents, cost_cents: item.cost_cents ?? null, catalog_item_id: item.id, amount_cents: item.unit_price_cents, tax_rate_id: item.taxable === false ? null : item.tax_rate_id ?? null, kind: item.kind || "other" }])
            }}>
              <option value="">Add from catalog</option>
              {catalog.filter((c) => catalogKind === "all" || (c.kind || "other") === catalogKind).map((c) => <option key={c.id} value={c.id}>{c.name}, {money(c.unit_price_cents, currency)}</option>)}
            </select>
          </>
        ) : null}
        <Button type="button" variant="outline" className="h-11" disabled={disabled} onClick={() => onChange([...lines, emptyLine()])}><Plus className="size-4" /> Add line</Button>
      </div>

      {isEst ? (
        <div className="rounded-[var(--radius-card)] border border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-section-title">Options</div>
              <p className="mt-1 text-sm text-muted-foreground">Options let the customer pick — most businesses offer two or three. Lines outside an option are included in every one.</p>
            </div>
            <Button type="button" variant="ghost" className="h-11" disabled={disabled} onClick={addOption}><Plus className="size-4" /> {optionGroupsPresent.length > 0 ? "Add another option" : "Add an option"}</Button>
          </div>
          {optionGroupsPresent.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {optionGroupsPresent.map((g) => <span key={g} className="rounded-full bg-muted px-2.5 py-1 text-meta">{g}: {lines.filter((l) => (l.option_group || "").trim() === g).length} lines</span>)}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="border-y border-border">
        {blocks.map((b) => (
          <div key={b.key}>
            {b.heading ? <div className="border-b border-border bg-muted/30 py-2 text-meta font-medium uppercase tracking-[0.08em] text-muted-foreground">{b.heading}</div> : null}
            {b.subs.map((s) => (
              <div key={s.key}>
                {s.subheading ? <div className="py-1.5 text-meta font-medium text-muted-foreground">{s.subheading}</div> : null}
                <ul className="divide-y divide-border">
                  {s.items.map(({ l, i }) => renderLine(l, i))}
                </ul>
              </div>
            ))}
          </div>
        ))}
        {lines.length === 0 ? <p className="py-6 text-sm text-muted-foreground">No lines yet. Add one above.</p> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Discount<MoneyInput className="mt-1 h-11" value={discountCents} disabled={disabled} onValue={(c) => onDiscount(c ?? 0)} aria-label="Discount" /></label>
        {taxRates.length === 0 ? <p className="self-end text-meta text-muted-foreground">Add tax rates in settings to charge tax on a line.</p> : null}
      </div>

      {margin !== null ? (
        <div className="rounded-[var(--radius-card)] border border-border p-4">
          <div className="flex items-baseline justify-between"><div className="text-section-title">Profit</div><div className="text-meta text-muted-foreground">Internal only</div></div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-meta text-muted-foreground">Revenue</dt><dd className="text-xl font-light tabular-nums">{money(revenue, currency)}</dd></div>
            <div><dt className="text-meta text-muted-foreground">Cost</dt><dd className="text-xl font-light tabular-nums">{money(cost, currency)}</dd></div>
            <div><dt className="text-meta text-muted-foreground">Profit</dt><dd className="text-xl font-light tabular-nums">{money(profit, currency)}</dd></div>
            <div><dt className="text-meta text-muted-foreground">Margin</dt><dd className="text-xl font-light tabular-nums">{margin}%</dd></div>
          </dl>
          <p className="mt-3 text-meta text-muted-foreground">Materials {money(byKind("material"), currency)}, services {money(byKind("labor"), currency)}, other {money(byKind("other"), currency)}.</p>
        </div>
      ) : null}
    </section>
  )
}
