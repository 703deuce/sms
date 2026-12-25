import 'server-only'
import { readFile } from 'node:fs/promises'

const DEFAULT_URL = 'http://127.0.0.1:13210'
const DEFAULT_TOKEN_FILE = '/workspace/menu-nav-dec24-notes/code-terminal/token'

export function terminalBase(): string {
  const explicit = process.env.CODE_TERMINAL_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const agentUrl = process.env.AGENT_LAB_URL?.trim()
  if (agentUrl) {
    try {
      const u = new URL(agentUrl)
      u.port = '13210'
      u.pathname = ''
      return u.toString().replace(/\/+$/, '')
    } catch {
      /* fall through to localhost */
    }
  }
  return DEFAULT_URL
}

export async function terminalHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) }
  const sessionToken = process.env.AGENT_LAB_TOKEN?.trim()
  if (sessionToken) {
    headers['X-Session-API-Key'] = sessionToken
  }
  const file = process.env.CODE_TERMINAL_TOKEN_FILE || DEFAULT_TOKEN_FILE
  try {
    const token = (await readFile(file, 'utf8')).trim()
    if (token) headers['x-code-terminal-key'] = token
  } catch {
    if (!sessionToken) throw new Error('Terminal authentication is not configured')
  }
  return headers
}

/**
 * Confirm the caller owns this workspace — works for BOTH Builder/Code projects
 * and regular AgentLab conversations.
 */
export async function requireCodeTerminalAccess(req: Request, project: string): Promise<Response | null> {
  if (!/^[0-9a-f-]{36}$/i.test(project)) {
    return Response.json({ error: 'Invalid project id' }, { status: 400 })
  }

  // 1. Check regular AgentLab conversation access first
  try {
    const { requireAgentConversationAccess } = await import('@/lib/server/agent-lab-workers')
    const convAuth = await requireAgentConversationAccess(req, project)
    if (convAuth.ok) return null
  } catch {
    /* fall through to builder access */
  }

  // 2. Check Builder project access
  const { requireBuilderAccess } = await import('@/lib/server/builder-auth')
  try {
    const auth = await requireBuilderAccess(req, project)
    if (auth.ok) return null
    if (auth.response.status !== 503 && auth.response.status !== 404) return auth.response
  } catch (err) {
    const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status?: number }).status) : 0
    const message = err instanceof Error ? err.message : ''
    if (status !== 503 && message !== 'AgentLab is not configured') throw err
  }

  // 3. Local preview fallback (when running locally against tunneled Builder API)
  if (!process.env.AGENT_LAB_TOKEN?.trim()) {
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

  return Response.json({ error: 'Unknown project' }, { status: 404 })
}
