import WebSocket from 'ws'

/**
 * Liveness of a chat host's stream socket (the stock harness client's one WebSocket per chat host).
 *
 * The host pings every client every 2 s and drops clients that stop answering (stock dsh-api-gateway stream-server
 * heartbeat), but the stock client has no matching check for the host going quiet: a socket whose other end is gone
 * without a close (network drop, host killed, NAT or firewall state lost) stays OPEN here forever, so every follow on it
 * waits forever. This adds the missing half: we ping too, and terminate a socket that has been silent (no ping, pong or
 * message) for `silentMs`. terminate() fires the socket's normal 'close' path, so the stock stream client fails its open
 * streams with its own carrier-lost error and the caller's close handler runs as for any other close.
 */
export const SOCKET_PING_MS = 10_000
export const SOCKET_SILENT_MS = 30_000

export function watchSocketLiveness(
  ws: WebSocket,
  label: string,
  opts: { pingMs?: number; silentMs?: number; log?: Pick<Console, 'warn'> } = {},
): void {
  const pingMs = opts.pingMs ?? SOCKET_PING_MS
  const silentMs = opts.silentMs ?? SOCKET_SILENT_MS
  const log = opts.log ?? console
  let lastHeard = Date.now()
  const heard = () => {
    lastHeard = Date.now()
  }
  ws.on('open', heard)
  ws.on('ping', heard)
  ws.on('pong', heard)
  ws.on('message', heard)
  const timer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return
    const silent = Date.now() - lastHeard
    if (silent > silentMs) {
      log.warn(`[agent-lab harness] ${label} silent for ${Math.round(silent / 1000)} s; dropping it`)
      ws.terminate()
      return
    }
    try {
      ws.ping()
    } catch {
      /* closing */
    }
  }, pingMs)
  timer.unref?.()
  ws.on('close', () => clearInterval(timer))
}
