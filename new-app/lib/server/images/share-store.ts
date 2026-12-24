import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import sharp, { type Metadata as SharpMetadata } from 'sharp'
import { getPrisma } from '@/lib/server/db'
import { ASPECT_RATIOS, getStyleById, type AspectRatioId } from '@/lib/image-styles'

/**
 * Images 11/10 BE (IMG-UX-011): public shareable image permalinks.
 *
 * Images Studio creations live only in the visitor's browser (IndexedDB data URLs), so a share
 * uploads the image itself. Bytes are stored in Postgres ("images_shares") because the production
 * container has no persistent volume. Showcase items are same-origin static files under /images/
 * and are read from disk (never fetched over the network, so there is no SSRF surface).
 *
 * Queries use parameterized $queryRaw/$executeRaw so the shared permalink works without
 * regenerating the Prisma client model surface.
 */

export const MAX_SHARE_IMAGE_BYTES = 8 * 1024 * 1024 // decoded cap; keeps the JSON body under the 12 MB proxy cap
export const MAX_SHARE_BODY_CHARS = 12 * 1024 * 1024
export const MAX_SHARE_PROMPT_CHARS = 2000
const MAX_DIMENSION = 8192
const SHARE_ID_LENGTH = 16
const SHARE_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'

const MIME_BY_SHARP_FORMAT: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}
const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export interface ImageShareRecord {
  id: string
  sourceId: string | null
  ownerUserId: string | null
  prompt: string
  styleId: string | null
  styleLabel: string
  width: number
  height: number
  aspectRatio: AspectRatioId
  transparent: boolean
  mime: string
  byteSize: number
  createdAt: Date
}

export class ShareInputError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function newShareId(): string {
  const bytes = randomBytes(SHARE_ID_LENGTH)
  let out = ''
  for (let i = 0; i < SHARE_ID_LENGTH; i++) out += SHARE_ID_ALPHABET[bytes[i] & 63]
  return out
}

/** Structured token check (not free text): exactly 16 chars from the base64url alphabet. */
export function isValidShareId(id: unknown): id is string {
  if (typeof id !== 'string' || id.length !== SHARE_ID_LENGTH) return false
  for (const ch of id) if (!SHARE_ID_ALPHABET.includes(ch)) return false
  return true
}

export function shareImageExtension(mime: string): string {
  return EXT_BY_MIME[mime] ?? 'png'
}

function asTrimmedString(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.trim().slice(0, max)
}

function asPositiveInt(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(Math.round(n), MAX_DIMENSION)
}

function parseDataUrl(url: string): Buffer {
  const comma = url.indexOf(',')
  const unreadable = () =>
    new ShareInputError(400, 'invalid_image', 'That image could not be read. Please try sharing it again.')
  if (comma === -1) throw unreadable()
  const header = url.slice(5, comma).toLowerCase()
  if (!header.endsWith(';base64')) {
    throw new ShareInputError(415, 'unsupported_image', 'Only PNG, JPEG, WebP, or GIF images can be shared.')
  }
  const payload = url.slice(comma + 1)
  if (payload.length > Math.ceil((MAX_SHARE_IMAGE_BYTES * 4) / 3) + 4) {
    throw new ShareInputError(413, 'image_too_large', 'That image is too large to share (8 MB max).')
  }
  const buf = Buffer.from(payload.trim(), 'base64')
  if (buf.length === 0) throw unreadable()
  return buf
}

/** Same-origin static asset path under /images/ (Showcase). Returns the normalized path or null. */
export function sameOriginStaticImagePath(raw: string): string | null {
  let pathname = raw
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    let u: URL
    try {
      u = new URL(raw)
    } catch {
      return null
    }
    const host = u.hostname.toLowerCase()
    if (!['transovo.ai', 'www.transovo.ai', 'localhost', '127.0.0.1'].includes(host)) return null
    pathname = u.pathname
  } else if (raw.startsWith('//') || raw.includes('://')) {
    return null
  }
  const q = pathname.search(/[?#]/)
  if (q !== -1) pathname = pathname.slice(0, q)
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (!pathname.startsWith('/images/')) return null
  if (pathname.includes('..') || pathname.includes('\\') || pathname.includes('\0')) return null
  const lower = pathname.toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].some((ext) => lower.endsWith(ext))) return null
  return pathname
}

