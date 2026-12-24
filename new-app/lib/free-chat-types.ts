export type FreeChatFocus = 'web' | 'discussions' | 'academic' | 'videos' | 'site'
export type FreeChatDepth = 'speed' | 'standard' | 'balanced' | 'deep'
export type NormalizedFreeChatDepth = 'balanced' | 'deep'

export function normalizeFreeChatDepth(raw: unknown): NormalizedFreeChatDepth {
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'deep') return 'deep'
  return 'balanced'
}

export type FreeChatVideo = {
  title: string
  url: string
  thumbnailUrl: string
  domain: string
  channel?: string
  duration?: string
}

export type WeatherWidgetData = {
  kind: 'weather'
  location: string
  region?: string
  tempF: number
  tempC: number
  feelsLikeF: number
  humidity: number
  windMph: number
  condition: string
  highF?: number
  lowF?: number
  forecast?: Array<{
    day: string
    highF: number
    lowF: number
    condition: string
  }>
}

export type CalculatorWidgetData = {
  kind: 'calculator'
  expression: string
  result: string
}

export type TimeWidgetData = {
  kind: 'time'
  location: string
  timeZone: string
  time: string
  date: string
  weekday: string
  offset: string
}

export type QuoteWidgetData = {
  kind: 'quote'
  symbol: string
  name: string
  assetType: 'stock' | 'crypto'
  price: number
  currency: string
  changePercent?: number
  changeAbs?: number
  source: string
}

/** Famous-words / literary quotation (distinct from market price quote widget). */
export type QuotationWidgetData = {
  kind: 'quotation'
  text: string
  author: string
  source: string
}

export type FreeChatWidget =
  | WeatherWidgetData
  | CalculatorWidgetData
  | TimeWidgetData
  | QuoteWidgetData
  | QuotationWidgetData

export function sanitizeSiteDomain(raw: string | undefined | null): string {
  if (!raw) return ''
  let s = raw.trim().toLowerCase()
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '')
  s = s.split(/[\/?#\s]/)[0] ?? ''
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) {
    return ''
  }
  return s.slice(0, 120)
}
