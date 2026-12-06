import { redirect } from 'next/navigation'

// The old Calls page is part of Call tracking now: one call area.
export const dynamic = 'force-dynamic'

export default function Page() {
  redirect('/app/agent-lab/call-tracking/calls')
}
