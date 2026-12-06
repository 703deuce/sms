import { notFound } from "next/navigation"
import { billingPublicFetch } from "@/lib/server/billing"
import { PublicView } from "@/components/agent-lab/billing/public-view"

export const dynamic = "force-dynamic"

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const res = await billingPublicFetch("/v1/public/estimates/" + token)
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error("This estimate is unavailable")
  const data = await res.json()
  const doc = data.estimate
  if (!doc) notFound()
  return <PublicView kind="estimate" token={token} initial={doc} />
}
