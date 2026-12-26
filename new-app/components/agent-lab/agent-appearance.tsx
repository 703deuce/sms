'use client'

import { useEffect } from 'react'
import { useTheme } from 'next-themes'
import { applyTheme, readLocalPreferences, sanitizePreferences, type AgentPreferences } from '@/lib/agent-lab/preferences'

/** Keeps saved appearance applied across reloads and follows system changes when the customer chose that option. */
export function AgentAppearance() {
  const { theme, resolvedTheme } = useTheme()
  useEffect(() => {
    const apply = (p: Partial<AgentPreferences>) => {
      const root = document.documentElement
      if (p.compactMode !== undefined) root.setAttribute('data-agent-density', p.compactMode ? 'compact' : 'comfortable')
    }
    apply({ compactMode: true, ...readLocalPreferences() })
    const onChange = (e: Event) => apply(sanitizePreferences((e as CustomEvent).detail))
    window.addEventListener('transovo:preferences-changed', onChange)
    return () => {
      window.removeEventListener('transovo:preferences-changed', onChange)
      document.documentElement.removeAttribute('data-agent-density')
    }
  }, [])

  useEffect(() => {
    if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
    document.documentElement.setAttribute('data-theme', resolvedTheme === 'dark' ? 'dark' : 'light')
    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => { applyTheme('system', false) }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [theme, resolvedTheme])
  return null
}
