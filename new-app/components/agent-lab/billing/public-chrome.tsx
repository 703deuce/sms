import { billingFontVars } from "@/lib/billing/fonts"
import { cn } from "@/lib/utils"

/** Wraps public estimate and invoice pages with the document font variables. */
export function PublicChrome({ children }: { children: React.ReactNode }) {
  return <div className={cn(billingFontVars, "min-h-dvh bg-muted/30 text-foreground")}>{children}</div>
}
