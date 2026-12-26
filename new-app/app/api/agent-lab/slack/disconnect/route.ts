import { deleteInstallForCustomer, resolveSlackCustomer } from '@/lib/server/slack/store'

export const dynamic = 'force-dynamic'

async function handleDisconnect(request: Request) {
  const auth = await resolveSlackCustomer(request)
  if (!auth.ok) return auth.response

  const disconnected = await deleteInstallForCustomer(auth.customerId)
  return Response.json({ ok: true, disconnected })
}

export async function POST(request: Request) {
  return handleDisconnect(request)
}

export async function DELETE(request: Request) {
  return handleDisconnect(request)
}
