"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { PageHeader, Panel } from "@/components/app/page-primitives"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { billing, billingUpload, useBillingLive } from "@/lib/billing/client"
import type { Branding, CatalogItem, TaxRate } from "@/lib/billing/types"
import { money } from "@/lib/billing/format"
import { FONTS, TEMPLATES, templateById } from "@/lib/billing/templates"
import { BillingPage, ErrorLine, areaCls, inputCls } from "./ui"
import { LivePreview, TemplateGallery } from "./template-gallery"
import type { DocStyle } from "./document"
import { ImagePlus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { SaveIndicator, useSaveStatus } from "@/components/app/save-state"
import { announceWorkspaceName } from "@/components/providers/clips-workspace-provider"

const TABS = [
  { value: "business", label: "Business" },
  { value: "templates", label: "Templates" },
  { value: "documents", label: "Documents" },
  { value: "collections", label: "Reminders and fees" },
  { value: "library", label: "Proposal library" },
  { value: "taxes", label: "Taxes" },
  { value: "catalog", label: "Catalog" },
  { value: "delivery", label: "Email and payments" },
] as const

const SAVE_TABS: string[] = ["business", "templates", "documents", "collections"]

type Block = { id: string; name: string; kind: string; title?: string | null; body: string }
type SavedTemplate = { id: string; name: string; description?: string | null; uses: number; line_count: number; section_count: number }
type Processor = {
  pay_live: boolean
  payments_service_configured: boolean
  methods?: Record<string, boolean>
  /** the business's own Stripe account as the Payments service reports it: active, pending, not_connected, unknown */
  stripe_status?: string
  stripe_connected?: boolean
  online_payments?: boolean
  email?: { provider?: string; from?: string; dry_run?: boolean }
  sms?: { dry_run?: boolean | null }
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-2">
      <div><div className="text-sm font-medium">{label}</div>{hint ? <div className="text-meta text-muted-foreground">{hint}</div> : null}</div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

export function SettingsPage() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = TABS.some((x) => x.value === params.get("tab")) ? params.get("tab")! : "business"
  const [settings, setSettings] = useState<Record<string, string>>({})
  const dirty = useRef(new Set<string>())
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [taxes, setTaxes] = useState<TaxRate[]>([])
  const [blocks, setBlocks] = useState<Block[]>([])
  const [saved, setSaved] = useState<SavedTemplate[]>([])
  const [processor, setProcessor] = useState<Processor | null>(null)
  const [branding, setBranding] = useState<Branding | null>(null)
  const [nonce, setNonce] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [price, setPrice] = useState("")
  const [unit, setUnit] = useState("ea")
  const [itemKind, setItemKind] = useState("other")
  const [blockName, setBlockName] = useState("")
  const [blockKind, setBlockKind] = useState("intro")
  const [blockBody, setBlockBody] = useState("")
  const saveStatus = useSaveStatus()

  const load = useCallback(async () => {
    try {
      const [s, c, t, b, st, tp, pr] = await Promise.all([
        billing<{ settings: Record<string, string> }>("settings"),
        billing<{ items: CatalogItem[] }>("catalog?view=all"),
        billing<{ items: TaxRate[] }>("tax-rates"),
        billing<{ blocks: Block[] }>("content-blocks"),
        billing<{ templates: SavedTemplate[] }>("estimate-templates"),
        billing<{ branding: Branding }>("templates"),
        billing<Processor>("processor"),
      ])
      // keep unsaved edits when a live event reloads the page
      setSettings((cur) => ({ ...s.settings, ...Object.fromEntries([...dirty.current].map((k) => [k, cur[k]])) }))
      setCatalog(c.items); setTaxes(t.items); setBlocks(b.blocks); setSaved(st.templates); setBranding(tp.branding); setProcessor(pr)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load settings")
    }
  }, [])
  useEffect(() => { void load() }, [load])
  useBillingLive(() => { void load() })

  const set = (k: string, v: string) => { dirty.current.add(k); setSettings((s) => ({ ...s, [k]: v })) }
  const save = async () => {
    const body = Object.fromEntries([...dirty.current].map((k) => [k, settings[k] ?? ""]))
    if (Object.keys(body).length === 0) { saveStatus.done(); return }
    saveStatus.begin()
    try {
      await billing("settings", { method: "PATCH", body })
      // D-01: the app header shows the business name; tell it right away when it changes.
      if (typeof body.business_name === "string") announceWorkspaceName(body.business_name)
      dirty.current.clear()
      saveStatus.done()
      void load()
    } catch (e) {
      saveStatus.fail()
      setErr(e instanceof Error ? e.message : "Save failed")
    }
  }
  // Instant-save tabs (library, taxes, catalog) run through the same
  // indicator, so every tab shows Saving… / Saved in place (W9).
  const instant = async (fn: () => Promise<unknown>) => {
    await saveStatus.run(fn)
    void load()
  }

  const text = (k: string, label: string, hint?: string) => (
    <Field key={k} label={label} hint={hint}><Input value={settings[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
  )
  const flag = (k: string, label: string, hint?: string) => <Toggle key={k} label={label} hint={hint} checked={settings[k] === "1"} onChange={(v) => set(k, v ? "1" : "0")} />

  const tplId = settings.template || "modern"
  const accentSet = /^#[0-9a-fA-F]{6}$/.test(settings.accent || "") && (settings.accent || "").toLowerCase() !== "#1652f0"
  const style: DocStyle = useMemo(() => ({
    template: tplId,
    accent: accentSet ? settings.accent : null,
    fontHeading: FONTS.some((f) => f.id === settings.font_heading) ? settings.font_heading : null,
    fontBody: FONTS.some((f) => f.id === settings.font_body) ? settings.font_body : null,
    logoSrc: branding?.logo ? `/api/public-billing/brand/logo?v=${nonce}` : null,
    coverSrc: branding?.cover ? `/api/public-billing/brand/cover?v=${nonce}` : null,
    logoTone: settings.logo_tone === "light" ? "light" as const : "dark" as const,
  }), [tplId, accentSet, settings, branding, nonce])
  const liveBrand: Branding = useMemo(() => ({
    business_name: settings.business_name || "Your business", business_email: settings.business_email, business_phone: settings.business_phone, business_address: settings.business_address,
    footer: settings.default_footer, financing_text: settings.financing_text, financing_url: settings.financing_url, tips_enabled: settings.tips_enabled === "1",
  }), [settings])

  async function pickImage(kind: "logo" | "cover", file?: File | null) {
    if (!file) return
    saveStatus.begin(); try { await billingUpload(kind, file); setNonce((n) => n + 1); saveStatus.done(); await load() } catch (e) { saveStatus.fail(); toast.error(e instanceof Error ? e.message : "Upload failed") }
  }
  async function clearImage(kind: "logo" | "cover") {
    saveStatus.begin(); try { await billing("settings", { method: "PATCH", body: { [`${kind}_path`]: "" } }); setNonce((n) => n + 1); saveStatus.done(); await load() } catch (e) { saveStatus.fail(); toast.error(e instanceof Error ? e.message : "Could not remove") }
  }

  const tip = (() => { try { return (JSON.parse(settings.tip_options || "[10,15,20]") as number[]).join(", ") } catch { return "10, 15, 20" } })()
  const rules = (() => { try { return (JSON.parse(settings.reminder_rules || "[-3,1,7,14]") as number[]).join(", ") } catch { return "-3, 1, 7, 14" } })()
  const nums = (v: string) => JSON.stringify(v.split(",").map((x) => Number(x.trim())).filter((n) => Number.isFinite(n)))
  const lateKind = settings.late_fee_kind === "flat" || settings.late_fee_kind === "percent" ? settings.late_fee_kind : "none"

  return (
    <BillingPage>
      <PageHeader title="Invoice settings" description="Business details, designed templates, document defaults, reminders, the products catalog, and how documents are delivered."
        breadcrumbs={[{ label: "Invoices", href: "/app/agent-lab/invoices" }, { label: "Settings" }]}
        actions={<span className="inline-flex items-center gap-3"><SaveIndicator status={saveStatus.status} />{SAVE_TABS.includes(tab) ? <Button size="sm" className="max-md:h-11" onClick={() => void save()}>Save changes</Button> : null}</span>} />
      <ErrorLine>{err}</ErrorLine>

      <Tabs value={tab} onValueChange={(v) => router.replace(`/app/agent-lab/invoices/settings?tab=${v}`)} className="gap-6">
        <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border">
          {TABS.map((x) => <TabsTrigger key={x.value} value={x.value} className="h-11 flex-none px-3">{x.label}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="business" className="flex flex-col gap-4">
          <Panel title="Identity" description="Shown at the top of every estimate, invoice, receipt, PDF, and email.">
            <div className="grid gap-4 lg:grid-cols-2">{text("business_name", "Business name")}</div>
          </Panel>
          <Panel title="Contact" description="Printed under From, so customers know where to reach you.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("business_email", "Email")}
              {text("business_phone", "Phone")}
              <div className="lg:col-span-2">{text("business_address", "Address")}</div>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="templates" className="flex flex-col gap-4">
          <Panel title="Template" description="Six designed looks. Your pick applies to estimates, invoices, receipts, the hosted page, the PDF, and the email. You can still change it on any single document.">
            <TemplateGallery value={tplId} onChange={(id) => set("template", id || "modern")} branding={liveBrand} style={{ ...style, template: undefined }} />
          </Panel>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              <Panel title="Logo" description="PNG, JPG, GIF, or SVG up to 6 MB.">
                <div className="flex flex-wrap items-center gap-3">
                  {branding?.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/public-billing/brand/logo?v=${nonce}`} alt="Current logo" className="h-12 max-w-40 rounded-md border border-border bg-muted/40 object-contain p-1" /> : <div className="flex h-12 w-24 items-center justify-center rounded-md border border-dashed border-border text-meta text-muted-foreground">No logo</div>}
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-border px-3 text-sm transition-colors duration-300 ease-out-soft hover:bg-muted/50 focus-within:ring-[3px] focus-within:ring-ring/50">
                    <ImagePlus className="size-4" /> {branding?.logo ? "Replace" : "Upload"}
                    <input type="file" accept="image/png,image/jpeg,image/gif,image/svg+xml" className="sr-only" onChange={(e) => void pickImage("logo", e.target.files?.[0])} />
                  </label>
                  {branding?.logo ? <Button variant="ghost" size="sm" className="h-11" onClick={() => void clearImage("logo")}><Trash2 className="size-4" /> Remove</Button> : null}
                </div>
                <Field label="Logo style" hint="Pick Light if your logo is white or pale; it gets a color chip so it stays readable." className="mt-4">
                  <select className={`${inputCls} h-11`} value={settings.logo_tone === "light" ? "light" : "dark"} onChange={(e) => set("logo_tone", e.target.value)}>
                    <option value="dark">Dark or colored logo</option><option value="light">Light or white logo</option>
                  </select>
                </Field>
              </Panel>
              <Panel title="Brand color and fonts" description="Leave the color empty to use each template's own accent.">
                <div className="grid gap-4">
                  <Field label="Accent color" hint={accentSet ? undefined : `Using the ${templateById(tplId).name} accent.`}>
                    <div className="flex gap-2">
                      <input type="color" aria-label="Pick accent color" className="h-11 w-14 cursor-pointer rounded-[var(--radius-control)] border border-border bg-background p-1" value={accentSet ? settings.accent : templateById(tplId).accent} onChange={(e) => set("accent", e.target.value)} />
                      <Input className="h-11" value={settings.accent || ""} onChange={(e) => set("accent", e.target.value)} placeholder="#0f766e" />
                      <Button variant="ghost" className="h-11" onClick={() => set("accent", "#1652f0")}>Reset</Button>
                    </div>
                  </Field>
                  <Field label="Heading font">
                    <select className={`${inputCls} h-11`} value={FONTS.some((f) => f.id === settings.font_heading) ? settings.font_heading : ""} onChange={(e) => set("font_heading", e.target.value)}>
                      <option value="">Template default</option>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Body font">
                    <select className={`${inputCls} h-11`} value={FONTS.some((f) => f.id === settings.font_body) ? settings.font_body : ""} onChange={(e) => set("font_body", e.target.value)}>
                      <option value="">Template default</option>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </Field>
                </div>
              </Panel>
              <Panel title="Cover image" description="A wide photo for proposal estimates that use a cover section. JPG or PNG.">
                <div className="flex flex-wrap items-center gap-3">
                  {branding?.cover ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/public-billing/brand/cover?v=${nonce}`} alt="Current cover" className="h-16 w-28 rounded-md border border-border object-cover" /> : <div className="flex h-16 w-28 items-center justify-center rounded-md border border-dashed border-border text-meta text-muted-foreground">No cover</div>}
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-border px-3 text-sm transition-colors duration-300 ease-out-soft hover:bg-muted/50 focus-within:ring-[3px] focus-within:ring-ring/50">
                    <ImagePlus className="size-4" /> {branding?.cover ? "Replace" : "Upload"}
                    <input type="file" accept="image/png,image/jpeg,image/gif" className="sr-only" onChange={(e) => void pickImage("cover", e.target.files?.[0])} />
                  </label>
                  {branding?.cover ? <Button variant="ghost" size="sm" className="h-11" onClick={() => void clearImage("cover")}><Trash2 className="size-4" /> Remove</Button> : null}
                </div>
              </Panel>
              <Panel title="Footer" description="Printed at the bottom of every document.">
                <textarea className={areaCls} value={settings.default_footer || ""} onChange={(e) => set("default_footer", e.target.value)} aria-label="Footer text" />
              </Panel>
            </div>
            <Panel title="Live preview" description="Updates as you change anything on the left. Save to apply it to real documents.">
              <LivePreview style={style} branding={liveBrand} />
            </Panel>
          </div>
        </TabsContent>

        <TabsContent value="documents" className="flex flex-col gap-4">
          <Panel title="Numbering" description="Prefixes for new documents. Existing numbers never change.">
            <div className="grid gap-4 lg:grid-cols-2">{text("estimate_prefix", "Estimate prefix")}{text("invoice_prefix", "Invoice prefix")}</div>
          </Panel>
          <Panel title="Defaults" description="Pre-filled on new documents; you can change them on each one.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("default_terms", "Invoice terms", "For example net_15, net_30, or due_on_receipt.")}
              <div className="lg:col-span-2">{text("default_notes", "Notes")}</div>
            </div>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Payments on invoices" description="Applies to every new invoice unless you change it on one.">
              <div className="divide-y divide-border">
                {flag("tips_enabled", "Ask for a tip when paying", "Shows tip choices on the pay sheet.")}
                {flag("receipts_auto", "Send a receipt after every payment", "By email and text, automatically.")}
                {flag("accepted_deposit_invoice", "Create a deposit invoice when an estimate is accepted", "Only when the estimate asks for a deposit.")}
              </div>
              <Field label="Tip choices in percent" hint="Comma separated." className="mt-3"><Input value={tip} onChange={(e) => set("tip_options", nums(e.target.value))} /></Field>
            </Panel>
            <Panel title="Estimates" description="Approvals and financing for proposals.">
              <div className="grid gap-4">
                <Field label="Needs approval above" hint="Estimates the agent writes at or above this amount wait for you before they can be sent. 0 turns it off.">
                  <Input type="number" min={0} step="1" value={Math.round(Number(settings.approval_threshold_cents || 0) / 100)} onChange={(e) => set("approval_threshold_cents", String(Math.round(Number(e.target.value || 0) * 100)))} />
                </Field>
                {text("financing_text", "Financing line", "For example: Finance this job from $120 a month with Acme Lending.")}
                {text("financing_url", "Financing link")}
              </div>
            </Panel>
          </div>
        </TabsContent>

        <TabsContent value="collections" className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Automatic reminders" description="By text and email. Off until you turn it on. Paused invoices are skipped.">
              {flag("reminders_enabled", "Send reminders for open invoices")}
              <Field label="When, in days from the due date" hint="Negative is before, positive is after. A reminder is skipped if it would already be in the past when the invoice was sent." className="mt-3"><Input value={rules} onChange={(e) => set("reminder_rules", nums(e.target.value))} /></Field>
            </Panel>
            <Panel title="Late fees" description="Added once to an invoice after the grace period.">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Fee"><select className={`${inputCls} h-11`} value={lateKind} onChange={(e) => set("late_fee_kind", e.target.value)}><option value="none">No late fee</option><option value="flat">Flat amount</option><option value="percent">Percent of subtotal</option></select></Field>
                <Field label={lateKind === "percent" ? "Percent" : "Amount"}>
                  <Input type="number" min={0} step="0.01" disabled={lateKind === "none"} value={lateKind === "percent" ? Number(settings.late_fee_value || 0) / 100 : Number(settings.late_fee_value || 0) / 100}
                    onChange={(e) => set("late_fee_value", String(Math.round(Number(e.target.value || 0) * 100)))} />
                </Field>
                <Field label="Grace days"><Input type="number" min={0} disabled={lateKind === "none"} value={settings.late_fee_grace_days || "0"} onChange={(e) => set("late_fee_grace_days", e.target.value)} /></Field>
              </div>
            </Panel>
          </div>
          <Panel title="Message templates" description="Used by the reminder and receipt automations. Placeholders: {{name}} {{business}} {{number}} {{amount}} {{when}} {{link}}.">
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label="Reminder text message"><textarea className={areaCls} value={settings.reminder_sms || ""} onChange={(e) => set("reminder_sms", e.target.value)} /></Field>
              <Field label="Receipt text message"><textarea className={areaCls} value={settings.receipt_sms || ""} onChange={(e) => set("receipt_sms", e.target.value)} /></Field>
              <div className="lg:col-span-2">{text("reminder_email_subject", "Reminder email subject")}</div>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="library" className="flex flex-col gap-4">
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Content library" description="Reusable sections you can drop into any proposal: about us, scope, terms.">
              <ul className="divide-y divide-border">
                {blocks.map((b) => (
                  <li key={b.id} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0"><div className="font-medium">{b.name}</div><div className="truncate text-meta capitalize text-muted-foreground">{b.kind}, {b.body.slice(0, 70)}</div></div>
                    <Button variant="ghost" size="sm" className="h-11" onClick={() => void instant(() => billing(`content-blocks/${b.id}`, { method: "PATCH", body: { active: false } }))}>Archive</Button>
                  </li>
                ))}
                {blocks.length === 0 ? <li className="py-4 text-sm text-muted-foreground">No sections saved yet.</li> : null}
              </ul>
            </Panel>
            <Panel title="Add a section" description="Written once, reused everywhere.">
              <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); await instant(() => billing("content-blocks", { method: "POST", body: { name: blockName, kind: blockKind, title: blockName, body: blockBody } })); setBlockName(""); setBlockBody("") }}>
                <Input value={blockName} onChange={(e) => setBlockName(e.target.value)} placeholder="Name" className="h-11" required />
                <select className={`${inputCls} h-11`} value={blockKind} onChange={(e) => setBlockKind(e.target.value)}>
                  {["intro", "scope", "terms", "text", "signature"].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}
                </select>
                <textarea className={areaCls} value={blockBody} onChange={(e) => setBlockBody(e.target.value)} placeholder="Text. Start a line with a dash for a bullet." required />
                <Button type="submit" variant="outline" className="h-11 w-fit">Save section</Button>
              </form>
            </Panel>
          </div>
          <Panel title="Saved estimate templates" description="Save any estimate as a template from its page, then start new ones from it here or from the new estimate screen.">
            <ul className="divide-y divide-border">
              {saved.map((t) => (
                <li key={t.id} className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <div><div className="font-medium">{t.name}</div><div className="text-meta text-muted-foreground">{t.line_count} items, {t.section_count} sections, used {t.uses} times</div></div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="h-11" onClick={async () => { const r = await billing<{ estimate: { id: string } }>(`estimate-templates/${t.id}/use`, { method: "POST", body: {} }).catch((e: Error) => { toast.error(e.message); return null }); if (r?.estimate) router.push(`/app/agent-lab/estimates/${r.estimate.id}`) }}>Use</Button>
                    <Button variant="ghost" size="sm" className="h-11" onClick={() => void instant(() => billing(`estimate-templates/${t.id}`, { method: "PATCH", body: { active: false } }))}>Archive</Button>
                  </div>
                </li>
              ))}
              {saved.length === 0 ? <li className="py-4 text-sm text-muted-foreground">No saved templates yet.</li> : null}
            </ul>
          </Panel>
        </TabsContent>

        <TabsContent value="taxes" className="flex flex-col gap-4">
          <Panel title="Tax rates" description="Apply to lines on the document. Inclusive rates are already in the price.">
            <ul className="divide-y divide-border">
              {taxes.map((x) => (
                <li key={x.id} className="flex h-12 items-center justify-between gap-3 text-sm">
                  <span>{x.name}, {(x.percent_bp / 100).toFixed(2)}% {x.inclusive ? "inclusive" : "exclusive"}</span>
                  <Switch checked={x.active} onCheckedChange={(v) => void instant(() => billing(`tax-rates/${x.id}`, { method: "PATCH", body: { active: v } }))} aria-label={`${x.name} active`} />
                </li>
              ))}
              {taxes.length === 0 ? <li className="py-4 text-muted-foreground">No tax rates yet.</li> : null}
            </ul>
          </Panel>
          <Panel title="Add a tax rate">
            <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const fd = new FormData(form)
              await instant(() => billing("tax-rates", { method: "POST", body: { name: fd.get("name"), percent: Number(fd.get("percent")) } }))
              form.reset()
            }}>
              <Input name="name" placeholder="Name" className="h-11 max-w-56" required />
              <Input name="percent" type="number" step="0.01" placeholder="8.25" className="h-11 w-28" required />
              <Button type="submit" variant="outline" size="sm" className="h-11">Add tax</Button>
            </form>
          </Panel>
        </TabsContent>

        <TabsContent value="catalog" className="flex flex-col gap-4">
          <Panel title="Products and services" description="Pick from these when building a document. The agent prices only from here.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-meta text-muted-foreground">
                  <tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Name</th><th className="pr-6 font-medium">Unit</th><th className="pr-6 font-medium">Kind</th><th className="pr-6 text-right font-medium">Price</th><th className="pr-6 text-right font-medium">Cost</th><th className="font-medium">Active</th></tr>
                </thead>
                <tbody>
                  {catalog.map((c) => (
                    <tr key={c.id} className="h-12 border-b border-border last:border-0 hover:bg-muted/50">
                      <td className="pr-6">{c.name}</td>
                      <td className="pr-6 text-muted-foreground">{c.unit || "ea"}</td>
                      <td className="pr-6">
                        <select className={`${inputCls} h-11`} value={c.kind || "other"} aria-label={`${c.name} kind`} onChange={(e) => void instant(() => billing(`catalog/${c.id}`, { method: "PATCH", body: { kind: e.target.value } }))}>
                          <option value="labor">Service</option>
                          <option value="material">Material</option>
                          <option value="other">Other</option>
                        </select>
                      </td>
                      <td className="pr-6 text-right tabular-nums">{money(c.unit_price_cents)}</td>
                      <td className="pr-6 text-right tabular-nums text-muted-foreground">{c.cost_cents ? money(c.cost_cents) : ""}</td>
                      <td><Switch checked={c.active} onCheckedChange={(v) => void instant(() => billing(`catalog/${c.id}`, { method: "PATCH", body: { active: v } }))} aria-label={`${c.name} active`} /></td>
                    </tr>
                  ))}
                  {catalog.length === 0 ? <tr><td colSpan={6} className="py-4 text-muted-foreground">No items yet. Add your first below.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Add an item">
            <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
              e.preventDefault()
              await instant(() => billing("catalog", { method: "POST", body: { name, unit, unit_price: Number(price), kind: itemKind } }))
              setName(""); setPrice("")
            }}>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" className="h-11 max-w-72" required />
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="h-11 w-24" />
              <Input value={price} onChange={(e) => setPrice(e.target.value)} type="number" step="0.01" placeholder="Price" className="h-11 w-28" required />
              <select className={`${inputCls} h-11 w-36`} value={itemKind} onChange={(e) => setItemKind(e.target.value)} aria-label="Item kind">
                <option value="labor">Service</option>
                <option value="material">Material</option>
                <option value="other">Other</option>
              </select>
              <Button type="submit" variant="outline" size="sm" className="h-11">Add item</Button>
            </form>
          </Panel>
        </TabsContent>

        <TabsContent value="delivery" className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Email" description="Estimates, invoices, receipts, and reminders go out by email with the PDF attached.">
              <dl className="grid gap-4 text-sm">
                <div><dt className="text-meta text-muted-foreground">Mode</dt><dd className="mt-1">{!processor ? "Checking" : processor.email?.dry_run ? "Preview only. Emails are recorded, not sent." : "Live. Emails go to the customer when you press send."}</dd></div>
                {processor?.email?.from ? <div><dt className="text-meta text-muted-foreground">Sent from</dt><dd className="mt-1">{processor.email.from}</dd></div> : null}
              </dl>
              <p className="mt-3 text-meta text-muted-foreground">The sender name and reply-to address are set by the email service — there is no stored setting for them yet, so they are shown here as status, not as editable fields.</p>
            </Panel>
            <Panel title="Text messages" description="Sent through Transovo SMS with a short link to the document.">
              <dl className="grid gap-4 text-sm">
                <div><dt className="text-meta text-muted-foreground">Link format</dt><dd className="mt-1">transovo.ai/i/ followed by 8 characters</dd></div>
                <div><dt className="text-meta text-muted-foreground">Mode</dt><dd className="mt-1">{!processor ? "Checking" : processor.sms?.dry_run === true ? "Preview only. Texts are recorded, not sent." : processor.sms?.dry_run === false ? "Live. Texts go to the customer when you press send. Customers who opted out are skipped." : "Could not reach the texting service just now."}</dd></div>
              </dl>
            </Panel>
          </div>
          <Panel title="Card and bank payments" description="Customers pay into their own Stripe or Square account through Composio. Transovo never holds the money.">
            <dl className="grid gap-4 text-sm lg:grid-cols-3">
              <div><dt className="text-meta text-muted-foreground">Online payments</dt><dd className="mt-1">{!processor ? "Checking" : processor.online_payments ? "On. Customers can pay from the invoice page." : "Off. The Pay button tells customers online payment is not set up yet. Cash, checks, and Zelle can still be recorded."}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Methods supported</dt><dd className="mt-1">{processor?.methods ? Object.entries(processor.methods).map(([k, v]) => `${k.replace(/_/g, " ")} ${v ? "on" : "off"}`).join(", ") : "Card, bank account, Apple Pay, Google Pay"}</dd></div>
              <div><dt className="text-meta text-muted-foreground">Your Stripe account</dt><dd className="mt-1">{!processor ? "Checking" : processor.stripe_connected ? "Connected" : processor.stripe_status === "pending" ? "Started, waiting on Stripe to finish setup" : processor.stripe_status === "unknown" ? "Could not check just now" : "Not connected"}</dd></div>
            </dl>
            <p className="mt-4 text-meta text-muted-foreground">Which methods are accepted is set in your payment account. The billing service reports the methods above as status; it does not store an on/off setting for them yet, so there are no toggles here rather than switches that would not change anything.</p>
            {processor && !processor.stripe_connected ? <p className="mt-4 text-sm"><Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/payments/settings">Connect Stripe in Payments settings</Link></p> : null}
          </Panel>
          <p className="text-meta text-muted-foreground">Templates available: {TEMPLATES.map((t) => t.name).join(", ")}.</p>
        </TabsContent>
      </Tabs>
    </BillingPage>
  )
}
