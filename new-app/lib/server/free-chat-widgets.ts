import type {
  CalculatorWidgetData,
  FreeChatWidget,
  QuotationWidgetData,
  QuoteWidgetData,
  TimeWidgetData,
  WeatherWidgetData,
} from '@/lib/free-chat-types'

const WIDGET_TIMEOUT_MS = 2800
/** Muse Ember 1.1 bills reasoning tokens against max_tokens — use a large cap so JSON classifier answers are not empty. */
export const WIDGET_MUSE_MAX_COMPLETION_TOKENS = 32_768

function museEmberJsonContent(
  data: { choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }> },
): string | null {
  const choice = data.choices?.[0]
  const finishReason = choice?.finish_reason ?? null
  const raw = choice?.message?.content?.trim() ?? ''
  if (!raw) return null
  if (finishReason === 'length') {
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const inner = (fence?.[1] ?? raw).trim()
    if (!inner.startsWith('{') && !inner.startsWith('[')) return null
  }
  return raw
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), WIDGET_TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Transovo-FreeChat/1.0 (+https://transovo.ai)',
        Accept: 'application/json',
      },
      cache: 'no-store',
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

// --- 1. Safe Recursive-Descent Calculator (zero eval / Function) ---

type CalcToken = { type: 'num'; val: number } | { type: 'op'; val: string }

function tokenizeMath(expr: string): CalcToken[] | null {
  const tokens: CalcToken[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr[i]
    if (ch === ' ' || ch === '\t') {
      i++
      continue
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = ''
      let dots = 0
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.' || expr[i] === ',')) {
        if (expr[i] === ',') {
          i++
          continue
        }
        if (expr[i] === '.') dots++
        if (dots > 1) return null
        numStr += expr[i++]
      }
      const val = Number(numStr)
      if (!Number.isFinite(val)) return null
      tokens.push({ type: 'num', val })
      continue
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch })
      i++
      continue
    }
    return null
  }
  return tokens.length > 0 ? tokens : null
}

