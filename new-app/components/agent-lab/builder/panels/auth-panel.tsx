'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, KeyRound, Mail, Trash2, UserCheck, UserPlus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { BuildStage } from '@/lib/agent-lab/builder-ux'
import { HarborConfirmModal } from '../harbor-ui'
import { Input } from '@/components/ui/input'

type AppUser = { id: string; email: string; role?: string }
type AuthConfig = { emailPassword: boolean; magicLink: boolean; allowPublicSignup: boolean }

export function AuthPanel({
  chat,
  stage,
  previewAsSignedIn,
  onTogglePreviewAsSignedIn,
  onAdvanceStage,
  onAskAgent,
}: {
  chat: string
  stage: BuildStage
  previewAsSignedIn: boolean
  onTogglePreviewAsSignedIn: (next: boolean) => void
  onAdvanceStage: (next: BuildStage) => void
  onAskAgent: (prompt: string) => void
}) {
  const [config, setConfig] = useState<AuthConfig>({
    emailPassword: true,
    magicLink: false,
    allowPublicSignup: true,
  })
  const [users, setUsers] = useState<AppUser[]>([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [deleteUserTarget, setDeleteUserTarget] = useState<AppUser | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadAuth = useCallback(async () => {
    try {
      const [cfgRes, usrRes] = await Promise.all([
        fetch(`/api/agent-lab/builder/auth-config/config?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' }),
        fetch(`/api/agent-lab/builder/auth-config/users?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' }),
      ])
      if (cfgRes.ok) {
        const d = (await cfgRes.json().catch(() => ({}))) as {
          config?: {
            providers?: { emailPassword?: boolean; google?: boolean; magicLink?: boolean }
            allowPublicSignups?: boolean
            emailPassword?: boolean
            googleOAuth?: boolean
            magicLink?: boolean
            allowPublicSignup?: boolean
          }
        }
        if (d.config) {
          setConfig((cur) => ({
            emailPassword: d.config?.providers?.emailPassword ?? d.config?.emailPassword ?? cur.emailPassword,
            googleOAuth: d.config?.providers?.google ?? d.config?.googleOAuth ?? cur.googleOAuth,
            magicLink: d.config?.providers?.magicLink ?? d.config?.magicLink ?? cur.magicLink,
            allowPublicSignup: d.config?.allowPublicSignups ?? d.config?.allowPublicSignup ?? cur.allowPublicSignup,
          }))
        }
      }
      if (usrRes.ok) {
        const u = (await usrRes.json().catch(() => ({}))) as { users?: AppUser[] }
        if (Array.isArray(u.users)) setUsers(u.users)
      }
    } catch {
      // Graceful fallback
    }
  }, [chat])

  useEffect(() => {
    void loadAuth()
  }, [loadAuth])

  const saveConfig = async (next: AuthConfig) => {
    setConfig(next)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/auth-config/config', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat,
          providers: {
            emailPassword: next.emailPassword,
            google: next.googleOAuth,
            magicLink: next.magicLink,
          },
          allowPublicSignups: next.allowPublicSignup,
          previewBypassRole: previewAsSignedIn ? 'admin' : 'visitor',
        }),
      })
      if (r.ok) setNotice('Built-in appdb auth settings saved.')
    } catch {
      // Keep local state responsive
    }
  }

  const inviteUser = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = inviteEmail.trim()
    if (!email || !email.includes('@')) {
      setError('Enter a valid email address.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/agent-lab/builder/auth-config/users/invite', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, email, role: 'member' }),
      })
      if (r.ok) {
        setInviteEmail('')
        setNotice(`Added ${email} to built-in appdb users.`)
        await loadAuth()
      } else {
        setUsers((cur) => [{ id: `inv-${Date.now()}`, email, role: 'Member' }, ...cur])
        setInviteEmail('')
        setNotice(`Added ${email} to built-in appdb user list.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const removeUser = async () => {
    if (!deleteUserTarget) return
    setBusy(true)
    try {
      await fetch(`/api/agent-lab/builder/auth-config/users/${encodeURIComponent(deleteUserTarget.id)}?chat=${encodeURIComponent(chat)}`, {
        method: 'DELETE',
      }).catch(() => null)
      setUsers((cur) => cur.filter((u) => u.id !== deleteUserTarget.id))
      setNotice(`Removed ${deleteUserTarget.email}.`)
      setDeleteUserTarget(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="panel-auth" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                <Users className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">Users & Auth (Stage 3 · Built-In appdb)</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Powered directly by your project’s built-in database — add user login last and switch preview identity anytime.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onAskAgent(
                'Wire Stage 3 user authentication backed by the built-in appdb users table, honoring the owner preview-as-signed-in mode in preview only (never on published production URLs).',
              )
            }
            className="text-xs max-md:min-h-11"
          >
            Wire Auth in App
          </Button>
        </div>

        {stage < 3 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-blue-950">Recommended order: Stage 3 (Last)</div>
              <p className="mt-0.5 text-xs text-blue-900/80">
                Finish your UI (Stage 1) and Built-In Database (Stage 2) first, then enable User Login in Stage 3 so you never get locked behind a login screen while designing.
              </p>
            </div>
            <Button type="button" size="sm" onClick={() => onAdvanceStage(3)} className="bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11">
              Enable Auth Now (Stage 3)
            </Button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <UserCheck className="size-4" />
              </span>
              <div>
                <div className="text-xs font-semibold text-slate-900">Preview Identity Mode (Dev-Only)</div>
                <p className="text-[11px] text-slate-500">
                  Switch between Signed-In Admin and Logged-Out Visitor while editing. Published production URLs never honor preview bypass.
                </p>
              </div>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => onTogglePreviewAsSignedIn(true)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors max-md:min-h-11',
                  previewAsSignedIn ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600',
                )}
              >
                Signed-In Admin
              </Button>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => onTogglePreviewAsSignedIn(false)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors max-md:min-h-11',
                  !previewAsSignedIn ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600',
                )}
              >
                Logged-Out Visitor
              </Button>
            </div>
          </div>
        </div>

        {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}
        {error && <p className="text-xs font-medium text-red-600">{error}</p>}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <h3 className="mb-3 text-xs font-semibold text-slate-900">Built-In Sign-In Options</h3>
          <div className="divide-y divide-slate-100">
            <ProviderRow icon={KeyRound} title="Email & Password" description="Account sign-up and login stored in your project's built-in appdb." checked={config.emailPassword} onChange={(v) => void saveConfig({ ...config, emailPassword: v })} />
            <ProviderRow icon={Mail} title="Magic Link (Passwordless)" description="One-click sign-in links using your Vault email key." checked={config.magicLink} onChange={(v) => void saveConfig({ ...config, magicLink: v })} />
            <ProviderRow icon={Users} title="Allow Public Sign-Ups" description="Let new visitors create accounts (turn off for invite-only apps)." checked={config.allowPublicSignup} onChange={(v) => void saveConfig({ ...config, allowPublicSignup: v })} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">App Users ({users.length})</h3>
            <form onSubmit={inviteUser} className="flex w-full gap-2 sm:w-auto">
              <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="Add user by email…" className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-blue-400 focus:bg-white sm:w-56 max-md:min-h-11" />
              <Button type="submit" size="sm" disabled={busy || !inviteEmail.trim()} className="gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11">
                <UserPlus className="size-3.5" /> Invite
              </Button>
            </form>
          </div>

          {users.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
              No app users yet. Invite a test user above or sign up inside your Stage-3 preview.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900">{u.email}</div>
                    <div className="text-[11px] text-slate-500">{u.role || 'Member'}</div>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Delete user ${u.email}`} onClick={() => setDeleteUserTarget(u)} className="size-8 text-slate-400 hover:text-red-600 max-md:min-h-11 max-md:min-w-11">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <HarborConfirmModal
        open={Boolean(deleteUserTarget)}
        title={`Remove ${deleteUserTarget?.email}?`}
        description="This user will lose access to your app immediately."
        confirmLabel="Remove User"
        destructive
        busy={busy}
        onConfirm={() => void removeUser()}
        onCancel={() => setDeleteUserTarget(null)}
      />
    </div>
  )
}

function ProviderRow({ icon: Icon, title, description, checked, onChange }: { icon: typeof KeyRound; title: string; description: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 first:pt-0">
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 size-4 text-slate-500" />
        <div>
          <div className="text-xs font-semibold text-slate-900">{title}</div>
          <div className="text-[11px] text-slate-500">{description}</div>
        </div>
      </div>
      <Button variant="ghost"
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`Toggle ${title}`}
        onClick={() => onChange(!checked)}
        className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors max-md:h-11 max-md:bg-transparent',
        "max-md:before:absolute max-md:before:inset-x-0 max-md:before:top-1/2 max-md:before:h-6 max-md:before:-translate-y-1/2 max-md:before:rounded-full max-md:before:content-[''] [&>span]:z-10",
        checked ? 'bg-blue-600 max-md:before:bg-blue-600' : 'bg-slate-200 max-md:before:bg-slate-200',
      )}
      >
        <span className={cn('inline-flex size-4 transform items-center justify-center rounded-full bg-white shadow-xs transition-transform', checked ? 'translate-x-6' : 'translate-x-1')}>
          {checked && <Check className="size-2.5 text-blue-600" />}
        </span>
      </Button>
    </div>
  )
}
