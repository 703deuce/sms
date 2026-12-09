"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/app/page-primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { billing, BillingError, useBillingLive } from "@/lib/billing/client"
import type { Branding, CatalogItem, Contact, Estimate, Invoice, Line, Section, TaxRate } from "@/lib/billing/types"
import { PAYMENT_TERMS, money, shortDate, termsDays } from "@/lib/billing/format"
import { computeTotals } from "@/lib/billing/totals"
import { MoneyInput } from "./money-input"
import { SendSheet } from "./send-sheet"
import { AgentMark, BillingPage, Empty, ErrorLine, areaCls, inputCls } from "./ui"
import { Document, type DocShape } from "./document"
import { ItemsTab, emptyLine } from "./editor-items"
import { ProposalTab } from "./editor-proposal"
import { EstimateInsights, InvoiceJourney } from "./editor-insights"
import { LifecycleTrack, NextActionBar } from "./lifecycle-track"
import { TemplateGallery } from "./template-gallery"
import { CustomerPicker } from "./customer-picker"
import { FileDown, FileText, Link2, Receipt } from "lucide-react"
import { toast } from "sonner"
import { copyText } from "@/lib/copy"

type Kind = "estimate" | "invoice"
type Doc = (Estimate | Invoice) & { lines: Line[]; deposit_kind?: string; deposit_value?: number }
type SavedTemplate = { id: string; name: string }

