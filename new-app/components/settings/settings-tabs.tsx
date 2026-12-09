'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Panel } from '@/components/app/page-primitives'
import { StatusBadge } from '@/components/app/status'
import { TEAM } from '@/lib/data'
import { billing } from '@/lib/billing/client'
import { announceWorkspaceName } from '@/components/providers/clips-workspace-provider'
import Link from 'next/link'
import { featuresAllUnlocked } from '@/lib/billing/entitlements'
import { T2vVoicesSettings } from '@/components/t2v/t2v-voices-settings'
import { AgentVoicesSettings } from '@/components/settings/agent-voices'
import { isT2vFeatureEnabled } from '@/lib/features/t2v'

const TABS = [
  { value: 'business', label: 'Business' },
  { value: 'team', label: 'Team' },
  { value: 'billing', label: 'Billing & usage' },
  // The Voices tab always shows the GPT Live call voices; video narration voices join it when that feature is on.
  { value: 'voices', label: 'Voices' },
  { value: 'preferences', label: 'Preferences' },
  { value: 'notifications', label: 'Notifications' },
  { value: 'security', label: 'Security' },
] as const

const USAGE = [
  { label: 'Source minutes processed', used: 0, limit: 300, unit: 'min' },
  { label: 'Clips exported', used: 0, limit: 100, unit: 'clips' },
]

function BusinessProfileForm() {
  // P-NEW2: this page used to show hardcoded demo data ("Harbor & Pine Dental", Chicago) while the
  // real business lives in the billing settings. It now reads and writes the same billing settings
  // the Invoices settings page uses (GET/PATCH /v1/settings), so the two pages can never disagree.
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // U47-02: the save result stays next to the button (the toast alone was easy to miss).
  const [saveState, setSaveState] = useState<{ kind: 'saving' | 'saved' | 'error'; text: string } | null>(null)
  useEffect(() => {
    billing<{ settings: Record<string, string> }>('settings')
      .then((r) => {
        setName(r.settings.business_name || '')
        setEmail(r.settings.business_email || '')
        setPhone(r.settings.business_phone || '')
        setAddress(r.settings.business_address || '')
        setLoaded(true)
      })
      .catch((e: Error) => setErr(e.message))
  }, [])
  return (
    <Panel title="Business profile" description="Shown on exports and team invites.">
      {err ? <p className="mb-4 text-sm text-destructive">{err}</p> : null}
      {!loaded && !err ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <form
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault()
            setSaveState({ kind: 'saving', text: 'Saving…' })
            try {
              await billing('settings', { method: 'PATCH', body: { business_name: name, business_email: email, business_phone: phone, business_address: address } })
              announceWorkspaceName(name)
              toast.success('Business profile saved')
              setSaveState({ kind: 'saved', text: `Saved at ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` })
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Save failed'
              toast.error(msg)
              setSaveState({ kind: 'error', text: `Not saved: ${msg}` })
            }
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="biz-name">Business name</Label>
            <Input id="biz-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="biz-email">Email</Label>
            <Input id="biz-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="biz-phone">Phone</Label>
            <Input id="biz-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="biz-address">Address</Label>
              <Input id="biz-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-3 md:col-span-2">
            <Button type="submit" disabled={saveState?.kind === 'saving'}>Save profile</Button>
            {saveState ? (
              <span role="status" className={saveState.kind === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
                {saveState.text}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground md:col-span-2">
            The full business settings — documents, templates, taxes, catalog — live under{' '}
            <Link className="text-primary underline-offset-4 hover:underline" href="/app/agent-lab/invoices/settings">Invoices settings</Link>.
          </p>
        </form>
      )}
    </Panel>
  )
}

function ToggleRow({
  id,
  label,
  hint,
  defaultChecked,
}: {
  id: string
  label: string
  hint: string
  defaultChecked?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} defaultChecked={defaultChecked} />
    </div>
  )
}

export function SettingsTabs() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab')! : 'business'
  const testMode = featuresAllUnlocked()

  return (
    <Tabs value={tab} onValueChange={(v) => router.replace(`/app/settings?tab=${v}`, { scroll: false })} className="flex flex-col gap-6">
      <div className="overflow-x-auto">
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent value="business" className="flex flex-col gap-6">
        <BusinessProfileForm />
      </TabsContent>

      <TabsContent value="team">
        <Panel
          title="Team & permissions"
          bodyClassName="p-0"
          actions={
            <Button size="sm" onClick={() => toast.success('Invite sent')}>
              <UserPlus />
              Invite
            </Button>
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Name</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="pr-5">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {TEAM.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="pl-5 font-medium">{m.name}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{m.email}</TableCell>
                  <TableCell>{m.role}</TableCell>
                  <TableCell className="pr-5">
                    <StatusBadge tone={m.status === 'active' ? 'success' : 'warning'}>
                      {m.status === 'active' ? 'Active' : 'Invited'}
                    </StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      </TabsContent>

      <TabsContent value="voices" className="flex flex-col gap-6">
        <AgentVoicesSettings />
        {isT2vFeatureEnabled() ? <T2vVoicesSettings /> : null}
      </TabsContent>

      <TabsContent value="billing" className="flex flex-col gap-6">
        <Panel
          title={testMode ? 'Test mode' : 'Plan'}
          description={testMode ? 'All features unlocked — billing enforcement ships in M16.' : 'Usage and credits'}
          actions={<Button size="sm" variant="outline">Manage plan</Button>}
        >
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {USAGE.map((u) => {
              const ratio = u.limit ? u.used / u.limit : 0
              return (
                <li key={u.label} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">{u.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {u.used.toLocaleString()} / {u.limit.toLocaleString()} {u.unit}
                    </span>
                  </div>
                  <Progress value={ratio * 100} aria-label={`${u.label} usage`} />
                </li>
              )
            })}
          </ul>
        </Panel>
      </TabsContent>

      <TabsContent value="preferences">
        <Panel title="Clips defaults" bodyClassName="divide-y py-0">
          <ToggleRow id="pref-captions" label="Captions on by default" hint="New projects start with animated captions enabled." defaultChecked />
          <ToggleRow id="pref-follow" label="Speaker-follow layout" hint="Default 9:16 crop follows the active speaker." defaultChecked />
        </Panel>
      </TabsContent>

      <TabsContent value="notifications">
        <Panel title="Email notifications" bodyClassName="divide-y py-0">
          <ToggleRow id="n-ready" label="Clips are ready" hint="When processing finishes for a project." defaultChecked />
          <ToggleRow id="n-fail" label="Processing failed" hint="When a project fails and credits are refunded." defaultChecked />
          <ToggleRow id="n-digest" label="Weekly digest" hint="Summary of clips created and exported." />
        </Panel>
      </TabsContent>

      <TabsContent value="security">
        <Panel title="Security" bodyClassName="divide-y py-0">
          <ToggleRow id="s-2fa" label="Require two-factor authentication" hint="All team members must enable 2FA to sign in." />
          <div className="flex items-center justify-between gap-4 py-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Delete workspace</span>
              <p className="text-sm text-muted-foreground">Permanently deletes projects, uploads and exports.</p>
            </div>
            <Button variant="destructive" onClick={() => toast.error('Contact support to delete this workspace.')}>
              Delete
            </Button>
          </div>
        </Panel>
      </TabsContent>
    </Tabs>
  )
}
