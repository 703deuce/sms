"use client"

import { useEffect, useState } from "react"
import { PageHeader, Panel } from "@/components/app/page-primitives"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { billing, useBillingLive } from "@/lib/billing/client"
import type { CatalogItem, TaxRate } from "@/lib/billing/types"
import { money } from "@/lib/billing/format"
import { BillingPage, ErrorLine, inputCls } from "./ui"
import { toast } from "sonner"

const TABS = [
  { value: "business", label: "Business" },
  { value: "documents", label: "Documents" },
  { value: "taxes", label: "Taxes" },
  { value: "catalog", label: "Catalog" },
  { value: "delivery", label: "Email and payments" },
] as const

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

export function SettingsPage() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = TABS.some((x) => x.value === params.get("tab")) ? params.get("tab")! : "business"
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [taxes, setTaxes] = useState<TaxRate[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [price, setPrice] = useState("")
  const [unit, setUnit] = useState("ea")

  const load = async () => {
    try {
      const [s, c, t] = await Promise.all([
        billing<{ settings: Record<string, string> }>("settings"),
        billing<{ items: CatalogItem[] }>("catalog?view=all"),
        billing<{ items: TaxRate[] }>("tax-rates"),
      ])
      setSettings(s.settings)
      setCatalog(c.items)
      setTaxes(t.items)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load settings")
    }
  }
  useEffect(() => { void load() }, [])
  useBillingLive(() => { void load() })

  const set = (k: string, v: string) => setSettings((s) => ({ ...s, [k]: v }))
  const save = async () => {
    try {
      await billing("settings", { method: "PATCH", body: settings })
      toast.success("Settings saved")
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed")
    }
  }

  const text = (k: string, label: string, hint?: string) => (
    <Field key={k} label={label} hint={hint}><Input value={settings[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
  )
  const showSave = tab === "business" || tab === "documents"

  return (
    <BillingPage>
      <PageHeader title="Invoice settings" description="Business details, document defaults, taxes, the products catalog, and how documents are delivered."
        breadcrumbs={[{ label: "Invoices", href: "/app/agent-lab/invoices" }, { label: "Settings" }]}
        actions={showSave ? <Button size="sm" onClick={() => void save()}>Save</Button> : undefined} />
      <ErrorLine>{err}</ErrorLine>

      <Tabs value={tab} onValueChange={(v) => router.replace(`/app/agent-lab/invoices/settings?tab=${v}`)} className="gap-6">
        <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border">
          {TABS.map((x) => <TabsTrigger key={x.value} value={x.value} className="h-11 flex-none px-3">{x.label}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="business" className="flex flex-col gap-4">
          <Panel title="Identity" description="Shown at the top of every estimate, invoice, PDF, and email.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("business_name", "Business name")}
              {text("accent", "Accent colour", "Leave as the Harbor blue to use the Transovo gradient band.")}
            </div>
          </Panel>
          <Panel title="Contact" description="Printed under From, so customers know where to reach you.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("business_email", "Email")}
              {text("business_phone", "Phone")}
              <div className="lg:col-span-2">{text("business_address", "Address")}</div>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="documents" className="flex flex-col gap-4">
          <Panel title="Numbering" description="Prefixes for new documents. Existing numbers never change.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("estimate_prefix", "Estimate prefix")}
              {text("invoice_prefix", "Invoice prefix")}
            </div>
          </Panel>
          <Panel title="Defaults" description="Pre-filled on new documents; you can change them on each one.">
            <div className="grid gap-4 lg:grid-cols-2">
              {text("default_terms", "Invoice terms", "For example net_15, net_30, or due_on_receipt.")}
              {text("default_footer", "Footer")}
              <div className="lg:col-span-2">{text("default_notes", "Notes")}</div>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="taxes" className="flex flex-col gap-4">
          <Panel title="Tax rates" description="Apply to lines on the document. Inclusive rates are already in the price.">
            <ul className="divide-y divide-border">
              {taxes.map((x) => (
                <li key={x.id} className="flex h-12 items-center justify-between gap-3 text-sm">
                  <span>{x.name}, {(x.percent_bp / 100).toFixed(2)}% {x.inclusive ? "inclusive" : "exclusive"}</span>
                  <Switch checked={x.active} onCheckedChange={(v) => billing(`tax-rates/${x.id}`, { method: "PATCH", body: { active: v } }).then(load)} />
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
              await billing("tax-rates", { method: "POST", body: { name: fd.get("name"), percent: Number(fd.get("percent")) } })
              form.reset(); void load()
            }}>
              <Input name="name" placeholder="Name" className="max-w-56" required />
              <Input name="percent" type="number" step="0.01" placeholder="8.25" className="w-28" required />
              <Button type="submit" variant="outline" size="sm" className="h-9">Add tax</Button>
            </form>
          </Panel>
        </TabsContent>

        <TabsContent value="catalog" className="flex flex-col gap-4">
          <Panel title="Products and services" description="Pick from these when building a document. The agent prices only from here.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-meta text-muted-foreground">
                  <tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Name</th><th className="pr-6 font-medium">Unit</th><th className="pr-6 text-right font-medium">Price</th><th className="font-medium">Active</th></tr>
                </thead>
                <tbody>
                  {catalog.map((c) => (
                    <tr key={c.id} className="h-12 border-b border-border last:border-0 hover:bg-muted/50">
                      <td className="pr-6">{c.name}</td>
                      <td className="pr-6 text-muted-foreground">{c.unit || "ea"}</td>
                      <td className="pr-6 text-right tabular-nums">{money(c.unit_price_cents)}</td>
                      <td><Switch checked={c.active} onCheckedChange={(v) => billing(`catalog/${c.id}`, { method: "PATCH", body: { active: v } }).then(load)} /></td>
                    </tr>
                  ))}
                  {catalog.length === 0 ? <tr><td colSpan={4} className="py-4 text-muted-foreground">No items yet. Add your first below.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Add an item">
            <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
              e.preventDefault()
              await billing("catalog", { method: "POST", body: { name, unit, unit_price: Number(price) } })
              setName(""); setPrice(""); void load()
            }}>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" className="max-w-72" required />
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="w-24" />
              <Input value={price} onChange={(e) => setPrice(e.target.value)} type="number" step="0.01" placeholder="Price" className="w-28" required />
              <Button type="submit" variant="outline" size="sm" className="h-9">Add item</Button>
            </form>
          </Panel>
        </TabsContent>

        <TabsContent value="delivery" className="flex flex-col gap-4">
          <Panel title="Email" description="Estimates, invoices, and reminders go out through Telnyx Email.">
            <dl className="grid gap-4 text-sm lg:grid-cols-2">
              <div><dt className="text-meta text-muted-foreground">Mode</dt><dd className="mt-1">Dry run. Emails are recorded, not sent, until the sending domain is verified.</dd></div>
              <div><dt className="text-meta text-muted-foreground">Sending domain</dt><dd className="mt-1">mail.transovo.ai (DNS records pending)</dd></div>
            </dl>
          </Panel>
          <Panel title="Card payments" description="Customers pay into their own Stripe account. Transovo never holds the money.">
            <dl className="grid gap-4 text-sm lg:grid-cols-2">
              <div><dt className="text-meta text-muted-foreground">Mode</dt><dd className="mt-1">Test. The Pay button opens a labelled test page and nothing is charged.</dd></div>
              <div><dt className="text-meta text-muted-foreground">Stripe account</dt><dd className="mt-1">Connect yours in Payments when it opens.</dd></div>
            </dl>
          </Panel>
        </TabsContent>
      </Tabs>
    </BillingPage>
  )
}
