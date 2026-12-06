"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Check, Mail } from "lucide-react"

/**
 * /portal — the customer asks for their own sign-in link. The service always
 * answers ok, so the page never reveals whether an address belongs to a
 * customer; the email only arrives when it does.
 */
export default function PortalRequestPage() {
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const request = async () => {
    if (!email.includes("@") || busy) return
    setBusy(true)
    setErr(null)
    try {
      const r = await fetch("/api/public-billing/portal/request-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      })
      if (!r.ok) throw new Error("Could not send the link — please try again")
      setSent(true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not send the link")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-background">
        <div className="h-1.5 bg-[linear-gradient(100deg,#f97316,#ec4899,#533afd,#0ea5e9)]" aria-hidden />
        <div className="p-6">
          {sent ? (
            <>
              <Check className="mb-4 size-8 text-success" />
              <h1 className="text-2xl font-light tracking-tight">Check your inbox</h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                If {email} belongs to a customer of ours, a sign-in link is on its way. The link works for 30 days and signs you in without a password. If nothing arrives in a few minutes, check spam — or ask the business to send you a link.
              </p>
            </>
          ) : (
            <>
              <Mail className="mb-4 size-8 text-muted-foreground" />
              <h1 className="text-2xl font-light tracking-tight">Your client portal</h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                See every estimate and invoice, what is still due, and your payment history — and pay any open invoice. Enter the email address the business has for you and we will send a sign-in link. No password needed.
              </p>
              <label className="mt-6 block text-sm">
                <span className="mb-1 block text-muted-foreground">Email address</span>
                <Input
                  className="h-11"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void request() }}
                />
              </label>
              {err ? <p className="mt-3 text-sm text-destructive">{err}</p> : null}
              <Button className="mt-4 h-11 w-full" disabled={!email.includes("@") || busy} onClick={() => void request()}>
                {busy ? "Sending…" : "Email me a sign-in link"}
              </Button>
              <p className="mt-3 text-meta text-muted-foreground">The link is only sent to an email address the business already has on file.</p>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
