import 'server-only'
import { isRedisConfigured, redisCmd } from '@/lib/server/builder-redis'

/**
 * Privacy-safe, zero-PII funnel attribution counter store for public landing pages
 * (IMG-LP-014, LND-BLD-012, HOME-11-016).
 *
 * Strictly allowlisted enums only — never accepts free-text, never stores IPs or user IDs.
 */

export const ALLOWED_FUNNEL_EVENTS = new Set([
  // Images Landing (IMG-LP-014)
  'images_lp_view',
  'images_lp_prompt_submit',
  'images_lp_starter_click',
  'images_lp_gallery_remix',
  'images_lp_style_click',
  'images_lp_cta_click',
  'images_studio_entry',
  // Builder Landing (LND-BLD-012)
  'builder_lp_view',
  'builder_lp_chip_click',
  'builder_lp_prompt_submit',
  'builder_lp_cta_click',
  'builder_lp_showcase_remix',
  'builder_studio_entry',
  // Homepage (HOME-11-016)
  'home_lp_view',
  'home_hero_submit',
  'home_cta_click',
  'home_images_click',
  'home_builder_click',
  'home_chat_click',
] as const)

export const ALLOWED_FUNNEL_PAGES = new Set([
  '/',
  '/ai-images',
  '/builder',
  '/free-chat',
  '/images',
  '/chat',
  '/app/agent-lab/builder',
] as const)

export const ALLOWED_FUNNEL_SOURCES = new Set([
  'lp-hero',
  'lp-gallery',
  'lp-style',
  'lp-pricing',
  'lp-cta',
  'home-hero',
  'home-images',
  'home-builder',
  'home-why',
  'builder-hero',
  'builder-gallery',
  'builder-playground',
  'builder-pricing',
  'builder-cta',
  'direct',
] as const)

export const ALLOWED_FUNNEL_MODES = new Set(['chat', 'images', 'builder', 'plan', 'fast'] as const)
export const ALLOWED_FUNNEL_CATEGORIES = new Set([
  'all',
  'saas',
  'website',
  'booking',
  'store',
  '3d',
  'transparent',
  'style',
] as const)

export interface ValidatedFunnelEvent {
  event: string
  page: string
  src: string
  mode?: string
  category?: string
}

export type FunnelValidationResult =
  | { ok: true; data: ValidatedFunnelEvent }
  | { ok: false; error: string }

export function validateFunnelPayload(raw: unknown): FunnelValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid funnel payload' }
  }
  const obj = raw as Record<string, unknown>

  const event = typeof obj.event === 'string' ? obj.event.trim() : ''
  if (!ALLOWED_FUNNEL_EVENTS.has(event as never)) {
    return { ok: false, error: 'Unsupported funnel event' }
  }

  const page = typeof obj.page === 'string' ? obj.page.trim() : ''
  if (!ALLOWED_FUNNEL_PAGES.has(page as never)) {
    return { ok: false, error: 'Unsupported funnel page' }
  }

  const src = typeof obj.src === 'string' && obj.src.trim() ? obj.src.trim() : 'direct'
  if (!ALLOWED_FUNNEL_SOURCES.has(src as never)) {
    return { ok: false, error: 'Unsupported funnel source' }
  }

  let mode: string | undefined
  if (obj.mode !== undefined && obj.mode !== null && obj.mode !== '') {
    if (typeof obj.mode !== 'string' || !ALLOWED_FUNNEL_MODES.has(obj.mode.trim() as never)) {
      return { ok: false, error: 'Unsupported funnel mode' }
    }
    mode = obj.mode.trim()
  }

  let category: string | undefined
  if (obj.category !== undefined && obj.category !== null && obj.category !== '') {
    if (typeof obj.category !== 'string' || !ALLOWED_FUNNEL_CATEGORIES.has(obj.category.trim() as never)) {
      return { ok: false, error: 'Unsupported funnel category' }
    }
    category = obj.category.trim()
  }

  return {
    ok: true,
    data: { event, page, src, ...(mode ? { mode } : {}), ...(category ? { category } : {}) },
  }
}

const MAX_IN_MEMORY_BUCKETS = 512
const counters = new Map<string, number>()

function bucketKey(data: ValidatedFunnelEvent): string {
  const parts = [data.event, data.page, data.src]
  if (data.mode) parts.push(`m:${data.mode}`)
  if (data.category) parts.push(`c:${data.category}`)
  return parts.join('|')
}

function utcDateKey(): string {
  return new Date().toISOString().slice(0, 10)
}

export async function recordFunnelEvent(data: ValidatedFunnelEvent): Promise<{ bucket: string; count: number }> {
  const key = bucketKey(data)
  if (!counters.has(key) && counters.size >= MAX_IN_MEMORY_BUCKETS) {
    const oldest = counters.keys().next().value
    if (oldest !== undefined) counters.delete(oldest)
  }
  const next = (counters.get(key) ?? 0) + 1
  counters.set(key, next)

  if (isRedisConfigured()) {
    const redisKey = `marketing:funnel:${utcDateKey()}`
    void redisCmd(['HINCRBY', redisKey, key, '1'], 500).catch(() => null)
  }

  return { bucket: key, count: next }
}

export function getInMemoryFunnelCount(data: ValidatedFunnelEvent): number {
  return counters.get(bucketKey(data)) ?? 0
}

export function resetInMemoryFunnelCounters(): void {
  counters.clear()
}
