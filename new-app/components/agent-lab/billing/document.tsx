"use client"

import { useMemo } from "react"
import { money, prettyTerms, shortDate } from "@/lib/billing/format"
import type { Branding, Estimate, Installment, Invoice, Line, Section } from "@/lib/billing/types"
import { FONTS, fontCss, isHex, onAccent, templateById } from "@/lib/billing/templates"
import { StatusPill } from "./ui"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { contactLabel, prettyPhone } from "@/lib/customers/format"
import { Check, FileText } from "lucide-react"

export type DocKind = "estimate" | "invoice"
export type DocShape = Partial<Estimate & Invoice> & { lines: Line[]; number: string; status: string; currency: string; total_cents: number }

export function optionGroups(lines: Line[]): string[] {
  const s = new Set<string>()
  for (const l of lines) if (l.option_group) s.add(l.option_group)
  return [...s]
}

export type DocStyle = { template?: string | null; accent?: string | null; fontHeading?: string | null; fontBody?: string | null; logoSrc?: string | null; coverSrc?: string | null; logoTone?: "dark" | "light" }

type Props = {
  kind: DocKind
  doc: DocShape
  branding?: Branding | null
  receipt?: boolean
  style?: DocStyle
  interactive?: boolean
  chosen?: string | null
  onChoose?: (g: string) => void
  onToggleOptional?: (id: string, selected: boolean) => void
  onQty?: (id: string, qty: number) => void
  primary?: React.ReactNode
  className?: string
  /** a section id gets this ref callback, used for view tracking */
  registerSection?: (id: string, el: HTMLElement | null) => void
  signature?: React.ReactNode
  /** the live editor preview: sample sections and no actions */
  preview?: boolean
}

function effectiveSections(doc: DocShape, kind: DocKind): Section[] {
  const secs: Section[] = [...(doc.sections ?? [])]
  if (kind === "invoice") {
    // Payment terms and the terms text (carried from the estimate or typed on the invoice) share one section; the
    // invoice footer is printed at the bottom like the PDF, never dropped because terms exist.
    const termsBody = [prettyTerms(doc.terms), doc.terms_text?.trim()].filter(Boolean).join("\n\n")
    return [
      { id: "pricing", kind: "pricing", title: "" },
      ...(doc.notes ? [{ id: "notes", kind: "notes" as const, title: "Notes", body: doc.notes }] : []),
      ...(termsBody ? [{ id: "terms", kind: "terms" as const, title: "Terms", body: termsBody }] : []),
    ]
  }
  if (!secs.some((s) => s.kind === "pricing")) {
    const i = secs.findIndex((s) => s.kind === "terms" || s.kind === "signature")
    secs.splice(i < 0 ? secs.length : i, 0, { id: "pricing", kind: "pricing", title: secs.length ? "Investment" : "" })
  }
  if (doc.notes && !secs.some((s) => s.kind === "notes")) {
    const i = secs.findIndex((s) => s.kind === "pricing")
    secs.splice(i + 1, 0, { id: "notes", kind: "notes", title: "Notes", body: doc.notes })
  }
  if (doc.terms && !secs.some((s) => s.kind === "terms")) {
    const i = secs.findIndex((s) => s.kind === "signature")
    secs.splice(i < 0 ? secs.length : i, 0, { id: "terms", kind: "terms", title: "Terms", body: doc.terms })
  }
  if (!secs.some((s) => s.kind === "signature")) secs.push({ id: "signature", kind: "signature", title: "Approval" })
  return secs
}

