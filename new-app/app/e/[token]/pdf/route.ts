import { billingPublicFetch } from "@/lib/server/billing"
export const dynamic = "force-dynamic"
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const res = await billingPublicFetch("/v1/public/estimates/" + token + "/pdf")
  const headers = new Headers()
  const ct = res.headers.get("content-type"); if (ct) headers.set("content-type", ct)
  const cd = res.headers.get("content-disposition"); if (cd) headers.set("content-disposition", cd)
  return new Response(res.body, { status: res.status, headers })
}
