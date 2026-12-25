import http from 'node:http'
import net from 'node:net'
import type { Duplex } from 'node:stream'
import type { IncomingMessage } from 'node:http'

/**
 * Live desktop video websocket. noVNC in the agent's Live screen opens
 *   wss://transovo.ai/api/agent-lab/desktop/view/websockify
 * Next.js route handlers cannot take a websocket upgrade, so this hooks the Node server's "upgrade" event inside the
 * same Next process (same port, no new listener) and forwards that one path to the existing desktop service
 * websocket proxy (/websockify on port 6080), which talks to the local x11vnc.
 *
 * The desktop view PIN is added on the server. The browser must pass the same sign-in check the agent page uses.
 * Every other upgrade is left to Next.js unchanged.
 */
const WS_PATH = '/api/agent-lab/desktop/view/websockify'
const FLAG = Symbol.for('transovo.agentLabDesktopVideoUpgrade')

function desktopViewTarget(): { host: string; port: number } | null {
  const explicit = process.env.AGENT_LAB_DESKTOP_VIEW_URL?.trim()
  const url = explicit || process.env.AGENT_LAB_URL?.trim()
  if (!url) return null
  try {
    const u = new URL(url)
    return { host: u.hostname, port: explicit && u.port ? Number(u.port) : 6080 }
  } catch {
    return null
  }
}

function refuse(socket: Duplex, code: number, text: string) {
  try {
    socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
  } catch {
    socket.destroy()
  }
}

async function allowed(req: IncomingMessage): Promise<boolean> {
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v)
    else if (Array.isArray(v)) headers.set(k, v.join(', '))
  }
  const host = typeof req.headers.host === 'string' ? req.headers.host : 'localhost'
  const request = new Request(`http://${host}${req.url ?? '/'}`, { headers })
  const { resolveBuilderPrincipal } = await import('./builder-auth')
  return (await resolveBuilderPrincipal(request)) !== null
}

function forward(req: IncomingMessage, socket: Duplex, head: Buffer) {
  const target = desktopViewTarget()
  const pin = process.env.AGENT_LAB_TOKEN?.trim()
  if (!target || !pin) return refuse(socket, 503, 'Service Unavailable')

  const url = new URL(req.url ?? '/', 'http://localhost')
  const upstream = net.connect(target.port, target.host)
  upstream.setNoDelay(true)
  let opened = false

  upstream.on('connect', () => {
    opened = true
    const lines = [`GET /websockify${url.search} HTTP/1.1`]
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i]
      const lower = name.toLowerCase()
      // The browser's cookies and any pin header stay out; the server adds the desktop view PIN itself.
      if (lower === 'cookie' || lower === 'x-desktop-pin' || lower === 'x-session-api-key' || lower === 'host') continue
      lines.push(`${name}: ${req.rawHeaders[i + 1]}`)
    }
    lines.push(`Host: ${target.host}:${target.port}`)
    lines.push(`x-desktop-pin: ${pin}`)
    upstream.write(lines.join('\r\n') + '\r\n\r\n')
    if (head && head.length) upstream.write(head)
    socket.pipe(upstream)
    upstream.pipe(socket)
  })
  const closeBoth = () => {
    socket.destroy()
    upstream.destroy()
  }
  upstream.on('error', () => {
    if (!opened) refuse(socket, 502, 'Bad Gateway')
    else socket.destroy()
    upstream.destroy()
  })
  socket.on('error', closeBoth)
  socket.on('close', () => upstream.destroy())
  upstream.on('close', () => socket.destroy())
}

export function installDesktopVideoUpgrade(): void {
  const proto = http.Server.prototype as unknown as Record<symbol, boolean>
  if (proto[FLAG]) return
  proto[FLAG] = true
  const original = http.Server.prototype.emit
  http.Server.prototype.emit = function (this: http.Server, event: string | symbol, ...args: unknown[]) {
    if (event === 'upgrade') {
      const req = args[0] as IncomingMessage
      const socket = args[1] as Duplex
      const head = args[2] as Buffer
      let pathname = ''
      try {
        pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      } catch {
        pathname = ''
      }
      if (pathname === WS_PATH || pathname === WS_PATH + '/') {
        socket.pause()
        allowed(req)
          .then((ok) => {
            if (!ok) return refuse(socket, 401, 'Unauthorized')
            socket.resume()
            forward(req, socket, head)
          })
          .catch(() => refuse(socket, 401, 'Unauthorized'))
        return true
      }
    }
    return Reflect.apply(original, this, [event, ...args]) as boolean
  } as typeof http.Server.prototype.emit
}
