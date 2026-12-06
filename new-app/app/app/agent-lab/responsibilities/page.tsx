import { redirect } from 'next/navigation'

export const metadata = { title: 'Responsibilities' }
export const dynamic = 'force-dynamic'

/** Responsibilities now live under Automations (one shared source, the runner's list). Old links land on that tab. */
export default function Page() {
  redirect('/app/agent-lab/automations?tab=responsibilities')
}