async function readStaticImage(pathname: string): Promise<Buffer> {
  // Static subfolder scope keeps Next's file tracing from bundling the whole project.
  const roots = [path.join(process.cwd(), 'public', 'images'), path.join(process.cwd(), 'new-app', 'public', 'images')]
  const relative = pathname.slice('/images/'.length)
  if (!relative) return Promise.reject(new ShareInputError(400, 'image_not_found', 'That image could not be found. Please try sharing it again.'))
  for (const root of roots) {
    const file = path.join(/*turbopackIgnore: true*/ root, relative)
    if (!file.startsWith(root + path.sep)) continue
    try {
      const s = await stat(/*turbopackIgnore: true*/ file)
      if (!s.isFile()) continue
      if (s.size > MAX_SHARE_IMAGE_BYTES) {
        throw new ShareInputError(413, 'image_too_large', 'That image is too large to share (8 MB max).')
      }
      return await readFile(/*turbopackIgnore: true*/ file)
    } catch (err) {
      if (err instanceof ShareInputError) throw err
    }
  }
  throw new ShareInputError(400, 'image_not_found', 'That image could not be found. Please try sharing it again.')
}

export interface ResolvedShareImage {
  bytes: Buffer
  mime: string
  width: number
  height: number
}

const DATA_URL_MIME_RE = /^data:([^;,]+)/i

export async function resolveShareImage(
  imageUrl: unknown,
  hints?: { width?: number; height?: number },
): Promise<ResolvedShareImage> {
  if (typeof imageUrl !== 'string' || !imageUrl.trim()) {
    throw new ShareInputError(400, 'missing_image', 'No image was provided to share.')
  }
  const raw = imageUrl.trim()
  let bytes: Buffer
  if (raw.startsWith('data:')) {
    bytes = parseDataUrl(raw)
    const hintW = hints?.width ?? 0
    const hintH = hints?.height ?? 0
    if (hintW > 0 && hintH > 0 && hintW <= MAX_DIMENSION && hintH <= MAX_DIMENSION) {
      const mimeMatch = raw.match(DATA_URL_MIME_RE)
      const mimeRaw = mimeMatch?.[1]?.toLowerCase() ?? ''
      const mime =
        mimeRaw === 'image/jpg'
          ? 'image/jpeg'
          : mimeRaw === 'image/png' || mimeRaw === 'image/jpeg' || mimeRaw === 'image/webp' || mimeRaw === 'image/gif'
            ? mimeRaw
            : null
      if (mime) return { bytes, mime, width: hintW, height: hintH }
    }
  } else {
    const staticPath = raw.startsWith('blob:') ? null : sameOriginStaticImagePath(raw)
    if (!staticPath) {
      throw new ShareInputError(
        400,
        'unsupported_image_source',
        'Only images created or showcased in Transovo Images can be shared.',
      )
    }
    bytes = await readStaticImage(staticPath)
  }
  if (bytes.length > MAX_SHARE_IMAGE_BYTES) {
    throw new ShareInputError(413, 'image_too_large', 'That image is too large to share (8 MB max).')
  }

  let meta: SharpMetadata
  try {
    meta = await sharp(bytes, { animated: false }).metadata()
  } catch {
    throw new ShareInputError(415, 'unsupported_image', 'Only PNG, JPEG, WebP, or GIF images can be shared.')
  }
  const mime = meta.format ? MIME_BY_SHARP_FORMAT[meta.format] : undefined
  if (!mime) throw new ShareInputError(415, 'unsupported_image', 'Only PNG, JPEG, WebP, or GIF images can be shared.')
  const width = meta.width ?? 0
  const height = meta.pageHeight ?? meta.height ?? 0
  if (!width || !height || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new ShareInputError(415, 'unsupported_image', 'That image could not be read. Please try sharing it again.')
  }
  return { bytes, mime, width, height }
}

export interface NormalizedShareInput {
  sourceId: string | null
  prompt: string
  styleId: string | null
  styleLabel: string
  aspectRatio: AspectRatioId | null
  transparent: boolean
  width: number
  height: number
}

