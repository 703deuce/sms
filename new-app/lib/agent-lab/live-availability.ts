export const THREAD_UNAVAILABLE = 'This chat is temporarily unavailable. Try again, or open another chat.'

export class AgentApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'AgentApiError'
  }
}

/** HTTP responses that should stop automatic live reconnects until the customer asks to retry. */
export function isTerminalThreadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' && (status >= 500 || [401, 403, 404, 410].includes(status))
}
