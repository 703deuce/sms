'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, Bot, Building2, CheckSquare, ChevronDown, ChevronRight, CircleDollarSign, Mail, Merge, MessageSquareText, Phone, PhoneOutgoing, Plus, UserX } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { EmailDrawer, LogCallDrawer, MergeDrawer, TextDrawer } from './contact-actions'
import { Button, buttonVariants } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { useSmsEvents } from '@/components/agent-lab/sms/api'
import { daysSince, fullTime, LIFECYCLE_LABEL, money, prettyPhone, relTime, contactLabel } from '@/lib/customers/format'
import type { ContactDetail, Pipeline } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { EditableRow, type EditKind } from './editable'
import { NewDealDrawer, NewTaskDrawer } from './forms'
import { RequestPaymentButton } from '@/components/agent-lab/payments/request-sheet'
import { TaskRow } from './task-row'
import { inTab, NoteComposer, Timeline, type TimelineFilter } from './timeline'
import { Avatar, CrmPage, Empty, ErrorLine, LifecyclePill, Segmented, Tag } from './ui'
import { ExternalPanel, ScorePanel } from './score-panel'
import { SequencePicker } from './sequence-picker'

type Tab = TimelineFilter

export function ContactRecord({ id }: { id: string }) {
  const { data, error, loading, reload } = useCrm<ContactDetail>(`contacts/${id}`)
  const pipes = useCrm<{ items: Pipeline[] }>('pipelines', ['deal'])
  const [tab, setTab] = useState<Tab>('all')
  // The CRM stream carries no text-message events, so the Texts count and thread went stale until a reload. Refresh on SMS events.
  useSmsEvents((e) => { if (e.type === 'message' || e.type === 'conversation') reload() })
  const [dealOpen, setDealOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const [act, setAct] = useState<null | 'text' | 'email' | 'call' | 'merge'>(null)
  const [archiveOpen, setArchiveOpen] = useState(false)

  if (loading && !data) {
    return (
      <CrmPage>
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="mt-6 flex items-center gap-4">
          <div className="size-14 animate-pulse rounded-full bg-muted" />
          <div className="h-6 w-56 animate-pulse rounded bg-muted" />
        </div>
      </CrmPage>
    )
  }
  if (error || !data) {
    return (
      <CrmPage>
        <BackLink />
        {error?.includes('not found') ? (
          <Empty icon={UserX} title="This contact doesn't exist" body="It may have been merged, or the link is wrong." />
        ) : (
          <div className="mt-6">
            <ErrorLine message={error ?? 'Could not load this contact.'} onRetry={reload} />
          </div>
        )}
      </CrmPage>
    )
  }

  const c = data.contact
  const save = (field: string) => async (v: string) => {
    await crm(`contacts/${c.id}`, { method: 'PATCH', body: { [field]: v } })
  }
  const saveCustom = (key: string) => async (v: string) => {
    await crm(`contacts/${c.id}`, { method: 'PATCH', body: { custom: { [key]: v } } })
  }
  const openDeals = data.deals.filter((d) => d.status === 'open')
  const openTasks = data.tasks.filter((t) => !t.done_at)
  const counts = {
    sms: data.timeline.filter((t) => inTab(t, 'sms')).length,
    call: data.timeline.filter((t) => inTab(t, 'call')).length,
    note: data.timeline.filter((t) => inTab(t, 'note')).length,
    email: data.timeline.filter((t) => inTab(t, 'email')).length,
  }
  const pipeline = pipes.data?.items[0] ?? null
  const doArchive = async () => {
    try {
      await crm(`contacts/${c.id}/archive`, { method: 'POST', body: { archived: !c.archived_at } })
      toast.success(c.archived_at ? 'Contact restored' : 'Contact archived')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update this contact')
    }
  }

  return (
    <CrmPage>
      <BackLink name={contactLabel(c)} />

      {/* Header: name, key facts and primary actions together (Attio record pattern). */}
      <header className="mt-5 flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={c.name} seed={c.id} size={56} />
          <div className="min-w-0">
            <h1 className="truncate text-page-title tracking-tight">{contactLabel(c)}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-muted-foreground">
              <LifecyclePill value={c.lifecycle} />
              {c.company_id ? (
                <Link href={`/app/agent-lab/companies/${c.company_id}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                  <Building2 className="size-3.5" />
                  {c.company_name}
                </Link>
              ) : null}
              {c.phone ? <span className="tabular-nums">{prettyPhone(c.phone)}</span> : c.email ? <span>{c.email}</span> : null}
              {c.opted_out ? <span className="font-medium text-destructive">Opted out of texts</span> : null}
              {c.archived_at ? <span className="font-medium text-warning">Archived</span> : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setAct('text')} disabled={c.opted_out || !c.phone} title={!c.phone ? 'No phone number on this contact. Add one to text.' : c.opted_out ? 'Opted out of texts' : undefined}>
            <MessageSquareText className="size-4" />
            Text
          </Button>
          <Button variant="outline" onClick={() => setAct('email')} title={c.email ? `Email ${c.email}` : 'Add an email address first'}>
            <Mail className="size-4" />
            Email
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              <Phone className="size-4" />
              Call
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                {c.phone ? (
                  <DropdownMenuItem render={<a href={`tel:${c.phone}`} />}>
                    <Phone className="size-3.5" />
                    Call {prettyPhone(c.phone)}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => setAct('call')}>
                  <PhoneOutgoing className="size-3.5" />
                  Log a call
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={() => setDealOpen(true)}>
            <CircleDollarSign className="size-4" />
            Add deal
          </Button>
          <Button variant="outline" onClick={() => setTaskOpen(true)}>
            <CheckSquare className="size-4" />
            Add task
          </Button>
          <SequencePicker contactId={c.id} contactName={c.name} onEnrolled={reload} />
          <RequestPaymentButton size="default" contact={{ id: c.id, name: c.name, phone: c.phone, email: c.email }} label="Request payment" />
          <Button variant="ghost" size="icon" aria-label="Merge a duplicate" title="Merge a duplicate" onClick={() => setAct('merge')}>
            <Merge className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={c.archived_at ? 'Restore contact' : 'Archive contact'}
            title={c.archived_at ? 'Restore' : 'Archive'}
            onClick={() => {
              if (c.archived_at) void doArchive()
              else setArchiveOpen(true)
            }}
          >
            {c.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
          </Button>
        </div>
      </header>

      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 border-t border-border pt-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_280px]">
        {/* Left: attributes */}
        <aside className="min-w-0">
          <SectionTitle>Details</SectionTitle>
          <dl className="mt-1">
            <EditableRow label="First name" value={c.first_name ?? ''} onSave={save('first_name')} />
            <EditableRow label="Last name" value={c.last_name ?? ''} onSave={save('last_name')} />
            <EditableRow label="Phone" kind="tel" value={c.phone} display={c.phone ? prettyPhone(c.phone) : undefined} onSave={save('phone')} />
            <EditableRow label="Email" kind="email" value={c.email ?? ''} onSave={save('email')} />
            <EditableRow label="Company" value={c.company_name ?? ''} onSave={save('company')} />
            <EditableRow label="Job title" value={c.title ?? ''} onSave={save('title')} />
            <EditableRow
              label="Stage"
              kind="select"
              value={c.lifecycle}
              display={<LifecyclePill value={c.lifecycle} />}
              options={Object.entries(LIFECYCLE_LABEL).map(([value, label]) => ({ value, label }))}
              onSave={save('lifecycle')}
            />
            <EditableRow
              label="Owner"
              kind="select"
              value={c.owner ?? 'owner'}
              display={c.owner === 'agent' ? <span className="inline-flex items-center gap-1.5 text-primary"><Bot className="size-3.5" />Agent</span> : 'You'}
              options={[
                { value: 'owner', label: 'You' },
                { value: 'agent', label: 'Agent' },
              ]}
              onSave={save('owner')}
            />
            <EditableRow label="Lead source" value={c.lead_source ?? ''} onSave={save('lead_source')} />
            <EditableRow
              label="Tags"
              value={c.tags.join(', ')}
              display={
                <span className="flex flex-wrap gap-1">
                  {c.tags.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </span>
              }
              onSave={async (v) => {
                await crm(`contacts/${c.id}`, { method: 'PATCH', body: { tags: v.split(',').map((t) => t.trim()).filter(Boolean) } })
              }}
            />
            <EditableRow label="Address" value={c.address ?? ''} onSave={save('address')} />
            <EditableRow label="City" value={c.city ?? ''} onSave={save('city')} />
            <EditableRow label="State" value={c.state ?? ''} onSave={save('state')} />
          </dl>

          {data.fields.length ? (
            <>
              <SectionTitle className="mt-6">Custom fields</SectionTitle>
              <dl className="mt-1">
                {data.fields.map((f) => {
                  const raw = c.custom?.[f.key]
                  const value = raw === undefined || raw === null ? '' : String(raw)
                  const kind: EditKind = f.type === 'select' ? 'select' : f.type === 'checkbox' ? 'checkbox' : f.type === 'date' ? 'date' : f.type === 'number' || f.type === 'currency' ? 'number' : f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : f.type === 'url' ? 'url' : 'text'
                  return <EditableRow key={f.id} label={f.label} kind={kind} value={value} options={f.options.map((o) => ({ value: o, label: o }))} onSave={saveCustom(f.key)} />
                })}
              </dl>
            </>
          ) : null}
          {data.lists?.length ? (
            <>
              <SectionTitle className="mt-6">Lists</SectionTitle>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {data.lists.map((l) => (
                  <Link key={l.id} href="/app/agent-lab/contacts/lists" className="hover:opacity-80">
                    <Tag>{l.name}</Tag>
                  </Link>
                ))}
              </div>
            </>
          ) : null}
          <Link href="/app/agent-lab/contacts/fields" className="mt-3 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-primary">
            <Plus className="size-3.5" />
            Add a field
          </Link>

          <div className="mt-6 border-t border-border pt-4 text-[12px] leading-relaxed text-muted-foreground">
            <p>Added {fullTime(c.created_at)}</p>
            {c.source_number ? <p>First contact on {prettyPhone(c.source_number)}</p> : null}
            <p>Shared with SMS: texts to this number show here automatically.</p>
          </div>
        </aside>

        {/* Centre: activity */}
        <main className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle>Activity</SectionTitle>
            <Segmented
              label="Filter activity"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'all', label: 'All' },
                { value: 'sms', label: 'Texts', count: counts.sms },
                { value: 'call', label: 'Calls', count: counts.call },
                { value: 'email', label: 'Emails', count: counts.email },
                { value: 'note', label: 'Notes', count: counts.note },
              ]}
            />
          </div>
          <div className="mt-4">
            <NoteComposer target={{ contact_id: c.id }} />
          </div>
          <div className="mt-7">
            <Timeline items={data.timeline} filter={tab} />
          </div>
        </main>

        {/* Right rail: related records */}
        <aside className="min-w-0 lg:col-span-2 xl:col-span-1">
          <ScorePanel contact={c} onScored={reload} />
          <div className="mt-8 flex items-center justify-between">
            <SectionTitle>Deals</SectionTitle>
            <button type="button" onClick={() => setDealOpen(true)} className="text-muted-foreground hover:text-primary" aria-label="Add deal">
              <Plus className="size-4" />
            </button>
          </div>
          {data.deals.length ? (
            <ul className="mt-2 divide-y divide-border">
              {data.deals.map((d) => (
                <li key={d.id}>
                  <Link href={`/app/agent-lab/deals?deal=${d.id}`} className="group flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium group-hover:text-primary">{d.name}</p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {d.stage_name}
                        {d.status === 'open' ? `, ${daysSince(d.stage_changed_at)} days in stage` : ''}
                      </p>
                    </div>
                    <span className={cn('text-[13.5px] tabular-nums', d.status === 'won' ? 'text-success' : d.status === 'lost' ? 'text-muted-foreground line-through' : 'text-foreground')}>
                      {money(d.amount_cents)}
                    </span>
                    <ChevronRight className="size-3.5 text-muted-foreground/50" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 py-3 text-[13px] text-muted-foreground">No deals yet.</p>
          )}
          {openDeals.length > 1 ? (
            <p className="mt-1 text-[12px] text-muted-foreground">
              {money(openDeals.reduce((s, d) => s + d.amount_cents, 0))} open across {openDeals.length} deals
            </p>
          ) : null}

          <div className="mt-8 flex items-center justify-between">
            <SectionTitle>Tasks</SectionTitle>
            <button type="button" onClick={() => setTaskOpen(true)} className="text-muted-foreground hover:text-primary" aria-label="Add task">
              <Plus className="size-4" />
            </button>
          </div>
          {openTasks.length ? (
            <div className="mt-1 divide-y divide-border">
              {openTasks.map((t) => (
                <TaskRow key={t.id} task={t} showContact={false} />
              ))}
            </div>
          ) : (
            <p className="mt-2 py-3 text-[13px] text-muted-foreground">Nothing to do for {c.first_name ?? 'this contact'}.</p>
          )}

          <div className="relative mt-8 overflow-hidden rounded-card border border-border bg-card p-4">
            <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-brand-gradient" />
            <p className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
              <Bot className="size-4 text-primary" />
              Your agent and {c.first_name ?? 'this contact'}
            </p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
              The agent sees every text, call and note here. Ask it in chat to text {c.first_name ?? 'them'}, move a deal, or add a follow-up, and it updates this record.
            </p>
            <p className="mt-2 text-[12px] text-muted-foreground">Last activity {relTime(c.last_activity_at)}</p>
          </div>
          <ExternalPanel contact={c} />
        </aside>
      </div>

      <NewDealDrawer open={dealOpen} onClose={() => setDealOpen(false)} pipeline={pipeline} contact={{ id: c.id, name: c.name }} />
      <NewTaskDrawer open={taskOpen} onClose={() => setTaskOpen(false)} contact={{ id: c.id, name: c.name }} />
      <TextDrawer contact={c} open={act === 'text'} onClose={() => setAct(null)} />
      <EmailDrawer contact={c} open={act === 'email'} onClose={() => setAct(null)} />
      <LogCallDrawer contact={c} open={act === 'call'} onClose={() => setAct(null)} />
      <MergeDrawer contact={c} open={act === 'merge'} onClose={() => setAct(null)} onMerged={reload} />
      <AlertDialog open={archiveOpen} onOpenChange={(o) => !o && setArchiveOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {c.name ?? 'this contact'}?</AlertDialogTitle>
            <AlertDialogDescription>Their texts and history are kept, and you can restore them any time.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setArchiveOpen(false); void doArchive() }}>Archive</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CrmPage>
  )
}

function BackLink({ name }: { name?: string | null }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <li>
          <Link href="/app/agent-lab/contacts" className="transition-colors hover:text-foreground">
            Contacts
          </Link>
        </li>
        {name ? (
          <li className="flex items-center gap-1">
            <ChevronRight className="size-3 opacity-60" aria-hidden />
            <span aria-current="page" className="font-medium text-foreground">
              {name}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  )
}

function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn('text-section-title font-semibold text-foreground', className)}>{children}</h3>
}
