import { billingFetch } from "@/lib/server/billing"

export const dynamic = "force-dynamic"

/** Live billing updates: SSE relayed from transovo-billing /v1/events (no polling). */
export async function GET(req: Request) {
  const upstream = await billingFetch("/v1/events", { timeoutMs: 0, signal: req.signal, headers: { Accept: "text/event-stream" } })
  if (!upstream.ok || !upstream.body) return Response.json({ error: "Billing live updates unavailable" }, { status: upstream.status || 502 })
  return new Response(upstream.body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  })
}
