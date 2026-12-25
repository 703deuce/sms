import 'server-only'

/**
 * Thin client for the Rust `agent-ember-gw-rs` service (:6219 on the AgentLab host).
 * All backend logic (Muse Ember 1.1 reasoning.summary injection, native multimodal
 * attachment injection, code explanation, LiveKit voice token minting) runs in Rust.
 */
export function agentEmberGwBase(): string {
  const explicit = process.env.AGENT_EMBER_GW_URL?.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const agentUrl = process.env.AGENT_LAB_URL?.trim()
  if (agentUrl) {
    try {
      const u = new URL(agentUrl)
      u.port = '6219'
      u.pathname = ''
      return u.toString().replace(/\/+$/, '')
    } catch {
      /* fall through */
    }
  }
  return 'http://127.0.0.1:6219'
}

export function agentEmberGwHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) }
  const token = process.env.AGENT_LAB_TOKEN?.trim()
  if (token) headers['X-Session-API-Key'] = token
  return headers
}
