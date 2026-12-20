'use client'

import { cn } from '@/lib/utils'

/**
 * Curated miniature Harbor UI layout previews (16:10, pure vector SVG, <3KB each, 0 broken images).
 * Replaces identical flat blue gradient boxes on Builder Home (BLD-UX-007).
 * The Web app / SaaS thumbnail explicitly depicts a real left-sidebar application shell.
 */
export function StarterThumbnail({ id, className }: { id: string; className?: string }) {
  const key = id.toLowerCase()

  return (
    <div
      className={cn(
        'relative aspect-[16/10] w-full overflow-hidden border-b border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-blue-50/70',
        className,
      )}
    >
      {key.includes('saas') || key.includes('app') || key.includes('dashboard') || key.includes('portal') ? (
        <SaasShellSvg />
      ) : key.includes('3d') ? (
        <ThreeDStageSvg />
      ) : key.includes('book') || key.includes('salon') || key.includes('clinic') ? (
        <BookingCalendarSvg />
      ) : key.includes('store') || key.includes('shop') || key.includes('commerce') ? (
        <StorefrontSvg />
      ) : key.includes('portfolio') || key.includes('gallery') ? (
        <PortfolioMasonrySvg />
      ) : key.includes('restaurant') || key.includes('cafe') || key.includes('menu') ? (
        <RestaurantMenuSvg />
      ) : key.includes('blog') || key.includes('docs') || key.includes('news') ? (
        <EditorialDocsSvg />
      ) : (
        <EditorialWebsiteSvg />
      )}
    </div>
  )
}

