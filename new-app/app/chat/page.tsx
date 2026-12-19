import type { Metadata } from 'next'
import { FreeChatShell } from '@/components/free-chat/free-chat-shell'
import { siteOrigin } from '@/components/marketing/links'
import { getAuthenticatedUserId } from '@/lib/server/auth/session'

const title = 'Transovo AI — Free Search-Backed Chat'
const description =
  'Ask anything and get fast, cited answers powered by live web search — free on transovo.ai. Upgrade anytime to Transovo Agent, Builder, and Images.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: `${siteOrigin}/chat` },
  openGraph: {
    title,
    description,
    url: `${siteOrigin}/chat`,
    siteName: 'Transovo',
    type: 'website',
  },
}

export default async function FreeChatPage() {
  const userId = await getAuthenticatedUserId().catch(() => null)
  return <FreeChatShell userScope={userId ?? 'guest'} />
}
