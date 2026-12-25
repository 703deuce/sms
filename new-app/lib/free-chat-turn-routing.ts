export type FreeChatMediaKind = 'image' | 'video' | 'audio'

/** Structural routing only (not free-text): binary media vs harness with web_search. */
export function shouldUseMultimodalFreeChatPath(opts: {
  media: { kind: FreeChatMediaKind }[]
  webSearch: boolean
  hasMuseKey: boolean
}): boolean {
  if (opts.media.length === 0) return false
  if (!opts.hasMuseKey) {
    return opts.media.some((m) => m.kind !== 'image')
  }
  return opts.media.some((m) => m.kind === 'video' || m.kind === 'audio') || opts.webSearch === false
}