'use client'

/**
 * Business brain page: one place for everything every agent knows about the business. Fields (name, what we do, hours, area,
 * contact, founded/history, brand voice, goals) are one value each; the phone agent reads it at the start of every call; services, policies, FAQs, team and "anything else" are lists.
 * Runner contract: GET brain -> { items (with section), schema, missing }; POST brain/field/<key> {value}; POST brain {title,text,category,price};
 * POST brain/<id>; POST brain/<id>/delete; POST brain/skip/<key>.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BookOpen, Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatWhen } from '@/lib/agent-lab/ops'
import type { BrainDoc, BrainEntry, BrainField } from '@/lib/agent-lab/team'
import { fromUnix, gbPost, gbUrl } from '@/components/agent-lab/ops/gb14'
import { Kpi, KpiGrid, Panel } from '@/components/agent-lab/ops/ops-kit'
import { OpsCard, OpsError, OpsLoading, OpsPage, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import { useAgents } from './use-team'

const when = (t: number | null | undefined) => (t ? formatWhen(fromUnix(t)) : '—')

// Fallback when the runner has not been restarted onto the new schema yet.
const FALLBACK_SCALARS: BrainField[] = [
  { key: 'business_name', label: 'Business name', hint: 'What the business is called.', basic: true },
  { key: 'what_we_do', label: 'What the business does', hint: 'One or two sentences: what you do and who for.', basic: true },
  { key: 'hours', label: 'Hours', hint: 'Opening hours, holidays, after-hours and emergency availability.', basic: true },
  { key: 'service_area', label: 'Service area & locations', hint: 'Where you work, serve or have locations.', basic: true },
  { key: 'contact', label: 'Contact info', hint: 'Phone, email, address, website, social links, who to ask for.', basic: true },
  { key: 'history', label: 'Founded / history', hint: 'When the business started and how long it has been around.', basic: false },
  { key: 'brand_voice', label: 'Brand voice', hint: 'How the business sounds: tone, words to use and avoid.', basic: false },
  { key: 'goals', label: 'Business goals', hint: 'What the business is trying to achieve right now.', basic: false },
]
const FALLBACK_LISTS: BrainField[] = [
  { key: 'service', label: 'Services & products', hint: 'Each service or product with its price.', basic: true },
  { key: 'policy', label: 'Policies', hint: 'Cancellation, refunds, warranty, payment, anything customers must follow.', basic: false },
  { key: 'faq', label: 'FAQs', hint: 'Questions customers ask often, with the answer.', basic: false },
  { key: 'team', label: 'Team', hint: 'People, roles and who handles what.', basic: false },
  { key: 'note', label: 'Anything else', hint: 'Anything the agents should know that does not fit above.', basic: false },
]

type Shape = { title: string | null; titlePlaceholder: string; textLabel: string; textPlaceholder: string; price: boolean; addLabel: string }
const SHAPES: Record<string, Shape> = {
  service: { title: 'Name', titlePlaceholder: 'e.g. Drain clearing', textLabel: 'Details', textPlaceholder: 'What is included, how long it takes, any conditions', price: true, addLabel: 'Add service or product' },
  policy: { title: 'Policy', titlePlaceholder: 'e.g. Refunds', textLabel: 'Details', textPlaceholder: 'e.g. Full refund within 30 days if you are not happy', price: false, addLabel: 'Add policy' },
  faq: { title: 'Question', titlePlaceholder: 'e.g. Are you licensed and insured?', textLabel: 'Answer', textPlaceholder: 'The answer you want customers to get', price: false, addLabel: 'Add FAQ' },
  team: { title: 'Name', titlePlaceholder: 'e.g. Maria Lopez', textLabel: 'Role and notes', textPlaceholder: 'e.g. Owner. Handles quotes and anything over $1,000.', price: false, addLabel: 'Add person' },
  note: { title: null, titlePlaceholder: '', textLabel: 'Note', textPlaceholder: 'e.g. We close early before holidays. Never promise same-day service on Fridays.', price: false, addLabel: 'Add note' },
}

function FieldEditor({ f, value, needed, post, busy }: { f: BrainField; value: string; needed: boolean; post: (path: string, body: unknown) => Promise<boolean>; busy: boolean }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const dirty = text.trim() !== value.trim()
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{f.label}</span>
        {needed ? <Pill tone="warning">Needed</Pill> : null}
      </div>
      <Textarea rows={f.key === 'business_name' ? 1 : 3} value={text} placeholder={f.hint} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={busy || !dirty} onClick={() => void post(`field/${f.key}`, { value: text })}>
          <Check className="size-4" /> Save
        </Button>
        {needed && !dirty ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void post(`skip/${f.key}`, {})}>
            Doesn&apos;t apply
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function ListSection({ f, items, needed, post, busy, nameOf }: { f: BrainField; items: BrainEntry[]; needed: boolean; post: (path: string, body: unknown) => Promise<boolean>; busy: boolean; nameOf: (id?: string | null) => string | undefined }) {
  const shape = SHAPES[f.key] ?? SHAPES.note
  const blank = { title: '', text: '', price: '' }
  const [draft, setDraft] = useState(blank)
  const [editing, setEditing] = useState<string | null>(null)
  const [edit, setEdit] = useState(blank)
  const canSave = (d: typeof blank) => (shape.title ? Boolean(d.title.trim() || d.text.trim()) : Boolean(d.text.trim()))
  const body = (d: typeof blank) => ({ ...d, text: d.text.trim() || d.title.trim(), category: f.key })

  const form = (d: typeof blank, set: (v: typeof blank) => void) => (
    <div className="flex flex-col gap-2">
      {shape.title ? (
        <div className={shape.price ? 'grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_180px]' : ''}>
          <Input placeholder={shape.titlePlaceholder} value={d.title} onChange={(e) => set({ ...d, title: e.target.value })} />
          {shape.price ? <Input placeholder="Price, e.g. $150 or from $1,200" value={d.price} onChange={(e) => set({ ...d, price: e.target.value })} /> : null}
        </div>
      ) : null}
      <Textarea rows={3} placeholder={shape.textPlaceholder} value={d.text} onChange={(e) => set({ ...d, text: e.target.value })} />
    </div>
  )

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          {f.label} <span className="text-xs font-normal text-muted-foreground">{items.length}</span>
          {needed ? <Pill tone="warning">Needed</Pill> : null}
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">{f.hint}</p>
        {items.length ? (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {items.map((b) => (
              <OpsCard key={b.id} className="flex flex-col gap-2">
                {editing === b.id ? (
                  <>
                    {form(edit, setEdit)}
                    <div className="flex gap-2">
                      <Button size="sm" disabled={busy || !canSave(edit)} onClick={() => void post(b.id, body(edit)).then((ok) => ok && setEditing(null))}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {b.title || b.price ? (
                          <p className="font-semibold">
                            {b.title}
                            {b.price ? <span className="ml-2 font-normal text-muted-foreground">{b.price}</span> : null}
                          </p>
                        ) : null}
                        <p className="text-sm whitespace-pre-wrap">{b.text}</p>
                      </div>
                      <div className="flex shrink-0">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Edit"
                          onClick={() => {
                            setEditing(b.id)
                            setEdit({ title: b.title ?? '', text: b.text, price: b.price ?? '' })
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={() => window.confirm('Remove this? No agent will know it anymore.') && void post(`${b.id}/delete`, {})}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-auto text-xs text-muted-foreground">
                      {b.source_agent ? `Saved by ${nameOf(b.source_agent) ?? 'an agent'} from chat` : b.via === 'ui' ? 'Added by you' : 'Saved from chat'} · {when(b.updated_at)}
                    </p>
                  </>
                )}
              </OpsCard>
            ))}
          </div>
        ) : null}
        {form(draft, setDraft)}
        <div className="flex items-center gap-2">
          <Button className="self-start" size="sm" disabled={busy || !canSave(draft)} onClick={() => void post('', body(draft)).then((ok) => ok && setDraft(blank))}>
            <Plus className="size-4" /> {shape.addLabel}
          </Button>
          {needed && !items.length && !draft.text && !draft.title ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void post(`skip/${f.key}`, {})}>
              Doesn&apos;t apply
            </Button>
          ) : null}
        </div>
      </div>
    </Panel>
  )
}

export function BrainPage() {
  const brain = usePolled<BrainDoc>(gbUrl('brain'), 30_000)
  const agents = useAgents()
  const nameOf = (id?: string | null) => agents.data?.items.find((a) => a.id === id)?.name
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const items = brain.data?.items ?? []
  const scalars = brain.data?.schema?.scalars ?? FALLBACK_SCALARS
  const lists = brain.data?.schema?.lists ?? FALLBACK_LISTS
  const missing = new Set(brain.data?.missing ?? [])
  const section = (b: BrainEntry) => b.section ?? 'note'
  const valueOf = (key: string) => items.filter((b) => section(b) === key).map((b) => b.text).join('\n')
  const basics = [...scalars, ...lists].filter((f) => f.basic)
  const done = brain.data ? basics.filter((f) => !missing.has(f.key)).length : null

  /** path '' = add, '<id>' = edit, '<id>/delete', 'field/<key>', 'skip/<key>' (all under brain/). */
  async function post(path: string, body: unknown) {
    setBusy(true)
    setError(null)
    try {
      // ecom-audit3: paths are relative to brain/ ('field/<key>', not 'brain/field/<key>', which the runner 404s)
      await gbPost(path ? `brain/${path}` : 'brain', body)
      brain.reload()
      return true
    } catch (e) {
      console.warn('[brain] save failed', path, e)
      setError(e instanceof Error ? e.message : 'That did not work.')
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <OpsPage
      icon={BookOpen}
      title="Business brain"
      description="Everything your agents know about your business: who you are, hours, services and prices, policies, FAQs, your team, and anything else. Your phone agent answers callers from it too, instantly, with no lookup. Fill it in here, or just tell any agent in chat and it saves it for the whole team."
      stats={
      <KpiGrid cols={3}>
        <Kpi label="Basics filled in" value={done == null ? '—' : `${done} of ${basics.length}`} icon={BookOpen} />
        <Kpi label="Things saved" value={brain.data ? items.length : '—'} />
        <Kpi label="Last updated" value={items.length ? when(Math.max(...items.map((b) => b.updated_at))) : '—'} />
      </KpiGrid>
      }
    >
      <p className="text-xs text-muted-foreground">
        Standing instructions such as &quot;always reply in Spanish&quot; or &quot;never ask me to ..., just do it&quot; live on the{' '}
        <Link href="/app/agent-lab/rules" className="text-primary hover:underline">
          Rules
        </Link>{' '}
        page.
      </p>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {brain.loading && !brain.data ? (
        <OpsLoading />
      ) : brain.error && !brain.data ? (
        <OpsError message="The business brain isn't available right now." onRetry={brain.reload} />
      ) : (
        <>
          <Panel title="About the business">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {scalars.map((f) => (
                <FieldEditor key={f.key} f={f} value={valueOf(f.key)} needed={missing.has(f.key)} post={post} busy={busy} />
              ))}
            </div>
          </Panel>
          {lists.map((f) => (
            <ListSection key={f.key} f={f} items={items.filter((b) => section(b) === f.key)} needed={missing.has(f.key)} post={post} busy={busy} nameOf={nameOf} />
          ))}
        </>
      )}
    </OpsPage>
  )
}
