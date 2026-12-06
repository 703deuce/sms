import { Sparkles } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { AgentHero } from '@/components/agent-lab/ops/agent-hero'
import { AgentLabSkills } from '@/components/agent-lab/agent-lab-skills'

export const metadata = { title: 'Skills' }

export default function AgentLabSkillsPage() {
  return (
    <Page fluid>
      <AgentHero icon={Sparkles} title="Skills" description="Extend what your AI employees can do. Included skills come with Transovo; import your own from GitHub or a ZIP and choose which agents get them." />
      <AgentLabSkills />
    </Page>
  )
}
