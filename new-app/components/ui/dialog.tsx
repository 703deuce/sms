"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ modal: _modal, ...props }: DialogPrimitive.Root.Props) {
  // Always modal: focus stays trapped inside the dialog, page scroll locks, outside pointer interaction is disabled.
  return <DialogPrimitive.Root data-slot="dialog" {...props} modal />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

const TABBABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',')

/** Keyboard-reachable elements inside a dialog, in DOM order (positive tabindex first, like the browser). */
function dialogTabbables(root: HTMLElement): HTMLElement[] {
  const found = Array.from(root.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter((el) => {
    if (el.tabIndex < 0 || el.matches(':disabled')) return false
    if (el.closest('[inert], [hidden], [aria-hidden="true"]')) return false
    if (el instanceof HTMLInputElement && el.type === 'radio' && el.name) {
      const group = root.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]`)
      const checked = Array.from(group).find((r) => r.checked)
      if (checked && checked !== el) return false
    }
    const style = window.getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') return false
    return el.getClientRects().length > 0 || el === document.activeElement
  })
  const positive = found.filter((el) => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex)
  return [...positive, ...found.filter((el) => el.tabIndex <= 0)]
}

/**
 * Synchronous Tab / Shift+Tab trap (DEF-PUB-FE-04 / DEF-IMG-05).
 *
 * Base UI wraps focus at the dialog edges through hidden focus-guard <span>s whose redirect runs in a later
 * requestAnimationFrame. A second Tab pressed before that frame lands while focus sits on the guard (outside
 * [role="dialog"]) and walks on into the page behind the dialog. Handling Tab here, before the browser moves focus,
 * keeps focus inside the dialog no matter how fast keys are pressed. If focus is already on a guard or anywhere
 * outside the dialog, the next Tab brings it back in.
 */
function trapDialogTab(event: KeyboardEvent, content: HTMLElement | null) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  const dialogs = document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"][data-open]')
  const top = dialogs[dialogs.length - 1]
  if (!content || !top || top !== content) return
  const items = dialogTabbables(content)
  const active = document.activeElement as HTMLElement | null
  event.preventDefault()
  if (items.length === 0) {
    content.focus()
    return
  }
  const index = active ? items.indexOf(active) : -1
  let next: HTMLElement
  if (index === -1) {
    // Focus is on the popup itself, a guard, or outside: enter at the first (Tab) or last (Shift+Tab) control.
    if (active && content.contains(active) && !event.shiftKey) {
      // Popup focused on open: Tab goes to the first control after it in DOM order.
      next = items.find((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? items[0]
    } else {
      next = event.shiftKey ? items[items.length - 1] : items[0]
    }
  } else if (event.shiftKey) {
    next = items[(index - 1 + items.length) % items.length]
  } else {
    next = items[(index + 1) % items.length]
  }
  next.focus()
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => trapDialogTab(event, contentRef.current)
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])
  // Pull focus back if it ever lands outside the open dialog (e.g. a programmatic blur to <body>).
  React.useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const content = contentRef.current
      const target = event.target as HTMLElement | null
      if (!content || !content.hasAttribute('data-open') || !target || content.contains(target)) return
      const dialogs = document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"][data-open]')
      if (dialogs[dialogs.length - 1] !== content) return
      if (target.closest('[data-slot="dialog-content"], [data-base-ui-portal] [role="listbox"], [data-base-ui-portal] [role="menu"], [data-slot="select-content"]')) return
      if (target.hasAttribute('data-base-ui-focus-guard')) return
      const items = dialogTabbables(content)
      ;(items[0] ?? content).focus()
    }
    document.addEventListener('focusin', onFocusIn, true)
    return () => document.removeEventListener('focusin', onFocusIn, true)
  }, [])
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={contentRef}
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
