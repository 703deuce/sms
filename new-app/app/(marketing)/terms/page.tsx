import type { Metadata } from 'next'
import Link from 'next/link'
import { MarketingNav } from '../../../components/marketing/nav'
import { hrefs, siteOrigin } from '../../../components/marketing/links'

const title = 'Terms of Service'
const description = 'Terms governing your use of Transovo Free Chat, Images Studio, and Transovo Builder.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: siteOrigin + '/terms' },
}

export default function TermsPage() {
  return (
    <>
      <MarketingNav current="terms" />
      <main id="main" className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-xs font-semibold tracking-wider text-[#1652f0] uppercase">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#0b1f33] sm:text-4xl">Terms of Service</h1>
        <p className="mt-3 text-sm text-[#64748b]">Last updated: December 20, 2026</p>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-[#334155] sm:text-[15px]">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">1. Using Transovo</h2>
            <p>
              By accessing or using Transovo (including Free Chat, Images Studio, and Transovo Builder at transovo.ai), you agree to these Terms of Service and our{' '}
              <Link href={hrefs.privacy} className="font-medium text-[#1652f0] underline underline-offset-4 hover:text-[#0f3fc4]">
                Privacy Policy
              </Link>
              . You must comply with all applicable laws when using the platform.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">2. Your Content &amp; Outputs</h2>
            <p>
              You retain ownership of the prompts, files, images, and projects you create or upload on Transovo. You are responsible for ensuring you have the rights to any content you upload and for reviewing AI-generated answers, images, and code before publishing or relying on them in production.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">3. Acceptable Use</h2>
            <p>
              You agree not to use Transovo to generate illegal, abusive, deceptive, or harmful material, to probe or disrupt platform infrastructure, or to violate the intellectual property or privacy rights of others. We may suspend access or remove published sites that violate these rules.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">4. Service Availability &amp; Changes</h2>
            <p>
              We work to keep Transovo fast, accurate, and available, but services are provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. We may update features, limits, or pricing with advance notice for paid plans.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-[#0b1f33]">5. Contact</h2>
            <p>
              Questions about these terms? Reach us at{' '}
              <a href="mailto:support@transovo.ai" className="font-medium text-[#1652f0] underline underline-offset-4 hover:text-[#0f3fc4]">
                support@transovo.ai
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </>
  )
}
