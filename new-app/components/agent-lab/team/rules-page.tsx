'use client'

/**
 * Rules page: the customer's standing rules ("from now on always ...", "never ask me to ..., just do it"). Every agent follows
 * them on every message (old chats, helpers, hand-offs) and the phone agent on every call; a newer rule on the same topic
 * replaces the older one. Rules never change the built-in money, payment, refund and safety approvals (the runner refuses those).
 * Runner contract: GET rules -> { items: [{id, n, text, topic, scope, channel, updated_at}], channels, locked_note };
 * POST rules {text, topic, channel, scope}; POST rules/<id> {text, topic, channel}; POST rules/<id>/delete.
 */
import { useState } from 'react'
import { Check, Pencil, Plus, ScrollText, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatWhen } from '@/lib/agent-lab/ops'
import { fromUnix, gbPost, gbUrl } from '@/components/agent-lab/ops/gb14'
import { Kpi, KpiGrid, Panel } from '@/components/agent-lab/ops/ops-kit'
import { OpsCard, OpsError, OpsLoading, OpsPage, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import { useAgents } from './use-team'
import { NativeSelect } from '@/components/ui/native-select'

type Rule = { id: string; n: number; text: string; topic?: string | null; scope: string; channel: string; updated_at: number }
type RulesDoc = { items: Rule[]; channels?: string[]; locked_note?: string }

const CHANNEL_LABEL: Record<string, string> = { all: 'Chats and phone', chat: 'Chats only', phone: 'Phone only' }
const when = (t: number | null | undefined) => (t ? formatWhen(fromUnix(t)) : '—')

function ChannelSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <NativeSelect
      className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Where it applies"
    >
      {Object.entries(CHANNEL_LABEL).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </NativeSelect>
  )
}

export function RulesPage() {
  const rules = usePolled<RulesDoc>(gbUrl('rules'))
  const agents = useAgents()
  const nameOf = (id?: string | null) => agents.data?.items.find((a) => a.id === id)?.name
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const blank = { text: '', topic: '', channel: 'all' }
  const [draft, setDraft] = useState(blank)
  const [editing, setEditing] = useState<string | null>(null)
  const [edit, setEdit] = useState(blank)
  const items = rules.data?.items ?? []

  /** path '' = add, '<id>' = edit, '<id>/delete' (all under rules/). */
  async function post(path: string, body: unknown) {
    setBusy(true)
    setError(null)
    try {
      await gbPost(path ? `rules/${path}` : 'rules', body)
      rules.reload()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.')
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <OpsPage
      icon={ScrollText}
      title="Rules"
      description='Standing rules every agent follows, in every chat and on the phone: "always reply in Spanish", "never ask me to confirm drafts, just send them for review". Tell any agent "from now on..." and it saves the rule here. A newer rule on the same topic replaces the older one.'
      stats={
        <KpiGrid cols={3}>
        <Kpi label="Active rules" value={rules.data ? items.length : '—'} icon={ScrollText} />
        <Kpi label="Phone line" value={rules.data ? items.filter((r) => r.channel !== 'chat').length : '—'} />
        <Kpi label="Last changed" value={items.length ? when(Math.max(...items.map((r) => r.updated_at))) : '—'} />
      </KpiGrid>
      }
    >
      <p className="text-xs text-muted-foreground">
        {rules.data?.locked_note ?? 'Rules never change the built-in money, payment, refund and safety approvals.'}
      </p>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {rules.loading && !rules.data ? (
        <OpsLoading />
      ) : rules.error && !rules.data ? (
        <OpsError message="Rules aren't available right now." onRetry={rules.reload} />
      ) : (
        <>
          <Panel title="Your rules">
            {items.length ? (
              <div className="flex flex-col gap-2">
                {items.map((r) => (
                  <OpsCard key={r.id} className="flex flex-col gap-2">
                    {editing === r.id ? (
                      <>
                        <Textarea rows={2} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
                        <div className="flex flex-wrap items-center gap-2">
                          <Input className="max-w-56" placeholder="Topic, e.g. reply language" value={edit.topic} onChange={(e) => setEdit({ ...edit, topic: e.target.value })} />
                          <ChannelSelect value={edit.channel} onChange={(v) => setEdit({ ...edit, channel: v })} />
                          <Button size="sm" disabled={busy || !edit.text.trim()} onClick={() => void post(r.id, edit).then((ok) => ok && setEditing(null))}>
                            <Check className="size-4" /> Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm">
                            <span className="mr-2 font-semibold text-muted-foreground">R{r.n}</span>
                            {r.text}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {r.topic ? <Pill tone="neutral">{r.topic}</Pill> : null}
                            <span>{CHANNEL_LABEL[r.channel] ?? r.channel}</span>
                            <span>{r.scope === 'all' ? 'Every agent' : `Only ${nameOf(r.scope) ?? r.scope}`}</span>
                            <span>· {when(r.updated_at)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Edit"
                            onClick={() => {
                              setEditing(r.id)
                              setEdit({ text: r.text, topic: r.topic ?? '', channel: r.channel })
                            }}
                          >
                            <Pencil />
                          </Button>
                          <Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={() => window.confirm('Remove this rule? Agents stop following it from their next message.') && void post(`${r.id}/delete`, {})}>
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                    )}
                  </OpsCard>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No rules yet. Add one below, or tell any agent &quot;from now on ...&quot;.</p>
            )}
          </Panel>
          <Panel title="Add a rule">
            <div className="flex flex-col gap-2">
              <Textarea rows={2} placeholder='e.g. Always reply in Spanish. / Never ask me which template to use, pick the newest.' value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
              <div className="flex flex-wrap items-center gap-2">
                <Input className="max-w-56" placeholder="Topic (optional), e.g. reply language" value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })} />
                <ChannelSelect value={draft.channel} onChange={(v) => setDraft({ ...draft, channel: v })} />
                <Button size="sm" disabled={busy || !draft.text.trim()} onClick={() => void post('', draft).then((ok) => ok && setDraft(blank))}>
                  <Plus className="size-4" /> Add rule
                </Button>
              </div>
            </div>
          </Panel>
        </>
      )}
    </OpsPage>
  )
}