function evalMathExpression(raw: string): number | null {
  const tokens = tokenizeMath(raw)
  if (!tokens || tokens.length > 64) return null
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseAddSub(): number | null {
    let left = parseMulDiv()
    if (left === null) return null
    while (peek()?.type === 'op' && (peek()?.val === '+' || peek()?.val === '-')) {
      const op = consume().val
      const right = parseMulDiv()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  function parseMulDiv(): number | null {
    let left = parsePow()
    if (left === null) return null
    while (peek()?.type === 'op' && (peek()?.val === '*' || peek()?.val === '/')) {
      const op = consume().val
      const right = parsePow()
      if (right === null) return null
      if (op === '/' && right === 0) return null
      left = op === '*' ? left * right : left / right
    }
    return left
  }

  function parsePow(): number | null {
    const base = parseUnary()
    if (base === null) return null
    if (peek()?.type === 'op' && peek()?.val === '^') {
      consume()
      const exp = parsePow()
      if (exp === null || Math.abs(exp) > 1000) return null
      return Math.pow(base, exp)
    }
    return base
  }

  function parseUnary(): number | null {
    if (peek()?.type === 'op' && (peek()?.val === '+' || peek()?.val === '-')) {
      const op = consume().val
      const v = parseUnary()
      if (v === null) return null
      return op === '-' ? -v : v
    }
    return parsePrimary()
  }

  function parsePrimary(): number | null {
    const tok = peek()
    if (!tok) return null
    if (tok.type === 'num') {
      consume()
      return tok.val
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume()
      const val = parseAddSub()
      if (val === null) return null
      if (peek()?.type !== 'op' || peek()?.val !== ')') return null
      consume()
      return val
    }
    return null
  }

  const out = parseAddSub()
  if (out === null || pos !== tokens.length || !Number.isFinite(out)) return null
  return out
}

function tryCalculatorWidget(query: string): CalculatorWidgetData | null {
  const trimmed = query.trim().replace(/[?=]+$/, '').trim()
  const lower = trimmed.toLowerCase()

  // Handle "X% of Y"
  const pctIdx = lower.indexOf('% of ')
  if (pctIdx > 0) {
    const leftRaw = lower.slice(0, pctIdx).replace(/^(what is|what's|calculate|compute|calc)\s+/i, '').trim()
    const rightRaw = lower.slice(pctIdx + 5).replace(/[$€,]/g, '').trim()
    const pct = Number(leftRaw)
    const base = Number(rightRaw)
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const val = (pct / 100) * base
      return {
        kind: 'calculator',
        expression: `${pct}% of ${base.toLocaleString('en-US')}`,
        result: formatCalcResult(val),
      }
    }
  }

  // Strip optional leading prompt words
  let expr = trimmed
    .replace(/^(what is|what's|calculate|compute|solve|eval|calc)\s+/i, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .trim()

  // Must contain at least one operator and only math chars
  if (!/[+\-*/^]/.test(expr)) return null
  if (!/^[0-9.,+\-*/^()\s]+$/.test(expr)) return null

  const val = evalMathExpression(expr)
  if (val === null) return null
  return {
    kind: 'calculator',
    expression: expr,
    result: formatCalcResult(val),
  }
}

function formatCalcResult(n: number): string {
  if (Number.isInteger(n)) return n.toLocaleString('en-US')
  const rounded = Math.round(n * 1e8) / 1e8
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 8 })
}

// --- 2. Weather Widget (Open-Meteo, free, no API key) ---

function wmoCondition(code: number): string {
  if (code === 0) return 'Clear sky'
  if (code === 1) return 'Mostly clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code === 45 || code === 48) return 'Foggy'
  if (code >= 51 && code <= 57) return 'Drizzle'
  if (code >= 61 && code <= 67) return 'Rain'
  if (code >= 71 && code <= 77) return 'Snow'
  if (code >= 80 && code <= 82) return 'Rain showers'
  if (code >= 85 && code <= 86) return 'Snow showers'
  if (code >= 95) return 'Thunderstorm'
  return 'Fair'
}

const US_STATE_ABBREVS: Record<string, string> = {
  al: 'Alabama', ak: 'Alaska', az: 'Arizona', ar: 'Arkansas', ca: 'California', co: 'Colorado',
  ct: 'Connecticut', de: 'Delaware', fl: 'Florida', ga: 'Georgia', hi: 'Hawaii', id: 'Idaho',
  il: 'Illinois', in: 'Indiana', ia: 'Iowa', ks: 'Kansas', ky: 'Kentucky', la: 'Louisiana',
  me: 'Maine', md: 'Maryland', ma: 'Massachusetts', mi: 'Michigan', mn: 'Minnesota', ms: 'Mississippi',
  mo: 'Missouri', mt: 'Montana', ne: 'Nebraska', nv: 'Nevada', nh: 'New Hampshire', nj: 'New Jersey',
  nm: 'New Mexico', ny: 'New York', nc: 'North Carolina', nd: 'North Dakota', oh: 'Ohio', ok: 'Oklahoma',
  or: 'Oregon', pa: 'Pennsylvania', ri: 'Rhode Island', sc: 'South Carolina', sd: 'South Dakota',
  tn: 'Tennessee', tx: 'Texas', ut: 'Utah', vt: 'Vermont', va: 'Virginia', wa: 'Washington',
  wv: 'West Virginia', wi: 'Wisconsin', wy: 'Wyoming', dc: 'District of Columbia',
}

function extractLocationFromPhrase(query: string, keywords: string[]): string | null {
  const clean = query.trim().replace(/[?!.]+$/, '').trim()
  const lower = clean.toLowerCase()
  if (!keywords.some((k) => lower.includes(k))) return null

  const markers = [' in ', ' for ', ' at ', ' near ']
  for (const m of markers) {
    const idx = lower.lastIndexOf(m)
    if (idx !== -1) {
      const candidate = clean
        .slice(idx + m.length)
        .replace(/\b(right now|today|now|currently|tomorrow|this week)\b/gi, '')
        .trim()
      if (candidate.length >= 2 && candidate.length <= 60) return candidate
    }
  }
  return null
}

async function geocodeLocation(rawLoc: string, signal?: AbortSignal) {
  const parts = rawLoc.split(',').map((p) => p.trim()).filter(Boolean)
  let cityQuery = parts[0] || rawLoc
  let stateHint = parts[1]?.toLowerCase() || ''

  // Handle "Austin TX" (city + 2-letter US state without comma)
  if (!stateHint) {
    const words = cityQuery.split(/\s+/)
    if (words.length >= 2) {
      const last = words[words.length - 1].toLowerCase()
      if (US_STATE_ABBREVS[last]) {
        stateHint = US_STATE_ABBREVS[last].toLowerCase()
        cityQuery = words.slice(0, -1).join(' ')
      }
    }
  } else if (US_STATE_ABBREVS[stateHint]) {
    stateHint = US_STATE_ABBREVS[stateHint].toLowerCase()
  }

  const geo = await fetchJson<{
    results?: Array<{
      name: string
      admin1?: string
      country?: string
      latitude: number
      longitude: number
      timezone?: string
    }>
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityQuery)}&count=5&language=en&format=json`,
    signal,
  )
  const results = geo?.results ?? []
  if (results.length === 0) return null
  if (stateHint) {
    const matched = results.find(
      (r) =>
        (r.admin1 && r.admin1.toLowerCase().includes(stateHint)) ||
        (r.country && r.country.toLowerCase().includes(stateHint)),
    )
    if (matched) return matched
  }
  return results[0]
}

async function tryWeatherWidget(query: string, signal?: AbortSignal): Promise<WeatherWidgetData | null> {
  const loc = extractLocationFromPhrase(query, ['weather', 'temperature', 'forecast', 'temp'])
  if (!loc) return null
  const place = await geocodeLocation(loc, signal)
  if (!place) return null

  const wx = await fetchJson<{
    current?: {
      temperature_2m: number
      apparent_temperature: number
      relative_humidity_2m: number
      wind_speed_10m: number
      weather_code: number
    }
    daily?: {
      time: string[]
      temperature_2m_max: number[]
      temperature_2m_min: number[]
      weather_code: number[]
    }
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=4`,
    signal,
  )
  if (!wx?.current) return null
  const tempF = Math.round(wx.current.temperature_2m)
  const tempC = Math.round(((wx.current.temperature_2m - 32) * 5) / 9)
  const forecast =
    wx.daily?.time?.slice(0, 3).map((iso, i) => {
      const d = new Date(`${iso}T12:00:00Z`)
      const day = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
      return {
        day,
        highF: Math.round(wx.daily!.temperature_2m_max[i] ?? tempF),
        lowF: Math.round(wx.daily!.temperature_2m_min[i] ?? tempF),
        condition: wmoCondition(wx.daily!.weather_code[i] ?? 0),
      }
    }) ?? []

  return {
    kind: 'weather',
    location: place.name,
    region: [place.admin1, place.country].filter(Boolean).join(', ') || undefined,
    tempF,
    tempC,
    feelsLikeF: Math.round(wx.current.apparent_temperature),
    humidity: Math.round(wx.current.relative_humidity_2m),
    windMph: Math.round(wx.current.wind_speed_10m),
    condition: wmoCondition(wx.current.weather_code),
    highF: wx.daily?.temperature_2m_max?.[0] !== undefined ? Math.round(wx.daily.temperature_2m_max[0]) : undefined,
    lowF: wx.daily?.temperature_2m_min?.[0] !== undefined ? Math.round(wx.daily.temperature_2m_min[0]) : undefined,
    forecast,
  }
}

// --- 3. Local Time Widget ---

async function tryTimeWidget(query: string, signal?: AbortSignal): Promise<TimeWidgetData | null> {
  const lower = query.toLowerCase()
  if (!lower.includes('time')) return null
  if (lower.includes('weather') || lower.includes('timeline') || lower.includes('runtime')) return null
  const loc = extractLocationFromPhrase(query, ['what time', 'current time', 'local time', 'time in', 'time is it'])
  if (!loc) return null
  const place = await geocodeLocation(loc, signal)
  if (!place?.timezone) return null

  try {
    const now = new Date()
    const time = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: place.timezone,
    }).format(now)
    const weekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      timeZone: place.timezone,
    }).format(now)
    const date = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: place.timezone,
    }).format(now)
    const offset =
      new Intl.DateTimeFormat('en-US', {
        timeZoneName: 'short',
        timeZone: place.timezone,
      })
        .formatToParts(now)
        .find((p) => p.type === 'timeZoneName')?.value ?? place.timezone

    return {
      kind: 'time',
      location: [place.name, place.admin1 || place.country].filter(Boolean).join(', '),
      timeZone: place.timezone,
      time,
      date,
      weekday,
      offset,
    }
  } catch {
    return null
  }
}

