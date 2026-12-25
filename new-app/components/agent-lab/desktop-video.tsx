'use client'

/**
 * Live video of the agent's computer. This is the existing noVNC desktop view (x11vnc -> desktop service websockify),
 * served through transovo.ai by /api/agent-lab/desktop/view. The picture updates when the screen changes, like a video.
 * It is not a still picture and nothing here reloads it on a timer. Mouse and keyboard go straight to the desktop.
 */
export const DESKTOP_VIDEO_SRC =
  '/api/agent-lab/desktop/view/novnc/vnc.html?autoconnect=1&resize=scale&reconnect=1&path=/api/agent-lab/desktop/view/websockify'

export function DesktopVideo({ className }: { className?: string }) {
  return (
    <iframe
      src={DESKTOP_VIDEO_SRC}
      title="Live video of your agent's computer"
      className={className ?? 'aspect-video w-full rounded border border-border bg-black'}
      allow="clipboard-read; clipboard-write; fullscreen"
    />
  )
}
