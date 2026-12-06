import catalog from '@/lib/agent-lab/connections-catalog.json'

export const dynamic = 'force-dynamic'

type App = { slug: string; name: string; description?: string; categories?: string[]; connect: string; logo?: string }

/**
 * Every app the customer can connect (the same Composio catalog the Connections page lists), trimmed for the picker.
 * ?q= filters by name, slug or category; ?slugs=a,b returns exactly those. Connected state comes from the automations service.
 */
export async function GET(req: Request) {
  const u = new URL(req.url)
  const q = (u.searchParams.get('q') ?? '').trim().toLowerCase()
  const slugs = (u.searchParams.get('slugs') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  const limit = Math.min(Number(u.searchParams.get('limit') ?? 60) || 60, 200)
  const all = (catalog as { apps: App[] }).apps
  let items = all
  if (slugs.length) items = all.filter((a) => slugs.includes(a.slug.toLowerCase()))
  else if (q) {
    items = all
      .map((a) => ({ a, s: a.name.toLowerCase().startsWith(q) ? 0 : a.slug.toLowerCase().startsWith(q) ? 1 : a.name.toLowerCase().includes(q) || a.slug.toLowerCase().includes(q) ? 2 : (a.categories ?? []).some((c) => c.toLowerCase().includes(q)) ? 3 : 9 }))
      .filter((x) => x.s < 9)
      .sort((x, y) => x.s - y.s || x.a.name.localeCompare(y.a.name))
      .map((x) => x.a)
  }
  const total = items.length
  return Response.json({
    total,
    items: items.slice(0, limit).map((a) => ({ slug: a.slug, name: a.name, description: a.description ?? '', categories: a.categories ?? [], connect: a.connect })),
  })
}
