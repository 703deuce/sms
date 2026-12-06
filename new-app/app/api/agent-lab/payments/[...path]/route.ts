import { payFetch } from "@/lib/server/payments"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// Webhooks, the agent outbox and the public pay endpoints are not for the browser.
const BLOCKED = new Set(["webhooks", "agent", "public"])

async function relay(req: Request, path: string[]) {
  if (BLOCKED.has(path[0])) return Response.json({ error: "Not found." }, { status: 404 })
  const url = new URL(req.url)
  const joined = "/v1/" + path.join("/") + url.search
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer()
  const res = await payFetch(joined, { method: req.method, body, headers: { Accept: req.headers.get("Accept") ?? "application/json" } })
  const headers = new Headers()
  for (const h of ["content-type", "content-disposition", "cache-control"]) {
    const v = res.headers.get(h)
    if (v) headers.set(h, v)
  }
  return new Response(res.body, { status: res.status, headers })
}

export const GET = (req: Request, ctx: { params: Promise<{ path: string[] }> }) => ctx.params.then((p) => relay(req, p.path))
export const POST = GET
export const PATCH = GET
export const PUT = GET
