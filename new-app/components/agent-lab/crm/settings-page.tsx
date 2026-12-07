'use client'

/**
 * CRM Settings home (elevation pass): one grouped home for the CRM's setup —
 * Pipelines, Fields, Data tools, Defaults — instead of settings scattered
 * across drawers and pages (audit W11/W27). Each row links to the canonical
 * editor for that thing; nothing is duplicated here. Agent twin: the same
 * settings are reachable through the `crm` CLI (`crm stage …`, `crm settings`).
 */
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { SettingsGroup, SettingsRow } from '@/components/app/settings-row'
import { buttonVariants } from '@/components/ui/button'
import { useCrm } from '@/lib/customers/client'
import { CrmFrame } from './ui'

type WonCfg = { text_enabled: boolean; text_message: string; task_enabled: boolean; task_title: string; agent_followup: boolean }

function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      {label}
      <ArrowRight className="size-3.5" />
    </Link>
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

        <SettingsGroup title="Custom fields" description="The extra information you track on every record.">
          <SettingsRow label="Fields" description="Fields for contacts, companies and deals — they show on every record, can be edited inline, and your agent can read and fill them.">
            <OpenLink href="/app/agent-lab/contacts/fields" label="Open Fields" />
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup title="Data tools" description="Bring contacts in, or take them out.">
          <SettingsRow label="Import contacts" description="The Import button on the Contacts page brings in a spreadsheet and matches it to your fields.">
            <OpenLink href="/app/agent-lab/contacts" label="Open Contacts" />
          </SettingsRow>
          <SettingsRow label="Export contacts" description="The Export button on the Contacts page downloads the contacts you're looking at, with the columns you've chosen.">
            <OpenLink href="/app/agent-lab/contacts" label="Open Contacts" />
          </SettingsRow>
        </SettingsGroup>
      </div>
    </CrmFrame>
  )
}