/** Real left-sidebar SaaS application shell preview */
function SaasShellSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      {/* Left sidebar rail */}
      <path d="M14 24C14 18.477 18.477 14 24 14H82V186H24C18.477 186 14 181.523 14 176V24Z" fill="#F1F5F9" />
      <line x1="82" y1="14" x2="82" y2="186" stroke="#E2E8F0" />
      <rect x="24" y="24" width="14" height="14" rx="4" fill="#2563EB" />
      <rect x="44" y="28" width="28" height="6" rx="3" fill="#334155" />
      <rect x="24" y="50" width="48" height="16" rx="5" fill="#DBEAFE" />
      <rect x="30" y="56" width="30" height="4" rx="2" fill="#1D4ED8" />
      <rect x="24" y="74" width="42" height="5" rx="2.5" fill="#CBD5E1" />
      <rect x="24" y="88" width="38" height="5" rx="2.5" fill="#CBD5E1" />
      <rect x="24" y="102" width="46" height="5" rx="2.5" fill="#CBD5E1" />
      <rect x="24" y="116" width="34" height="5" rx="2.5" fill="#CBD5E1" />
      {/* Top workspace header */}
      <rect x="94" y="25" width="70" height="7" rx="3.5" fill="#0F172A" />
      <rect x="248" y="22" width="46" height="14" rx="7" fill="#2563EB" />
      {/* KPI cards */}
      <rect x="94" y="46" width="62" height="38" rx="6" fill="#F8FAFC" stroke="#E2E8F0" />
      <rect x="102" y="54" width="26" height="4" rx="2" fill="#94A3B8" />
      <rect x="102" y="64" width="40" height="10" rx="3" fill="#0F172A" />
      <rect x="163" y="46" width="62" height="38" rx="6" fill="#F8FAFC" stroke="#E2E8F0" />
      <rect x="171" y="54" width="30" height="4" rx="2" fill="#94A3B8" />
      <rect x="171" y="64" width="36" height="10" rx="3" fill="#0F172A" />
      <rect x="232" y="46" width="62" height="38" rx="6" fill="#EFF6FF" stroke="#BFDBFE" />
      <rect x="240" y="54" width="28" height="4" rx="2" fill="#3B82F6" />
      <rect x="240" y="64" width="38" height="10" rx="3" fill="#1D4ED8" />
      {/* Chart panel */}
      <rect x="94" y="94" width="200" height="80" rx="7" fill="#FFFFFF" stroke="#E2E8F0" />
      <path d="M106 154L136 138L166 144L198 118L232 126L266 108L282 114V162H106V154Z" fill="#DBEAFE" fillOpacity="0.65" />
      <path d="M106 154L136 138L166 144L198 118L232 126L266 108L282 114" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function EditorialWebsiteSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      {/* Nav */}
      <circle cx="30" cy="29" r="5" fill="#2563EB" />
      <rect x="40" y="26" width="36" height="6" rx="3" fill="#0F172A" />
      <rect x="140" y="27" width="22" height="4" rx="2" fill="#94A3B8" />
      <rect x="170" y="27" width="24" height="4" rx="2" fill="#94A3B8" />
      <rect x="202" y="27" width="20" height="4" rx="2" fill="#94A3B8" />
      <rect x="252" y="22" width="42" height="14" rx="7" fill="#0F172A" />
      {/* Hero */}
      <rect x="28" y="54" width="54" height="11" rx="5.5" fill="#EFF6FF" stroke="#BFDBFE" />
      <rect x="28" y="74" width="128" height="12" rx="4" fill="#0F172A" />
      <rect x="28" y="92" width="104" height="12" rx="4" fill="#334155" />
      <rect x="28" y="112" width="116" height="5" rx="2.5" fill="#94A3B8" />
      <rect x="28" y="122" width="90" height="5" rx="2.5" fill="#CBD5E1" />
      <rect x="28" y="138" width="58" height="18" rx="9" fill="#2563EB" />
      <rect x="92" y="138" width="46" height="18" rx="9" fill="#F1F5F9" stroke="#CBD5E1" />
      {/* Visual card */}
      <rect x="172" y="52" width="120" height="112" rx="10" fill="url(#webGrad)" stroke="#DBEAFE" />
      <circle cx="232" cy="96" r="24" fill="#FFFFFF" fillOpacity="0.88" />
      <path d="M222 98L230 105L244 89" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="192" y="134" width="80" height="16" rx="6" fill="#FFFFFF" fillOpacity="0.92" />
      <defs>
        <linearGradient id="webGrad" x1="172" y1="52" x2="292" y2="164" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EFF6FF" />
          <stop offset="1" stopColor="#DBEAFE" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function BookingCalendarSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="28" y="28" width="110" height="10" rx="4" fill="#0F172A" />
      <rect x="28" y="44" width="84" height="5" rx="2.5" fill="#94A3B8" />
      {/* Service cards */}
      <rect x="28" y="62" width="120" height="34" rx="7" fill="#EFF6FF" stroke="#93C5FD" />
      <rect x="38" y="71" width="60" height="6" rx="3" fill="#1D4ED8" />
      <rect x="38" y="82" width="40" height="4" rx="2" fill="#60A5FA" />
      <rect x="28" y="104" width="120" height="34" rx="7" fill="#F8FAFC" stroke="#E2E8F0" />
      <rect x="38" y="113" width="68" height="6" rx="3" fill="#334155" />
      <rect x="38" y="124" width="46" height="4" rx="2" fill="#94A3B8" />
      <rect x="28" y="146" width="120" height="26" rx="7" fill="#F8FAFC" stroke="#E2E8F0" />
      {/* Calendar widget */}
      <rect x="162" y="28" width="130" height="144" rx="9" fill="#F8FAFC" stroke="#E2E8F0" />
      <rect x="174" y="40" width="56" height="6" rx="3" fill="#0F172A" />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3, 4].map((c) => {
          const active = r === 1 && c === 2
          return (
            <rect
              key={`${r}-${c}`}
              x={174 + c * 22}
              y={58 + r * 20}
              width="16"
              height="14"
              rx="4"
              fill={active ? '#2563EB' : '#FFFFFF'}
              stroke={active ? '#2563EB' : '#E2E8F0'}
            />
          )
        }),
      )}
      <rect x="174" y="144" width="106" height="18" rx="6" fill="#2563EB" />
    </svg>
  )
}

function StorefrontSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="28" y="26" width="60" height="8" rx="4" fill="#0F172A" />
      <rect x="242" y="22" width="50" height="16" rx="8" fill="#EFF6FF" stroke="#BFDBFE" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={28 + i * 90} y="52" width="80" height="118" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
          <rect x={34 + i * 90} y="58" width="68" height="62" rx="6" fill={i === 1 ? '#EFF6FF' : '#F1F5F9'} />
          <circle cx={68 + i * 90} cy="89" r="16" fill={i === 1 ? '#BFDBFE' : '#CBD5E1'} />
          <rect x={34 + i * 90} y="128" width="48" height="6" rx="3" fill="#0F172A" />
          <rect x={34 + i * 90} y="140" width="32" height="5" rx="2.5" fill="#64748B" />
          <rect x={34 + i * 90} y="152" width="68" height="12" rx="6" fill={i === 1 ? '#2563EB' : '#F1F5F9'} />
        </g>
      ))}
    </svg>
  )
}

function ThreeDStageSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F1F5F9" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="url(#stageGrad)" stroke="#CBD5E1" />
      <ellipse cx="160" cy="144" rx="82" ry="18" fill="#DBEAFE" fillOpacity="0.65" />
      <ellipse cx="160" cy="144" rx="56" ry="11" stroke="#3B82F6" strokeOpacity="0.5" strokeDasharray="4 4" />
      <polygon points="160,44 206,70 206,122 160,148 114,122 114,70" fill="#FFFFFF" stroke="#2563EB" strokeWidth="2" />
      <polygon points="160,44 206,70 160,96 114,70" fill="#DBEAFE" />
      <polygon points="160,96 206,70 206,122 160,148" fill="#EFF6FF" />
      <rect x="28" y="26" width="54" height="14" rx="7" fill="#FFFFFF" stroke="#CBD5E1" />
      <rect x="238" y="26" width="54" height="14" rx="7" fill="#2563EB" />
      <defs>
        <linearGradient id="stageGrad" x1="14" y1="14" x2="306" y2="186" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#EFF6FF" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function PortfolioMasonrySvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="28" y="26" width="90" height="8" rx="4" fill="#0F172A" />
      <rect x="28" y="46" width="84" height="72" rx="7" fill="#EFF6FF" stroke="#BFDBFE" />
      <rect x="28" y="124" width="84" height="48" rx="7" fill="#F1F5F9" stroke="#E2E8F0" />
      <rect x="118" y="46" width="84" height="50" rx="7" fill="#F1F5F9" stroke="#E2E8F0" />
      <rect x="118" y="102" width="84" height="70" rx="7" fill="#E0F2FE" stroke="#BAE6FD" />
      <rect x="208" y="46" width="84" height="84" rx="7" fill="#F8FAFC" stroke="#CBD5E1" />
      <rect x="208" y="136" width="84" height="36" rx="7" fill="#DBEAFE" stroke="#93C5FD" />
    </svg>
  )
}

function RestaurantMenuSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="28" y="26" width="264" height="54" rx="8" fill="#EFF6FF" stroke="#BFDBFE" />
      <rect x="44" y="42" width="110" height="10" rx="4" fill="#0F172A" />
      <rect x="44" y="58" width="76" height="5" rx="2.5" fill="#64748B" />
      <rect x="224" y="44" width="54" height="18" rx="9" fill="#2563EB" />
      {[0, 1].map((row) =>
        [0, 1].map((col) => (
          <g key={`${row}-${col}`}>
            <rect x={28 + col * 136} y={92 + row * 42} width="128" height="34" rx="7" fill="#F8FAFC" stroke="#E2E8F0" />
            <rect x={38 + col * 136} y={102 + row * 42} width="64" height="5" rx="2.5" fill="#0F172A" />
            <rect x={38 + col * 136} y={112 + row * 42} width="44" height="4" rx="2" fill="#94A3B8" />
            <rect x={122 + col * 136} y={103 + row * 42} width="24" height="8" rx="4" fill="#DBEAFE" />
          </g>
        )),
      )}
    </svg>
  )
}

function EditorialDocsSvg() {
  return (
    <svg viewBox="0 0 320 200" className="h-full w-full" fill="none" aria-hidden>
      <rect width="320" height="200" fill="#F8FAFC" />
      <rect x="14" y="14" width="292" height="172" rx="10" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="28" y="28" width="72" height="144" rx="6" fill="#F8FAFC" stroke="#E2E8F0" />
      <rect x="38" y="40" width="44" height="5" rx="2.5" fill="#2563EB" />
      <rect x="38" y="54" width="50" height="4" rx="2" fill="#CBD5E1" />
      <rect x="38" y="66" width="40" height="4" rx="2" fill="#CBD5E1" />
      <rect x="114" y="34" width="140" height="10" rx="4" fill="#0F172A" />
      <rect x="114" y="54" width="174" height="5" rx="2.5" fill="#94A3B8" />
      <rect x="114" y="66" width="160" height="5" rx="2.5" fill="#CBD5E1" />
      <rect x="114" y="84" width="174" height="46" rx="7" fill="#EFF6FF" stroke="#BFDBFE" />
      <rect x="114" y="140" width="144" height="5" rx="2.5" fill="#94A3B8" />
      <rect x="114" y="152" width="120" height="5" rx="2.5" fill="#CBD5E1" />
    </svg>
  )
}
