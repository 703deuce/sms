import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { AppShell } from '@/components/shell/app-shell'

export default async function UnifiedPublicAppLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const defaultSidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false'

  return (
    <Suspense>
      <AppShell defaultSidebarOpen={defaultSidebarOpen}>
        {children}
      </AppShell>
    </Suspense>
  )
}
