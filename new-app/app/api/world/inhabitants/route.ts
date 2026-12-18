import { proxyWorldJson } from '@/lib/server/world-upstream'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyWorldJson('/world/inhabitants')
}
