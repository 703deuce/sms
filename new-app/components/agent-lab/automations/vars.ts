import type { Catalog, Step, Trigger } from './types'

export type VarOpt = { tag: string; label: string; group: string }

/** Flatten the step tree in reading order (children after their container). */
export function flatten(steps: Step[], out: Step[] = []): Step[] {
  for (const s of steps) {
    out.push(s)
    const paths = (s.config?.paths ?? []) as { steps?: Step[] }[]
    for (const p of paths) flatten(p.steps ?? [], out)
    if (s.config?.else?.steps) flatten(s.config.else.steps, out)
    const exits = (s.config?.exits ?? []) as { steps?: Step[] }[]
    for (const x of exits) flatten(x.steps ?? [], out)
    if (s.fallback?.steps) flatten(s.fallback.steps, out)
  }
  return out
}

/** Where a step lives: the exact list that contains it, so the editor can reorder or move it. */
export type Container =
  | { kind: 'root' }
  | { kind: 'path'; owner: Step; index: number }
  | { kind: 'else'; owner: Step }
  | { kind: 'fallback'; owner: Step }
  | { kind: 'exit'; owner: Step; index: number }

export function locate(steps: Step[], id: string): { list: Step[]; index: number; container: Container } | null {
  const walk = (list: Step[], container: Container): { list: Step[]; index: number; container: Container } | null => {
    const i = list.findIndex((s) => s.id === id)
    if (i >= 0) return { list, index: i, container }
    for (const s of list) {
      const paths = (s.config?.paths ?? []) as { steps?: Step[] }[]
      for (let p = 0; p < paths.length; p++) {
        const hit = walk(paths[p].steps ?? [], { kind: 'path', owner: s, index: p })
        if (hit) return hit
      }
      if (s.config?.else?.steps) {
        const hit = walk(s.config.else.steps, { kind: 'else', owner: s })
        if (hit) return hit
      }
      const exits = (s.config?.exits ?? []) as { steps?: Step[] }[]
      for (let x = 0; x < exits.length; x++) {
        const hit = walk(exits[x].steps ?? [], { kind: 'exit', owner: s, index: x })
        if (hit) return hit
      }
      if (s.fallback?.steps) {
        const hit = walk(s.fallback.steps, { kind: 'fallback', owner: s })
        if (hit) return hit
      }
    }
    return null
  }
  return walk(steps, { kind: 'root' })
}

/**
 * Steps that act on the run's contact. Same list the jobs engine checks before running with no contact
 * (scheduling svc engine.rs validate: sms, email, tag, update_contact, task, deal_stage, book).
 */
export const CONTACT_STEPS = ['sms', 'email', 'tag', 'update_contact', 'task', 'deal_stage', 'book']

/**
 * F-AUTO-APPCONTACT: an app event only becomes a contact when the trigger says where the item's phone, email or name
 * is (trigger.contact). With none set, the engine has nobody for contact steps to act on.
 */
export function appEventWithoutContact(trigger: Trigger | undefined): boolean {
  if (trigger?.type !== 'app_event') return false
  const c = (trigger.contact ?? {}) as Record<string, unknown>
  return !['phone', 'email', 'name'].some((k) => typeof c[k] === 'string' && (c[k] as string).trim() !== '')
}

/** Everything a field on `nodeId` may reference: the contact, the trigger's data, earlier steps and saved values. */
export function availableVars(cat: Catalog | null, trigger: Trigger | undefined, steps: Step[], nodeId?: string): VarOpt[] {
  const out: VarOpt[] = []
  const hasContact = !(trigger?.type === 'schedule' && trigger.audience?.none)
  if (hasContact) {
    for (const v of cat?.variables ?? []) if (v.key.startsWith('contact.')) out.push({ tag: v.key, label: v.label, group: 'Contact' })
    for (const f of cat?.contact_fields ?? []) if (f.key !== 'contact.tags') out.push({ tag: f.key, label: f.label, group: 'Contact' })
  }
  for (const v of cat?.variables ?? []) if (v.key.startsWith('business.')) out.push({ tag: v.key, label: v.label, group: 'Business' })
  const td = cat?.triggers.find((t) => t.type === trigger?.type)
  if (trigger?.type === 'app_event') {
    out.push({ tag: 'trigger.record.id', label: 'Item id', group: 'Trigger item' })
    for (const k of Object.keys(trigger.contact ?? {})) out.push({ tag: `trigger.record.${trigger.contact[k]}`, label: `${k} from the item`, group: 'Trigger item' })
    out.push({ tag: 'trigger.record.data', label: 'Whole item', group: 'Trigger item' })
  }
  for (const f of td?.variables ?? []) out.push({ tag: f.key, label: f.label, group: 'Trigger' })
  for (const f of (td as unknown as { data_fields?: { key: string; label: string }[] })?.data_fields ?? []) out.push({ tag: f.key, label: f.label, group: 'Trigger' })
  const all = flatten(steps)
  const stop = nodeId ? all.findIndex((s) => s.id === nodeId) : -1
  const before = stop < 0 ? all : all.slice(0, stop)
  for (const s of before) {
    if (s.type === 'loop') out.push({ tag: 'item', label: 'Current item in the loop', group: 'Loop' })
    const name = s.name || s.type
    if (['app_action', 'webhook', 'ai', 'formatter', 'set_variable', 'agent', 'lookup', 'storage', 'digest', 'code', 'collect', 'book'].includes(s.type)) out.push({ tag: `steps.${s.id}.output`, label: `Result of “${name}”`, group: 'Earlier steps' })
    const sv = s.config?.save_as
    if (sv) out.push({ tag: `vars.${sv}`, label: `Saved: ${sv}`, group: 'Saved values' })
    if (s.type === 'collect') for (const f of (s.config?.fields ?? []) as { field?: string }[]) if (f.field) out.push({ tag: `vars.${f.field}`, label: `Collected: ${f.field}`, group: 'Saved values' })
    if (s.type === 'set_variable' && s.config?.name) out.push({ tag: `vars.${s.config.name}`, label: `Saved: ${s.config.name}`, group: 'Saved values' })
  }
  const seen = new Set<string>()
  return out.filter((o) => (seen.has(o.tag) ? false : (seen.add(o.tag), true)))
}
