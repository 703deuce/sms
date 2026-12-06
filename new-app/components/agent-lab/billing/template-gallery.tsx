"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing, billingText } from "@/lib/billing/client"
import { TEMPLATES, type TemplateId } from "@/lib/billing/templates"
import { sampleDoc } from "@/lib/billing/sample"
import type { Branding } from "@/lib/billing/types"
import { cn } from "@/lib/utils"
import { Check, FileDown, Mail } from "lucide-react"
import { Document, type DocStyle } from "./document"
import { Scaled } from "./scaled"
import { toast } from "sonner"

export function TemplateGallery({ value, onChange, branding, style, columns = 3, withDefault, defaultLabel = "Business default" }: {
  value: string | null | undefined
  onChange: (id: TemplateId | "") => void
  branding?: Branding | null
  style?: DocStyle
  columns?: 2 | 3
  withDefault?: boolean
  defaultLabel?: string
}) {
  return (
    <div className="space-y-3">
      {withDefault ? (
        <button type="button" onClick={() => onChange("")} aria-pressed={!value} className={cn("flex h-11 w-full items-center gap-2 rounded-[var(--radius-control)] border px-3 text-sm transition-colors duration-300 ease-out-soft", !value ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50")}>
          {!value ? <Check className="size-4 text-primary" /> : null} Use the {defaultLabel.toLowerCase()}
        </button>
      ) : null}
      <ul className={cn("grid gap-4", columns === 3 ? "sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-2")}>
        {TEMPLATES.map((t) => {
          const on = value === t.id
          return (
            <li key={t.id}>
              <button type="button" onClick={() => onChange(t.id)} aria-pressed={on} className={cn("group block w-full rounded-[var(--radius-card)] border bg-card p-3 text-left transition-[border-color,box-shadow,transform] duration-300 ease-out-soft hover:-translate-y-px hover:shadow-sm", on ? "border-primary ring-2 ring-primary/30" : "border-border")}>
                <div className="overflow-hidden rounded-lg border border-border bg-background">
                  <Scaled width={760} maxHeight={columns === 3 ? 330 : 220}>
                    <Document kind="estimate" doc={sampleDoc("estimate")} branding={branding} style={{ ...style, template: t.id }} className="rounded-none border-0" />
                  </Scaled>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="font-medium">{t.name}</span>
                  {on ? <span className="inline-flex items-center gap-1 text-meta text-primary"><Check className="size-3.5" /> Selected</span> : null}
                </div>
                <p className="mt-0.5 text-meta text-muted-foreground">{t.tagline}</p>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

type PreviewKind = "estimate" | "invoice" | "receipt"

export function LivePreview({ style, branding, initial = "estimate", kinds = ["estimate", "invoice", "receipt"], extraBody }: {
  style: DocStyle
  branding?: Branding | null
  initial?: PreviewKind
  kinds?: PreviewKind[]
  extraBody?: Record<string, unknown>
}) {
  const [kind, setKind] = useState<PreviewKind>(initial)
  const [sections, setSections] = useState(false)
  const [emailHtml, setEmailHtml] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const doc = sampleDoc(kind === "estimate" ? "estimate" : "invoice", { sections: sections && kind === "estimate", receipt: kind === "receipt" })
  const body = { kind: kind === "receipt" ? "receipt" : kind, template: style.template || undefined, accent: style.accent || undefined, font_heading: style.fontHeading || undefined, font_body: style.fontBody || undefined, sections, cover: sections, ...extraBody }

  async function pdf() {
    setBusy(true)
    try {
      const blob = await billing<Blob>("preview/pdf", { method: "POST", body })
      window.open(URL.createObjectURL(blob), "_blank")
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not render the PDF") } finally { setBusy(false) }
  }
  async function email() {
    setBusy(true)
    try { setEmailHtml(await billingText("preview/email", body)) } catch (e) { toast.error(e instanceof Error ? e.message : "Could not render the email") } finally { setBusy(false) }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Document type">
          {kinds.map((k) => <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={cn("h-9 rounded-[var(--radius-control)] px-3 text-sm capitalize transition-colors duration-300 ease-out-soft", kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/60")}>{k}</button>)}
        </div>
        {kind === "estimate" ? <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={sections} onChange={(e) => setSections(e.target.checked)} /> Proposal sections and cover</label> : null}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" className="h-9" disabled={busy} onClick={() => void pdf()}><FileDown className="size-4" /> PDF</Button>
          <Button variant="outline" size="sm" className="h-9" disabled={busy} onClick={() => void email()}><Mail className="size-4" /> Email</Button>
        </div>
      </div>
      <Document kind={kind === "estimate" ? "estimate" : "invoice"} receipt={kind === "receipt"} doc={doc} branding={branding} style={style} preview className="shadow-sm" />
      <Sheet open={emailHtml !== null} onOpenChange={(v) => { if (!v) setEmailHtml(null) }}>
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader><SheetTitle>Email preview</SheetTitle></SheetHeader>
          <div className="flex-1 p-4">
            <iframe title="Email preview" sandbox="" srcDoc={emailHtml ?? ""} className="h-[75vh] w-full rounded-lg border border-border bg-white" />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
