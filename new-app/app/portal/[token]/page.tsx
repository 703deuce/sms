import Link from "next/link"
import { notFound } from "next/navigation"
import { billingPublicFetch } from "@/lib/server/billing"
import { PortalView } from "@/components/agent-lab/billing/portal-view"
import { Button } from "@/components/ui/button"

export const dynamic = "force-dynamic"

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const res = await billingPublicFetch("/v1/portal/" + encodeURIComponent(token))
  if (res.status === 404) notFound()
  if (res.status === 410) {
    // Expired or revoked: the customer just needs a fresh link, not a dead end.
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-light tracking-tight">This link has expired</h1>
        <p className="mt-2 text-sm text-muted-foreground">Portal links work for 30 days. Request a new one and it will arrive by email.</p>
        <Button className="mt-6" render={<Link href="/portal" />}>Request a new link</Button>
      </main>
    )
  }
  if (!res.ok) throw new Error("Your portal is unavailable right now")
  const data = await res.json()
  if (!data.contact) notFound()
  return <PortalView token={token} initial={data} />
}