export function Editor({ kind, id }: { kind: Kind; id?: string }) {
  const router = useRouter()
  const isEst = kind === "estimate"
  const listHref = isEst ? "/app/agent-lab/estimates" : "/app/agent-lab/invoices"
  const [doc, setDoc] = useState<Doc | null>(id ? null : {
    id: "", number: "Draft", status: "draft", currency: "usd", title: "", contact_id: "",
    // A new estimate opens framed as options (Billing fix 4): its first line
    // already belongs to "Option 1", so the group exists from the start. The
    // line is unnamed, so an untouched draft saves exactly as before.
    lines: [isEst ? { ...emptyLine(), option_group: "Option 1" } : emptyLine()], subtotal_cents: 0, discount_cents: 0, tax_cents: 0, total_cents: 0,
    deposit_kind: "none", deposit_value: 0, deposit_cents: 0, notes: "", terms: "",
    amount_paid_cents: 0, amount_due_cents: 0, created_at: new Date().toISOString(),
    created_by: "owner", public_token: "", view_count: 0, updated_at: "", sections: [],
  } as Doc)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [branding, setBranding] = useState<Branding | null>(null)
  const [pastEstimates, setPast] = useState<Estimate[]>([])
  const [saved, setSaved] = useState<SavedTemplate[]>([])
  const [q, setQ] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [errStatus, setErrStatus] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [payAmt, setPayAmt] = useState<number | null>(null)
  const [payMethod, setPayMethod] = useState("check")
  const [payNote, setPayNote] = useState("")
  const [sendOpen, setSendOpen] = useState(false)
  const [portalOpen, setPortalOpen] = useState(false)
  const [portalLink, setPortalLink] = useState<string | null>(null)
  const [portalSentTo, setPortalSentTo] = useState<string | null>(null)
  const [portalBusy, setPortalBusy] = useState(false)
  const [tplOpen, setTplOpen] = useState(false)
  const [tplName, setTplName] = useState("")
  const [voidArmed, setVoidArmed] = useState(false)
  const [acceptArmed, setAcceptArmed] = useState(false)
  const [taxRates, setTaxRates] = useState<TaxRate[]>([])
  // guards the stale-fetch clobber below: a fetch started for one id must not
  // overwrite the document of another id if navigation beat it back.
  const idRef = useRef<string | undefined>(id)
  idRef.current = id
  // the open tab lives in the URL (?tab=track) so a reload or a live refresh keeps you where you were
  const [tab, setTabState] = useState("details")
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t) setTabState(t) }, [])
  const setTab = (v: string) => {
    setTabState(v)
    const u = new URL(window.location.href)
    if (v === "details") u.searchParams.delete("tab")
    else u.searchParams.set("tab", v)
    window.history.replaceState(window.history.state, "", u.toString())
  }

  const load = useCallback(async () => {
    // The document fetch runs in parallel with the lookups: the old code awaited
    // all four lookups first, so one slow lookup held the whole page blank for
    // seconds before the document fetch even started.
    const lookups = (async () => {
      try {
        const [cts, cat, tp, tr] = await Promise.all([
          billing<{ items: Contact[] }>("contacts"),
          billing<{ items: CatalogItem[] }>("catalog"),
          billing<{ branding: Branding }>("templates"),
          billing<{ items: TaxRate[] }>("tax-rates").catch(() => ({ items: [] as TaxRate[] })),
        ])
        setContacts(cts.items)
        setCatalog(cat.items)
        setBranding(tp.branding)
        setTaxRates(tr.items ?? [])
      } catch {
        // A failed lookup must not blank the document: the document fetch below
        // reports its own error, and the page still renders without the picker data.
      }
    })()
    if (!id) {
      await lookups
      return
    }
    try {
      const fresh = isEst
        ? (await billing<{ estimate: Estimate }>(`estimates/${id}`)).estimate as Doc
        : (await billing<{ invoice: Invoice }>(`invoices/${id}`)).invoice as Doc
      // the user may have navigated to another document while this fetch was
      // in flight — a stale response must not overwrite the new document.
      if (idRef.current !== id) return
      setDoc(fresh)
      setErr(null)
      setErrStatus(null)
    } catch (e) {
      if (idRef.current !== id) return
      setErr(e instanceof Error ? e.message : "Could not load")
      setErrStatus(e instanceof BillingError ? e.status : null)
    }
    await lookups
  }, [id, isEst])

  useEffect(() => { void load() }, [load])
  // A new id must never render the previous document: client-side navigation
  // between /estimates/[id] (or /invoices/[id]) pages reuses this component, so
  // without this the old estimate's header buttons, customer and totals show on
  // the new page until the fresh fetch lands. Reset to the skeleton instead.
  useEffect(() => { if (id) { setDoc(null); setVoidArmed(false); setAcceptArmed(false) } }, [id])
  const [startLoading, setStartLoading] = useState(false)
  useEffect(() => {
    if (id || !isEst) return
    setStartLoading(true)
    void Promise.all([billing<{ items: Estimate[] }>("estimates?view=all"), billing<{ templates: SavedTemplate[] }>("estimate-templates")]).then(([p, s]) => { setPast(p.items.slice(0, 30)); setSaved(s.templates) }).catch(() => {}).finally(() => setStartLoading(false))
  }, [id, isEst])
  // E6: "Save as template" lives in the header on an open estimate (and in the
  // Activity tab's Reuse card, which opens the same dialog). It fires this event
  // when a template is saved, so the picker here refetches instead of keeping
  // the list it loaded on mount.
  useEffect(() => {
    if (id || !isEst) return
    const onSaved = () => { void billing<{ templates: SavedTemplate[] }>("estimate-templates").then((s) => setSaved(s.templates)).catch(() => {}) }
    window.addEventListener("billing:templates-changed", onSaved)
    return () => window.removeEventListener("billing:templates-changed", onSaved)
  }, [id, isEst])
  useBillingLive(() => { if (id) void load() })

  const patch = (p: Partial<Doc>) => setDoc((d) => (d ? ({ ...d, ...p } as Doc) : d))
  // ES-05: copying a past estimate fills this new, unsaved form (items, sections, deposit, notes, terms); the customer
  // stays the one chosen here and nothing is created until Save, like any new estimate.
  const copyPastIntoForm = (p: Estimate) => {
    patch({
      title: p.title, notes: p.notes, terms: p.terms, discount_cents: p.discount_cents, template_id: p.template_id,
      lines: (p.lines ?? []).map((l) => ({ ...l, id: undefined })),
      deposit_kind: p.deposit_kind, deposit_value: p.deposit_value, sections: p.sections ?? [],
      chosen_option_group: p.chosen_option_group, financing_on: p.financing_on,
    } as Partial<Doc>)
    toast.success(`Copied ${p.number} into this new estimate. Nothing is saved until you save.`)
  }

  async function save(extra?: Record<string, unknown>) {
    if (!doc) return null
    setBusy(true)
    try {
      const contact = doc.contact_id || q
      const body = {
        contact_id: contact, title: doc.title, notes: doc.notes, terms: doc.terms,
        discount_cents: doc.discount_cents, deal_id: doc.deal_id, template_id: doc.template_id ?? "",
        lines: doc.lines.filter((l) => l.name.trim()).map((l) => ({
          name: l.name, description: l.description, quantity_milli: l.quantity_milli,
          unit_price_cents: l.unit_price_cents, discount_cents: l.discount_cents || 0, tax_rate_id: l.tax_rate_id || null,
          optional: l.optional, selected: l.selected,
          option_group: l.option_group || null, catalog_item_id: l.catalog_item_id,
          cost_cents: l.cost_cents ?? null, kind: l.kind || "other", photo_id: l.photo_id ?? null, qty_editable: !!l.qty_editable,
        })),
        ...(isEst ? {
          deposit_kind: doc.deposit_kind, deposit_value: doc.deposit_value, expires_at: (doc as Estimate).expires_at, chosen_option_group: (doc as Estimate).chosen_option_group,
          sections: (doc as Estimate).sections ?? [], financing_on: (doc as Estimate).financing_on ?? true,
        } : {
          due_date: (doc as Invoice).due_date, appointment_id: (doc as Invoice).appointment_id, footer: (doc as Invoice).footer,
          terms: (doc as Invoice).terms || undefined, terms_text: (doc as Invoice).terms_text ?? "",
        }),
        ...extra,
      }
      const r = doc.id
        ? await billing<{ estimate?: Estimate; invoice?: Invoice }>(`${isEst ? "estimates" : "invoices"}/${doc.id}`, { method: "PATCH", body })
        : await billing<{ estimate?: Estimate; invoice?: Invoice }>(isEst ? "estimates" : "invoices", { method: "POST", body })
      const savedDoc = (r.estimate || r.invoice) as Doc
      setDoc(savedDoc)
      setErr(null)
      if (!id && savedDoc.id) router.replace(`${listHref}/${savedDoc.id}`)
      return savedDoc
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed")
      return null
    } finally { setBusy(false) }
  }

  async function act(path: string, body: unknown = {}, okMsg?: string): Promise<boolean> {
    const current = doc?.id ? doc : await save()
    if (!current?.id) return false
    setBusy(true)
    try {
      const r = await billing<{ estimate?: Estimate; invoice?: Invoice }>(path, { method: "POST", body })
      if (r.estimate) setDoc(r.estimate as Doc)
      if (r.invoice) {
        if (path.includes("convert")) {
          toast.success("Invoice created")
          router.push(`/app/agent-lab/invoices/${r.invoice.id}`)
          return true
        }
        if (path.endsWith("/duplicate")) {
          toast.success(`Copied to ${r.invoice.number}`)
          router.push(`/app/agent-lab/invoices/${r.invoice.id}`)
          return true
        }
        setDoc(r.invoice as Doc)
      }
      // A 200 without the updated document is not a success: the page would keep showing the old
      // state (I4: Void on a Draft looked like it did nothing). Only confirm when we have the doc.
      if (path.endsWith("/void")) {
        const inv = r.invoice as Invoice | undefined
        if (!inv || inv.status !== "void") {
          setErr("Void did not complete — please reload and try again")
          toast.error("Void did not complete — please reload and try again")
          return false
        }
      }
      if (okMsg) toast.success(okMsg)
      setErr(null)
      return true
    } catch (e) {
      const m = e instanceof Error ? e.message : "Action failed"
      setErr(m)
      toast.error(m)
      return false
    } finally { setBusy(false) }
  }

  // E6: save the open estimate as a reusable template, named in-app (never a
  // native prompt — those are auto-dismissed by browsers and test runs, so the
  // save silently never happened). The template picker on a new estimate
  // refetches on the billing:templates-changed event below.
  const openSaveTemplate = () => {
    if (!doc) return
    setTplName(doc.title?.trim() || `${doc.number} template`)
    setTplOpen(true)
  }
  async function saveTemplate() {
    if (!doc?.id) return
    const name = tplName.trim() || `${doc.number} template`
    setBusy(true)
    try {
      const r = await billing<{ template?: { id: string; name: string } }>(`estimates/${doc.id}/save-as-template`, { method: "POST", body: { name } })
      if (!r.template?.id) throw new Error("The template was not saved — please try again")
      window.dispatchEvent(new Event("billing:templates-changed"))
      toast.success(`Saved the template "${r.template.name || name}"`, { description: "Pick it under Start from a saved template on a new estimate." })
      setTplOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save template")
    } finally { setBusy(false) }
  }

  async function duplicateEstimate() {
    if (!doc?.id) return
    setBusy(true)
    try {
      const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/duplicate`, { method: "POST", body: {} })
      toast.success("Duplicated")
      router.push(`${listHref}/${r.estimate.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not duplicate")
    } finally { setBusy(false) }
  }

  const contact = useMemo(() => contacts.find((c) => c.id === doc?.contact_id) || doc?.contact, [contacts, doc])
  const locked = !!doc && locked0(doc)
  const openSend = async () => { if (!locked && !(await save())) return; setSendOpen(true) }
  // Keep the document's money in step while typing; the saved numbers come back from the service on save.
  // The preview is recomputed from the lines only while the document is editable. On a locked document
  // the stored totals are authoritative: recomputing them here made the display depend on the tax-rates
  // fetch landing, so a locked document could show wrong totals (a failed tax-rates fetch showed $0 tax).
  // Stored totals are kept correct by the service (repair on startup, recompute on every save).
  const live = useMemo(() => doc && !locked ? computeTotals(doc.lines, taxRates, doc.discount_cents, doc.deposit_kind, doc.deposit_value, (doc as Estimate).chosen_option_group) : null, [doc, taxRates, locked])
  const preview = doc ? ({
    ...doc, contact,
    ...(live ? {
      subtotal_cents: live.subtotal_cents, discount_cents: live.discount_cents, tax_cents: live.tax_cents, total_cents: live.total_cents,
      ...(isEst ? { deposit_cents: live.deposit_cents } : { amount_due_cents: Math.max(0, live.total_cents - ((doc as Invoice).amount_paid_cents || 0) - ((doc as Invoice).deposit_credit_cents || 0)) }),
      lines: doc.lines.map((l, i) => ({ ...l, amount_cents: live.line_amounts[i] ?? l.amount_cents })),
    } : {}),
  } as DocShape) : null
  const canSend = !!doc?.id && (isEst ? !["accepted", "converted", "declined", "archived"].includes(doc.status) : !["void", "paid"].includes(doc.status))

  if (!doc) {
    // A missing record used to render this skeleton forever: the error line below only
    // renders once a document exists, so a 404 never showed anything at all.
    if (err) {
      const notFound = errStatus === 404
      return (
        <BillingPage>
          <PageHeader
            breadcrumbs={[{ label: isEst ? "Estimates" : "Invoices", href: listHref }]}
            title={notFound ? "Not found" : "Could not load"}
            description={notFound ? `This ${kind} doesn't exist — it may have been archived or the link is wrong.` : err}
          />
          <Empty
            icon={isEst ? FileText : Receipt}
            title={notFound ? `This ${kind} doesn't exist` : `Could not load this ${kind}`}
            description={notFound ? "Check the link, or pick the document from the list." : "Try again — if it keeps failing, the service may be down."}
            action={<Button render={<Link href={listHref} />}>Back to {isEst ? "estimates" : "invoices"}</Button>}
          />
        </BillingPage>
      )
    }
    return (
      <BillingPage>
        <PageHeader
          breadcrumbs={[{ label: isEst ? "Estimates" : "Invoices", href: listHref }]}
          title={isEst ? "Estimate" : "Invoice"}
          description="Loading…"
        />
        <div className="skeleton-shimmer h-96 rounded-[var(--radius-panel)]" />
      </BillingPage>
    )
  }

  const estDoc = doc as Estimate
  const invDoc = doc as Invoice
  const tabs = [
    { v: "details", l: "Details" },
    { v: "items", l: "Items" },
    ...(isEst ? [{ v: "proposal", l: "Proposal" }] : []),
    { v: "design", l: "Design" },
    ...(doc.id ? [{ v: "track", l: isEst ? "Activity" : "Send and pay" }, { v: "history", l: "History" }] : []),
  ]

  return (
    <BillingPage>
      <PageHeader
        breadcrumbs={[{ label: isEst ? "Estimates" : "Invoices", href: listHref }, { label: doc.number || "New" }]}
        title={doc.number || `New ${kind}`}
        description={doc.title || (isEst ? "Build the estimate and watch the document update." : "Build the invoice and watch the document update.")}
        meta={<AgentMark by={doc.created_by} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {doc.id ? (
              <>
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => window.open(`/api/agent-lab/billing/${isEst ? "estimates" : "invoices"}/${doc.id}/pdf`, "_blank")}>
                  <FileDown className="size-4" /> PDF
                </Button>
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => { void copyText((invDoc.short_url || doc.public_url) ?? "", { success: "Link copied" }) }}>
                  <Link2 className="size-4" /> Copy link
                </Button>
                {/* Client portal: one magic link signs this customer in to every
                    estimate and invoice they have with the business. */}
                <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy || !doc.contact_id} title={!doc.contact_id ? "Pick a customer first." : contact?.email ? `Send ${contact.name || "this customer"} their portal link by email, or copy it.` : "Get this customer's portal link to share yourself (no email on file)."} onClick={() => { setPortalLink(null); setPortalSentTo(null); setPortalOpen(true) }}>
                  <Link2 className="size-4" /> Portal link
                </Button>
                {/* The header shows the same action set on every load: actions that do
                    not apply to this status render disabled with the reason, instead of
                    mounting/unmounting by status — buttons must never "disappear"
                    between visits to the same document. */}
                {isEst ? <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy} onClick={openSaveTemplate}>Save as template</Button> : null}
                {isEst ? <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => void duplicateEstimate()}>Duplicate</Button> : <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => act(`invoices/${doc.id}/duplicate`)}>Duplicate</Button>}
                {isEst && !["accepted", "converted", "archived"].includes(doc.status) ? (
                  acceptArmed ? <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy} onClick={async () => { setAcceptArmed(false); await act(`estimates/${doc.id}/mark-accepted`, {}, "Marked as accepted") }}>Customer agreed? Confirm</Button>
                  : <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy || !["sent", "viewed"].includes(doc.status)} title={["sent", "viewed"].includes(doc.status) ? "Record that the customer agreed by phone or in person, so you can convert it to an invoice." : doc.status === "draft" ? "Send the estimate first. Only a sent or viewed estimate can be marked accepted." : "A " + doc.status + " estimate can't be marked accepted. Send a new or revised estimate instead."} onClick={() => setAcceptArmed(true)}>Mark as accepted</Button>
                ) : null}
                {isEst ? <Button size="sm" className="h-11 sm:h-9" disabled={busy || doc.status !== "accepted"} title={doc.status === "accepted" ? undefined : doc.status === "converted" ? "Already converted — see the invoice." : "Only accepted estimates can be converted."} onClick={() => act(`estimates/${doc.id}/convert`, {}, "Converted")}>Convert to invoice</Button> : null}
                {!isEst ? (
                  voidArmed ? (
                    <>
                      <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy} onClick={async () => { setVoidArmed(false); await act(`invoices/${doc.id}/void`, {}, "Voided") }}>Void this invoice?</Button>
                      <Button variant="ghost" size="sm" className="h-11 sm:h-9" onClick={() => setVoidArmed(false)}>Cancel</Button>
                    </>
                  ) : (
                    <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy || doc.status === "paid" || doc.status === "void"} title={doc.status === "paid" ? "A paid invoice can't be voided — record a refund instead." : doc.status === "void" ? "This invoice is already void." : "Void this invoice. It stays on record."} onClick={() => setVoidArmed(true)}>Void</Button>
                  )
                ) : null}
                <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={busy || doc.status === "archived"} title={doc.status === "archived" ? "Already archived." : undefined} onClick={() => act(`${isEst ? "estimates" : "invoices"}/${doc.id}/archive`, {}, "Archived")}>Archive</Button>
                <Button size="sm" className="h-11 sm:h-9" disabled={busy || !canSend} title={canSend ? undefined : isEst ? "This estimate can't be sent in its current state." : "This invoice can't be sent in its current state."} onClick={() => void openSend()}>{doc.sent_at ? "Send again" : "Send"}</Button>
              </>
            ) : (
              <Button size="sm" className="h-11 sm:h-9" disabled={busy} onClick={() => void save()}>Save draft</Button>
            )}
          </div>
        }
      />
      <ErrorLine>{err}</ErrorLine>

      {doc.id ? (
        <div className="mb-6 space-y-4">
          <NextActionBar kind={kind} doc={doc} onSend={canSend ? () => void openSend() : undefined} onConvert={isEst ? () => void act(`estimates/${doc.id}/convert`, {}, "Converted") : undefined} onDuplicate={isEst ? () => void duplicateEstimate() : () => void act(`invoices/${doc.id}/duplicate`)} onPay={!isEst ? () => setPayOpen(true) : undefined} />
          <LifecycleTrack kind={kind} doc={doc} onSend={canSend ? () => void openSend() : undefined} onConvert={isEst ? () => void act(`estimates/${doc.id}/convert`, {}, "Converted") : undefined} onDuplicate={isEst ? () => void duplicateEstimate() : () => void act(`invoices/${doc.id}/duplicate`)} onPay={!isEst ? () => setPayOpen(true) : undefined} />
        </div>
      ) : null}

      {locked ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-border bg-muted/40 p-4">
          <p className="text-sm">
            {isEst
              ? `This estimate is ${doc.status} — it can't be edited. Duplicate it to make changes.`
              : `This invoice is ${doc.status} — it can't be edited.`}
          </p>
          {isEst ? <Button type="button" variant="outline" size="sm" className="h-11" disabled={busy} onClick={async () => { const r = await billing<{ estimate: Estimate }>(`estimates/${doc.id}/duplicate`, { method: "POST", body: {} }).catch((x: Error) => { toast.error(x.message); return null }); if (r?.estimate) router.push(`${listHref}/${r.estimate.id}`) }}>Duplicate</Button> : null}
        </div>
      ) : null}

      {!id && isEst ? (
        <div className="mb-6 grid gap-3 rounded-[var(--radius-card)] border border-border p-4 sm:grid-cols-2">
          {startLoading ? (
            <p className="text-sm text-muted-foreground sm:col-span-2">Loading templates…</p>
          ) : (
            <>
              <label className="text-sm">Start from a saved template
                <select className={`${inputCls} mt-1 h-11`} defaultValue="" disabled={saved.length === 0 || !doc.contact_id} onChange={async (e) => { if (!e.target.value || !doc.contact_id) return; const r = await billing<{ estimate: Estimate }>(`estimate-templates/${e.target.value}/use`, { method: "POST", body: { contact_id: doc.contact_id } }).catch((x: Error) => { toast.error(x.message); return null }); if (r?.estimate) router.replace(`${listHref}/${r.estimate.id}`) }}>
                  <option value="">{saved.length === 0 ? "No saved templates yet — save one from an open estimate" : !doc.contact_id ? "Pick the customer below first" : "Choose a template"}</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="text-sm">Or copy a past estimate
                <select className={`${inputCls} mt-1 h-11`} defaultValue="" disabled={pastEstimates.length === 0} onChange={(e) => { const p = pastEstimates.find((x) => x.id === e.target.value); if (!p) return; copyPastIntoForm(p) }}>
                  <option value="">{pastEstimates.length === 0 ? "No past estimates yet" : "Choose an estimate"}</option>{pastEstimates.map((p) => <option key={p.id} value={p.id}>{p.number}, {p.title || p.contact?.name || "Untitled"}</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      ) : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0">
          <Tabs value={tab} onValueChange={setTab} className="gap-5">
            <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border">
              {tabs.map((x) => <TabsTrigger key={x.v} value={x.v} className="h-11 flex-none px-3">{x.l}</TabsTrigger>)}
            </TabsList>

            <TabsContent value="details" className="space-y-6">
              <section className="space-y-3">
                <label className="text-section-title" htmlFor="billing-customer">Customer</label>
                <CustomerPicker contacts={contacts} selected={contact?.id ? contact : null} text={q || (contact?.id ? "" : doc.contact_id || "")} disabled={locked}
                  onText={(v) => { setQ(v); patch({ contact_id: "", contact: undefined }) }}
                  onPick={(c) => { setQ(""); patch({ contact_id: c.id, contact: c }) }} />
                <Input className="h-11" value={doc.title || ""} disabled={locked} onChange={(e) => patch({ title: e.target.value })} placeholder="Title (optional)" aria-label="Title" />
                {contact?.id ? <p className="text-sm"><Link className="text-primary underline-offset-4 hover:underline" href={`/app/agent-lab/contacts/${contact.id}`}>Open in CRM</Link></p> : null}
              </section>
              <section className="grid gap-3 sm:grid-cols-2">
                {isEst ? (
                  <>
                    <label className="text-sm">Deposit
                      <div className="mt-1 flex gap-2">
                        <select className={`${inputCls} h-11`} value={doc.deposit_kind} disabled={locked} onChange={(e) => patch({ deposit_kind: e.target.value })}>
                          <option value="none">None</option><option value="percent">Percent</option><option value="fixed">Fixed</option>
                        </select>
                        {doc.deposit_kind === "percent" ? <MoneyInput className="h-11" decimals={0} placeholder="25" value={doc.deposit_value ?? 0} disabled={locked} onValue={(v) => patch({ deposit_value: Math.min(100, v ?? 0) })} aria-label="Deposit percent" /> : null}
                        {doc.deposit_kind === "fixed" ? <MoneyInput className="h-11" value={doc.deposit_value ?? 0} disabled={locked} onValue={(v) => patch({ deposit_value: v ?? 0 })} aria-label="Deposit amount in dollars" /> : null}
                      </div>
                    </label>
                    <label className="text-sm">Expires
                      <Input className="mt-1 h-11" type="date" value={(estDoc.expires_at || "").slice(0, 10)} disabled={locked} onChange={(e) => patch({ expires_at: e.target.value ? `${e.target.value}T00:00:00Z` : null } as Partial<Doc>)} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="text-sm">Payment terms
                      <select className={`${inputCls} mt-1 h-11`} value={invDoc.terms || "custom"} disabled={locked} onChange={(e) => {
                        const t = e.target.value
                        const days = termsDays(t)
                        if (days == null) { patch({ terms: t } as Partial<Doc>); return }
                        const base = new Date(`${(invDoc.issue_date || new Date().toISOString()).slice(0, 10)}T12:00:00Z`)
                        base.setUTCDate(base.getUTCDate() + days)
                        patch({ terms: t, due_date: base.toISOString().slice(0, 10) } as Partial<Doc>)
                      }}>
                        {PAYMENT_TERMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        {invDoc.terms && !PAYMENT_TERMS.some(([v]) => v === invDoc.terms) ? <option value={invDoc.terms}>{invDoc.terms}</option> : null}
                      </select>
                    </label>
                    <label className="text-sm">Due date
                      <Input className="mt-1 h-11" type="date" value={(invDoc.due_date || "").slice(0, 10)} disabled={locked} onChange={(e) => patch({ due_date: e.target.value || null, terms: "custom" } as Partial<Doc>)} />
                    </label>
                    <label className="text-sm">Appointment
                      <Input className="mt-1 h-11" value={invDoc.appointment_id || ""} disabled={locked} onChange={(e) => patch({ appointment_id: e.target.value || null } as Partial<Doc>)} placeholder="ap_..." />
                    </label>
                  </>
                )}
                <label className="text-sm sm:col-span-2">Notes
                  <textarea className={`${areaCls} mt-1`} value={doc.notes || ""} disabled={locked} onChange={(e) => patch({ notes: e.target.value })} />
                </label>
                {isEst ? (
                  <label className="text-sm sm:col-span-2">Terms
                    <textarea className={`${areaCls} mt-1`} value={doc.terms || ""} disabled={locked} onChange={(e) => patch({ terms: e.target.value })} />
                  </label>
                ) : (
                  <>
                    <label className="text-sm sm:col-span-2">Terms
                      <textarea className={`${areaCls} mt-1`} value={invDoc.terms_text || ""} disabled={locked} placeholder="Warranty, cancellation, anything the customer agrees to" onChange={(e) => patch({ terms_text: e.target.value } as Partial<Doc>)} />
                    </label>
                    <label className="text-sm sm:col-span-2">Footer
                      <textarea className={`${areaCls} mt-1`} value={invDoc.footer || ""} disabled={locked} placeholder="A thank-you line or how to reach you" onChange={(e) => patch({ footer: e.target.value } as Partial<Doc>)} />
                    </label>
                  </>
                )}
                {!isEst && (invDoc.deposit_invoices?.length ?? 0) > 0 ? (
                  <p className="text-meta text-muted-foreground sm:col-span-2">
                    Deposit {invDoc.deposit_invoices!.map((d) => <Link key={d.id} className="text-primary underline-offset-4 hover:underline" href={`/app/agent-lab/invoices/${d.id}`}>{d.number}</Link>)} ({money(invDoc.deposit_credit_cents ?? 0, doc.currency)}) is credited against this invoice.
                  </p>
                ) : null}
              </section>
            </TabsContent>

            <TabsContent value="items">
              <ItemsTab lines={doc.lines} catalog={catalog} taxRates={taxRates} isEst={isEst} discountCents={doc.discount_cents} currency={doc.currency} disabled={locked} onChange={(lines) => patch({ lines })} onDiscount={(c) => patch({ discount_cents: c })} />
            </TabsContent>

            {isEst ? (
              <TabsContent value="proposal">
                <ProposalTab sections={(estDoc.sections ?? []) as Section[]} title={doc.title || ""} financingOn={estDoc.financing_on ?? true} disabled={locked}
                  onChange={(s) => patch({ sections: s } as Partial<Doc>)} onFinancing={(v) => patch({ financing_on: v } as Partial<Doc>)} />
              </TabsContent>
            ) : null}

            <TabsContent value="design" className="space-y-3">
              <p className="text-sm text-muted-foreground">Pick how this {kind} looks on the web page, in the PDF, and in the email. Logo, colors, and fonts come from <Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/invoices/settings?tab=templates">settings</Link>.</p>
              <TemplateGallery columns={2} withDefault value={doc.template_id} onChange={(t) => patch({ template_id: t || null } as Partial<Doc>)} branding={branding} />
            </TabsContent>

            {doc.id ? (
              <TabsContent value="track">
                {isEst ? <EstimateInsights doc={estDoc} onDoc={(e) => setDoc(e as Doc)} onSaveTemplate={openSaveTemplate} /> : <InvoiceJourney doc={invDoc} onDoc={(i) => setDoc(i as Doc)} onPay={() => setPayOpen(true)} />}
              </TabsContent>
            ) : null}

            {doc.id ? (
              <TabsContent value="history">
                {(doc.timeline?.length ?? 0) > 0 ? (
                  <ol className="divide-y divide-border border-y border-border">
                    {(doc.timeline || []).map((ev) => (
                      <li key={ev.id} className="flex justify-between gap-3 py-3 text-sm">
                        <span>{ev.summary}</span>
                        <span className="shrink-0 text-meta text-muted-foreground">{shortDate(ev.at)} <AgentMark by={ev.actor} /></span>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-sm text-muted-foreground">Nothing has happened yet.</p>}
              </TabsContent>
            ) : null}
          </Tabs>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button type="button" className="h-11" disabled={busy || locked} onClick={() => void save()}>{busy ? "Saving" : "Save"}</Button>
          </div>
        </div>

        <div className="lg:sticky lg:top-20">
          <p className="mb-3 text-meta text-muted-foreground">Live document</p>
          {preview ? (
            <div className="shadow-sm transition-transform duration-300 ease-out-soft hover:-translate-y-px">
              <Document kind={kind} doc={preview} branding={branding} style={{ template: doc.template_id || undefined }} preview />
            </div>
          ) : null}
        </div>
      </div>

      <Sheet open={payOpen} onOpenChange={setPayOpen}>
        <SheetContent>
          <SheetHeader><SheetTitle>Record a payment</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <label className="block text-sm">Amount
              <MoneyInput className="mt-1 h-11" allowEmpty value={payAmt} onValue={setPayAmt} placeholder={((invDoc.amount_due_cents ?? 0) / 100).toFixed(2)} aria-label="Payment amount" />
            </label>
            <p className="text-meta text-muted-foreground">{money(invDoc.amount_due_cents ?? 0, doc.currency)} is still due.</p>
            <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="check">Check</option>
              <option value="zelle">Zelle</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="other">Other</option>
              <option value="card">Card (already collected)</option>
            </select>
            <Input className="h-11" value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Check number or note (optional)" aria-label="Payment note" />
            <Button className="h-11" disabled={busy || !(payAmt ?? invDoc.amount_due_cents)} onClick={async () => {
              const amount = payAmt ?? invDoc.amount_due_cents
              if (await act(`invoices/${doc.id}/payments`, { amount_cents: amount, method: payMethod, note: payNote || undefined }, `Payment of ${money(amount, doc.currency)} recorded`)) {
                setPayOpen(false); setPayAmt(null); setPayNote("")
              }
            }}>Save payment</Button>
            <p className="text-meta text-muted-foreground">Payments customers make online through your own Stripe or Square account appear here by themselves once Payments is connected. Use this for cash, checks, and Zelle.</p>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={tplOpen} onOpenChange={setTplOpen}>
        <SheetContent>
          <SheetHeader><SheetTitle>Save as template</SheetTitle></SheetHeader>
          <div className="space-y-3 p-4">
            <label className="block text-sm">Template name
              <Input className="mt-1 h-11" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder={`${doc.number} template`} aria-label="Template name" />
            </label>
            <p className="text-meta text-muted-foreground">The lines, sections and design of this estimate are saved. Pick it under “Start from a saved template” on a new estimate.</p>
            <Button className="h-11" disabled={busy || !tplName.trim()} onClick={() => void saveTemplate()}>Save template</Button>
          </div>
        </SheetContent>
      </Sheet>
      {doc.id ? (
        <SendSheet<{ estimate?: Estimate; invoice?: Invoice }> open={sendOpen} onOpenChange={setSendOpen} contact={contact}
          title={`Send ${doc.number}`} path={`${isEst ? "estimates" : "invoices"}/${doc.id}/send`}
          preview={preview ? <Document kind={kind} doc={preview} branding={branding} style={{ template: doc.template_id || undefined }} preview /> : undefined}
          amountLabel={isEst ? "Estimate total" : "Amount due"}
          amountCents={isEst ? (preview?.total_cents ?? doc.total_cents) : (preview?.amount_due_cents ?? invDoc.amount_due_cents)}
          currency={doc.currency}
          amountNote={isEst
            ? (preview?.deposit_cents ?? 0) > 0 ? `Deposit due on acceptance: ${money(preview?.deposit_cents ?? 0, doc.currency)}` : undefined
            : (invDoc.amount_paid_cents ?? 0) > 0 ? `${money(invDoc.amount_paid_cents, doc.currency)} already paid of ${money(doc.total_cents, doc.currency)}` : undefined}
          onDone={(r) => { const d = r.estimate || r.invoice; if (d) setDoc(d as Doc) }} />
      ) : null}
      <Sheet open={portalOpen} onOpenChange={setPortalOpen}>
        <SheetContent>
          <SheetHeader><SheetTitle>Client portal link</SheetTitle></SheetHeader>
          <div className="space-y-4 p-4">
            <p className="text-sm text-muted-foreground">
              One link signs {contact?.name || "this customer"} in to every estimate and invoice they have with you — what is still due, and their payment history. No password; the link works for 30 days.
            </p>
            <div className="rounded-[var(--radius-card)] border border-border p-3 text-sm">
              <div className="text-meta text-muted-foreground">Review before you send</div>
              <p className="mt-1">To: <span className="font-medium">{contact?.email || "no email on file"}</span></p>
              <p className="mt-1 text-muted-foreground">{contact?.name || "This customer"} will see every estimate and invoice they have with you, what is still due, and their payment history.</p>
            </div>
            {portalLink ? (
              <>
                <p className="text-sm">{portalSentTo ? <>Sent to <span className="font-medium">{portalSentTo}</span>. The link is also below if you want to paste it somewhere yourself.</> : "Here is the link. Nothing was emailed; share it however you like."}</p>
                <Input className="h-11" readOnly value={portalLink} aria-label="Portal link" onFocus={(e) => e.currentTarget.select()} />
                <div className="flex flex-wrap gap-2">
                  <Button className="h-11" onClick={() => { void copyText(portalLink, { success: "Portal link copied" }) }}>Copy link</Button>
                  <Button variant="outline" className="h-11" onClick={() => window.open(portalLink, "_blank", "noopener")}>Open</Button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11" disabled={portalBusy || !doc.contact_id} onClick={async () => {
                setPortalBusy(true)
                try {
                  const r = await billing<{ url: string }>("portal/invite", { method: "POST", body: { contact_id: doc.contact_id, send: false } })
                  setPortalLink(r.url)
                  setPortalSentTo(null)
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not make the portal link")
                } finally { setPortalBusy(false) }
              }}>Get link without emailing</Button>
              <Button className="h-11" disabled={portalBusy || !contact?.email} onClick={async () => {
                setPortalBusy(true)
                try {
                  const r = await billing<{ url: string; email: string; channel: string; status: string }>("portal/invite", { method: "POST", body: { contact_id: doc.contact_id } })
                  setPortalLink(r.url)
                  setPortalSentTo(r.email)
                  toast.success(r.status === "dry_run" ? `Portal link ready (email is in preview mode) — ${r.email}` : `Portal link sent to ${r.email}`)
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not send the portal link")
                } finally { setPortalBusy(false) }
              }}>{portalBusy ? "One moment…" : contact?.email ? `Send link to ${contact.email}` : "No email on file for this customer"}</Button>
              </div>
            )}
            {!contact?.email ? <p className="text-meta text-muted-foreground">No email on file, so the link can't be emailed. Get the link and share it yourself, or add an email in the CRM.</p> : null}
          </div>
        </SheetContent>
      </Sheet>
    </BillingPage>
  )
}

function locked0(doc: { status: string }) {
  return ["accepted", "converted", "paid", "void", "archived"].includes(doc.status)
}
