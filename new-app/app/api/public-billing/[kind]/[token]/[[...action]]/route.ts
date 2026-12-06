import { billingPublicFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"

function mapKind(kind: string) {
  return kind === "estimate" || kind === "estimates" ? "estimates" : "invoices"
}

type Ctx = { params: Promise<{ kind: string; token: string; action?: string[] }> }

function relay(res: Response, extra: string[] = []) {
  const headers = new Headers()
  for (const h of ["content-type", "content-disposition", "cache-control", ...extra]) {
    const v = res.headers.get(h)
    if (v) headers.set(h, v)
  }
  return new Response(res.body, { status: res.status, headers })
}

export async function GET(req: Request, ctx: Ctx) {
  const { kind, token, action = [] } = await ctx.params
  // brand assets, uploaded files and the email open pixel share this catch-all: /brand/logo, /file/{id}, /o/{token}.gif
  if (kind === "brand") return relay(await billingPublicFetch(`/v1/public/brand/${encodeURIComponent(token)}`))
  if (kind === "file") return relay(await billingPublicFetch(`/v1/public/files/${encodeURIComponent(token)}`))
  // the open pixel needs the mail client's user agent so scanner prefetches are not counted as opens
  if (kind === "o") return relay(await billingPublicFetch(`/v1/public/o/${encodeURIComponent(token)}`, { headers: { "x-client-ua": req.headers.get("user-agent") ?? "" } }))
  const k = mapKind(kind)
  const op = action[0]
  let suffix = ""
  if (op === "pdf") suffix = "/pdf"
  else if (op === "receipt.pdf" && k === "invoices") suffix = "/receipt.pdf"
  else if (op === "comments" && k === "estimates") suffix = "/comments"
  else if (op) return Response.json({ error: "Not found." }, { status: 404 })
  return relay(await billingPublicFetch(`/v1/public/${k}/${encodeURIComponent(token)}${suffix}`))
}

const POST_ESTIMATE = new Set(["view", "accept", "decline", "request-changes", "comments", "beacon", "select"])
const POST_INVOICE = new Set(["view", "checkout"])

export async function POST(req: Request, ctx: Ctx) {
  const { kind, token, action = [] } = await ctx.params
  const k = mapKind(kind)
  const op = action[0] || "view"
  if (!(k === "estimates" ? POST_ESTIMATE : POST_INVOICE).has(op)) return Response.json({ error: "Not found." }, { status: 404 })
  const body = op === "view" ? undefined : await req.text()
  const res = await billingPublicFetch(`/v1/public/${k}/${encodeURIComponent(token)}/${op}`, {
    method: "POST",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(req.headers.get("x-forwarded-for") ? { "x-forwarded-for": req.headers.get("x-forwarded-for")! } : {}) },
    body,
  })
  return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } })
}
