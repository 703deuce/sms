import 'server-only'

/**
 * Direct Muse Ember 1.1 Responses API bridge via the Rust `shared-rs-meta-relay` (:6295).
 * Used for:
 *  - Multimodal attachments (video, audio, PDF, text) so the agent receives real media perception
 *  - Plain-language code explanations for non-coders
 * Muse Ember 1.1 only — never Anthropic or OpenAI fallbacks.
 */

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|yaml|yml|xml|html|htm|css|scss|js|jsx|mjs|cjs|ts|tsx|py|rs|go|java|rb|php|sh|bash|sql|toml|ini|env\.example|log|svg)$/i
const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|oga|webm|flac|aac|opus)$/i
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i
const PDF_EXT = /\.pdf$/i

const MAX_INLINE_TEXT_BYTES = 64 * 1024
const MAX_MEDIA_RELAY_BYTES = 20 * 1024 * 1024

function metaRelayBase(): string | null {
  const explicit = process.env.EMBER_RELAY_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const url = process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  try {
    const u = new URL(url)
    u.port = '6295'
    u.pathname = ''
    return u.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

function extractOutputText(data: any): { text: string; reasoningSummary: string } {
  let text = typeof data?.output_text === 'string' ? data.output_text : ''
  const summaries: string[] = []
  const outputs = Array.isArray(data?.output) ? data.output : []
  for (const item of outputs) {
    if (item?.type === 'reasoning' && Array.isArray(item.summary)) {
      for (const s of item.summary) {
        if (typeof s?.text === 'string' && s.text.trim()) summaries.push(s.text.trim())
      }
    }
    if (!text && item?.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if ((part?.type === 'output_text' || part?.type === 'text') && typeof part.text === 'string') {
          text += (text ? '\n' : '') + part.text
        }
      }
    }
  }
  return { text: text.trim(), reasoningSummary: summaries.join('\n').trim() }
}

async function callEmberRelay(input: unknown[], maxOutputTokens = 1400, timeoutMs = 45_000): Promise<{ text: string; reasoningSummary: string } | null> {
  const base = metaRelayBase()
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (!base || !token) return null
  try {
    const res = await fetch(`${base}/v1/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-API-Key': token,
      },
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        reasoning: { effort: 'medium', summary: 'auto' },
        max_output_tokens: maxOutputTokens,
        input,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null
    const data = await res.json().catch(() => null)
    if (!data) return null
    return extractOutputText(data)
  } catch {
    return null
  }
}

export async function buildMultimodalAttachmentContext(files: File[], userPrompt: string): Promise<string> {
  if (!files.length) return ''
  const sections: string[] = []

  for (const f of files) {
    const name = f.name || 'attachment'
    const mime = (f.type || '').toLowerCase()

    // 1. Text / Code / Data files: inline directly so the agent reads them immediately
    if ((mime.startsWith('text/') || mime === 'application/json' || TEXT_EXT.test(name)) && f.size <= MAX_INLINE_TEXT_BYTES) {
      try {
        const content = await f.text()
        if (content.trim()) {
          sections.push('[Attached text file: ' + name + ']\n```\n' + content.slice(0, 24000) + '\n```')
          continue
        }
      } catch {
        /* ignore */
      }
    }

    // 2. Audio / Video / PDF: pass natively to Muse Ember 1.1 via Rust shared-rs-meta-relay
    const isAudio = mime.startsWith('audio/') || AUDIO_EXT.test(name)
    const isVideo = mime.startsWith('video/') || VIDEO_EXT.test(name)
    const isPdf = mime === 'application/pdf' || PDF_EXT.test(name)

    if ((isAudio || isVideo || isPdf) && f.size > 0 && f.size <= MAX_MEDIA_RELAY_BYTES) {
      try {
        const b64 = Buffer.from(await f.arrayBuffer()).toString('base64')
        const resolvedMime = mime || (isVideo ? 'video/mp4' : isAudio ? 'audio/mpeg' : 'application/pdf')
        const dataUrl = `data:${resolvedMime};base64,${b64}`
        const mediaPart = isVideo
          ? { type: 'input_video', video_url: dataUrl }
          : isAudio
            ? { type: 'input_audio', input_audio: { data: b64, format: resolvedMime.split('/')[1]?.replace('mpeg', 'mp3') || 'mp3' } }
            : { type: 'input_file', filename: name, file_data: dataUrl }

        const promptText = userPrompt?.trim()
          ? `The user attached this ${isVideo ? 'video' : isAudio ? 'audio' : 'PDF'} ("${name}") and asked: "${userPrompt.trim()}". Describe everything relevant in detail (visuals, spoken words/transcript, actions, text, key details) so the agent can answer accurately.`
          : `Describe this attached ${isVideo ? 'video' : isAudio ? 'audio' : 'PDF'} ("${name}") thoroughly, including any spoken words, visual events, text, and key details.`

        const result = await callEmberRelay(
          [{ role: 'user', content: [{ type: 'input_text', text: promptText }, mediaPart] }],
          1600,
          55_000,
        )
        if (result?.text) {
          sections.push(`[Direct Muse Ember 1.1 perception of attached ${isVideo ? 'video' : isAudio ? 'audio' : 'PDF'}: ${name}]\n${result.text}`)
          continue
        }
      } catch {
        /* fall through to file-path note */
      }
    }
  }

  return sections.length ? `\n\n${sections.join('\n\n')}` : ''
}

export async function explainCodeWithEmber(opts: {
  code: string
  filePath?: string
  selection?: string
}): Promise<{ explanation: string; reasoningSummary?: string }> {
  const snippet = (opts.selection?.trim() || opts.code || '').slice(0, 14000)
  if (!snippet.trim()) {
    return { explanation: 'Select a file or highlight a few lines of code to see a plain-English explanation.' }
  }
  const target = opts.selection?.trim() ? 'this highlighted code' : opts.filePath ? `the file "${opts.filePath}"` : 'this code'
  const res = await callEmberRelay(
    [
      {
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: 'Explain ' + target + ' in plain, everyday English as if talking to a smart eighth grader who does not code. Keep it short (3-5 bullet points max): what it does, what inputs it uses, and what changes on screen or behind the scenes. No jargon.\n\nCode:\n```\n' + snippet + '\n```',
          },
        ],
      },
    ],
    600,
    25_000,
  )
  if (res?.text) {
    return { explanation: res.text, reasoningSummary: res.reasoningSummary || undefined }
  }
  return {
    explanation: 'Could not reach the explainer right now. Try clicking Refresh in a moment.',
  }
}
