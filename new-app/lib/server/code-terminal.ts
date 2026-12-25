import 'server-only'
import { readFile } from 'node:fs/promises'

const DEFAULT_URL = 'http://127.0.0.1:13210'
const DEFAULT_TOKEN_FILE = '/workspace/menu-nav-dec24-notes/code-terminal/token'

export function terminalBase(): string {
  return (process.env.CODE_TERMINAL_URL || DEFAULT_URL).replace(/\/+$/, '')
}

export async function terminalHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const file = process.env.CODE_TERMINAL_TOKEN_FILE || DEFAULT_TOKEN_FILE
  const token = (await readFile(file, 'utf8')).trim()
  return { 'x-code-terminal-key': token, ...(extra || {}) }
}

/** Local preview has no AgentLab token. Confirm the project through the existing tunneled Builder API. */
export async function requireCodeTerminalAccess(req: Request, project: string): Promise<Response | null> {
  const { requireBuilderAccess } = await import('@/lib/server/builder-auth')
  let configuredFailure: Response | null = null
  try {
    const auth = await requireBuilderAccess(req, project)
    if (auth.ok) return null
    if (auth.response.status !== 503) return auth.response
    configuredFailure = auth.response
  } catch (err) {
    const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status?: number }).status) : 0
    const message = err instanceof Error ? err.message : ''
    if (status !== 503 && message !== 'AgentLab is not configured') throw err
  }
  void configuredFailure
  if (!/^[0-9a-f-]{36}$/.test(project)) {
    return Response.json({ error: 'Invalid project id' }, { status: 400 })
  }
  const base = (process.env.CODE_TERMINAL_AUTH_URL || 'http://127.0.0.1:13100').replace(/\/+$/, '')
  try {
    const check = await fetch(`${base}/api/agent-lab/builder/files?chat=${encodeURIComponent(project)}`, {
      headers: { 'sec-fetch-site': 'same-origin' },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
    if (check.ok) return null
    return Response.json({ error: 'Unknown project' }, { status: check.status === 404 ? 404 : 403 })
  } catch {
    return Response.json({ error: 'Could not confirm this project' }, { status: 503 })
  }
}
