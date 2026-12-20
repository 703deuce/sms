import type { Metadata } from 'next'
import { ImagesStudioShell } from '@/components/images-studio/images-studio-shell'
import { siteOrigin } from '@/components/marketing/links'
import { getAuthenticatedUserId } from '@/lib/server/auth/session'

const title = 'Transovo Images Studio — Create Logos, Transparent PNGs & Visuals'
const description =
  'Create crisp transparent PNG logos, signature styles, editorial photography, stickers, and 3D art in seconds on Transovo AI.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${siteOrigin}/images` },
  openGraph: {
    title,
    description,
    url: `${siteOrigin}/images`,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
}

export default async function ImagesStudioPage() {
  const userId = await getAuthenticatedUserId().catch(() => null)
  return <ImagesStudioShell userScope={userId ?? 'guest'} />
}
