/**
 * Live streaming chat mic transcription.
 *
 * Captures continuous mono PCM from the user's microphone via Web Audio API,
 * downsamples to 16 kHz 16-bit WAV (Whisper's native format), and cuts speech
 * into pause-aware chunks while the user is still talking. Each chunk is sent
 * immediately to /api/agent-lab/voice/transcribe in a strict FIFO queue, so
 * transcribed words appear live in the composer and are already done (or have
 * at most a tiny final tail left) by the time the user taps Send.
 *
 * Event-driven from incoming audio frames (no status polling timers).
 */

const TARGET_SAMPLE_RATE = 16000
const SPEECH_RMS = 0.01
const SILENCE_RMS = 0.008
const MIN_PAUSE_CUT_SAMPLES = TARGET_SAMPLE_RATE * 2 // 2.0s before cutting on a pause
const PAUSE_SILENCE_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.35) // 350ms quiet gap
const MAX_SEGMENT_SAMPLES = TARGET_SAMPLE_RATE * 5 // 5.0s max continuous chunk before split
const SPLIT_SEARCH_TAIL_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.8) // search quietest 50ms in last 0.8s
const SPLIT_WINDOW_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.05) // 50ms
const PREROLL_MAX_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.5)
const PREROLL_KEEP_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.3)
const MIN_FINAL_TAIL_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.25)

export function downsampleTo16k(input: Float32Array, inputRate: number): Int16Array {
  if (inputRate <= 0 || input.length === 0) return new Int16Array(0)
  if (inputRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(input.length)
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i] ?? 0))
      out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
    }
    return out
  }
  const ratio = inputRate / TARGET_SAMPLE_RATE
  const outLen = Math.floor(input.length / ratio)
  const out = new Int16Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)))
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j] ?? 0
    const avg = Math.max(-1, Math.min(1, sum / (end - start)))
    out[i] = avg < 0 ? Math.round(avg * 0x8000) : Math.round(avg * 0x7fff)
  }
  return out
}

export function frameRms(pcm: Int16Array): number {
  if (!pcm.length) return 0
  let sumSq = 0
  for (let i = 0; i < pcm.length; i++) {
    const n = (pcm[i] ?? 0) / 32768
    sumSq += n * n
  }
  return Math.sqrt(sumSq / pcm.length)
}