// --- 4a. Literary / famous quotation card (not market prices) ---

type QuotationClassifyResult = {
  wantsQuotation: boolean
  author: string | null
  topic: string | null
}

async function classifyQuotationIntent(query: string, signal?: AbortSignal): Promise<QuotationClassifyResult | null> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey) return null
  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) headers['X-Relay-Token'] = relayToken

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 4_500)
  const onParentAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })
  try {
    const res = await fetch(`${relayBase}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        messages: [
          {
            role: 'system',
            content:
              'Classify whether the user wants a famous quotation card (literary or inspirational words attributed to a person), NOT a stock/crypto market price. Respond ONLY with JSON: {"wantsQuotation":boolean,"author":string|null,"topic":string|null}. author is a person name when they named one; topic is a short theme keyword when implied (success, courage); both null when they asked for any random quote.',
          },
          { role: 'user', content: query.slice(0, 800) },
        ],
        response_format: { type: 'json_object' },
        max_tokens: WIDGET_MUSE_MAX_COMPLETION_TOKENS,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const raw = museEmberJsonContent(data)
    if (!raw) return null
    const parsed = JSON.parse(raw) as QuotationClassifyResult
    if (typeof parsed.wantsQuotation !== 'boolean') return null
    const author = typeof parsed.author === 'string' && parsed.author.trim() ? parsed.author.trim().slice(0, 80) : null
    const topic = typeof parsed.topic === 'string' && parsed.topic.trim() ? parsed.topic.trim().slice(0, 60) : null
    return { wantsQuotation: parsed.wantsQuotation, author, topic }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParentAbort)
  }
}

function authorSlugFromClassifier(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

type QuotationCandidate = { text: string; author: string }

function zenRowToCandidate(row: { q?: string; a?: string } | undefined): QuotationCandidate | null {
  const text = row?.q?.trim()
  const author = row?.a?.trim()
  if (!text || !author || text.toLowerCase().includes('unauthorized api request')) return null
  return { text, author }
}

async function fetchQuotationCandidates(author: string | null, signal?: AbortSignal): Promise<QuotationCandidate[]> {
  const out: QuotationCandidate[] = []
  const seen = new Set<string>()
  const addRows = (rows: Array<{ q?: string; a?: string }> | null) => {
    if (!Array.isArray(rows)) return
    for (const row of rows) {
      const c = zenRowToCandidate(row)
      if (!c) continue
      const key = `${c.author}\0${c.text}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(c)
    }
  }

  if (author) {
    const slug = authorSlugFromClassifier(author)
    for (let page = 0; page < 3 && out.length < 12; page++) {
      const rows = await fetchJson<Array<{ q?: string; a?: string }>>(
        `https://zenquotes.io/api/quotes/author/${encodeURIComponent(slug)}/${page}`,
        signal,
      )
      addRows(rows)
    }
  } else {
    const pulls = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetchJson<Array<{ q?: string; a?: string }>>('https://zenquotes.io/api/random', signal),
      ),
    )
    for (const rows of pulls) addRows(rows)
  }
  return out.slice(0, 12)
}

