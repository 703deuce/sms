'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'

/** Double opt-in confirmation landing: the link in the confirmation text lands here. */
export default function ConfirmPage() {
  const { token } = useParams<{ token: string }>()
  const [state, setState] = useState<'busy' | 'done' | 'error'>('busy')
  useEffect(() => {
    fetch(`/api/public/optins/confirm/${encodeURIComponent(token)}`, { method: 'POST' })
      .then(async (r) => setState(r.ok ? 'done' : 'error'))
      .catch(() => setState('error'))
  }, [token])
  return (
    <main className="flex min-h-dvh items-start justify-center bg-gradient-to-b from-accent/60 to-background px-4 py-16">
      <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-card border border-border bg-card px-6 py-10 text-center shadow-sm">
        {state === 'busy' && <><Loader2 className="size-10 animate-spin text-muted-foreground" /><h1 className="text-lg font-semibold">Confirming your subscription…</h1></>}
        {state === 'done' && <><CheckCircle2 className="size-10 text-success" /><h1 className="text-lg font-semibold">You&apos;re confirmed!</h1><p className="text-sm text-muted-foreground">Your number is on the list. Reply STOP any time to opt out.</p></>}
        {state === 'error' && <><XCircle className="size-10 text-destructive" /><h1 className="text-lg font-semibold">That link didn&apos;t work</h1><p className="text-sm text-muted-foreground">It may have expired or already been used. Text the business and they can add you another way.</p></>}
      </div>
    </main>
  )
}