function concatInt16(parts: Int16Array[]): Int16Array {
  let total = 0
  for (const p of parts) total += p.length
  const out = new Int16Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/** Find the quietest 50ms boundary near the end of a continuous speech buffer so we avoid slicing mid-word. */
export function findQuietSplitIndex(pcm: Int16Array): number {
  const n = pcm.length
  if (n <= SPLIT_WINDOW_SAMPLES * 2) return n
  const searchStart = Math.max(SPLIT_WINDOW_SAMPLES, n - SPLIT_SEARCH_TAIL_SAMPLES)
  let bestIdx = n
  let bestEnergy = Number.POSITIVE_INFINITY
  const step = Math.max(160, Math.floor(SPLIT_WINDOW_SAMPLES / 2))
  for (let start = searchStart; start + SPLIT_WINDOW_SAMPLES <= n; start += step) {
    let sumSq = 0
    for (let j = start; j < start + SPLIT_WINDOW_SAMPLES; j++) {
      const s = (pcm[j] ?? 0) / 32768
      sumSq += s * s
    }
    const energy = sumSq / SPLIT_WINDOW_SAMPLES
    if (energy < bestEnergy) {
      bestEnergy = energy
      bestIdx = start + Math.floor(SPLIT_WINDOW_SAMPLES / 2)
    }
  }
  return bestIdx
}

export function encodeWav16kMono(pcm: Int16Array): Blob {
  const dataBytes = pcm.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM fmt chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true)
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, dataBytes, true)

  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(44 + i * 2, pcm[i] ?? 0, true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

export function joinTranscriptSegments(segments: string[]): string {
  return segments
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export type LiveTranscribeCallbacks = {
  onTranscript: (fullTextSoFar: string) => void
  onChunkError?: (message: string) => void
}

export type LiveTranscribeResult = {
  text: string
  error: string | null
  chunksSent: number
}

export type LiveTranscribeSession = {
  stop: () => Promise<LiveTranscribeResult>
  cancel: () => void
}

export function supportsLiveAudioCapture(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  if (!navigator.mediaDevices?.getUserMedia) return false
  const w = window as Window & { webkitAudioContext?: typeof AudioContext }
  return Boolean(window.AudioContext || w.webkitAudioContext)
}

export async function startLiveTranscribe(callbacks: LiveTranscribeCallbacks): Promise<LiveTranscribeSession> {
  const w = window as Window & { webkitAudioContext?: typeof AudioContext }
  const AudioCtx = window.AudioContext || w.webkitAudioContext
  if (!AudioCtx) throw new Error('AudioContext is not supported in this browser')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
  } catch {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  }

  const audioCtx = new AudioCtx()
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => undefined)
  }

  const source = audioCtx.createMediaStreamSource(stream)
  const processor = audioCtx.createScriptProcessor(4096, 1, 1)
  const silentGain = audioCtx.createGain()
  silentGain.gain.value = 0

  source.connect(processor)
  processor.connect(silentGain)
  silentGain.connect(audioCtx.destination)

  let segmentParts: Int16Array[] = []
  let segmentSamples = 0
  let segmentHasSpeech = false
  let trailingSilenceSamples = 0

  const queue: Blob[] = []
  const segments: string[] = []
  let chunksSent = 0
  let lastError: string | null = null
  let drainPromise: Promise<void> | null = null
  let stopped = false
  let cancelled = false
  const abortController = new AbortController()

  function kickDrain() {
    if (drainPromise || cancelled) return
    drainPromise = (async () => {
      while (queue.length > 0 && !cancelled) {
        const wav = queue.shift()!
        chunksSent += 1
        const idx = chunksSent
        console.info('[voice:live] chunk upload', { idx, bytes: wav.size })
        try {
          const res = await fetch('/api/agent-lab/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'audio/wav' },
            body: wav,
            signal: abortController.signal,
          })
          const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
          if (!res.ok) {
            const msg = data.error ?? `Could not turn the recording into text (${res.status})`
            lastError = msg
            console.warn('[voice:live] chunk error', { idx, status: res.status, msg })
            callbacks.onChunkError?.(msg)
            continue
          }
          const words = String(data.text ?? '').trim()
          console.info('[voice:live] chunk result', { idx, chars: words.length })
          if (words && !cancelled) {
            segments.push(words)
            callbacks.onTranscript(joinTranscriptSegments(segments))
          }
        } catch (err) {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) break
          const msg = err instanceof Error ? err.message : String(err)
          lastError = msg
          console.warn('[voice:live] chunk fetch failed', { idx, msg })
          callbacks.onChunkError?.(msg)
        }
      }
      drainPromise = null
    })()
  }

  function enqueuePcm(pcm: Int16Array) {
    if (!pcm.length || cancelled) return
    queue.push(encodeWav16kMono(pcm))
    kickDrain()
  }

  function resetSegment(keepTail?: Int16Array) {
    if (keepTail && keepTail.length > 0) {
      segmentParts = [keepTail]
      segmentSamples = keepTail.length
      segmentHasSpeech = frameRms(keepTail) >= SPEECH_RMS
      trailingSilenceSamples = segmentHasSpeech ? 0 : keepTail.length
    } else {
      segmentParts = []
      segmentSamples = 0
      segmentHasSpeech = false
      trailingSilenceSamples = 0
    }
  }

  processor.onaudioprocess = (event: AudioProcessingEvent) => {
    if (stopped || cancelled) return
    const input = event.inputBuffer.getChannelData(0)
    const pcm = downsampleTo16k(input, audioCtx.sampleRate)
    if (!pcm.length) return

    const rms = frameRms(pcm)
    segmentParts.push(pcm)
    segmentSamples += pcm.length

    if (rms >= SPEECH_RMS) {
      segmentHasSpeech = true
      trailingSilenceSamples = 0
    } else if (rms < SILENCE_RMS) {
      trailingSilenceSamples += pcm.length
    }

    // Keep only a short pre-roll while waiting for the user to start speaking.
    if (!segmentHasSpeech && segmentSamples > PREROLL_MAX_SAMPLES) {
      const merged = concatInt16(segmentParts)
      resetSegment(merged.slice(Math.max(0, merged.length - PREROLL_KEEP_SAMPLES)))
      return
    }

    // Natural pause cut: speech heard, >= 2s buffered, >= 350ms quiet gap.
    if (segmentHasSpeech && segmentSamples >= MIN_PAUSE_CUT_SAMPLES && trailingSilenceSamples >= PAUSE_SILENCE_SAMPLES) {
      const merged = concatInt16(segmentParts)
      resetSegment()
      enqueuePcm(merged)
      return
    }

    // Continuous speech cap: cut at the quietest 50ms boundary in the last 0.8s.
    if (segmentSamples >= MAX_SEGMENT_SAMPLES) {
      const merged = concatInt16(segmentParts)
      if (!segmentHasSpeech) {
        resetSegment(merged.slice(Math.max(0, merged.length - PREROLL_KEEP_SAMPLES)))
        return
      }
      const splitAt = findQuietSplitIndex(merged)
      const head = merged.slice(0, splitAt)
      const tail = merged.slice(splitAt)
      resetSegment(tail)
      enqueuePcm(head)
    }
  }

  function teardownAudio() {
    try {
      processor.onaudioprocess = null
      source.disconnect()
      processor.disconnect()
      silentGain.disconnect()
    } catch {
      // ignore disconnect races
    }
    stream.getTracks().forEach((tr) => tr.stop())
    void audioCtx.close().catch(() => undefined)
  }

  console.info('[voice:live] capture start', { sampleRate: audioCtx.sampleRate })

  return {
    async stop(): Promise<LiveTranscribeResult> {
      if (stopped) {
        if (drainPromise) await drainPromise
        return { text: joinTranscriptSegments(segments), error: segments.length === 0 ? lastError : null, chunksSent }
      }
      stopped = true
      teardownAudio()

      // Flush any remaining spoken tail (typically 0-3s).
      if (segmentHasSpeech && segmentSamples >= MIN_FINAL_TAIL_SAMPLES) {
        const tail = concatInt16(segmentParts)
        resetSegment()
        enqueuePcm(tail)
      } else {
        resetSegment()
      }

      if (drainPromise) await drainPromise
      const text = joinTranscriptSegments(segments)
      console.info('[voice:live] capture stop', { chunksSent, chars: text.length })
      return { text, error: text ? null : lastError, chunksSent }
    },
    cancel() {
      cancelled = true
      stopped = true
      abortController.abort()
      queue.length = 0
      resetSegment()
      teardownAudio()
    },
  }
}
