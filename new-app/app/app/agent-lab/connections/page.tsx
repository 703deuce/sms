import { Plug } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { AgentHero } from '@/components/agent-lab/ops/agent-hero'
import { AgentLabConnections } from '@/components/agent-lab/agent-lab-connections'

export const metadata = { title: 'Connections' }

export default function AgentLabConnectionsPage() {
  return (
    <Page fluid>
      <AgentHero icon={Plug} title="Connections" description="Connect an app here and the agent can use it in chat. One-click apps open a sign-in tab; API-key apps ask for the key on this page." />
      <AgentLabConnections />
    </Page>
  )
}
