import 'server-only'
import { AgentLabError } from '@/lib/server/agent-lab'
import { launcherWorkerJson } from '@/lib/server/agent-lab-workers'
import type { BuilderPrincipal } from '@/lib/server/builder-auth'

export type AgentLabProject = {
  project_id: string
  slug: string
  title: string
  chat_id: string | null
  work_dir: string
  memory_file: string
  created_at: string | number | null
  updated_at: string | number | null
}

const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/i

export function isValidProjectSlug(slug: string): boolean {
  return SLUG_RE.test(slug.trim())
}

export function resolveProjectCustomer(principal: BuilderPrincipal): string {
  return principal.isTestMode ? 'tony' : principal.customerKey
}

function normalizeProject(raw: unknown): AgentLabProject | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const slug = typeof r.slug === 'string' ? r.slug.trim() : ''
  const title = typeof r.title === 'string' ? r.title.trim() : slug
  if (!slug || !title) return null
  const projectId =
    typeof r.project_id === 'string' && r.project_id.trim() ? r.project_id.trim() : slug
  const chatId =
    typeof r.chat_id === 'string' && r.chat_id.trim() ? r.chat_id.trim() : null
  const workDir =
    typeof r.work_dir === 'string' && r.work_dir.trim() ? r.work_dir.trim() : `work/${slug}/`
  const memoryFile =
    typeof r.memory_file === 'string' && r.memory_file.trim()
      ? r.memory_file.trim()
      : `memory/projects/${slug}.md`
  const createdAt =
    typeof r.created_at === 'string' || typeof r.created_at === 'number' ? r.created_at : null
  const updatedAt =
    typeof r.updated_at === 'string' || typeof r.updated_at === 'number' ? r.updated_at : null
  return {
    project_id: projectId,
    slug,
    title,
    chat_id: chatId,
    work_dir: workDir,
    memory_file: memoryFile,
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

export async function listCustomerProjects(customer: string): Promise<AgentLabProject[]> {
  try {
    const res = await launcherWorkerJson<{ projects?: unknown[] } | unknown[]>(
      `/customers/${encodeURIComponent(customer)}/projects`,
      { method: 'GET', customer, timeoutMs: 12_000 },
    )
    const list = Array.isArray(res) ? res : Array.isArray(res?.projects) ? res.projects : []
    return list.map(normalizeProject).filter((p): p is AgentLabProject => p !== null)
  } catch (err) {
    // A brand-new customer with no projects directory yet returns 404 upstream; treat as empty list.
    if (err instanceof AgentLabError && err.status === 404) return []
    throw err
  }
}

export async function createCustomerProject(
  customer: string,
  input: { title: string; slug?: string; chat_id?: string },
): Promise<AgentLabProject> {
  const title = input.title.trim()
  if (!title) throw new AgentLabError('Project title is required', 400)
  if (title.length > 120) throw new AgentLabError('Project title is too long', 400)

  const body: Record<string, string> = { title }
  if (input.slug?.trim()) {
    if (!isValidProjectSlug(input.slug)) {
      throw new AgentLabError('Invalid project slug', 400)
    }
    body.slug = input.slug.trim()
  }
  if (input.chat_id?.trim()) {
    body.chat_id = input.chat_id.trim()
  }

  const res = await launcherWorkerJson<{ project?: unknown } | Record<string, unknown>>(
    `/customers/${encodeURIComponent(customer)}/projects`,
    { method: 'POST', customer, body, timeoutMs: 15_000 },
  )
  const raw = res && typeof res === 'object' && 'project' in res && res.project ? res.project : res
  const project = normalizeProject(raw)
  if (!project) {
    throw new AgentLabError('Invalid project response from launcher', 502)
  }
  return project
}

export async function deleteCustomerProject(customer: string, slug: string): Promise<void> {
  const clean = slug.trim()
  if (!isValidProjectSlug(clean)) {
    throw new AgentLabError('Invalid project slug', 400)
  }
  await launcherWorkerJson<unknown>(
    `/customers/${encodeURIComponent(customer)}/projects/${encodeURIComponent(clean)}`,
    { method: 'DELETE', customer, timeoutMs: 15_000 },
  )
}
