import type { Metadata } from 'next'
import Link from 'next/link'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'

const title = 'Privacy Policy'
const description = 'How Transovo handles your chats, generated images, Builder projects, and privacy.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/privacy' },
}

export default function PrivacyPage() {
  return (
    <>
      <MarketingNav current="privacy" />
      <main id="main" className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-xs font-semibold tracking-wider text-[#1652f0] uppercase">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#0b1f33] sm:text-4xl">Privacy Policy</h1>
        <p className="mt-3 text-sm text-[#64748b]">Last updated: December 20, 2026</p>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-[#334155] sm:text-[15px]">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">1. What We Collect</h2>
            <p>
              When you use Transovo, we process the prompts, uploaded files, image requests, and Builder workspace inputs needed to deliver your results. Public landing pages collect only aggregate, zero-PII event counts (such as page views and CTA clicks) without storing personal identifiers.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">2. Private by Default</h2>
            <p>
              Your Free Chat conversations, Images Studio creations, and unpublished Builder projects are private by default. Content becomes publicly reachable only when you explicitly create a share link or publish a Builder site.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">3. API Vault &amp; Security</h2>
            <p>
              Secrets saved inside the Builder API Vault are encrypted at rest, masked in the interface, and excluded from exported ZIP archives.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">4. Data Retention &amp; Deletion</h2>
            <p>
              You can delete chats, creations, and Builder projects directly from the app at any time. For account or privacy requests, email{' '}
              <a href="mailto:privacy@transovo.ai" className="font-medium text-[#1652f0] underline underline-offset-4 hover:text-[#0f3fc4]">
                privacy@transovo.ai
              </a>
              . Also see our{' '}
              <Link href={hrefs.terms} className="font-medium text-[#1652f0] underline underline-offset-4 hover:text-[#0f3fc4]">
                Terms of Service
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
    </>
  )
}