async function musePickMatchingQuotation(opts: {
  userQuery: string
  topic: string | null
  author: string | null
  candidates: QuotationCandidate[]
  signal?: AbortSignal
}): Promise<QuotationCandidate | null> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey || opts.candidates.length === 0) return null

  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) headers['X-Relay-Token'] = relayToken

  const numbered = opts.candidates.map((c, i) => `${i}: "${c.text}" — ${c.author}`).join('\n')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 6_000)
  const onParentAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onParentAbort, { once: true })
  try {
    const res = await fetch(`${relayBase}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        messages: [
          {
            role: 'system',
            content:
              'Pick ONE quotation from the numbered list that matches the user request and topic. If the user named an author, only pick quotes attributed to that person. If nothing in the list fits the request or topic, respond {"index":null}. Never pick an unrelated quote. Respond ONLY with JSON: {"index":number|null}.',
          },
          {
            role: 'user',
            content: `User request: ${opts.userQuery.slice(0, 600)}\nTopic: ${opts.topic ?? '(none)'}\nExpected author: ${opts.author ?? '(any)'}\n\nCandidates:\n${numbered}`,
          },
        ],
        response_format: { type: 'json_object' },
        max_tokens: WIDGET_MUSE_MAX_COMPLETION_TOKENS,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const raw = museEmberJsonContent(data)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { index?: number | null }
    const idx = parsed.index
    if (idx === null || idx === undefined) return null
    if (!Number.isInteger(idx) || idx < 0 || idx >= opts.candidates.length) return null
    return opts.candidates[idx] ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onParentAbort)
  }
}

async function museResolveKnownQuotation(opts: {
  userQuery: string
  topic: string | null
  author: string | null
  signal?: AbortSignal
}): Promise<QuotationCandidate | null> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey) return null
  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) headers['X-Relay-Token'] = relayToken

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 6_500)
  const onParentAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onParentAbort, { once: true })
  try {
    const res = await fetch(`${relayBase}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        messages: [
          {
            role: 'system',
            content:
              'Return a famous quotation that matches the user request and topic, with correct attribution. If you cannot name a real quote that clearly matches (including a specific quote they asked for), set ok to false. Do not invent or misattribute. Respond ONLY with JSON: {"ok":boolean,"text":string,"author":string}.',
          },
          {
            role: 'user',
            content: `Request: ${opts.userQuery.slice(0, 700)}\nTopic: ${opts.topic ?? '(none)'}\nAuthor: ${opts.author ?? '(any)'}`,
          },
        ],
        response_format: { type: 'json_object' },
        max_tokens: WIDGET_MUSE_MAX_COMPLETION_TOKENS,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const raw = museEmberJsonContent(data)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ok?: boolean; text?: string; author?: string }
    if (!parsed.ok) return null
    const text = typeof parsed.text === 'string' ? parsed.text.trim() : ''
    const author = typeof parsed.author === 'string' ? parsed.author.trim() : ''
    if (!text || !author) return null
    return { text, author }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onParentAbort)
  }
}

