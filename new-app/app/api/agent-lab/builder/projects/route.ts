import fs from 'node:fs/promises'
import path from 'node:path'
import { harnessBuilderPreviews, harnessCancel, harnessChats, harnessSelfCheck, reasonStatus } from '@/lib/server/agent-lab-harness'
import { deleteGatewayPreviews } from '@/lib/server/agent-lab-preview'
import { chatOwnedByPrincipal, fileOwnerScope, requireBuilderAccess } from '@/lib/server/builder-auth'
import { isRedisConfigured, redisCmd } from '@/lib/server/builder-redis'
import { agentLabErrorResponse, redactSecrets } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

type ProjectMetaStore = { titles: Record<string, string>; deleted: Record<string, boolean> }
const META_FILE = path.join(process.env.TMPDIR || '/tmp', 'transovo-builder-project-meta.json')
const REDIS_META_KEY = 'agentlab:builder:project-meta:v1'

async function readMeta(): Promise<ProjectMetaStore> {
  if (isRedisConfigured()) {
    const raw = await redisCmd(['GET', REDIS_META_KEY])
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as ProjectMetaStore
        return { titles: parsed.titles ?? {}, deleted: parsed.deleted ?? {} }
      } catch {}
    }
  }
  try {
    const raw = await fs.readFile(META_FILE, 'utf8')
    const parsed = JSON.parse(raw) as ProjectMetaStore
    return { titles: parsed.titles ?? {}, deleted: parsed.deleted ?? {} }
  } catch {
    return { titles: {}, deleted: {} }
  }
}

async function writeMeta(meta: ProjectMetaStore): Promise<void> {
  const payload = JSON.stringify(meta)
  if (isRedisConfigured()) {
    await redisCmd(['SET', REDIS_META_KEY, payload])
  }
  try {
    await fs.writeFile(META_FILE, payload, 'utf8')
  } catch {}
}

type CardEnrichment = {
  at: number
  previewUrl: string | null
  previewStatus: string | null
  previewKind: string | null
  publishedAt: string | null
  publishedUrl: string | null
  publishedVersion: number | null
  screenshotUrl: string | null
  published: { slug: string | null; version: number | null; at: string | null } | null
  savedVersion: number | null
}
const cardCache = new Map<string, CardEnrichment>()

async function enrichProjectCard(chatId: string): Promise<CardEnrichment> {
  const hit = cardCache.get(chatId)
  if (hit && Date.now() - hit.at < 15_000) return hit
  const [prev, shots] = await Promise.all([
    harnessBuilderPreviews(chatId).catch(() => null),
    harnessSelfCheck(chatId).catch(() => []),
  ])
  const p0 = prev?.previews?.[0] ?? null
  const s0 = Array.isArray(shots) && shots.length > 0 ? shots[shots.length - 1] : null
  const res: CardEnrichment = {
    at: Date.now(),
    previewUrl: p0?.url ?? null,
    previewStatus: p0?.status ?? null,
    previewKind: p0?.kind ?? null,
    publishedAt: p0?.published?.at ?? null,
    publishedUrl: p0?.published?.url ?? (p0?.published?.slug ? `https://${p0.published.slug}.sites.transovo.ai/` : null),
    publishedVersion: typeof p0?.published?.version === 'number' ? p0.published.version : null,
    screenshotUrl: s0?.url ?? null,
    published: p0?.published
      ? {
          slug: p0.published.slug ?? null,
          version: typeof p0.published.version === 'number' ? p0.published.version : null,
          at: p0.published.at ?? null,
        }
      : null,
    savedVersion: typeof p0?.saved === 'number' ? p0.saved : typeof p0?.version === 'number' ? p0.version : null,
  }
  if (cardCache.size > 200) cardCache.clear()
  cardCache.set(chatId, res)
  return res
}

/** Builder projects: tenant-isolated, with inline preview & screenshot summary (eliminates 2xN per-card fan-out). */
export async function GET(req: Request) {
  try {
    const auth = await requireBuilderAccess(req)
    if (!auth.ok) return auth.response
    const meta = await readMeta()
    const owned = (await harnessChats())
      .filter((c) => c.profile === 'builder' && !meta.deleted[c.id] && chatOwnedByPrincipal(c, auth.principal))
      .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))
      .slice(0, 60)

    // Enrich top 12 visible cards inline with bounded concurrency (max 6) so ProjectCard makes 0 extra fetches
    const enrichIds = owned.slice(0, 12).map((c) => c.id)
    const enriched = new Map<string, CardEnrichment>()
    for (let i = 0; i < enrichIds.length; i += 6) {
      const batch = enrichIds.slice(i, i + 6)
      const vals = await Promise.all(batch.map((id) => enrichProjectCard(id)))
      batch.forEach((id, idx) => enriched.set(id, vals[idx]))
    }

    const projects = owned.map((c) => {
      const e = enriched.get(c.id)
      return {
        id: c.id,
        title: redactSecrets(meta.titles[c.id] || c.title || 'New project'),
        status: reasonStatus(c.turn),
        createdAt: c.createdAt ?? null,
        updatedAt: c.updatedAt ?? c.createdAt ?? null,
        previewUrl: e?.previewUrl ?? null,
        previewStatus: e?.previewStatus ?? null,
        previewKind: e?.previewKind ?? null,
        publishedAt: e?.publishedAt ?? null,
        publishedUrl: e?.publishedUrl ?? null,
        publishedVersion: e?.publishedVersion ?? null,
        screenshotUrl: e?.screenshotUrl ?? null,
        published: e?.published ?? null,
        savedVersion: e?.savedVersion ?? null,
        ownerScope: fileOwnerScope(auth.principal),
      }
    })
    return Response.json({ projects }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Rename a Builder project (P1 #4). */
export async function PATCH(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { id?: string; title?: string } | null
    const id = typeof body?.id === 'string' ? body.id : ''
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : ''
    if (!title) return Response.json({ error: 'Project title is required' }, { status: 400 })
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const meta = await readMeta()
    meta.titles[id] = title
    await writeMeta(meta)
    return Response.json({ ok: true, id, title })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

/** Delete (archive) a Builder project (P1 #4). */
export async function DELETE(req: Request) {
  try {
    const urlId = new URL(req.url).searchParams.get('id') ?? ''
    const body = (await req.json().catch(() => null)) as { id?: string } | null
    const id = urlId || (typeof body?.id === 'string' ? body.id : '')
    const auth = await requireBuilderAccess(req, id)
    if (!auth.ok) return auth.response
    const meta = await readMeta()
    meta.deleted[id] = true
    await writeMeta(meta)
    cardCache.delete(id)
    // BE-03: tear down live *.sites.transovo.ai preview/hosted site and stop any active build turn immediately
    const [previewTeardown] = await Promise.all([
      deleteGatewayPreviews(id).catch((err) => ({ ok: false, error: err instanceof Error ? err.message : 'delete failed' })),
      harnessCancel(id).catch(() => null),
    ])
    return Response.json({ ok: true, id, deleted: true, previewTeardown })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
