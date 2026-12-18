'use client'

import { Globe } from 'lucide-react'
import { SidebarTrigger } from '@/components/ui/sidebar'

export function WorldShell() {
  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#EEF3F9]">
      {/* Mobile-only Harbor header bar so phone users can open the main sidebar menu effortlessly */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur md:hidden">
        <div className="flex items-center gap-2">
          <SidebarTrigger className="size-9 rounded-lg border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50" />
          <div className="flex items-center gap-1.5">
            <Globe className="size-4 text-[#2563EB]" aria-hidden />
            <span className="text-sm font-semibold tracking-tight text-slate-900">Transovo World</span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Live 3D
        </span>
      </div>

      <iframe
        src="/world-viewer/index.html?embedded=1"
        title="Transovo World — Live 3D Village"
        className="block h-full min-h-0 w-full flex-1 border-0 bg-[#EEF3F9]"
        allow="fullscreen"
      />
    </div>
  )
}
