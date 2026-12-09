'use client'

/**
 * CRM Settings home (elevation pass): one grouped home for the CRM's setup —
 * Pipelines, Fields, Data tools, Defaults — instead of settings scattered
 * across drawers and pages (audit W11/W27). Each row links to the canonical
 * editor for that thing; nothing is duplicated here. Agent twin: the same
 * settings are reachable through the `crm` CLI (`crm stage …`, `crm settings`).
 * "What a new contact must have" is the one control that lives here in full:
 * the business's own contact field rules, settable here and through
 * `crm settings contacts`, and followed by the CRM and the agent alike.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowRight, Download, Upload } from 'lucide-react'
import { SettingsGroup, SettingsRow } from '@/components/app/settings-row'
import { buttonVariants } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { cn } from '@/lib/utils'
import { CrmFrame } from './ui'

type WonCfg = { text_enabled: boolean; text_message: string; task_enabled: boolean; task_title: string; agent_followup: boolean }

type FieldRulesCfg = { required: string[]; require_phone_or_email: boolean; identity: string[]; required_custom: string[] }
type CustomFieldOpt = { key: string; label: string; type: string; required: boolean }
type FieldRulesResp = { config: FieldRulesCfg; custom_fields: CustomFieldOpt[] }

function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      {label}
      <ArrowRight className="size-3.5" />
    </Link>
  )
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors', on ? 'bg-primary' : 'bg-muted-foreground/30', disabled && 'cursor-not-allowed opacity-50')}
    >
      <span className={cn('inline-block size-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  )
}

const FIELD_LABEL: Record<string, string> = { name: 'a name', phone: 'a phone number', email: 'an email address' }

function ContactFieldRules() {
  const q = useCrm<FieldRulesResp>('settings/contact-fields', ['settings'])
  const [cfg, setCfg] = useState<FieldRulesCfg | null>(null)
  useEffect(() => {
    if (q.data) setCfg(q.data.config)
  }, [q.data])

  async function save(patch: Partial<FieldRulesCfg>) {
    if (!cfg) return
    setCfg({ ...cfg, ...patch })
    try {
      const r = await crm<FieldRulesResp>('settings/contact-fields', { method: 'PATCH', body: patch })
      setCfg(r.config)
      toast.success('Contact rules saved')
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not save')
      void q.reload()
    }
  }

  if (!cfg) {
    return (
      <SettingsGroup title="What a new contact must have" description="Decide what someone needs before they can be added as a contact, and how your CRM spots the same person twice. Your agent follows these same rules.">
        <SettingsRow label="Loading…" description="Reading your contact rules.">
          <span className="h-5 w-9 animate-pulse rounded-full bg-muted" />
        </SettingsRow>
      </SettingsGroup>
    )
  }

  const required = new Set(cfg.required)
  const toggleRequired = (f: string, on: boolean) =>
    void save({ required: on ? [...cfg.required, f] : cfg.required.filter((x) => x !== f) })
  const identity = new Set(cfg.identity)
  const toggleIdentity = (f: string, on: boolean) =>
    void save({ identity: ['phone', 'email'].filter((x) => (x === f ? on : identity.has(x))) })
  const toggleCustom = (key: string, on: boolean) =>
    void save({ required_custom: on ? [...cfg.required_custom, key] : cfg.required_custom.filter((x) => x !== key) })

  const eitherCovered = required.has('phone') || required.has('email')
  const musts = [...cfg.required.map((f) => FIELD_LABEL[f]), ...(cfg.require_phone_or_email && !eitherCovered ? ['a phone or an email'] : [])]
  const customMusts = (q.data?.custom_fields ?? []).filter((f) => cfg.required_custom.includes(f.key)).map((f) => f.label)
  const summary =
    (musts.length || customMusts.length
      ? `A new contact must have ${[...musts, ...customMusts].join(', ')}. `
      : 'A new contact needs nothing in particular — a name on its own is enough. ') +
    (cfg.identity.length
      ? `An add with the same ${cfg.identity.map((f) => FIELD_LABEL[f].replace(/^an? /, '')).join(' or ')} is treated as that same person, not a duplicate.`
      : 'Every add creates a new contact, even if the phone or email matches someone already here.')

  return (
    <SettingsGroup title="What a new contact must have" description="Decide what someone needs before they can be added as a contact, and how your CRM spots the same person twice. Your agent follows these same rules.">
      <SettingsRow label="Name" description="The person's name.">
        <Switch on={required.has('name')} onChange={(v) => toggleRequired('name', v)} label="Name is required for a new contact" />
      </SettingsRow>
      <SettingsRow label="Phone number" description="A mobile or landline number. Turn this off if your business never collects numbers.">
        <Switch on={required.has('phone')} onChange={(v) => toggleRequired('phone', v)} label="Phone number is required for a new contact" />
      </SettingsRow>
      <SettingsRow label="Email address" description="Turn this off if your business never collects emails.">
        <Switch on={required.has('email')} onChange={(v) => toggleRequired('email', v)} label="Email address is required for a new contact" />
      </SettingsRow>
      <SettingsRow
        label="A phone or an email"
        description={eitherCovered ? 'Already covered — a phone or an email is required on its own above.' : 'Either one is enough. This is the classic rule most businesses start with.'}
      >
        <Switch on={cfg.require_phone_or_email} onChange={(v) => void save({ require_phone_or_email: v })} label="A phone or an email is enough for a new contact" disabled={eitherCovered} />
      </SettingsRow>
      <SettingsRow label="Match on phone" description="Adding someone with a number that's already here updates that contact instead of making a second one.">
        <Switch on={identity.has('phone')} onChange={(v) => toggleIdentity('phone', v)} label="Match a new contact to an existing one by phone" />
      </SettingsRow>
      <SettingsRow label="Match on email" description="Adding someone with an email that's already here updates that contact instead of making a second one.">
        <Switch on={identity.has('email')} onChange={(v) => toggleIdentity('email', v)} label="Match a new contact to an existing one by email" />
      </SettingsRow>
      {(q.data?.custom_fields ?? []).map((f) => (
        <SettingsRow key={f.key} label={f.label} description="Your own custom field — required on every new contact.">
          <Switch on={cfg.required_custom.includes(f.key)} onChange={(v) => toggleCustom(f.key, v)} label={`${f.label} is required for a new contact`} />
        </SettingsRow>
      ))}
      <SettingsRow label="Right now" description={summary}>
        <span className="text-meta text-muted-foreground">Applies to the CRM and your agent</span>
      </SettingsRow>
    </SettingsGroup>
  )
}

export function CrmSettingsPage() {
  const settings = useCrm<{ settings: { deal_won: WonCfg } }>('settings', ['settings'])
  const won = settings.data?.settings.deal_won
  const wonParts = won
    ? [won.text_enabled && 'texts the customer', won.task_enabled && 'creates a follow-up task', won.agent_followup && 'your agent follows up'].filter(Boolean)
    : []
  return (
    <CrmFrame title="CRM settings" subtitle="Pipelines, fields, data tools and defaults — each in its one home.">
      <div className="flex max-w-3xl flex-col gap-8">
        <SettingsGroup title="Pipelines & deals" description="How deals move, and what happens when one is won.">
          <SettingsRow label="Pipelines and stages" description="Stage names, colours, win chances and order — edited from the Deals board's Pipeline settings.">
            <OpenLink href="/app/agent-lab/deals" label="Open Deals" />
          </SettingsRow>
          <SettingsRow
            label="When a deal is won"
            description={
              settings.loading && !won
                ? 'Loading…'
                : wonParts.length
                  ? `Right now it ${wonParts.join(', ')}. Change it in Pipeline settings on the Deals board.`
                  : 'Nothing happens automatically yet. Turn on a text, a follow-up task or an agent follow-up in Pipeline settings.'
            }
          >
            <OpenLink href="/app/agent-lab/deals" label="Open Deals" />
          </SettingsRow>
        </SettingsGroup>

        <ContactFieldRules />

        <SettingsGroup title="Custom fields" description="The extra information you track on every record.">
          <SettingsRow label="Fields" description="Fields for contacts, companies and deals — they show on every record, can be edited inline, and your agent can read and fill them.">
            <OpenLink href="/app/agent-lab/contacts/fields" label="Open Fields" />
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup title="Data tools" description="Bring contacts in, or take them out.">
          {/* CR-57/CR-58: these used to only open Contacts. Import now opens the Import drawer there; Export downloads the CSV. */}
          <SettingsRow label="Import contacts" description="Bring in a spreadsheet and match its columns to your fields.">
            <Link href="/app/agent-lab/contacts?import=1" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')} data-testid="crm-import">
              <Upload className="size-3.5" />
              Import contacts
            </Link>
          </SettingsRow>
          <SettingsRow label="Export contacts" description="Download every contact as a CSV file. To export only some, filter on the Contacts page and use Export there.">
            <a href="/api/agent-lab/crm/contacts/export?view=all" download className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')} data-testid="crm-export">
              <Download className="size-3.5" />
              Export CSV
            </a>
          </SettingsRow>
        </SettingsGroup>
      </div>
    </CrmFrame>
  )
}
