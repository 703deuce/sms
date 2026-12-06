import { preflight, publicPost } from '@/lib/server/ct-public'

export const dynamic = 'force-dynamic'

export const OPTIONS = preflight
export const POST = (req: Request) => publicPost(req, 'session')
