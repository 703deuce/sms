import { agentLabErrorResponse } from '@/lib/server/agent-lab'
import {
  createCustomerProject,
  listCustomerProjects,
  resolveProjectCustomer,
} from '@/lib/server/agent-lab-projects'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  const customer = resolveProjectCustomer(auth.principal)
  try {
    const projects = await listCustomerProjects(customer)
    return Response.json({ projects, customer })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

export async function POST(request: Request) {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return auth.response
  const customer = resolveProjectCustomer(auth.principal)
  let body: { title?: unknown; slug?: unknown; chat_id?: unknown } = {}
  try {
    body = (await request.json()) as { title?: unknown; slug?: unknown; chat_id?: unknown }
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title) {
    return Response.json({ error: 'Project title is required' }, { status: 400 })
  }
  const slug = typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim() : undefined
  const chatId = typeof body.chat_id === 'string' && body.chat_id.trim() ? body.chat_id.trim() : undefined
  try {
    const project = await createCustomerProject(customer, { title, slug, chat_id: chatId })
    return Response.json({ project }, { status: 201 })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
