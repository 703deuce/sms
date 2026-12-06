import { billingPublicFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"

function mapKind(kind: string) {
  return kind === "estimate" || kind === "estimates" ? "estimates" : "invoices"
}

export async function GET(_req: Request, ctx: { params: Promise<{ kind: string; token: string; action?: string[] }> }) {
  const { kind, token, action = [] } = await ctx.params
  const k = mapKind(kind)
  const suffix = action[0] === "pdf" ? "/pdf" : ""
  const res = await billingPublicFetch(`/v1/public/${k}/${token}${suffix}`)
  const headers = new Headers()
  const ct = res.headers.get("content-type")
  if (ct) headers.set("content-type", ct)
  const cd = res.headers.get("content-disposition")
  if (cd) headers.set("content-disposition", cd)
  return new Response(res.body, { status: res.status, headers })
}

export async function POST(req: Request, ctx: { params: Promise<{ kind: string; token: string; action?: string[] }> }) {
  const { kind, token, action = [] } = await ctx.params
  const k = mapKind(kind)
  const op = action[0] || "view"
  const allowed = new Set(["view", "accept", "decline", "request-changes"])
  if (!allowed.has(op)) return Response.json({ error: "Not found." }, { status: 404 })
  const body = op === "view" ? undefined : await req.text()
  const res = await billingPublicFetch(`/v1/public/${k}/${token}/${op}`, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body,
  })
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}
