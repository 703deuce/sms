import {
  harnessPrompt,
  harnessSoulChatId,
  harnessSoulMemoryCore,
  harnessSoulMemoryCoreSave,
  harnessSoulMemoryFile,
  harnessSoulMemoryFileArchive,
  harnessSoulMemoryFileSave,
  harnessSoulMemoryIndex,
  harnessSoulProfile,
  harnessSoulProfileSave,
  harnessSoulProposalDecide,
  harnessSoulProposals,
  type SoulMemoryKind,
} from '@/lib/server/agent-lab-harness'
import { agentLabErrorResponse, AgentLabError } from '@/lib/server/agent-lab'

export const dynamic = 'force-dynamic'

/**
 * Your-agent page API: proxies the launcher's soul routes (profile, curated memory, profile proposals).
 * The chat — and through it the customer — is resolved HERE, on the server, the same way the rest of the
 * app resolves agent context (team store's main conversation for the customer's regular agent). The browser
 * never supplies a chat id and never sees AGENT_LAB_TOKEN; the launcher resolves the home from the chat's
 * registry entry, so no request from this route can reach another customer's files.
 */

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const PROPOSAL_ID = /^[A-Za-z0-9-]{1,80}$/

async function chatOr404(): Promise<string> {
  const id = await harnessSoulChatId()
  if (!id) throw new AgentLabError('No agent chat yet', 404)
  return id
}

function kindOf(raw: string | null): SoulMemoryKind | null {
  return raw === 'people' || raw === 'topics' || raw === 'log' ? raw : null
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const chat = await chatOr404()
    const file = url.searchParams.get('file')
    if (file) {
      const [kindRaw, ...rest] = file.split('/')
      const kind = kindOf(kindRaw)
      const name = rest.join('/')
      if (!kind || !name) return Response.json({ error: 'Unknown memory file' }, { status: 400 })
      if (kind === 'log' ? !DATE.test(name) : !SLUG.test(name)) return Response.json({ error: 'Unknown memory file' }, { status: 400 })
      return Response.json({ file: await harnessSoulMemoryFile(chat, kind, name) })
    }
    const [profile, memory, proposals] = await Promise.all([
      harnessSoulProfile(chat),
      harnessSoulMemoryIndex(chat),
      harnessSoulProposals(chat),
    ])
    // The core content rides the index; keep one canonical copy for the page's section editor.
    const core = memory.core ?? (await harnessSoulMemoryCore(chat).catch(() => null))
    return Response.json({ chatId: chat, profile, memory: { ...memory, core }, proposals })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

type PutBody = { kind?: string; name?: string; content?: string }

export async function PUT(req: Request) {
  try {
    const chat = await chatOr404()
    const body = (await req.json().catch(() => ({}))) as PutBody
    const content = typeof body.content === 'string' ? body.content : null
    if (content === null) return Response.json({ error: 'Nothing to save' }, { status: 400 })
    if (body.kind === 'profile') return Response.json(await harnessSoulProfileSave(chat, content))
    if (body.kind === 'core') return Response.json(await harnessSoulMemoryCoreSave(chat, content))
    if ((body.kind === 'people' || body.kind === 'topics') && body.name && SLUG.test(body.name)) {
      return Response.json(await harnessSoulMemoryFileSave(chat, body.kind, body.name, content))
    }
    return Response.json({ error: 'Unknown thing to save' }, { status: 400 })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}

type PostBody = { action?: string; proposalId?: string; text?: string; kind?: string; name?: string }

const DRAFT_ASK =
  'Please draft my agent profile from my Business Brain. Read the Business Brain first, then use the profile_propose tool to propose each section of my agent profile — Who I am, How I talk, What I do for you, How I make decisions, Always / never (preferences), and Anything else — written for this business, in plain words, based on what the Brain says (including our brand voice for how you talk to customers). One proposal per section, each with a one-line reason. I will review and approve them on my Your agent page. Do not edit PROFILE.md directly.'

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as PostBody
    if (body.action === 'draft') {
      // Hand the drafting ask to the agent through the existing chat machinery: a fresh chat on the
      // customer's own home, first message = the drafting request. The agent answers with profile
      // proposals, which land in this page's Suggestions tab.
      const id = crypto.randomUUID()
      await harnessPrompt(id, DRAFT_ASK, { main: true, requestId: crypto.randomUUID() })
      return Response.json({ chatId: id })
    }
    const chat = await chatOr404()
    if (body.action === 'archive') {
      if ((body.kind === 'people' || body.kind === 'topics') && body.name && SLUG.test(body.name)) {
        return Response.json(await harnessSoulMemoryFileArchive(chat, body.kind, body.name))
      }
      return Response.json({ error: 'Unknown file to archive' }, { status: 400 })
    }
    if ((body.action === 'approve' || body.action === 'dismiss') && body.proposalId && PROPOSAL_ID.test(body.proposalId)) {
      const text = body.action === 'approve' && typeof body.text === 'string' ? body.text : undefined
      return Response.json(await harnessSoulProposalDecide(chat, body.proposalId, body.action, text))
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    return agentLabErrorResponse(err)
  }
}
