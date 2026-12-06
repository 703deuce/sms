import { billingFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

async function relay(req: Request, path: string[]) {
  const url = new URL(req.url)
  const joined = "/v1/" + path.join("/") + url.search
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer()
  const res = await billingFetch(joined, { method: req.method, body, headers: { Accept: req.headers.get("Accept") ?? "application/json" } })
  const headers = new Headers()
  const ct = res.headers.get("content-type")
  if (ct) headers.set("content-type", ct)
  const cd = res.headers.get("content-disposition")
  if (cd) headers.set("content-disposition", cd)
  return new Response(res.body, { status: res.status, headers })
}

export const GET = (req: Request, ctx: { params: Promise<{ path: string[] }> }) => ctx.params.then((p) => relay(req, p.path))
export const POST = GET
export const PATCH = GET
export const PUT = GET
