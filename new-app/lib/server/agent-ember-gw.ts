import 'server-only'

/**
 * Client for the existing LiteLLM gateway on the AgentLab host (:6100).
 * That gateway accepts image, video, and audio attachment markers and serves
 * the Muse Ember 1.1 reasoning summary stream at GET /v1/reasoning/stream/{chat_id}.
 * Do not point this at 6218 or 6219.
 */
export function agentEmberGwBase(): string {
  const explicit = process.env.AGENT_EMBER_GW_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const agentUrl = process.env.AGENT_LAB_URL?.trim()
  if (agentUrl) {
    try {
      const u = new URL(agentUrl)
      u.port = '6100'
      u.pathname = ''
      return u.toString().replace(/\/+$/, '')
    } catch {
      /* fall through */
    }
  }
  return 'http://127.0.0.1:6100'
}

export function agentEmberGwHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) }
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (token) headers['X-Session-API-Key'] = token
  return headers
}
