'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { featuresAllUnlocked } from '@/lib/billing/entitlements'

type ClipsWorkspaceState = {
  workspaceName: string
  testMode: boolean
}

const ClipsWorkspaceCtx = createContext<ClipsWorkspaceState>({
  workspaceName: 'Workspace',
  testMode: true,
})

/** Fired after the business name is saved (Settings > Business, Invoices settings) so the header updates at once. */
const NAME_EVENT = 'transovo:workspace-name'

export function announceWorkspaceName(name: string) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<string>(NAME_EVENT, { detail: name }))
}

/**
 * D-01 (page fix plan, Dec 9): the header always said "Workspace" because nothing ever passed the business name in.
 * The business name lives in the billing settings (business_name), the same record Settings > Business and the
 * Invoices settings page read and write, so the header reads it from there. "Workspace" is only the fallback when
 * no name is saved or the settings cannot be read.
 */
export function ClipsWorkspaceProvider({
  children,
  workspaceName,
}: {
  children: React.ReactNode
  workspaceName?: string
}) {
  const [businessName, setBusinessName] = useState<string | null>(null)
  useEffect(() => {
    if (workspaceName) return
    let alive = true
    fetch('/api/agent-lab/billing/settings', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { settings?: { business_name?: string | null } } | null) => {
        const n = d?.settings?.business_name?.trim()
        if (alive && n) setBusinessName(n)
      })
      .catch(() => {})
    const onName = (e: Event) => {
      const n = (e as CustomEvent<string>).detail?.trim()
      setBusinessName(n || null)
    }
    window.addEventListener(NAME_EVENT, onName)
    return () => {
      alive = false
      window.removeEventListener(NAME_EVENT, onName)
    }
  }, [workspaceName])
  const value = { workspaceName: workspaceName || businessName || 'Workspace', testMode: featuresAllUnlocked() }
  return <ClipsWorkspaceCtx.Provider value={value}>{children}</ClipsWorkspaceCtx.Provider>
}

export function useClipsWorkspace() {
  return useContext(ClipsWorkspaceCtx)
}
