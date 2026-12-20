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

/** BLD-FEAT-019: Responsive Drag-to-Reorder & Mobile-Safe Visual Nudge / Spacing Handles */
export type VisualLayoutAction = 'reorder' | 'spacing' | 'nudge' | 'align' | 'reset'
export type VisualAlign = 'left' | 'center' | 'right'

export const TAILWIND_SPACING_STEPS = [0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24] as const
export type TailwindSpacingStep = (typeof TAILWIND_SPACING_STEPS)[number]

export type VisualLayoutState = {
  align: VisualAlign | null
  marginTop: number
  marginBottom: number
  paddingX: number
  paddingY: number
  gap: number
  /** Desktop-scoped md:translate-x-[...px] offset (resets to 0 on mobile) */
  nudgeX: number
  /** Desktop-scoped md:translate-y-[...px] offset (resets to 0 on mobile) */
  nudgeY: number
}

export const DEFAULT_VISUAL_LAYOUT: VisualLayoutState = {
  align: null,
  marginTop: 0,
  marginBottom: 0,
  paddingX: 0,
  paddingY: 0,
  gap: 0,
  nudgeX: 0,
  nudgeY: 0,
}

export type VisualEditPatchPayload = {
  file: string | null
  elementId: string | null
  selector: string
  dataTransovoLoc: string | null
  action: VisualLayoutAction
  value: {
    fromIndex?: number
    toIndex?: number
    direction?: 'up' | 'down'
    align?: VisualAlign | null
    marginTop?: number
    marginBottom?: number
    paddingX?: number
    paddingY?: number
    gap?: number
    nudgeX?: number
    nudgeY?: number
    classes: string[]
  }
}

/** Clamp relative nudge to clean 4px steps; on mobile, horizontal nudge is strictly 0 to guarantee 0px overflow. */
export function clampNudgeOffset(
  px: number,
  axis: 'x' | 'y',
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop',
): number {
  if (!Number.isFinite(px)) return 0
  if (viewport === 'mobile' && axis === 'x') return 0
  const max = viewport === 'mobile' ? 16 : 64
  const clamped = Math.max(-max, Math.min(max, px))
  return Math.round(clamped / 4) * 4
}

/** Snap a numeric spacing value to the closest valid Tailwind spacing step. */
export function snapTailwindSpacing(step: number): TailwindSpacingStep {
  let best: TailwindSpacingStep = 0
  let bestDist = Infinity
  for (const s of TAILWIND_SPACING_STEPS) {
    const d = Math.abs(s - step)
    if (d < bestDist) {
      best = s
      bestDist = d
    }
  }
  return best
}

/**
 * Generate mobile-safe responsive Tailwind classes for alignment, spacing, and desktop-scoped (md:) visual nudge.
 * Strictly NEVER emits position:absolute or raw pixel top/left coordinates.
 */
export function buildResponsiveLayoutClasses(state: Partial<VisualLayoutState>): string[] {
  const out: string[] = []
  if (state.align === 'left') out.push('text-left')
  else if (state.align === 'center') out.push('text-center', 'mx-auto')
  else if (state.align === 'right') out.push('text-right', 'ml-auto')

  if (state.marginTop && state.marginTop > 0) out.push(`mt-${snapTailwindSpacing(state.marginTop)}`)
  if (state.marginBottom && state.marginBottom > 0) out.push(`mb-${snapTailwindSpacing(state.marginBottom)}`)
  if (state.paddingX && state.paddingX > 0) out.push(`px-${snapTailwindSpacing(state.paddingX)}`)
  if (state.paddingY && state.paddingY > 0) out.push(`py-${snapTailwindSpacing(state.paddingY)}`)
  if (state.gap && state.gap > 0) out.push(`gap-${snapTailwindSpacing(state.gap)}`)

  const nx = clampNudgeOffset(state.nudgeX ?? 0, 'x', 'desktop')
  const ny = clampNudgeOffset(state.nudgeY ?? 0, 'y', 'desktop')
  if (nx !== 0) out.push(`md:translate-x-[${nx}px]`)
  if (ny !== 0) out.push(`md:translate-y-[${ny}px]`)

  return out
}

/** Pure immutable sibling reorder for flex/grid sections and cards. */
export function reorderSiblings<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items]
  }
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

