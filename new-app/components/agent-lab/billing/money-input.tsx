"use client"

import { useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"

/** cents -> "12.50" (empty for null) */
function fmt(cents: number | null | undefined, decimals: number) {
  if (cents == null || Number.isNaN(cents)) return ""
  return (cents / 10 ** decimals).toFixed(decimals)
}

/** Keep digits and one dot, at most `decimals` places. "1,200.5" -> "1200.5" */
function clean(raw: string, decimals: number) {
  let s = raw.replace(/[^0-9.]/g, "")
  const dot = s.indexOf(".")
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "").slice(0, decimals)
  return s
}

/**
 * A number field that keeps exactly what the person typed while they type ("1", "10", "100", "100.5") and only
 * tidies it ("100.50") when they leave the field. The value is integer minor units (cents by default, or
 * thousandths for quantities with decimals=3). Fixes inputs that reformatted on every keystroke ("100" -> "1.00").
 */
export function MoneyInput({ value, onValue, decimals = 2, allowEmpty = false, className, placeholder, ...rest }: {
  value: number | null | undefined
  onValue: (v: number | null) => void
  decimals?: number
  allowEmpty?: boolean
  className?: string
  placeholder?: string
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "type">) {
  const [text, setText] = useState(() => fmt(value, decimals))
  const focused = useRef(false)
  // outside changes (catalog pick, reload, restore) show up unless the person is typing in this field
  useEffect(() => {
    if (!focused.current) setText(fmt(value, decimals))
  }, [value, decimals])
  return (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={className}
      placeholder={placeholder ?? (decimals === 2 ? "0.00" : "0")}
      value={text}
      onFocus={(e) => { focused.current = true; rest.onFocus?.(e) }}
      onChange={(e) => {
        const t = clean(e.target.value, decimals)
        setText(t)
        if (t === "" || t === ".") onValue(allowEmpty ? null : 0)
        else onValue(Math.round(Number(t) * 10 ** decimals))
      }}
      onBlur={(e) => {
        focused.current = false
        setText(text === "" && allowEmpty ? "" : fmt(text === "" || text === "." ? 0 : Math.round(Number(text) * 10 ** decimals), decimals))
        rest.onBlur?.(e)
      }}
    />
  )
}

/** Plain quantity: keeps "1.", "0.25" while typing; value in thousandths (1000 = 1). */
export function QtyInput({ value, onValue, className, ...rest }: { value: number; onValue: (milli: number) => void; className?: string } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "type">) {
  const show = (m: number) => String(Math.round(m) / 1000)
  const [text, setText] = useState(() => show(value))
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setText(show(value)) }, [value])
  return (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={className}
      value={text}
      onFocus={() => { focused.current = true }}
      onChange={(e) => {
        const t = clean(e.target.value, 3)
        setText(t)
        onValue(t === "" || t === "." ? 0 : Math.round(Number(t) * 1000))
      }}
      onBlur={() => { focused.current = false; setText(show(text === "" || text === "." ? 0 : Math.round(Number(text) * 1000))) }}
    />
  )
}
