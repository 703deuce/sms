import { billingPublicFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** The customer asks for their own magic link: POST {email}. Always ok — the service never reveals whether the address belongs to a customer. */
export async function POST(req: Request) {
  const body = await req.text()
  const res = await billingPublicFetch("/v1/portal/request-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  })
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}