export function normalizeShareInput(body: Record<string, unknown>): NormalizedShareInput {
  const rawStyle = asTrimmedString(body.styleId, 80)
  const style = rawStyle ? getStyleById(rawStyle) : undefined
  const rawRatio = asTrimmedString(body.aspectRatio, 8)
  return {
    sourceId: asTrimmedString(body.id, 128) || null,
    prompt: asTrimmedString(body.prompt, MAX_SHARE_PROMPT_CHARS),
    styleId: style ? style.id : null,
    styleLabel: asTrimmedString(body.styleLabel, 80) || (style ? style.name : ''),
    aspectRatio: ASPECT_RATIOS.some((a) => a.id === rawRatio) ? (rawRatio as AspectRatioId) : null,
    transparent: body.transparent === true || body.transparent === 'true' || body.transparent === 1,
    width: asPositiveInt(body.width),
    height: asPositiveInt(body.height),
  }
}

export function inferShareAspectRatio(width: number, height: number): AspectRatioId {
  if (!width || !height) return '1:1'
  const r = width / height
  if (r > 1.55) return '16:9'
  if (r > 1.15) return '4:3'
  if (r < 0.65) return '9:16'
  if (r < 0.85) return '3:4'
  return '1:1'
}

export function computeDedupeKey(image: Buffer, input: NormalizedShareInput, aspectRatio: string): string {
  return createHash('sha256')
    .update(image)
    .update('\0')
    .update(JSON.stringify([input.prompt, input.styleId, input.styleLabel, aspectRatio, input.transparent]))
    .digest('hex')
}

type Row = {
  id: string
  source_id: string | null
  owner_user_id: string | null
  prompt: string
  style_id: string | null
  style_label: string
  width: number
  height: number
  aspect_ratio: string
  transparent: boolean
  mime: string
  byte_size: number
  created_at: Date
  image_bytes?: Uint8Array
}

function rowToRecord(r: Row): ImageShareRecord {
  const ratio = ASPECT_RATIOS.some((a) => a.id === r.aspect_ratio) ? (r.aspect_ratio as AspectRatioId) : '1:1'
  return {
    id: r.id,
    sourceId: r.source_id,
    ownerUserId: r.owner_user_id,
    prompt: r.prompt ?? '',
    styleId: r.style_id,
    styleLabel: r.style_label ?? '',
    width: Number(r.width) || 0,
    height: Number(r.height) || 0,
    aspectRatio: ratio,
    transparent: Boolean(r.transparent),
    mime: r.mime,
    byteSize: Number(r.byte_size) || 0,
    createdAt: r.created_at instanceof Date ? r.created_at : new Date(r.created_at),
  }
}

async function findByDedupeKey(dedupeKey: string): Promise<ImageShareRecord | null> {
  const rows = await getPrisma().$queryRaw<Row[]>`
    SELECT "id", "source_id", "owner_user_id", "prompt", "style_id", "style_label", "width", "height",
           "aspect_ratio", "transparent", "mime", "byte_size", "created_at"
    FROM "images_shares" WHERE "dedupe_key" = ${dedupeKey} LIMIT 1`
  return rows[0] ? rowToRecord(rows[0]) : null
}

export async function findImageShareBySourceId(sourceId: string): Promise<ImageShareRecord | null> {
  const sid = sourceId.trim().slice(0, 128)
  if (!sid) return null
  const rows = await getPrisma().$queryRaw<Row[]>`
    SELECT "id", "source_id", "owner_user_id", "prompt", "style_id", "style_label", "width", "height",
           "aspect_ratio", "transparent", "mime", "byte_size", "created_at"
    FROM "images_shares" WHERE "source_id" = ${sid}
    ORDER BY "created_at" DESC
    LIMIT 1`
  return rows[0] ? rowToRecord(rows[0]) : null
}

const SHARE_COMPRESS_MIN_BYTES = 280_000

/** Smaller DB writes on first share (remote Postgres on small hosts). */
export async function compressShareImageForPersist(image: ResolvedShareImage): Promise<ResolvedShareImage> {
  if (image.bytes.length < SHARE_COMPRESS_MIN_BYTES) return image
  if (image.mime === 'image/gif') return image
  try {
    const out = await sharp(image.bytes, { animated: false }).webp({ quality: 86, effort: 1 }).toBuffer()
    if (out.length + 8_192 < image.bytes.length) {
      return { bytes: out, mime: 'image/webp', width: image.width, height: image.height }
    }
  } catch {
    /* keep original bytes */
  }
  return image
}

