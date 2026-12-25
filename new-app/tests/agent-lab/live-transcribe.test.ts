import { describe, expect, it } from 'vitest'
import {
  downsampleTo16k,
  encodeWav16kMono,
  findQuietSplitIndex,
  frameRms,
  joinTranscriptSegments,
} from '@/lib/agent-lab/live-transcribe'

describe('live-transcribe audio helpers', () => {
  it('downsamples 48kHz audio to 16kHz 16-bit PCM cleanly', () => {
    const input = new Float32Array(4800) // 100ms at 48kHz
    input.fill(0.5)
    const out = downsampleTo16k(input, 48000)
    expect(out.length).toBe(1600) // 100ms at 16kHz
    expect(out[0]).toBeGreaterThan(16000)
    expect(out[0]).toBeLessThanOrEqual(16384)
  })

  it('encodes valid 16kHz mono RIFF/WAVE header and payload', async () => {
    const pcm = new Int16Array([0, 1000, -1000, 32767, -32768])
    const wav = encodeWav16kMono(pcm)
    expect(wav.type).toBe('audio/wav')
    expect(wav.size).toBe(44 + pcm.length * 2)
    const buf = await wav.arrayBuffer()
    const view = new DataView(buf)
    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
    const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
    const dataTag = String.fromCharCode(view.getUint8(36), view.getUint8(37), view.getUint8(38), view.getUint8(39))
    expect(riff).toBe('RIFF')
    expect(wave).toBe('WAVE')
    expect(dataTag).toBe('data')
    expect(view.getUint16(22, true)).toBe(1) // mono
    expect(view.getUint32(24, true)).toBe(16000) // 16kHz
    expect(view.getUint16(34, true)).toBe(16) // 16-bit
    expect(view.getUint32(40, true)).toBe(10) // 5 samples * 2 bytes
    expect(view.getInt16(46, true)).toBe(1000)
    expect(view.getInt16(48, true)).toBe(-1000)
  })

  it('distinguishes silence from speech via RMS and finds quiet split boundary', () => {
    const silence = new Int16Array(1600)
    expect(frameRms(silence)).toBe(0)

    const speech = new Int16Array(16000 * 2) // 2s
    speech.fill(6000)
    // Put a quiet 100ms dip near the end (at 1.5s..1.6s)
    for (let i = 24000; i < 25600; i++) speech[i] = 50
    expect(frameRms(speech)).toBeGreaterThan(0.1)
    const split = findQuietSplitIndex(speech)
    expect(split).toBeGreaterThanOrEqual(24000)
    expect(split).toBeLessThanOrEqual(25600)
  })

  it('joins transcript segments cleanly without duplicate whitespace', () => {
    expect(joinTranscriptSegments(['  Hello there. ', '', '  How are   you?  '])).toBe('Hello there. How are you?')
  })
})
