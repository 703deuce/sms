/**
 * Builder <-> preview bridge, protocol 2 (Dec 5 2026, Lovable items 1 + 5). Pure, client-safe (no React, no server code).
 *
 * Handshake: the Builder loads its preview frame with ?al-edit=<this origin>&al-s=<session>, where session is a random nonce made
 * once per Builder page load. The overlay (preview gateway, lib/preview-visual.mjs) says `hello` to this origin with that nonce and
 * its page-load id; we check origin + source window + nonce and answer with a private MessageChannel port. After that every message
 * goes over the port: ours carry the session and a rising epoch (the overlay drops older mode messages), the overlay's carry its
 * page-load id (we drop a reloaded frame's leftovers). Protocol 1 (window messages, no session) is accepted only until a port is
 * up and only from the frame's own origin and window, so an older gateway keeps working during a rollout.
 */

export type PreviewLog = {
  kind: 'console' | 'runtime' | 'network'
  at: number
  level?: string
  text?: string
  source?: string
  line?: number
  col?: number
  stack?: string
  method?: string
  url?: string
  status?: number
  error?: string
  what?: string
}

export type SelectedElement = {
  tag: string
  selector: string
  classes?: string
  text?: string
  textNodes?: Array<{ type: 'text' | 'element'; content: string; index: number }>
  attrs?: Record<string, string>
  styles?: Record<string, string>
  cssVars?: Record<string, string>
  source?: { src: string | null; id: string | null; exact: boolean } | null
  rect?: { x: number; y: number; w: number; h: number }
  children?: SelectedElement[]
}

export type OverlayMode = 'off' | 'text' | 'select'
export type OverlayMessage = { type: string; load?: string; [k: string]: unknown }

export function newBridgeSession(): string {
  const b = new Uint8Array(18)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** The frame's query: always on in the Builder frame (the gateway ignores it for kinds without an overlay). */
export function bridgeQuery(builderOrigin: string, session: string): string {
  return `?al-edit=${encodeURIComponent(builderOrigin)}&al-s=${encodeURIComponent(session)}`
}

export class PreviewBridge {
  private port: MessagePort | null = null
  private load: string | null = null
  private epoch = 0
  private mode: OverlayMode = 'off'
  constructor(
    readonly session: string,
    /** Called with every accepted overlay message (replaceable: the React hook sets it on mount). */
    public onMessage: (m: OverlayMessage) => void,
    /** The preview frame's window, read at message time (replaceable). */
    public frame: () => Window | null | undefined,
    private origin: string | null,
  ) {}

  setTarget(origin: string | null) {
    if (origin !== this.origin) this.reset()
    this.origin = origin
  }

  /** Window `message` listener body. Returns true when the message was ours and accepted. */
  handleWindowMessage(e: MessageEvent): boolean {
    const d = e.data as OverlayMessage & { source?: string; session?: string; protocol?: number }
    if (!this.origin || e.origin !== this.origin || !e.source || e.source !== this.frame() || d?.source !== 'agentlab-visual') return false
    if (d.type === 'hello') {
      if (d.protocol !== 2 || d.session !== this.session || typeof d.load !== 'string') return false
      this.reset()
      const ch = new MessageChannel()
      this.port = ch.port1
      this.load = d.load
      const load = d.load
      ch.port1.onmessage = (m: MessageEvent) => {
        const x = m.data as OverlayMessage
        if (x && typeof x === 'object' && x.load === load) this.onMessage(x)
      }
      ;(e.source as Window).postMessage({ target: 'agentlab-visual', type: 'port', session: this.session, load, epoch: ++this.epoch, mode: this.mode }, this.origin, [ch.port2])
      return true
    }
    if (this.port) return false // protocol 1 only before a port exists
    this.onMessage(d)
    return true
  }

  get connected(): boolean {
    return this.port !== null
  }

  post(msg: Record<string, unknown>) {
    if (msg.type === 'mode') this.mode = (msg.mode as OverlayMode) ?? 'off'
    if (this.port) {
      this.port.postMessage({ ...msg, session: this.session, epoch: ++this.epoch })
      return
    }
    const w = this.frame()
    if (w && this.origin) w.postMessage({ target: 'agentlab-visual', ...msg, editing: this.mode === 'text' }, this.origin)
  }

  setMode(mode: OverlayMode) {
    this.post({ type: 'mode', mode })
  }

  reset() {
    try {
      this.port?.close()
    } catch {
      /* closed */
    }
    this.port = null
    this.load = null
  }
}

/** Keep the newest logs, one copy of repeats (same kind + text/url), at most `max`. */
export function addLog(list: readonly PreviewLog[], e: PreviewLog, max = 40): PreviewLog[] {
  const key = (x: PreviewLog) => `${x.kind}|${x.level ?? ''}|${x.text ?? ''}|${x.method ?? ''} ${x.url ?? ''} ${x.status ?? ''}`
  const k = key(e)
  const out = list.filter((x) => key(x) !== k)
  out.push(e)
  return out.slice(-max)
}

export type BuilderContext = {
  view: string
  viewDescription: string
  app?: string | null
  path?: string | null
  selected: SelectedElement[]
  logs: PreviewLog[]
  /** Item 12: the customer turned Self-check on (the agent clicks through the change in the live preview and saves screenshots). */
  selfCheck?: boolean
}

/** One sentence on what the customer is looking at (Lovable's view_description), from the page's own state. */
export function describeView(v: { pane: string; device: string; path?: string | null; title?: string | null; app?: string | null; codeFile?: string | null; mobileTab?: string }): string {
  const where = v.mobileTab === 'chat' ? 'the chat (phone layout, preview hidden)' : `the ${v.pane} pane`
  const parts = [`The customer is looking at ${where}`]
  if (v.pane === 'preview') parts.push(`of the live preview${v.app ? ` of ${v.app}` : ''} at ${v.device} size${v.path ? `, page ${v.path}` : ''}${v.title ? ` ("${v.title}")` : ''}`)
  if (v.pane === 'code' && v.codeFile) parts.push(`with ${v.codeFile} open`)
  return `${parts.join(' ')}.`
}

/** What rides along with a message; null when there is nothing worth sending. */
export function buildContext(c: BuilderContext): BuilderContext | null {
  if (!c.selected.length && !c.logs.length && !c.viewDescription) return null
  return { ...c, selected: c.selected.slice(0, 5), logs: c.logs.slice(-40) }
}