export function Document({ kind, doc, branding, receipt, style, interactive, chosen, onChoose, onToggleOptional, onQty, primary, className, registerSection, signature, preview }: Props) {
  const brand = branding ?? doc.branding
  const t = templateById(style?.template ?? doc.template_id ?? brand?.template)
  const accent = isHex(style?.accent) ? style.accent : brand?.accent_custom && isHex(brand.accent) ? brand.accent : t.accent
  const oa = onAccent(accent)
  const hf = fontCss(style?.fontHeading || (brand?.font_heading_custom ? brand.font_heading : t.heading))
  const bf = fontCss(style?.fontBody || (brand?.font_body_custom ? brand.font_body : t.body))
  const tone = style?.logoTone ?? brand?.logo_tone ?? "dark"
  const logoSrc = style?.logoSrc !== undefined ? style.logoSrc : brand?.logo ? "/api/public-billing/brand/logo" : null
  const coverSrc = style?.coverSrc !== undefined ? style.coverSrc : brand?.cover ? "/api/public-billing/brand/cover" : null
  const name = brand?.business_name || (preview ? "Your business" : "")
  const groups = optionGroups(doc.lines)
  const picked = chosen ?? doc.chosen_option_group ?? (groups[0] ?? null)
  const visible = doc.lines.filter((l) => {
    if (!l.name?.trim()) return false
    if (l.option_group && l.option_group !== picked) return false
    return true
  })
  const isInv = kind === "invoice"
  const paid = isInv && (receipt || doc.status === "paid")
  const label = receipt ? "Receipt" : isInv ? "Invoice" : "Estimate"
  const amount = receipt ? (doc.amount_paid_cents ?? doc.total_cents) : isInv ? (doc.amount_due_cents ?? doc.total_cents) : doc.total_cents
  // An estimate with option packages prices its total from the included lines
  // until the customer picks a package (the service counts only the chosen
  // group's lines), so the total is a floor — label it "from" rather than
  // letting it read as the price of the package on display.
  const totalFrom = !isInv && !doc.chosen_option_group && doc.lines.some((l) => l.option_group && l.name?.trim())
  const amountLabel = receipt ? "Amount paid" : isInv ? (doc.status === "paid" ? "Paid in full" : "Amount due") : totalFrom ? "Total from" : "Total"
  const due = receipt ? doc.paid_at : isInv ? doc.due_date : doc.expires_at
  const dueLabel = receipt ? "Paid on" : isInv ? "Due" : "Expires"
  const depositDue = !isInv && (doc.deposit_cents ?? 0) > 0 ? doc.deposit_cents ?? 0 : 0
  const sections = useMemo(() => effectiveSections(doc, kind), [doc, kind])
  const cover = sections.find((s) => s.kind === "cover")
  const pastDue = isInv && !!due && !receipt && new Date(due) < new Date() && (doc.amount_due_cents ?? 0) > 0
  const issued = shortDate(doc.issue_date || doc.created_at)

  const Brand = ({ dark, size = "text-lg" }: { dark?: boolean; size?: string }) => {
    if (logoSrc) {
      // eslint-disable-next-line @next/next/no-img-element
      const img = <img src={logoSrc} alt={name} className="max-h-9 w-auto object-contain" />
      const chip = dark ? tone === "dark" : tone === "light"
      return chip ? <span className={cn("inline-flex rounded-md px-2 py-1.5", dark ? "bg-white" : "bg-[var(--doc-accent)]")}>{img}</span> : img
    }
    return <span className={cn(size, "font-semibold", dark ? "text-[var(--doc-on)]" : "text-foreground")} style={{ fontFamily: hf }}>{name}</span>
  }
  const fromLines = [brand?.business_address, [brand?.business_email, brand?.business_phone].filter(Boolean).join("  ")].filter(Boolean)
  const From = ({ dark }: { dark?: boolean }) => (
    <div className={cn("whitespace-pre-line text-meta", dark ? "text-[var(--doc-on)]/80" : "text-muted-foreground")}>{fromLines.join("\n")}</div>
  )
  const Label = ({ children, dark }: { children: React.ReactNode; dark?: boolean }) => (
    <div className={cn("text-[11px] font-medium uppercase tracking-[0.08em]", dark ? "text-[var(--doc-on)]/70" : "text-muted-foreground")}>{children}</div>
  )
  const BilledTo = () => (
    <div>
      <Label>Billed to</Label>
      <div className="mt-1 font-semibold">{doc.contact?.name || doc.contact?.phone || "Customer"}</div>
      <div className="text-meta text-muted-foreground">{[doc.contact?.email, doc.contact?.phone].filter(Boolean).join("  ")}</div>
    </div>
  )
  const Pill = () => <StatusPill status={receipt ? "paid" : doc.status} pastDue={pastDue} />
  const Amount = ({ className: cls, style: st }: { className?: string; style?: React.CSSProperties }) => (
    <div className={cn("tabular-nums leading-none tracking-[-0.02em]", cls)} style={{ fontFamily: hf, ...st }}>{money(amount, doc.currency)}</div>
  )
  const Deposit = ({ dark }: { dark?: boolean }) => depositDue > 0 ? <div className={cn("mt-2 text-sm", dark ? "text-[var(--doc-on)]/85" : "text-muted-foreground")}>Deposit due on acceptance {money(depositDue, doc.currency)}</div> : null

  function Header() {
    switch (t.id) {
      case "classic":
        return (
          <header className="px-6 pt-9 text-center sm:px-12">
            <div className="flex justify-center"><Brand size="text-3xl" /></div>
            <From />
            <div className="mt-5 border-t-2 border-b border-[var(--doc-accent)] py-px"><div className="h-0.5" /></div>
            <div className="mt-5 flex items-center justify-center gap-3">
              <span className="text-base font-semibold uppercase tracking-[0.3em]" style={{ fontFamily: hf }}>{label}</span>
              <span className="text-meta text-muted-foreground">No. {doc.number}</span><Pill />
            </div>
            <div className="mt-6 grid gap-6 text-left sm:grid-cols-[1fr_1fr_1.15fr]">
              <BilledTo />
              <div className="space-y-1 text-sm">
                <div className="flex gap-4"><span className="w-14 text-meta text-muted-foreground">Issued</span>{issued}</div>
                {due ? <div className="flex gap-4"><span className="w-14 text-meta text-muted-foreground">{dueLabel}</span>{shortDate(due)}</div> : null}
                {doc.title ? <div className="pt-2 text-meta text-muted-foreground">Project <span className="block text-sm text-foreground">{doc.title}</span></div> : null}
              </div>
              <div className="border border-[var(--doc-accent)] p-4 text-center">
                <Label>{amountLabel}</Label>
                <Amount className="mt-1 text-[34px] font-semibold" />
                <Deposit />
                {primary ? <div className="mt-3 flex justify-center">{primary}</div> : null}
              </div>
            </div>
          </header>
        )
      case "bold":
        return (
          <header>
            <div className="bg-[var(--doc-accent)] px-6 pb-8 pt-9 text-[var(--doc-on)] sm:px-12">
              <div className="flex items-start justify-between gap-4"><Brand dark size="text-xl" /><From dark /></div>
              <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.18em] opacity-75">{label} {doc.number}</div>
                  <Amount className="mt-3 text-[56px] font-bold" />
                  <Deposit dark />
                </div>
                <div className="space-y-3 text-right">
                  {due ? <div><Label dark>{dueLabel}</Label><div className="text-lg font-semibold">{shortDate(due)}</div></div> : null}
                  <div><Label dark>Issued</Label><div className="text-lg font-semibold">{issued}</div></div>
                  {primary}
                </div>
              </div>
            </div>
            <div className="grid gap-6 px-6 pt-7 sm:grid-cols-2 sm:px-12">
              <BilledTo />
              <div className="flex items-start justify-between gap-4">{doc.title ? <div><Label>Project</Label><div className="mt-1 font-semibold">{doc.title}</div></div> : <span />}<Pill /></div>
            </div>
          </header>
        )
      case "minimal":
        return (
          <header className="px-6 pt-10 sm:px-14">
            <div className="flex items-center justify-between border-b border-border pb-3"><Brand size="text-sm" /><span className="text-meta text-muted-foreground">{label} {doc.number}</span></div>
            <div className="mt-9 grid gap-y-7 sm:grid-cols-[110px_1fr]">
              <Label>{amountLabel}</Label>
              <div>
                <div className="mb-2 h-0.5 w-7 bg-[var(--doc-accent)]" />
                <Amount className="text-[44px] font-light" />
                <Deposit />
                {primary ? <div className="mt-4">{primary}</div> : null}
              </div>
              <Label>Billed to</Label>
              <div><div className="font-medium">{doc.contact ? contactLabel(doc.contact) : null}</div><div className="text-meta text-muted-foreground">{[doc.contact?.email, prettyPhone(doc.contact?.phone)].filter(Boolean).join("  ")}</div></div>
              <Label>Issued</Label><div className="text-sm">{issued}</div>
              {due ? <><Label>{dueLabel}</Label><div className="flex items-center gap-2 text-sm">{shortDate(due)} <Pill /></div></> : null}
              {doc.title ? <><Label>Project</Label><div className="text-sm">{doc.title}</div></> : null}
              <Label>From</Label><From />
            </div>
          </header>
        )
      case "trades":
        return (
          <header>
            <div className="bg-foreground px-6 py-7 text-background sm:px-12">
              <div className="flex items-center justify-between gap-4">
                <span className="text-3xl font-semibold uppercase tracking-wide" style={{ fontFamily: hf }}>{logoSrc ? <Brand dark /> : name}</span>
                <span className="rounded-sm bg-[var(--doc-accent)] px-3 py-1.5 text-base font-bold uppercase tracking-[0.12em] text-[var(--doc-on)]" style={{ fontFamily: hf }}>{label}</span>
              </div>
              <div className="mt-3 flex items-end justify-between gap-4 text-meta text-background/70"><div className="whitespace-pre-line">{fromLines.join("\n")}</div><span className="text-base font-semibold text-background" style={{ fontFamily: hf }}># {doc.number}</span></div>
            </div>
            <div className="mx-6 mt-5 grid border border-foreground sm:mx-12 sm:grid-cols-4">
              <div className="border-b border-foreground p-3 sm:border-b-0 sm:border-r"><Label>Customer</Label><div className="mt-1 font-semibold">{doc.contact ? contactLabel(doc.contact) : null}</div><div className="text-meta text-muted-foreground">{prettyPhone(doc.contact?.phone) || doc.contact?.email}</div></div>
              <div className="border-b border-foreground p-3 sm:border-b-0 sm:border-r"><Label>Job</Label><div className="mt-1 font-semibold">{doc.title || label}</div></div>
              <div className="border-b border-foreground p-3 sm:border-b-0 sm:border-r"><Label>Issued</Label><div className="mt-1 font-semibold">{issued}</div></div>
              <div className="p-3" style={{ background: "color-mix(in srgb, var(--doc-accent) 10%, transparent)" }}><Label>{dueLabel}</Label><div className="mt-1 font-semibold">{due ? shortDate(due) : "On receipt"}</div></div>
            </div>
            <div className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-3 sm:mx-12">
              <div><Label>{amountLabel}</Label><Amount className="mt-1 text-[44px] font-bold" /><Deposit /></div>
              <div className="flex items-center gap-3"><Pill />{primary}</div>
            </div>
          </header>
        )
      case "creative":
        return (
          <header className="relative px-6 pt-9 sm:px-12">
            <div className="pointer-events-none absolute -right-24 -top-32 size-80 rounded-full" style={{ background: "color-mix(in srgb, var(--doc-accent) 16%, transparent)" }} />
            <div className="pointer-events-none absolute right-10 top-24 size-14 rounded-full bg-[var(--doc-accent)]" />
            <div className="pointer-events-none absolute right-36 top-36 size-4 rounded-full" style={{ background: "color-mix(in srgb, var(--doc-accent) 50%, transparent)" }} />
            <div className="relative"><Brand /></div>
            <h1 className="relative mt-9 text-[56px] leading-none" style={{ fontFamily: hf }}>{label}</h1>
            <div className="relative mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">for <span className="font-semibold text-foreground">{doc.contact ? contactLabel(doc.contact) : null}</span> <span>{doc.number}</span> <Pill /></div>
            {coverSrc && !cover ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={coverSrc} alt="" className="relative mt-6 h-36 w-full rounded-2xl object-cover" /> : null}
            <div className="relative mt-6 grid gap-6 sm:grid-cols-[1fr_230px]">
              <div>{doc.title ? <><Label>Project</Label><div className="mt-1 text-xl" style={{ fontFamily: hf }}>{doc.title}</div></> : null}<div className="mt-4"><Label>From</Label><From /></div></div>
              <div className="rounded-2xl bg-[var(--doc-accent)] p-5 text-[var(--doc-on)]">
                <Label dark>{amountLabel}</Label>
                <Amount className="mt-1 text-[34px]" />
                <Deposit dark />
                <div className="mt-3 text-meta opacity-85">{dueLabel} {due ? shortDate(due) : "on receipt"}<br />Issued {issued}</div>
                {primary ? <div className="mt-3">{primary}</div> : null}
              </div>
            </div>
          </header>
        )
      default:
        return (
          <header className="px-6 pt-9 sm:px-12">
            <div className="flex items-start justify-between gap-4">
              <div><Brand /><div className="mt-2"><From /></div></div>
              <div className="text-right"><Label>{label}</Label><div className="mt-0.5 text-xl font-semibold tabular-nums">{doc.number}</div><div className="mt-1"><Pill /></div></div>
            </div>
            <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div><Label>{amountLabel}</Label><Amount className="mt-1 text-[48px] font-light" /><Deposit /></div>
              <div className="flex flex-col items-start gap-3 sm:items-end">
                <div className="grid grid-cols-[auto_auto] gap-x-5 gap-y-1 text-sm"><Label>Issued</Label><span>{issued}</span>{due ? <><Label>{dueLabel}</Label><span>{shortDate(due)}</span></> : null}</div>
                {primary}
              </div>
            </div>
            <div className="mt-7 grid gap-6 border-t border-border pt-6 sm:grid-cols-2"><BilledTo />{doc.title ? <div><Label>Project</Label><div className="mt-1 font-medium">{doc.title}</div></div> : null}</div>
          </header>
        )
    }
  }

  function H2({ children }: { children: React.ReactNode }) {
    switch (t.id) {
      case "classic": return <div className="mb-3 text-center"><div className="text-sm font-semibold uppercase tracking-[0.2em]" style={{ fontFamily: hf }}>{children}</div><div className="mx-auto mt-2 h-px w-9 bg-[var(--doc-accent)]" /></div>
      case "bold": return <div className="mb-3 flex items-center gap-2"><span className="h-4 w-1 rounded-sm bg-[var(--doc-accent)]" /><h2 className="text-base font-bold" style={{ fontFamily: hf }}>{children}</h2></div>
      case "minimal": return <div className="mb-3 border-b border-border pb-1"><Label>{children}</Label></div>
      case "trades": return <div className="mb-3 bg-foreground px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-background" style={{ fontFamily: hf }}>{children}</div>
      case "creative": return <h2 className="mb-2 text-[26px] leading-tight" style={{ fontFamily: hf }}>{children}</h2>
      default: return <div className="mb-3 flex items-center gap-2"><span className="size-2 rounded-[3px] bg-[var(--doc-accent)]" /><h2 className="text-base font-semibold" style={{ fontFamily: hf }}>{children}</h2></div>
    }
  }

  const Paras = ({ body }: { body?: string }) => (
    <div className="space-y-1.5 text-sm leading-6">
      {(body ?? "").split("\n").filter((l) => l.trim()).map((l, i) => /^\s*[-•*]\s+/.test(l)
        ? <div key={i} className="flex gap-2"><span className="text-[var(--doc-accent)]">•</span><span>{l.replace(/^\s*[-•*]\s+/, "")}</span></div>
        : <p key={i}>{l}</p>)}
    </div>
  )

  const zebra = t.id === "trades"
  // Services / Materials grouping (Billing fix 5): when the visible lines
  // include both kinds, the document groups them under those headings.
  // Single-kind documents render exactly as before.
  const kindOf = (l: Line) => (l.kind === "labor" || l.kind === "material" ? l.kind : "other")
  const kindGroups = [
    { key: "labor", label: "Services", lines: visible.filter((l) => kindOf(l) === "labor") },
    { key: "material", label: "Materials", lines: visible.filter((l) => kindOf(l) === "material") },
    { key: "other", label: "Other", lines: visible.filter((l) => kindOf(l) === "other") },
  ].filter((g) => g.lines.length > 0)
  const groupedByKind = kindGroups.some((g) => g.key === "labor") && kindGroups.some((g) => g.key === "material")
  const renderLineRow = (l: Line, i: number) => {
    const off = l.optional && !l.selected
    return (
          <li key={l.id || l.name} className={cn("grid grid-cols-[1fr_auto] items-start gap-x-4 py-3 sm:grid-cols-[1fr_120px_96px]", (zebra || t.id === "bold") && "px-3", zebra && i % 2 === 1 && "bg-muted/60", off && "opacity-60")}>
            <div className="flex min-w-0 gap-3">
              {l.photo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.photo_url} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : null}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {l.name}
                  {l.optional ? <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide" style={{ background: "color-mix(in srgb, var(--doc-accent) 12%, transparent)", color: "var(--doc-accent)" }}>Optional</span> : null}
                  {l.kind && l.kind !== "other" ? <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{l.kind === "labor" ? "Service" : "Material"}</span> : null}
                </div>
                {l.description ? <div className="text-meta text-muted-foreground">{l.description}</div> : null}
                {interactive && l.qty_editable && l.id ? (
                  <label className="mt-2 flex items-center gap-2 text-meta text-muted-foreground">Quantity
                    <input type="number" min={0} step="any" defaultValue={l.quantity_milli / 1000} onChange={(e) => onQty?.(l.id!, Number(e.target.value))} className="h-9 w-20 rounded-[var(--radius-control)] border border-border bg-background px-2 text-sm text-foreground tabular-nums" />
                  </label>
                ) : null}
              </div>
            </div>
            <div className="hidden text-right text-meta tabular-nums text-muted-foreground sm:block">{l.quantity_milli / 1000} × {money(l.unit_price_cents, doc.currency)}</div>
            <div className="flex flex-col items-end gap-2 text-right tabular-nums">
              <span className="font-medium">{money(l.amount_cents, doc.currency)}</span>
              {interactive && l.optional && l.id ? <Switch checked={!!l.selected} onCheckedChange={(v) => onToggleOptional?.(l.id!, v)} aria-label={`Add ${l.name}`} /> : null}
            </div>
          </li>
    )
  }

  const Pricing = () => (
    <div>
      {groups.length > 0 ? (
        <div className="mb-5">
          <Label>Choose a package</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {groups.map((g) => (
              <button key={g} type="button" disabled={!interactive} onClick={() => onChoose?.(g)} aria-pressed={picked === g}
                className={cn("h-11 min-w-20 rounded-[var(--radius-control)] border px-3 text-sm capitalize transition-colors duration-300 ease-out-soft", picked === g ? "border-[var(--doc-accent)] bg-[var(--doc-accent)] text-[var(--doc-on)]" : "border-border hover:bg-muted/50", !interactive && "cursor-default")}>
                {g}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className={cn("grid grid-cols-[1fr_auto] gap-x-4 px-0 pb-2 text-[11px] font-medium uppercase tracking-[0.08em] sm:grid-cols-[1fr_120px_96px]", t.id === "classic" && "border-t-[3px] border-[var(--doc-accent)] pt-2", t.id === "bold" && "bg-[color-mix(in_srgb,var(--doc-accent)_9%,transparent)] px-3 pt-2 text-[var(--doc-accent)]", zebra && "bg-foreground px-3 pt-2 text-background", !zebra && t.id !== "bold" && "text-muted-foreground")}>
        <span>{kind === "invoice" ? "Item" : "Item"}</span><span className="hidden text-right sm:block">Qty × rate</span><span className="text-right">Amount</span>
      </div>
      {groupedByKind ? (
        kindGroups.map((g) => (
          <div key={g.key}>
            <div className="border-b border-border py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{g.label}</div>
            <ul className={cn(!zebra && "divide-y divide-border", "border-b border-border")}>
              {g.lines.map((l) => renderLineRow(l, visible.indexOf(l)))}
            </ul>
          </div>
        ))
      ) : (
        <ul className={cn(!zebra && "divide-y divide-border", "border-b border-border")}>
          {visible.map((l, i) => renderLineRow(l, i))}
          {visible.length === 0 ? <li className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><FileText className="size-4" /> No items yet</li> : null}
        </ul>
      )}
      <div className="ml-auto mt-5 w-full max-w-xs space-y-2 text-sm">
        <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span className="tabular-nums">{money(doc.subtotal_cents ?? 0, doc.currency)}</span></div>
        {(doc.discount_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular-nums">-{money(doc.discount_cents ?? 0, doc.currency)}</span></div> : null}
        {(doc.tax_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Tax</span><span className="tabular-nums">{money(doc.tax_cents ?? 0, doc.currency)}</span></div> : null}
        {isInv && !receipt && ((doc.amount_paid_cents ?? 0) > 0 || (doc.deposit_credit_cents ?? 0) > 0) ? <div className="flex justify-between"><span>Total</span><span className="tabular-nums">{money(doc.total_cents, doc.currency)}</span></div> : null}
        {isInv && !receipt && (doc.deposit_credit_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Less deposit{doc.deposit_invoices?.length ? ` (${doc.deposit_invoices.map((d) => d.number).join(", ")})` : ""}</span><span className="tabular-nums">-{money(doc.deposit_credit_cents ?? 0, doc.currency)}</span></div> : null}
        {isInv && !receipt && (doc.amount_paid_cents ?? 0) > 0 ? <div className="flex justify-between text-muted-foreground"><span>Paid</span><span className="tabular-nums">-{money(doc.amount_paid_cents ?? 0, doc.currency)}</span></div> : null}
        <div className={cn("flex items-center justify-between pt-2", t.id === "bold" ? "rounded-md bg-[var(--doc-accent)] px-3 py-2.5 text-[var(--doc-on)]" : t.id === "creative" ? "rounded-xl bg-foreground px-4 py-3 text-background" : t.id === "trades" ? "border border-foreground border-t-[3px] border-t-[var(--doc-accent)] px-3 py-2.5" : t.id === "classic" ? "border-y-2 border-double border-foreground py-3" : "border-t border-foreground")}>
          <span className="font-semibold" style={{ fontFamily: hf }}>{isInv ? (receipt ? "Amount paid" : "Amount due") : totalFrom ? "Total from" : "Total"}</span>
          <span className="text-lg font-semibold tabular-nums" style={{ fontFamily: hf }}>{money(isInv ? amount : doc.total_cents, doc.currency)}</span>
        </div>
      </div>
      {!isInv && doc.financing_on !== false && brand?.financing_text ? (
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm" style={{ background: "color-mix(in srgb, var(--doc-accent) 8%, transparent)" }}>
          <span className="rounded bg-background px-2 py-1 text-[10px] font-semibold uppercase tracking-wide">Financing</span>
          <span>{brand.financing_text}</span>
          {brand.financing_url ? <a href={brand.financing_url} className="text-[var(--doc-accent)] underline-offset-4 hover:underline" target="_blank" rel="noreferrer">Learn more</a> : null}
        </div>
      ) : null}
      {isInv && (doc.installments?.length ?? 0) > 0 ? <InstallmentsTable rows={doc.installments ?? []} currency={doc.currency} /> : null}
      {isInv && (doc.payments?.filter((p) => p.status === "succeeded").length ?? 0) > 0 ? (
        <div className="mt-6"><Label>Payments</Label>
          <ul className="mt-2 divide-y divide-border border-y border-border text-sm">
            {doc.payments!.filter((p) => p.status === "succeeded").map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2"><span className="text-muted-foreground">{shortDate(p.paid_at)} {payLabel(p.method)}{(p.tip_cents ?? 0) > 0 ? `, tip ${money(p.tip_cents ?? 0, doc.currency)}` : ""}</span><span className="tabular-nums">{money(p.amount_cents, doc.currency)}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )

  const accepted = !!doc.accepted_name
  const Signature = () => (
    <div className="grid gap-8 sm:grid-cols-2">
      <div>
        <Label>{accepted ? "Accepted by" : "Customer approval"}</Label>
        <div className="mt-2 flex h-14 items-end border-b border-foreground pb-1">
          {accepted && doc.signature_svg?.trim().startsWith("<svg")
            // eslint-disable-next-line @next/next/no-img-element
            ? <img alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(doc.signature_svg)}`} className="h-12" />
            : accepted ? <span className="text-xl" style={{ fontFamily: hf }}>{doc.accepted_name}</span> : null}
        </div>
        <div className="mt-1 text-meta text-muted-foreground">{accepted ? doc.accepted_name : "Signature"}</div>
      </div>
      <div>
        <Label>Date</Label>
        <div className="mt-2 flex h-14 items-end border-b border-foreground pb-1 text-sm">{accepted ? shortDate(doc.accepted_at) : ""}</div>
        <div className="mt-1 text-meta text-muted-foreground">{accepted ? "" : "Date"}</div>
      </div>
    </div>
  )

  return (
    <article
      className={cn("relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-background", t.id === "trades" && "border-l-[10px] border-l-[var(--doc-accent)]", className)}
      style={{ ["--doc-accent" as string]: accent, ["--doc-on" as string]: oa, fontFamily: bf } as React.CSSProperties}
      data-template={t.id}
    >
      {t.id === "modern" ? <div className="h-1.5" style={{ background: "linear-gradient(90deg, var(--doc-accent), color-mix(in srgb, var(--doc-accent) 55%, white))" }} /> : null}
      {cover ? (
        <div className="relative flex min-h-64 flex-col justify-end overflow-hidden px-6 pb-8 pt-16 text-[var(--doc-on)] sm:px-12" style={{ background: coverSrc ? undefined : "linear-gradient(135deg, var(--doc-accent), color-mix(in srgb, var(--doc-accent) 60%, black))" }}>
          {coverSrc ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={coverSrc} alt="" className="absolute inset-0 size-full object-cover" /> : <><div className="absolute -right-16 -top-24 size-72 rounded-full bg-white/10" /><div className="absolute -bottom-20 left-10 size-52 rounded-full bg-white/10" /></>}
          {coverSrc ? <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" /> : null}
          <div className="relative text-white">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-white/80">{label} {doc.number}</div>
            <h1 className={cn("mt-2 text-4xl leading-tight sm:text-5xl", t.id === "classic" && "text-center")} style={{ fontFamily: hf }}>{cover.title || doc.title}</h1>
            {cover.sub ? <div className="mt-2 text-lg text-white/85">{cover.sub}</div> : null}
          </div>
        </div>
      ) : null}
      <Header />
      <div className="px-6 pb-9 pt-8 sm:px-12 [&>section+section]:mt-9">
        {sections.filter((s) => s.kind !== "cover").map((s) => (
          <section key={s.id} data-section-id={s.id} ref={(el: HTMLElement | null) => registerSection?.(s.id, el)}>
            {s.kind === "pricing" ? <>{s.title ? <H2>{s.title}</H2> : null}<Pricing /></>
              : s.kind === "signature" ? (kind === "invoice" ? null : <>{s.title ? <H2>{s.title}</H2> : null}{s.body ? <Paras body={s.body} /> : null}<div className="mt-5">{signature ?? <Signature />}</div></>)
              : <><H2>{s.title || "Notes"}</H2><Paras body={s.body} /></>}
          </section>
        ))}
        {(isInv && doc.footer?.trim()) || brand?.footer ? <p className="mt-10 whitespace-pre-wrap border-t border-border pt-4 text-center text-meta text-muted-foreground">{(isInv && doc.footer?.trim()) || brand?.footer}</p> : null}
      </div>
      {paid ? <div className="absolute right-6 top-28 hidden -rotate-6 rounded border-2 border-success px-3 py-1 text-sm font-bold uppercase tracking-[0.14em] text-success sm:block"><Check className="mr-1 inline size-4" />Paid in full</div> : null}
      {preview ? null : null}
    </article>
  )
}

export function payLabel(m: string) {
  return ({ card: "Card", ach: "Bank transfer", cash: "Cash", check: "Check", zelle: "Zelle", bank_transfer: "Bank transfer", refund: "Refund" } as Record<string, string>)[m] ?? m.replace(/_/g, " ")
}

function InstallmentsTable({ rows, currency }: { rows: Installment[]; currency: string }) {
  return (
    <div className="mt-6">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Payment plan</div>
      <ul className="mt-2 divide-y divide-border border-y border-border text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-4 py-2">
            <span className="text-muted-foreground">{shortDate(r.due_date)}</span>
            <span className="ml-auto tabular-nums">{money(r.amount_cents, currency)}</span>
            <span className="w-16 text-right text-meta capitalize text-muted-foreground">{r.status}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export { FONTS }
export function PayOrAcceptBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">{children}</div>
    </div>
  )
}
