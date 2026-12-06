'use client'

import { useState } from 'react'
import { CheckCircle2, Loader2, MessageSquareText } from 'lucide-react'

const inputCls = 'h-11 w-full rounded-md border border-border bg-background px-3 text-[15px] outline-none focus:border-primary'

export function JoinForm({ form }: { form: any }) {
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<'pending' | 'confirmed' | null>(null)

  const submit = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch(`/api/public/optins/${form.slug}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, name: name || undefined, email: email || undefined, consent }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error ?? 'Something went wrong — please try again')
      setDone(j.status === 'confirmed' ? 'confirmed' : 'pending')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong') } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 className="size-10 text-success" />
        <h2 className="text-lg font-semibold">{done === 'confirmed' ? "You're on the list!" : 'One more step — check your texts'}</h2>
        <p className="text-sm text-muted-foreground">{done === 'confirmed' ? 'Thanks for joining. Watch for a welcome text from us.' : 'We just texted you a confirmation link. Tap it (or reply YES) and you are in. No confirmation, no texts — that is the deal.'}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1"><span className="text-[13px] font-medium">Mobile number</span>
        <input className={inputCls} inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" /></label>
      <label className="flex flex-col gap-1"><span className="text-[13px] font-medium">Name <span className="font-normal text-muted-foreground">(optional)</span></span>
        <input className={inputCls} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
      <label className="flex flex-col gap-1"><span className="text-[13px] font-medium">Email <span className="font-normal text-muted-foreground">(optional)</span></span>
        <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
      <label className="flex items-start gap-2.5 rounded-md border border-border bg-muted/40 px-3 py-3 text-[13px] leading-relaxed">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>{form.consent_text || `Yes, ${form.business_name} can text me offers and updates at this number. Msg & data rates may apply. Reply STOP to opt out, HELP for help.`}</span>
      </label>
      {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>}
      <button onClick={submit} disabled={busy || !phone.trim() || !consent} className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <MessageSquareText className="size-4" />} Join the list
      </button>
      <p className="text-center text-[12px] text-muted-foreground">We only text people who ask us to. Reply STOP any time to opt out.</p>
    </div>
  )
}