/** Build the deterministic AST patch payload for POST /api/builder/projects/:id/visual-edit (oxc_parser in launcher-rs). */
export function buildVisualEditPatch(
  el: SelectedElement | null,
  action: VisualLayoutAction,
  state: Partial<VisualLayoutState> & { fromIndex?: number; toIndex?: number; direction?: 'up' | 'down' },
): VisualEditPatchPayload {
  const loc = el?.attrs?.['data-transovo-loc'] ?? null
  return {
    file: sourceFilePath(el?.source?.src),
    elementId: el?.source?.id ?? el?.attrs?.id ?? null,
    selector: el?.selector ?? 'section',
    dataTransovoLoc: loc,
    action,
    value: {
      ...(state.fromIndex !== undefined ? { fromIndex: state.fromIndex } : {}),
      ...(state.toIndex !== undefined ? { toIndex: state.toIndex } : {}),
      ...(state.direction ? { direction: state.direction } : {}),
      ...(action === 'align' || action === 'reset' ? { align: state.align ?? null } : {}),
      ...(action === 'spacing' || action === 'reset'
        ? {
            marginTop: state.marginTop ?? 0,
            marginBottom: state.marginBottom ?? 0,
            paddingX: state.paddingX ?? 0,
            paddingY: state.paddingY ?? 0,
            gap: state.gap ?? 0,
          }
        : {}),
      ...(action === 'nudge' || action === 'reset'
        ? {
            nudgeX: clampNudgeOffset(state.nudgeX ?? 0, 'x', 'desktop'),
            nudgeY: clampNudgeOffset(state.nudgeY ?? 0, 'y', 'desktop'),
          }
        : {}),
      classes: action === 'reset' ? [] : buildResponsiveLayoutClasses(state),
    },
  }
}

/** Request body accepted by POST /api/builder/projects/:id/visual-edit (BLD-FEAT-019 contract). */
export type VisualEditRequest = {
  action: VisualLayoutAction | 'undo' | 'redo'
  file?: string
  app?: string
  line?: number
  col?: number
  elementId?: string
  viewport: 'desktop' | 'mobile'
  value: Record<string, unknown>
  rebuild: true
}

function isDigits(s: string): boolean {
  if (!s) return false
  for (const ch of s) if (ch < '0' || ch > '9') return false
  return true
}

/**
 * The preview overlay reports source.src as "file:start:end" (byte offsets, e.g. "index.html:13522:17494").
 * The visual-edit API needs the plain relative file path, so drop a trailing ":start:end" (no regex).
 */
export function sourceFilePath(src: string | null | undefined): string | null {
  if (!src) return null
  const trimmed = src.trim()
  if (!trimmed) return null
  const parts = trimmed.split(':')
  if (parts.length >= 3 && isDigits(parts[parts.length - 1]) && isDigits(parts[parts.length - 2])) {
    const file = parts.slice(0, parts.length - 2).join(':').trim()
    if (file) return file
  }
  return trimmed
}

/** Split a structured "src:line:col" locator (no regex) into its parts. */
function splitLoc(loc: string | null): { file: string | null; line?: number; col?: number } {
  if (!loc) return { file: null }
  const parts = loc.split(':')
  if (parts.length < 3) return { file: loc }
  const col = Number(parts[parts.length - 1])
  const line = Number(parts[parts.length - 2])
  const file = parts.slice(0, parts.length - 2).join(':')
  const ok = Number.isInteger(line) && Number.isInteger(col) && line > 0 && col > 0
  return ok ? { file, line, col } : { file: loc }
}

/**
 * Map the Builder preview patch onto the exact BLD-FEAT-019 request contract:
 * reorder {direction|targetIndex}, spacing {mt,mb,px,py,gap}, nudge {dx,dy}, align {text}, reset {}.
 */
export function toVisualEditRequest(
  patch: VisualEditPatchPayload,
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop',
  app?: string | null,
): VisualEditRequest {
  const loc = splitLoc(patch.dataTransovoLoc)
  const v = patch.value
  let value: Record<string, unknown> = {}
  if (patch.action === 'reorder') {
    value = v.toIndex !== undefined ? { targetIndex: v.toIndex } : { direction: v.direction ?? 'down' }
  } else if (patch.action === 'spacing') {
    value = {
      mt: snapTailwindSpacing(v.marginTop ?? 0),
      mb: snapTailwindSpacing(v.marginBottom ?? 0),
      px: snapTailwindSpacing(v.paddingX ?? 0),
      py: snapTailwindSpacing(v.paddingY ?? 0),
      gap: snapTailwindSpacing(v.gap ?? 0),
    }
  } else if (patch.action === 'nudge') {
    value = { dx: v.nudgeX ?? 0, dy: v.nudgeY ?? 0 }
  } else if (patch.action === 'align') {
    value = v.align ? { text: v.align } : {}
  }
  const file = sourceFilePath(patch.file) ?? loc.file
  return {
    action: patch.action,
    ...(file ? { file } : {}),
    ...(app ? { app } : {}),
    ...(loc.line !== undefined ? { line: loc.line, col: loc.col } : {}),
    ...(patch.elementId || patch.dataTransovoLoc ? { elementId: (patch.elementId ?? patch.dataTransovoLoc) as string } : {}),
    viewport: viewport === 'mobile' ? 'mobile' : 'desktop',
    value,
    rebuild: true,
  }
}

