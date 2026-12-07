export const dynamic = 'force-dynamic'

/**
 * POST /api/agent-lab/receptionist/teach { url }
 *
 * Setup-wizard "Teach it" step: fetches the business's own website
 * server-side and pulls out candidate facts for the owner to review —
 * page title, meta description, headings and paragraphs. Headings that
 * read as questions (or are followed by a short paragraph) become FAQ
 * candidates. Nothing is saved here: the wizard shows these as editable
 * draft fields and the owner saves them into the draft config.
 */

type Candidate = {
  title: string
  description: string
  services: string[]
  paragraphs: string[]
  faqCandidates: { q: string; a: string }[]
}

function stripTags(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function extract(html: string): Candidate {
  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
  const description =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1] ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i)?.[1] ||
    ''

  // Walk headings and paragraphs in document order so a heading can be
  // paired with the paragraph that follows it (the FAQ-candidate shape).
  const blocks: { kind: 'h' | 'p'; text: string }[] = []
  const re = /<(h[1-3]|p)[^>]*>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    const text = stripTags(m[2])
    if (text.length < 3) continue
    blocks.push({ kind: m[1].toLowerCase().startsWith('h') ? 'h' : 'p', text })
  }

  const services: string[] = []
  const paragraphs: string[] = []
  const faqCandidates: { q: string; a: string }[] = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.kind === 'p') {
      if (b.text.length >= 40 && paragraphs.length < 12) paragraphs.push(b.text.slice(0, 600))
      continue
    }
    const next = blocks[i + 1]
    const looksLikeQuestion = /\?$/.test(b.text) || /^(how|what|when|where|why|do|does|can|are|is)\b/i.test(b.text)
    if (looksLikeQuestion && next?.kind === 'p' && next.text.length >= 20) {
      faqCandidates.push({ q: b.text.endsWith('?') ? b.text : `${b.text}?`, a: next.text.slice(0, 600) })
    } else if (b.text.length <= 80 && services.length < 20) {
      services.push(b.text)
    }
  }
  return { title, description: description.trim(), services, paragraphs, faqCandidates }
}

export async function POST(req: Request) {
  let url = ''
  try {
    url = String((await req.json())?.url || '').trim()
  } catch {
    return Response.json({ error: 'Expected JSON { url }' }, { status: 400 })
  }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return Response.json({ error: 'That does not look like a website address.' }, { status: 400 })
  }
  if (!parsed.hostname.includes('.')) {
    return Response.json({ error: 'That does not look like a website address.' }, { status: 400 })
  }
  try {
    const r = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'Transovo-Receptionist-Setup/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
    })
    if (!r.ok) return Response.json({ error: `The site answered with an error (${r.status}).` }, { status: 502 })
    const html = (await r.text()).slice(0, 1_500_000)
    return Response.json({ url: parsed.toString(), ...extract(html) })
  } catch {
    return Response.json({ error: 'Could not read that website. Check the address and try again.' }, { status: 502 })
  }
}