export async function createOrGetImageShare(args: {
  input: NormalizedShareInput
  image: ResolvedShareImage
  ownerUserId: string | null
}): Promise<{ record: ImageShareRecord; created: boolean }> {
  const prisma = getPrisma()
  const { input } = args
  const image = await compressShareImageForPersist(args.image)
  const aspectRatio = input.aspectRatio ?? inferShareAspectRatio(image.width, image.height)
  const dedupeKey = computeDedupeKey(image.bytes, input, aspectRatio)

  const existing = await findByDedupeKey(dedupeKey)
  if (existing) return { record: existing, created: false }

  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newShareId()
    const inserted = await prisma.$queryRaw<Row[]>`
      INSERT INTO "images_shares"
        ("id", "dedupe_key", "source_id", "owner_user_id", "prompt", "style_id", "style_label", "width", "height",
         "aspect_ratio", "transparent", "mime", "byte_size", "image_bytes")
      VALUES
        (${id}, ${dedupeKey}, ${input.sourceId}, ${args.ownerUserId}, ${input.prompt}, ${input.styleId}, ${input.styleLabel},
         ${image.width}, ${image.height}, ${aspectRatio}, ${input.transparent}, ${image.mime}, ${image.bytes.length}, ${image.bytes})
      ON CONFLICT DO NOTHING
      RETURNING "id", "source_id", "owner_user_id", "prompt", "style_id", "style_label", "width", "height",
                "aspect_ratio", "transparent", "mime", "byte_size", "created_at"`
    if (inserted[0]) return { record: rowToRecord(inserted[0]), created: true }
    // Either the same share raced in (return the winner) or the random id collided (retry).
    const winner = await findByDedupeKey(dedupeKey)
    if (winner) return { record: winner, created: false }
  }
  throw new Error('Could not allocate a share id')
}

export async function getImageShare(id: string): Promise<ImageShareRecord | null> {
  if (!isValidShareId(id)) return null
  const rows = await getPrisma().$queryRaw<Row[]>`
    SELECT "id", "source_id", "owner_user_id", "prompt", "style_id", "style_label", "width", "height",
           "aspect_ratio", "transparent", "mime", "byte_size", "created_at"
    FROM "images_shares" WHERE "id" = ${id} LIMIT 1`
  return rows[0] ? rowToRecord(rows[0]) : null
}

export async function getImageShareBytes(
  id: string,
): Promise<{ mime: string; bytes: Buffer; createdAt: Date } | null> {
  if (!isValidShareId(id)) return null
  const rows = await getPrisma().$queryRaw<Row[]>`
    SELECT "mime", "image_bytes", "created_at" FROM "images_shares" WHERE "id" = ${id} LIMIT 1`
  const r = rows[0]
  if (!r || !r.image_bytes) return null
  return { mime: r.mime, bytes: Buffer.from(r.image_bytes), createdAt: r.created_at }
}

/** Public permalink path for a share. */
export function sharePath(id: string): string {
  return `/images/s/${id}`
}

/** Same-origin image URL (safe for <img> on any host, including previews). */
export function shareImagePath(id: string): string {
  return `/api/images/share/${id}/image`
}

/** Remix deep link consumed by the studio (?prompt=&style=&ratio=&transparent=). */
export function shareRemixPath(rec: Pick<ImageShareRecord, 'prompt' | 'styleId' | 'aspectRatio' | 'transparent'>): string {
  const p = new URLSearchParams()
  if (rec.prompt) p.set('prompt', rec.prompt)
  if (rec.styleId) p.set('style', rec.styleId)
  p.set('ratio', rec.aspectRatio)
  if (rec.transparent) p.set('transparent', '1')
  p.set('src', 'share')
  return `/images?${p.toString()}`
}

export function shareToJson(rec: ImageShareRecord, origin: string) {
  return {
    id: rec.id,
    url: `${origin}${sharePath(rec.id)}`,
    path: sharePath(rec.id),
    imageUrl: `${origin}${shareImagePath(rec.id)}`,
    imagePath: shareImagePath(rec.id),
    prompt: rec.prompt,
    styleId: rec.styleId,
    styleLabel: rec.styleLabel,
    width: rec.width,
    height: rec.height,
    aspectRatio: rec.aspectRatio,
    transparent: rec.transparent,
    mime: rec.mime,
    remixPath: shareRemixPath(rec),
    createdAt: rec.createdAt.toISOString(),
  }
}
