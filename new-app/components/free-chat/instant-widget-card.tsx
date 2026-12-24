'use client'

import { useState } from 'react'
import {
  Calculator,
  Check,
  Clock,
  Cloud,
  CloudRain,
  CloudSnow,
  Copy,
  Droplets,
  Sun,
  TrendingDown,
  TrendingUp,
  Wind,
} from 'lucide-react'
import type { FreeChatWidget } from '@/lib/free-chat-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

function WeatherIcon({ condition, className }: { condition: string; className?: string }) {
  const c = condition.toLowerCase()
  if (c.includes('snow')) return <CloudSnow className={className} aria-hidden />
  if (c.includes('rain') || c.includes('drizzle') || c.includes('storm')) return <CloudRain className={className} aria-hidden />
  if (c.includes('clear') || c.includes('fair')) return <Sun className={className} aria-hidden />
  return <Cloud className={className} aria-hidden />
}

export function InstantWidgetCard({ widget }: { widget: FreeChatWidget }) {
  const [copied, setCopied] = useState(false)

  if (widget.kind === 'weather') {
    return (
      <div
        data-testid="instant-widget-weather"
        className="mb-4 overflow-hidden rounded-2xl border border-[#d6e4f7] bg-gradient-to-br from-[#f4f8ff] via-white to-[#eef7fb] p-4 shadow-[0_8px_24px_-14px_rgba(22,82,240,0.22)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#1652f0]">
              <WeatherIcon condition={widget.condition} className="size-3.5" />
              <span>Live Weather</span>
            </div>
            <div className="mt-1 text-base font-semibold text-[#0b1f33]">{widget.location}</div>
            {widget.region && <div className="text-xs text-[#64748b]">{widget.region}</div>}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-light tracking-tight text-[#0b1f33]">{widget.tempF}°F</span>
            <span className="text-sm font-medium text-[#64748b]">{widget.tempC}°C</span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#e4edf8] pt-3 text-xs text-[#475569]">
          <span className="font-medium text-[#0b1f33]">{widget.condition}</span>
          <span>Feels like {widget.feelsLikeF}°F</span>
          {widget.highF !== undefined && widget.lowF !== undefined && (
            <span>
              H {widget.highF}° · L {widget.lowF}°
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Droplets className="size-3 text-[#1652f0]" aria-hidden />
            {widget.humidity}%
          </span>
          <span className="inline-flex items-center gap-1">
            <Wind className="size-3 text-[#1652f0]" aria-hidden />
            {widget.windMph} mph
          </span>
        </div>

        {widget.forecast && widget.forecast.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {widget.forecast.map((d) => (
              <div
                key={d.day}
                className="flex items-center justify-between rounded-xl border border-[#e6eef8] bg-white/80 px-2.5 py-1.5 text-xs"
              >
                <span className="font-medium text-[#0b1f33]">{d.day}</span>
                <span className="text-[#475569]">
                  {d.highF}° / {d.lowF}°
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (widget.kind === 'calculator') {
    const copy = () => {
      const done = () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      }
      const fallback = () => {
        try {
          const ta = document.createElement('textarea')
          ta.value = widget.result
          ta.setAttribute('readonly', '')
          ta.style.position = 'fixed'
          ta.style.opacity = '0'
          document.body.appendChild(ta)
          ta.select()
          document.execCommand('copy')
          ta.remove()
          done()
        } catch {
          // ignore
        }
      }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(widget.result).then(done).catch(fallback)
      } else {
        fallback()
      }
    }
    return (
      <div
        data-testid="instant-widget-calculator"
        className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#dce6f2] bg-[#f8fafd] px-4 py-3.5 shadow-xs"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#1652f0]">
            <Calculator className="size-3.5" aria-hidden />
            <span>Calculator</span>
          </div>
          <div className="mt-1 truncate text-xs text-[#64748b]">{widget.expression} =</div>
          <div className="mt-0.5 text-2xl font-semibold tracking-tight text-[#0b1f33]">{widget.result}</div>
        </div>
        <Button variant="outline" size="sm"
          type="button"
          onClick={copy}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#334155] transition-colors hover:bg-muted"
        >
          {copied ? <Check className="size-3.5 text-[#0e8a5f]" /> : <Copy className="size-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </Button>
      </div>
    )
  }

  if (widget.kind === 'quotation') {
    return (
      <div
        data-testid="instant-widget-quotation"
        className="mb-4 rounded-2xl border border-[#dce6f2] bg-gradient-to-br from-[#f8fafd] via-white to-[#f2f6ff] px-5 py-4 shadow-[0_8px_24px_-14px_rgba(22,82,240,0.18)]"
      >
        <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#1652f0]">Quotation</div>
        <blockquote className="mt-2 text-base font-medium leading-relaxed text-[#0b1f33]">“{widget.text}”</blockquote>
        <div className="mt-3 text-sm font-semibold text-[#475569]">— {widget.author}</div>
        <div className="mt-1 text-[11px] text-[#64748b]">{widget.source}</div>
      </div>
    )
  }

  if (widget.kind === 'time') {
    return (
      <div
        data-testid="instant-widget-time"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dce6f2] bg-gradient-to-r from-[#f8fafd] to-[#f2f6ff] px-4 py-3.5 shadow-xs"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#1652f0]">
            <Clock className="size-3.5" aria-hidden />
            <span>Local Time · {widget.offset}</span>
          </div>
          <div className="mt-1 text-sm font-semibold text-[#0b1f33]">{widget.location}</div>
          <div className="text-xs text-[#64748b]">
            {widget.weekday}, {widget.date}
          </div>
        </div>
        <div className="text-2xl font-light tracking-tight text-[#0b1f33]">{widget.time}</div>
      </div>
    )
  }

  // Market quote widget (stock or crypto)
  const isUp = (widget.changePercent ?? 0) >= 0
  const formattedPrice = widget.price.toLocaleString('en-US', {
    style: 'currency',
    currency: widget.currency || 'USD',
    minimumFractionDigits: widget.price < 1 ? 4 : 2,
    maximumFractionDigits: widget.price < 1 ? 4 : 2,
  })

  return (
    <div
      data-testid="instant-widget-quote"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dce6f2] bg-white px-4 py-3.5 shadow-xs"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[#eaf1ff] px-1.5 py-0.5 text-[11px] font-bold text-[#0f3fc4]">
            {widget.symbol}
          </span>
          <span className="truncate text-sm font-semibold text-[#0b1f33]">{widget.name}</span>
        </div>
        <div className="mt-0.5 text-[11px] text-[#64748b]">
          Live {widget.assetType === 'crypto' ? 'crypto' : 'market'} quote · {widget.source}
        </div>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="text-2xl font-semibold tracking-tight text-[#0b1f33]">{formattedPrice}</span>
        {typeof widget.changePercent === 'number' && (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
              isUp ? 'bg-[#e6f7ef] text-[#0e8a5f]' : 'bg-[#fef2f2] text-[#dc2626]',
            )}
          >
            {isUp ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {isUp ? '+' : ''}
            {widget.changePercent.toFixed(2)}%
          </span>
        )}
      </div>
    </div>
  )
}
