export const THEME_STORAGE_KEY = 'transovo-theme-v2'
export const PREFERENCES_STORAGE_KEY = 'transovo-agent-preferences-v1'

export type ThemePreference = 'light' | 'dark' | 'system'
export type AgentPreferences = {
  theme: ThemePreference
  compactMode: boolean
  askBeforeSend: boolean
  askBeforeSpend: boolean
  notifyDesktop: boolean
  notifyApprovals: boolean
  notifySchedules: boolean
  voice: string
}

export const DEFAULT_PREFERENCES: AgentPreferences = {
  theme: 'light',
  compactMode: true,
  askBeforeSend: true,
  askBeforeSpend: true,
  notifyDesktop: true,
  notifyApprovals: true,
  notifySchedules: false,
  voice: '',
}

export function sanitizePreferences(raw: unknown): Partial<AgentPreferences> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const r = raw as Record<string, unknown>
  const out: Partial<AgentPreferences> = {}
  if (r.theme === 'light' || r.theme === 'dark' || r.theme === 'system') out.theme = r.theme
  for (const k of ['compactMode', 'askBeforeSend', 'askBeforeSpend', 'notifyDesktop', 'notifyApprovals', 'notifySchedules'] as const) {
    if (typeof r[k] === 'boolean') out[k] = r[k] as boolean
  }
  if (typeof r.voice === 'string' && r.voice.length <= 200) out.voice = r.voice
  return out
}

/** Apply the chosen appearance to the document. Harbor light is the default. */
export function applyTheme(theme: ThemePreference, persist = true): 'light' | 'dark' {
  const resolved = theme === 'system'
    ? (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.classList.toggle('light', resolved === 'light')
  root.setAttribute('data-theme', resolved)
  root.style.colorScheme = resolved
  if (persist) {
    try { window.localStorage.setItem(THEME_STORAGE_KEY, theme) } catch { /* storage unavailable */ }
  }
  return resolved
}

export function readLocalPreferences(): Partial<AgentPreferences> {
  if (typeof window === 'undefined') return {}
  try {
    const saved = sanitizePreferences(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}'))
    const theme = sanitizePreferences({ theme: window.localStorage.getItem(THEME_STORAGE_KEY) }).theme
    return theme ? { ...saved, theme } : saved
  } catch {
    return {}
  }
}

let saveQueue: Promise<unknown> = Promise.resolve()

export async function loadPreferences(signal?: AbortSignal): Promise<AgentPreferences> {
  const local = readLocalPreferences()
  try {
    const r = await fetch('/api/agent-lab/preferences', { cache: 'no-store', signal })
    if (!r.ok) throw new Error('Preferences unavailable')
    const d = (await r.json()) as { preferences?: unknown }
    const server = sanitizePreferences(d.preferences)
    // The header theme menu writes the same local theme key; keep whichever appearance this browser shows now.
    return { ...DEFAULT_PREFERENCES, ...local, ...server, ...(local.theme ? { theme: local.theme } : {}) }
  } catch (e) {
    if (signal?.aborted) throw e
    return { ...DEFAULT_PREFERENCES, ...local }
  }
}

export function savePreferences(patch: Partial<AgentPreferences>): Promise<void> {
  const clean = sanitizePreferences(patch)
  try {
    const prev = sanitizePreferences(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}'))
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ ...prev, ...clean }))
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent('transovo:preferences-changed', { detail: clean }))
  const run = async () => {
    const r = await fetch('/api/agent-lab/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean),
    })
    if (!r.ok) throw new Error('Could not save your settings. Please try again.')
  }
  const next = saveQueue.then(run, run)
  saveQueue = next.catch(() => undefined)
  return next
}
