import sharp from 'sharp'

export interface AlphaPostprocessResult {
  buffer: Buffer
  mode: 'native-snapped' | 'backdrop-cutout'
  transparentRatio: number
  cornerAlphas: [number, number, number, number]
}

const HAZE_ALPHA_THRESHOLD = 5
const NATIVE_TRANSPARENT_MIN_RATIO = 0.08

function perceptualDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db)
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

/**
 * Ensures any transparent PNG returned by Ming has:
 * 1. Near-zero alpha haze (alpha <= 5) snapped cleanly to alpha === 0 (corners [0,0,0,0]).
 * 2. True alpha === 0 cutout when an opaque-trained LoRA (e.g. die-cut-stickers / trsvsticker)
 *    overrides Ming's native transparent decoder and paints a solid studio backdrop.
 */
export async function postprocessTransparentPng(pngBuffer: Buffer): Promise<AlphaPostprocessResult> {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const width = info.width
  const height = info.height
  const totalPixels = width * height
  const rgba = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)

  // Stage A: Snap near-zero alpha haze (<= 5) to 0 and check if native transparency succeeded.
  let nativeTransparentCount = 0
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4
    if (rgba[off + 3] <= HAZE_ALPHA_THRESHOLD) {
      rgba[off] = 0
      rgba[off + 1] = 0
      rgba[off + 2] = 0
      rgba[off + 3] = 0
      nativeTransparentCount++
    }
  }

  const cornerIndices = [
    0,
    width - 1,
    (height - 1) * width,
    height * width - 1,
  ] as const
  const cornerAlphasA: [number, number, number, number] = [
    rgba[cornerIndices[0] * 4 + 3],
    rgba[cornerIndices[1] * 4 + 3],
    rgba[cornerIndices[2] * 4 + 3],
    rgba[cornerIndices[3] * 4 + 3],
  ]
  const transparentCornersA = cornerAlphasA.filter((a) => a === 0).length
  const nativeRatio = totalPixels > 0 ? nativeTransparentCount / totalPixels : 0

  if (nativeRatio >= NATIVE_TRANSPARENT_MIN_RATIO && transparentCornersA >= 3) {
    const out = await sharp(rgba, { raw: { width, height, channels: 4 } })
      .png({ compressionLevel: 6 })
      .toBuffer()
    return {
      buffer: out,
      mode: 'native-snapped',
      transparentRatio: nativeRatio,
      cornerAlphas: cornerAlphasA,
    }
  }

  // Stage B: Border-connected backdrop cutout (opaque LoRA backdrop removal).
  // Sample outer 2-pixel perimeter to estimate dominant backdrop RGB + spread.
  const sampleR: number[] = []
  const sampleG: number[] = []
  const sampleB: number[] = []
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 128))
  const pushSample = (x: number, y: number) => {
    const off = (y * width + x) * 4
    if (rgba[off + 3] > HAZE_ALPHA_THRESHOLD) {
      sampleR.push(rgba[off])
      sampleG.push(rgba[off + 1])
      sampleB.push(rgba[off + 2])
    }
  }

  for (let x = 0; x < width; x += stride) {
    pushSample(x, 0)
    if (height > 1) pushSample(x, 1)
    pushSample(x, height - 1)
    if (height > 2) pushSample(x, height - 2)
  }
  for (let y = 2; y < height - 2; y += stride) {
    pushSample(0, y)
    if (width > 1) pushSample(1, y)
    pushSample(width - 1, y)
    if (width > 2) pushSample(width - 2, y)
  }

  const bgR = medianOf(sampleR)
  const bgG = medianOf(sampleG)
  const bgB = medianOf(sampleB)

  const borderDists: number[] = []
  for (let i = 0; i < sampleR.length; i++) {
    borderDists.push(perceptualDist(sampleR[i], sampleG[i], sampleB[i], bgR, bgG, bgB))
  }
  const mad = medianOf(borderDists)
  const bgTolerance = Math.max(24, Math.min(54, Math.round(mad * 3.5 + 18)))
  const directAcceptDist = bgTolerance * 0.65
  const stepTolerance = Math.max(14, Math.min(28, Math.round(mad * 2.2 + 12)))

  const bgMask = new Uint8Array(totalPixels)
  const queue = new Int32Array(totalPixels)
  let head = 0
  let tail = 0

  const trySeed = (x: number, y: number, extraTol: number) => {
    const idx = y * width + x
    if (bgMask[idx] !== 0) return
    const off = idx * 4
    if (rgba[off + 3] === 0) {
      bgMask[idx] = 1
      queue[tail++] = idx
      return
    }
    const d = perceptualDist(rgba[off], rgba[off + 1], rgba[off + 2], bgR, bgG, bgB)
    if (d <= bgTolerance + extraTol) {
      bgMask[idx] = 1
      queue[tail++] = idx
    }
  }

  for (let x = 0; x < width; x++) {
    trySeed(x, 0, 8)
    trySeed(x, height - 1, 8)
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y, 8)
    trySeed(width - 1, y, 8)
  }
  // Ensure corners are seeded if close to backdrop
  trySeed(0, 0, 14)
  trySeed(width - 1, 0, 14)
  trySeed(0, height - 1, 14)
  trySeed(width - 1, height - 1, 14)

  // 4-connected BFS flood fill from perimeter
  while (head < tail) {
    const cur = queue[head++]
    const cx = cur % width
    const cy = (cur - cx) / width
    const cOff = cur * 4
    const cr = rgba[cOff]
    const cg = rgba[cOff + 1]
    const cb = rgba[cOff + 2]

    const visit = (nx: number, ny: number) => {
      const nIdx = ny * width + nx
      if (bgMask[nIdx] !== 0) return
      const nOff = nIdx * 4
      if (rgba[nOff + 3] === 0) {
        bgMask[nIdx] = 1
        queue[tail++] = nIdx
        return
      }
      const nr = rgba[nOff]
      const ng = rgba[nOff + 1]
      const nb = rgba[nOff + 2]
      const dBg = perceptualDist(nr, ng, nb, bgR, bgG, bgB)
      if (dBg <= directAcceptDist) {
        bgMask[nIdx] = 1
        queue[tail++] = nIdx
        return
      }
      if (dBg <= bgTolerance && perceptualDist(nr, ng, nb, cr, cg, cb) <= stepTolerance) {
        bgMask[nIdx] = 1
        queue[tail++] = nIdx
      }
    }

    if (cx > 0) visit(cx - 1, cy)
    if (cx + 1 < width) visit(cx + 1, cy)
    if (cy > 0) visit(cx, cy - 1)
    if (cy + 1 < height) visit(cx, cy + 1)
  }

  // Apply transparent mask to background pixels and anti-alias + decontaminate 1px boundary ring.
  const featherMaxDist = bgTolerance * 1.45
  const featherSpan = Math.max(1, featherMaxDist - directAcceptDist)
  let finalTransparentCount = 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      const off = idx * 4
      if (bgMask[idx] === 1) {
        rgba[off] = 0
        rgba[off + 1] = 0
        rgba[off + 2] = 0
        rgba[off + 3] = 0
        finalTransparentCount++
        continue
      }

      // Check 8-neighborhood for boundary adjacency
      let touchesBg = false
      const yMin = y > 0 ? y - 1 : y
      const yMax = y + 1 < height ? y + 1 : y
      const xMin = x > 0 ? x - 1 : x
      const xMax = x + 1 < width ? x + 1 : x
      outer: for (let ny = yMin; ny <= yMax; ny++) {
        const rowBase = ny * width
        for (let nx = xMin; nx <= xMax; nx++) {
          if (bgMask[rowBase + nx] === 1) {
            touchesBg = true
            break outer
          }
        }
      }

      if (touchesBg) {
        const r = rgba[off]
        const g = rgba[off + 1]
        const b = rgba[off + 2]
        const d = perceptualDist(r, g, b, bgR, bgG, bgB)
        if (d < featherMaxDist) {
          const t = Math.max(0, Math.min(1, (d - directAcceptDist) / featherSpan))
          const newAlpha = Math.min(rgba[off + 3], Math.round(t * 255))
          if (newAlpha <= HAZE_ALPHA_THRESHOLD) {
            rgba[off] = 0
            rgba[off + 1] = 0
            rgba[off + 2] = 0
            rgba[off + 3] = 0
            finalTransparentCount++
          } else {
            rgba[off + 3] = newAlpha
            const aNorm = newAlpha / 255
            if (aNorm >= 0.25 && aNorm < 0.98) {
              rgba[off] = clampByte((r - (1 - aNorm) * bgR) / aNorm)
              rgba[off + 1] = clampByte((g - (1 - aNorm) * bgG) / aNorm)
              rgba[off + 2] = clampByte((b - (1 - aNorm) * bgB) / aNorm)
            }
          }
        }
      } else if (rgba[off + 3] <= HAZE_ALPHA_THRESHOLD) {
        rgba[off] = 0
        rgba[off + 1] = 0
        rgba[off + 2] = 0
        rgba[off + 3] = 0
        finalTransparentCount++
      }
    }
  }

  const cornerAlphasB: [number, number, number, number] = [
    rgba[cornerIndices[0] * 4 + 3],
    rgba[cornerIndices[1] * 4 + 3],
    rgba[cornerIndices[2] * 4 + 3],
    rgba[cornerIndices[3] * 4 + 3],
  ]

  const out = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 6 })
    .toBuffer()

  return {
    buffer: out,
    mode: 'backdrop-cutout',
    transparentRatio: totalPixels > 0 ? finalTransparentCount / totalPixels : 0,
    cornerAlphas: cornerAlphasB,
  }
}
