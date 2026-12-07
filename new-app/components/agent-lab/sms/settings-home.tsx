'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Bell, ChevronRight, Hash, Inbox, MessageSquareOff, ShieldCheck } from 'lucide-react'
import { SettingsGroup, SettingsRow } from '@/components/app/settings-row'
import { smsApi } from './api'

/**
 * SMS Settings home (elevation pass, W11): the pages already existed —
 * Numbers, Inbox, Compliance — but there was no settings home grouping
 * them, so a user hunting for "Settings" found nothing. This surface only
 * groups and links to the canonical pages; it does not duplicate their
 * editors.
 *
 * Inbox-behaviour settings (office hours + after-hours auto-reply,
 * conversation auto-close, new-message alerts) have NO surface here on
 * purpose: the texting service's settings endpoint is only known to store
 * `default_from` (set on the Numbers page) — no office-hours, auto-close
 * or alert keys exist anywhere in the SMS client or API routes, so there
 * is nothing real to wire a control to yet. They are listed as
 * unavailable below rather than shown as toggles that would do nothing.
 */

function GoLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="inline-flex h-11 items-center gap-1 rounded-[var(--radius-control)] border border-border px-3 text-sm font-medium hover:bg-muted max-md:min-h-11"
    >
      Open <ChevronRight className="size-4" aria-hidden />
    </Link>
  )
}

export function SmsSettingsHome() {
  const [optOutSummary, setOptOutSummary] = useState<string | null>(null)
  useEffect(() => {
    // The one piece of compliance wording the service actually returns:
    // compliance.opt_out.summary, shown verbatim (read-only). The exact
    // STOP/HELP reply text customers receive is NOT returned by any SMS
    // endpoint, so it is not paraphrased or invented here.
    smsApi<any>('compliance')
      .then((d) => setOptOutSummary(typeof d?.opt_out?.summary === 'string' ? d.opt_out.summary : null))
      .catch(() => setOptOutSummary(null))
  }, [])

  return (
    <div className="flex flex-col gap-8">
      <SettingsGroup
        title="Numbers"
        description="Your texting numbers and which one new texts send from by default."
      >
        <SettingsRow
          label="Phone numbers"
          description="See every number on your account, set the default sending number, and check each number's provisioning and registration status."
        >
          <span className="flex items-center gap-2">
            <Hash className="size-4 text-muted-foreground" aria-hidden />
            <GoLink href="/app/agent-lab/phone-numbers" label="Open phone numbers" />
          </span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Inbox"
        description="How customer conversations behave in the Inbox."
      >
        <SettingsRow
          label="Conversations"
          description="Replies, delivery receipts and opt-outs arrive live in the three-pane Inbox."
        >
          <span className="flex items-center gap-2">
            <Inbox className="size-4 text-muted-foreground" aria-hidden />
            <GoLink href="/app/agent-lab/inbox" label="Open the Inbox" />
          </span>
        </SettingsRow>
        <SettingsRow
          label="Office hours, after-hours auto-reply, auto-close"
          description="Not available yet: the texting service doesn't store office hours, an after-hours auto-reply, or a conversation auto-close rule, so there is no setting to change here yet. A “New texter auto-reply” can be set up today as an automation instead."
        >
          <span className="text-sm text-muted-foreground">Unavailable</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Compliance messaging"
        description="The registration that lets your numbers text, and how opt-outs are handled."
      >
        <SettingsRow
          label="Carrier registrations"
          description="A2P 10DLC brand and campaigns, toll-free verification, submission status, and which numbers can text."
        >
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-muted-foreground" aria-hidden />
            <GoLink href="/app/agent-lab/compliance" label="Open compliance" />
          </span>
        </SettingsRow>
        <SettingsRow
          label="How STOP and START are handled"
          description={
            optOutSummary
              ? optOutSummary
              : 'Read from the compliance service on the Compliance page. The exact reply wording a customer receives for STOP or HELP is not returned by the texting service, so it isn’t shown here rather than paraphrased.'
          }
        >
          <MessageSquareOff className="size-4 text-muted-foreground" aria-hidden />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Alerts"
        description="Getting told when something needs you."
      >
        <SettingsRow
          label="New-message alerts"
          description="Not available yet: the texting service has no alert setting for new messages, so there is nothing to turn on here yet. New messages appear live in the Inbox as they arrive."
        >
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Bell className="size-4" aria-hidden /> Unavailable
          </span>
        </SettingsRow>
      </SettingsGroup>
    </div>
  )
}
