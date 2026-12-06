import { notFound } from "next/navigation"
import { payPublicFetch } from "@/lib/server/payments"
import { PublicPay } from "@/components/agent-lab/payments/public-pay"
import type { PublicPay as PublicPayData } from "@/lib/payments/types"

export const dynamic = "force-dynamic"

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const res = await payPublicFetch("/v1/public/pay/" + encodeURIComponent(token))
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error("This payment page is unavailable")
  const data = (await res.json()) as PublicPayData
  return <PublicPay token={token} initial={data} />
}
