"use client"

import { useEffect, useState } from "react"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { billing, useBillingLive } from "@/lib/billing/client"
import type { CatalogItem, TaxRate } from "@/lib/billing/types"
import { money } from "@/lib/billing/format"
import { BillingPage, ErrorLine, inputCls } from "./ui"
import { toast } from "sonner"

export function SettingsPage() {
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

  return (
    <BillingPage>
      <PageHeader title="Invoice settings" description="Business details, numbering, default terms, tax rates and the products catalog."
        breadcrumbs={[{ label: "Invoices", href: "/app/agent-lab/invoices" }, { label: "Settings" }]}
        actions={<Button size="sm" onClick={() => void save()}>Save</Button>} />
      <ErrorLine>{err}</ErrorLine>

      <section className="divide-y divide-border border-y border-border">
        {[
          ["business_name", "Business name"],
          ["business_email", "Email"],
          ["business_phone", "Phone"],
          ["business_address", "Address"],
          ["accent", "Accent colour"],
          ["estimate_prefix", "Estimate prefix"],
          ["invoice_prefix", "Invoice prefix"],
          ["default_terms", "Default invoice terms"],
          ["default_notes", "Default notes"],
          ["default_footer", "Footer"],
        ].map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-6">
            <span className="w-48 shrink-0 text-sm">{label}</span>
            <Input value={settings[k] || ""} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="text-section-title">Tax rates</h2>
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {taxes.map((t) => (
            <li key={t.id} className="flex h-12 items-center justify-between gap-3 text-sm">
              <span>{t.name} — {(t.percent_bp / 100).toFixed(2)}% {t.inclusive ? "inclusive" : "exclusive"}</span>
              <Switch checked={t.active} onCheckedChange={(v) => billing(`tax-rates/${t.id}`, { method: "PATCH", body: { active: v } }).then(load)} />
            </li>
          ))}
        </ul>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          await billing("tax-rates", { method: "POST", body: { name: fd.get("name"), percent: Number(fd.get("percent")) } })
          e.currentTarget.reset(); void load()
        }}>
          <Input name="name" placeholder="Name" className="max-w-48" required />
          <Input name="percent" type="number" step="0.01" placeholder="8.25" className="w-24" required />
          <Button type="submit" variant="outline" size="sm">Add tax</Button>
        </form>
      </section>

      <section className="mt-10">
        <h2 className="text-section-title">Catalog</h2>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-meta text-muted-foreground">
            <tr className="border-b border-border"><th className="h-11 pr-6 font-medium">Name</th><th className="pr-6 font-medium">Unit</th><th className="pr-6 font-medium text-right">Price</th><th className="font-medium">Active</th></tr>
          </thead>
          <tbody>
            {catalog.map((c) => (
              <tr key={c.id} className="h-12 border-b border-border hover:bg-muted/50">
                <td>{c.name}</td>
                <td className="text-muted-foreground">{c.unit || "ea"}</td>
                <td className="text-right tabular-nums">{money(c.unit_price_cents)}</td>
                <td><Switch checked={c.active} onCheckedChange={(v) => billing(`catalog/${c.id}`, { method: "PATCH", body: { active: v } }).then(load)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => {
          e.preventDefault()
          await billing("catalog", { method: "POST", body: { name, unit, unit_price: Number(price) } })
          setName(""); setPrice(""); void load()
        }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" required />
          <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="w-24" />
          <Input value={price} onChange={(e) => setPrice(e.target.value)} type="number" step="0.01" placeholder="Price" className="w-28" required />
          <Button type="submit" variant="outline" size="sm">Add item</Button>
        </form>
      </section>
    </BillingPage>
  )
}
