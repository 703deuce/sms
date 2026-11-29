/**
 * Page link for an Agent Lab file. The server hands out opaque file ids (chattest-batch 2026-11-28) so links never show
 * the server folder or the job id; a raw /workspace path (an older reply or cached list) still works.
 */
export function agentFileUrl(idOrPath: string, download = false): string {
  const p = String(idOrPath || '')
  const q = p.startsWith('/') ? `path=${encodeURIComponent(p)}` : `f=${encodeURIComponent(p)}`
  return `/api/agent-lab/file?${q}${download ? '&download=1' : ''}`
}
