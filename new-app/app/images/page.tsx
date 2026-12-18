import type { Metadata } from 'next'
import { ImagesStudioShell } from '@/components/images-studio/images-studio-shell'
import { siteOrigin } from '@/components/marketing/links'

const title = 'Transovo Images Studio — Create Logos, Transparent PNGs & Visuals'
const description =
  'Create crisp transparent PNG logos, product photography, editorial portraits, stickers, and 3D concepts in seconds on Transovo AI.'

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
}

export default function ImagesStudioPage() {
  return <ImagesStudioShell />
}
