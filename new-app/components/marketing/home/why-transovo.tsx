import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { hrefs } from '../links'
import { CitationProofDemo } from '../shared/citation-proof-demo'
import { CHECKERBOARD_STYLE, HarborBrowserFrame } from '../shared/harbor-primitives'

export function WhyTransovo() {
  return (
    <section id="why" className="border-b border-border/70 bg-muted/50 py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">WHY TRANSOVO</p>
          <h2 className="mt-2 text-3xl font-light tracking-[-0.025em] text-[#0b1f33] sm:text-4xl lg:text-[2.75rem]">
            Three free tools. <span className="font-medium">One standard of craft.</span>
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#4b5f73] sm:text-lg">
            Verified answers, real transparent images, and design-first websites — free, with no sign-up.
          </p>
        </div>

        {/* Exactly 3 Proof Cards: Chat -> Images -> Builder */}
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {/* 1. Free Chat */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-5 shadow-xs sm:p-6">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">01 · FREE CHAT</p>
              <h3 className="mt-2 text-xl font-semibold text-[#0b1f33]">Verified citations</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4b5f73]">
                Click any [1] pill to inspect the exact highlighted source passage or YouTube timestamp.
              </p>
              <div className="mt-4">
                <CitationProofDemo compact />
              </div>
            </div>
            <Link
              href={hrefs.freeChat}
              className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Explore Free Chat
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          {/* 2. Images */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-5 shadow-xs sm:p-6">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">02 · IMAGES</p>
              <h3 className="mt-2 text-xl font-semibold text-[#0b1f33]">True transparent PNGs</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4b5f73]">
                Crisp alpha cutouts and Signature Styles ready for decks, sites, and products — private by default.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div
                  className="overflow-hidden rounded-xl border border-[#dce6f4] p-2.5 aspect-square flex items-center justify-center"
                  style={CHECKERBOARD_STYLE}
                >
                  <img
                    src="/images/showcase/lora-die-cut-stickers.png"
                    alt="Die-cut corgi transparent PNG on checkerboard"
                    width={240}
                    height={240}
                    loading="lazy"
                    className="max-h-full w-auto object-contain"
                  />
                </div>
                <div className="overflow-hidden rounded-xl border border-[#dce6f4] aspect-square bg-muted">
                  <img
                    src="/images/showcase/lora-claymation-toy-figure.webp"
                    alt="Claymation panda chef Signature Style"
                    width={240}
                    height={240}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              </div>
            </div>
            <Link
              href={hrefs.aiImages}
              className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Explore Images
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          {/* 3. Builder */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#dce6f4] bg-white p-5 shadow-xs sm:p-6">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">03 · BUILDER</p>
              <h3 className="mt-2 text-xl font-semibold text-[#0b1f33]">Design-first, live</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4b5f73]">
                Responsive websites and real left-sidebar SaaS apps hosted on a live preview link in minutes.
              </p>
              <div className="mt-4">
                <HarborBrowserFrame url="northwind.sites.transovo.ai">
                  <div className="flex h-[152px] bg-[#f8fbff]">
                    <div className="w-20 shrink-0 border-r border-[#e5edf7] bg-white p-2.5 space-y-1.5">
                      <div className="rounded bg-[#eef4ff] px-1.5 py-0.5 text-[9px] font-semibold text-[#0f3fc4]">
                        Overview
                      </div>
                      <div className="px-1.5 text-[9px] text-slate-500">Shipments</div>
                      <div className="px-1.5 text-[9px] text-slate-500">Fleet</div>
                      <div className="px-1.5 text-[9px] text-slate-500">Settings</div>
                    </div>
                    <div className="flex-1 p-3">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="rounded-lg border border-[#e5edf7] bg-white p-2 text-[10px] font-bold text-[#0b1f33]">
                          148 Live
                        </div>
                        <div className="rounded-lg border border-[#e5edf7] bg-white p-2 text-[10px] font-bold text-emerald-700">
                          99.4%
                        </div>
                      </div>
                      <div className="mt-2 space-y-1.5 rounded-lg border border-[#e5edf7] bg-white p-2">
                        <div className="h-1.5 w-4/5 rounded-full bg-slate-200" />
                        <div className="h-1.5 w-3/5 rounded-full bg-slate-200" />
                      </div>
                    </div>
                  </div>
                </HarborBrowserFrame>
              </div>
            </div>
            <Link
              href={hrefs.builder}
              className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Explore Builder
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>

        {/* 4-Item Trust Strip */}
        <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-2.5 border-t border-border/70 pt-8 text-xs font-medium text-[#4b5f73] sm:text-sm">
          {['Free forever', 'No sign-up wall', 'Private by default', 'Works on phone and desktop'].map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-emerald-600" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