async function tryQuotationWidget(query: string, signal?: AbortSignal): Promise<QuotationWidgetData | null> {
  const classified = await classifyQuotationIntent(query, signal)
  if (!classified?.wantsQuotation) return null

  const candidates = await fetchQuotationCandidates(classified.author, signal)
  let picked: QuotationCandidate | null = null
  if (candidates.length > 0) {
    picked = await musePickMatchingQuotation({
      userQuery: query,
      topic: classified.topic,
      author: classified.author,
      candidates,
      signal,
    })
  } else {
    picked = await museResolveKnownQuotation({
      userQuery: query,
      topic: classified.topic,
      author: classified.author,
      signal,
    })
  }
  if (!picked) return null

  return {
    kind: 'quotation',
    text: picked.text,
    author: picked.author,
    source: candidates.length > 0 ? 'ZenQuotes' : 'Muse Ember 1.1',
  }
}

// --- 4b. Stock & Crypto Quote Widget ---

type QuoteClassifyResult = {
  wantsMarketQuote: boolean
  symbol: string | null
  assetType: 'stock' | 'crypto' | 'unknown'
}

async function classifyMarketQuoteIntent(query: string, signal?: AbortSignal): Promise<QuoteClassifyResult | null> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey) return null
  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) headers['X-Relay-Token'] = relayToken

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 4_500)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await fetch(`${relayBase}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        messages: [
          {
            role: 'system',
            content:
              'You classify whether the user wants a market stock or cryptocurrency price quote widget. Respond ONLY with JSON: {"wantsMarketQuote":boolean,"symbol":string|null,"assetType":"stock"|"crypto"|"unknown"}. symbol must be a ticker like AAPL or BTC when wantsMarketQuote is true; otherwise null.',
          },
          { role: 'user', content: query.slice(0, 800) },
        ],
        response_format: { type: 'json_object' },
        max_tokens: WIDGET_MUSE_MAX_COMPLETION_TOKENS,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const raw = museEmberJsonContent(data)
    if (!raw) return null
    const parsed = JSON.parse(raw) as QuoteClassifyResult
    if (typeof parsed.wantsMarketQuote !== 'boolean') return null
    const sym =
      typeof parsed.symbol === 'string' && parsed.symbol.trim() ? parsed.symbol.trim().toUpperCase().slice(0, 12) : null
    const assetType =
      parsed.assetType === 'stock' || parsed.assetType === 'crypto' || parsed.assetType === 'unknown'
        ? parsed.assetType
        : 'unknown'
    return { wantsMarketQuote: parsed.wantsMarketQuote, symbol: sym, assetType }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

const CRYPTO_MAP: Record<string, { id: string; symbol: string; name: string }> = {
  bitcoin: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  btc: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  ethereum: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  eth: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  solana: { id: 'solana', symbol: 'SOL', name: 'Solana' },
  sol: { id: 'solana', symbol: 'SOL', name: 'Solana' },
  dogecoin: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  doge: { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  xrp: { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  cardano: { id: 'cardano', symbol: 'ADA', name: 'Cardano' },
}

async function tryQuoteWidget(query: string, signal?: AbortSignal): Promise<QuoteWidgetData | null> {
  const classified = await classifyMarketQuoteIntent(query, signal)
  if (!classified?.wantsMarketQuote) return null

  const symbol = classified.symbol?.toUpperCase() ?? null
  if (!symbol) return null

  const crypto = CRYPTO_MAP[symbol.toLowerCase()]
  if (crypto) {
    const data = await fetchJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
      `https://api.coingecko.com/api/v3/simple/price?ids=${crypto.id}&vs_currencies=usd&include_24hr_change=true`,
      signal,
    )
    const entry = data?.[crypto.id]
    if (typeof entry?.usd === 'number') {
      return {
        kind: 'quote',
        symbol: crypto.symbol,
        name: crypto.name,
        assetType: 'crypto',
        price: entry.usd,
        currency: 'USD',
        changePercent: typeof entry.usd_24h_change === 'number' ? entry.usd_24h_change : undefined,
        source: 'CoinGecko',
      }
    }
    return null
  }

  if (['USD', 'THE', 'FOR', 'NOW', 'HOW', 'WHAT'].includes(symbol)) return null

  const yh = await fetchJson<{
    chart?: {
      result?: Array<{
        meta?: {
          symbol?: string
          shortName?: string
          longName?: string
          currency?: string
          regularMarketPrice?: number
          chartPreviousClose?: number
        }
      }>
    }
  }>(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`,
    signal,
  )
  const meta = yh?.chart?.result?.[0]?.meta
  if (typeof meta?.regularMarketPrice !== 'number') return null
  const prev = meta.chartPreviousClose
  const changeAbs = typeof prev === 'number' && prev > 0 ? meta.regularMarketPrice - prev : undefined
  const changePercent = typeof changeAbs === 'number' && prev ? (changeAbs / prev) * 100 : undefined

  return {
    kind: 'quote',
    symbol: meta.symbol || symbol,
    name: meta.shortName || meta.longName || symbol,
    assetType: 'stock',
    price: meta.regularMarketPrice,
    currency: meta.currency || 'USD',
    changeAbs,
    changePercent,
    source: 'Yahoo Finance',
  }
}

type CalculatorClassifyResult = { wantsCalculator: boolean }

/** true/false = model decision; null = timeout, abort, or unparseable (caller may apply a safe fallback). */
export async function classifyCalculatorIntent(query: string, signal?: AbortSignal): Promise<boolean | null> {
  const apiKey = process.env.MUSE_EMBER_API_KEY?.trim()
  if (!apiKey) return null
  const agentLabUrl = process.env.AGENT_LAB_URL?.trim()
  const relayBase = agentLabUrl ? `http://${new URL(agentLabUrl).hostname}:6295` : 'https://api.meta.ai'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const relayToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (relayToken && relayBase.includes(':6295')) headers['X-Relay-Token'] = relayToken

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await fetch(`${relayBase}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'muse-ember-1.1',
        messages: [
          {
            role: 'system',
            content:
              'You classify whether the user is asking for a direct arithmetic or numeric calculation answer (multiplication, division, percentages, unit conversion math, etc.) as the main task. Respond ONLY with JSON: {"wantsCalculator":boolean}. wantsCalculator is true only when the primary request is to compute a number; false when calculation is incidental to research, news, history, or general knowledge.',
          },
          { role: 'user', content: query.slice(0, 800) },
        ],
        response_format: { type: 'json_object' },
        max_tokens: WIDGET_MUSE_MAX_COMPLETION_TOKENS,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const raw = museEmberJsonContent(data)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CalculatorClassifyResult
    if (typeof parsed.wantsCalculator !== 'boolean') return null
    return parsed.wantsCalculator
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export async function resolveInstantWidget(query: string, signal?: AbortSignal): Promise<FreeChatWidget | null> {
  const calc = tryCalculatorWidget(query)
  if (calc) return calc

  // Run lightweight network widget checks only when intent keywords match
  const weather = await tryWeatherWidget(query, signal)
  if (weather) return weather

  const time = await tryTimeWidget(query, signal)
  if (time) return time

  const quotation = await tryQuotationWidget(query, signal)
  if (quotation) return quotation

  const quote = await tryQuoteWidget(query, signal)
  if (quote) return quote

  return null
}
