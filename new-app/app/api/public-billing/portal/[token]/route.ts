import { billingPublicFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Ctx = { params: Promise<{ token: string }> }

/** Read the portal: GET /v1/portal/{token}. The token is the only credential. */
export async function GET(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params
  const res = await billingPublicFetch(`/v1/portal/${encodeURIComponent(token)}`)
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}

/** Sign out: POST {action: "revoke"} revokes the link. */
export async function POST(req: Request, ctx: Ctx) {
  const { token } = await ctx.params
  const body = await req.json().catch(() => ({}))
  if (body?.action !== "revoke") return Response.json({ error: "Not found." }, { status: 404 })
  const res = await billingPublicFetch(`/v1/portal/${encodeURIComponent(token)}/revoke`, { method: "POST" })
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}
