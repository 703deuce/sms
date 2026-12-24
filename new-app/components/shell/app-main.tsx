'use client'
import { usePathname } from 'next/navigation'
import { isAgentChatRoute, isBuilderRoute, isClipEditRoute, isCodeRoute, isWorldRoute } from '@/lib/sidebar-nav'
export function AppMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? ''
  const immersive = isClipEditRoute(pathname)
  const fillHeight = immersive || isAgentChatRoute(pathname) || isCodeRoute(pathname) || isBuilderRoute(pathname) || isWorldRoute(pathname)
  // Agent Lab on a phone: every control at least 44px tall (Tony t874u: usable on a phone). Switches and checkboxes keep their own size.
  const agentPage = pathname === '/app' || pathname.startsWith('/app/agent-lab') || pathname.startsWith('/app/settings')
  const touch = agentPage
    ? ' max-md:[&_button:not([role=switch])]:min-h-11 max-md:[&_button:not([role=switch])]:min-w-11 max-md:[&_a.inline-flex]:min-h-11 max-md:[&_select]:min-h-11 max-md:[&_input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden])]:min-h-11'
    : ''
  return (
    <main
      id="main"
      data-immersive={immersive ? '' : undefined}
      data-fill-height={fillHeight ? '' : undefined}
      className={
        (immersive
          ? 'h-dvh min-h-0 overflow-hidden'
          : fillHeight
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'min-h-[calc(100dvh-3.5rem)]') + touch
      }
    >
      {children}
    </main>
  )
}
