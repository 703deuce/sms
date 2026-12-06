import { payPublicFetch } from "@/lib/server/payments"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ token: string; action?: string[] }> }

export async function GET(_req: Request, ctx: Ctx) {
  const { token, action = [] } = await ctx.params
  if (action.length) return Response.json({ error: "Not found." }, { status: 404 })
  const res = await payPublicFetch(`/v1/public/pay/${encodeURIComponent(token)}`)
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}

// "simulate" only exists on the local test service (PAY_TEST_SIMULATE=1); the live service answers 404.
const POST_OPS = new Set(["checkout", "simulate"])

export async function POST(req: Request, ctx: Ctx) {
  const { token, action = [] } = await ctx.params
  const op = action[0]
  if (!op || !POST_OPS.has(op)) return Response.json({ error: "Not found." }, { status: 404 })
  const body = await req.text()
  const fwd = req.headers.get("x-forwarded-for")
  const res = await payPublicFetch(`/v1/public/pay/${encodeURIComponent(token)}/${op}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(fwd ? { "x-forwarded-for": fwd } : {}) },
    body: body || "{}",
  })
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}
