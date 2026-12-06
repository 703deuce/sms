import type { Catalog, Step, Trigger } from './types'

export type VarOpt = { tag: string; label: string; group: string }

/** Flatten the step tree in reading order (children after their container). */
export function flatten(steps: Step[], out: Step[] = []): Step[] {
  for (const s of steps) {
    out.push(s)
    const paths = (s.config?.paths ?? []) as { steps?: Step[] }[]
    for (const p of paths) flatten(p.steps ?? [], out)
    if (s.config?.else?.steps) flatten(s.config.else.steps, out)
    if (s.fallback?.steps) flatten(s.fallback.steps, out)
  }
  return out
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
    if (['app_action', 'webhook', 'ai', 'formatter', 'set_variable', 'agent'].includes(s.type)) out.push({ tag: `steps.${s.id}.output`, label: `Result of “${name}”`, group: 'Earlier steps' })
    const sv = s.config?.save_as
    if (sv) out.push({ tag: `vars.${sv}`, label: `Saved: ${sv}`, group: 'Saved values' })
    if (s.type === 'set_variable' && s.config?.name) out.push({ tag: `vars.${s.config.name}`, label: `Saved: ${s.config.name}`, group: 'Saved values' })
  }
  const seen = new Set<string>()
  return out.filter((o) => (seen.has(o.tag) ? false : (seen.add(o.tag), true)))
}