/** Customer-safe hint shown when a section has no source-mapped file, so no request that would 400 is sent. */
export const REORDER_NEEDS_SELECTION = 'Select a section in the preview to save reordering'

export type SectionSource = { file: string | null; elementId: string | null; line?: number; col?: number }

export type ReorderSection = {
  id: string
  label: string
  selector: string
  file: string | null
  elementId: string | null
  line?: number
  col?: number
}

/** Source mapping of one preview element: file from source.src (or the loc prefix), id from source/attrs, line/col from data-transovo-loc. */
export function sectionSourceOf(el: SelectedElement | null | undefined): SectionSource {
  const loc = splitLoc(el?.attrs?.['data-transovo-loc'] ?? null)
  const file = sourceFilePath(el?.source?.src) ?? loc.file ?? null
  const elementId = el?.attrs?.id ?? el?.source?.id ?? null
  return {
    file: file && file.trim() ? file : null,
    elementId,
    ...(loc.line !== undefined ? { line: loc.line, col: loc.col } : {}),
  }
}

function sectionLabel(el: SelectedElement, index: number): string {
  const text = (el.text ?? '').trim()
  if (text) return text.length > 40 ? text.slice(0, 40) + '…' : text
  const id = el.attrs?.id
  return id ? el.tag + ' #' + id : el.tag + ' ' + (index + 1)
}

function toSection(el: SelectedElement, index: number): ReorderSection {
  const src = sectionSourceOf(el)
  return { id: el.selector || 'section-' + index, label: sectionLabel(el, index), selector: el.selector, ...src }
}

/**
 * Sections the reorder list can move, taken from preview metadata:
 * - a selected container with 2+ source-mapped children -> those children (siblings of each other)
 * - a selected source-mapped element -> that element (moved among its own siblings with up/down)
 * - otherwise -> [] (the UI asks the customer to select a section).
 */
export function sectionsFromPreview(activeEl: SelectedElement | null): ReorderSection[] {
  if (!activeEl) return []
  const kids = (activeEl.children ?? []).filter((c) => !!sectionSourceOf(c).file)
  if (kids.length >= 2) return kids.map(toSection)
  return sectionSourceOf(activeEl).file ? [toSection(activeEl, 0)] : []
}

export type ReorderStepRequest = VisualEditRequest & { action: 'reorder'; file: string }

/**
 * Plan the POST bodies for moving the section at fromIndex to toIndex.
 * launcher-rs swaps the target with the sibling at targetIndex, and a list move shifts the items in between, so the move is
 * split into |to - from| adjacent swaps. Each step targets the dragged section itself (same file/elementId/line/col), which
 * stays identifiable after every swap. Returns [] when the dragged section has no source file (caller shows the hint).
 */
export function planReorderRequests(
  sections: readonly ReorderSection[],
  fromIndex: number,
  toIndex: number,
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop',
  app?: string | null,
): ReorderStepRequest[] {
  const dragged = sections[fromIndex]
  if (!dragged || !dragged.file || fromIndex === toIndex || toIndex < 0 || toIndex >= sections.length) return []
  const dir = toIndex > fromIndex ? 1 : -1
  const steps: ReorderStepRequest[] = []
  for (let i = fromIndex; i !== toIndex; i += dir) {
    steps.push({
      action: 'reorder',
      file: dragged.file,
      ...(app ? { app } : {}),
      ...(dragged.line !== undefined ? { line: dragged.line, col: dragged.col } : {}),
      ...(dragged.elementId ? { elementId: dragged.elementId } : {}),
      viewport: viewport === 'mobile' ? 'mobile' : 'desktop',
      value: { targetIndex: i + dir },
      rebuild: true,
    })
  }
  return steps
}

/** One adjacent move of a single selected section among its siblings (direction, since sibling indexes are unknown). */
export function planSingleSectionMove(
  section: ReorderSection,
  direction: 'up' | 'down',
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop',
  app?: string | null,
): ReorderStepRequest[] {
  if (!section.file) return []
  return [{
    action: 'reorder',
    file: section.file,
    ...(app ? { app } : {}),
    ...(section.line !== undefined ? { line: section.line, col: section.col } : {}),
    ...(section.elementId ? { elementId: section.elementId } : {}),
    viewport: viewport === 'mobile' ? 'mobile' : 'desktop',
    value: { direction },
    rebuild: true,
  }]
}
