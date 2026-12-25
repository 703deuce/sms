/**
 * P2-16: plan mode ("plan first") is a Builder option only. Agent Lab asks never enter plan mode, even if a request
 * carries plan=1. Builder and Code projects are created with profile "builder", so their Plan mode stays exactly as set.
 */
export function planModeForChat(profile: string | null | undefined, plan: boolean | undefined): boolean {
  return plan === true && profile === 'builder'
}
