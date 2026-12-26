'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/agent-lab/clipboard'
import { cn } from '@/lib/utils'

/** Shared copy control for file contents, file paths and chat code blocks. */
export function CopyAction({
  text,
  label,
  iconOnly = false,
  disabled = false,
  className,
  testId,
}: {
  text: string | (() => string)
  label: string
  iconOnly?: boolean
  disabled?: boolean
  className?: string
  testId?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const shown = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : label
  return (
    <Button
      type="button"
      variant="ghost"
      size={iconOnly ? 'icon-xs' : 'xs'}
      disabled={disabled}
      aria-label={state === 'idle' ? label : shown}
      title={shown}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation()
        void copyText(typeof text === 'function' ? text() : text).then((ok) => {
          setState(ok ? 'copied' : 'failed')
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => setState('idle'), 1600)
        })
      }}
      className={cn('shrink-0 gap-1 text-[11px]', iconOnly ? 'max-md:size-11' : 'max-md:h-11', className)}
    >
      {state === 'copied' ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
      {iconOnly ? null : <span aria-live="polite">{shown}</span>}
    </Button>
  )
}
