import 'server-only'
import net from 'node:net'

type ParsedRedisUrl = { host: string; port: number; password?: string }

function parseRedisUrl(): ParsedRedisUrl | null {
  const raw = process.env.REDIS_URL?.trim() || process.env.BULLMQ_REDIS_URL?.trim() || ''
  if (!raw) return null
  try {
    const u = new URL(raw.includes('://') ? raw : `redis://${raw}`)
    return {
      host: u.hostname || '127.0.0.1',
      port: Number(u.port || 6379),
      password: u.password ? decodeURIComponent(u.password) : undefined,
    }
  } catch {
    return null
  }
}

function encodeCommand(args: string[]): Buffer {
  const parts: string[] = [`*${args.length}\r\n`]
  for (const a of args) {
    const b = Buffer.from(a, 'utf8')
    parts.push(`$${b.length}\r\n${a}\r\n`)
  }
  return Buffer.from(parts.join(''), 'utf8')
}

export function isRedisConfigured(): boolean {
  return parseRedisUrl() !== null
}

/** Fire-and-forget or short-timeout single Redis command (SET, DEL, PUBLISH, GET). */
export async function redisCmd(args: string[], timeoutMs = 1500): Promise<string | null> {
  const cfg = parseRedisUrl()
  if (!cfg) return null
  return new Promise((resolve) => {
    let settled = false
    const done = (v: string | null) => {
      if (settled) return
      settled = true
      try { sock.destroy() } catch {}
      resolve(v)
    }
    const sock = net.createConnection({ host: cfg.host, port: cfg.port })
    sock.setTimeout(timeoutMs, () => done(null))
    sock.on('error', () => done(null))
    let buf = ''
    let authed = !cfg.password
    sock.on('connect', () => {
      if (cfg.password) sock.write(encodeCommand(['AUTH', cfg.password]))
      else sock.write(encodeCommand(args))
    })
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8')
      if (!authed) {
        const idx = buf.indexOf('\r\n')
        if (idx === -1) return
        buf = buf.slice(idx + 2)
        authed = true
        sock.write(encodeCommand(args))
        return
      }
      if (buf.startsWith('+') || buf.startsWith(':')) {
        const idx = buf.indexOf('\r\n')
        if (idx !== -1) done(buf.slice(1, idx))
      } else if (buf.startsWith('$-1\r\n')) {
        done(null)
      } else if (buf.startsWith('$')) {
        const idx = buf.indexOf('\r\n')
        if (idx === -1) return
        const len = Number(buf.slice(1, idx))
        const rest = buf.slice(idx + 2)
        if (rest.length >= len + 2) done(rest.slice(0, len))
      } else if (buf.startsWith('-')) {
        done(null)
      }
    })
  })
}

/** Persistent pub/sub listener for cross-replica notifications (auto-reconnects on drop). */
export function subscribeRedisChannel(channel: string, onMessage: (payload: string) => void): () => void {
  const cfg = parseRedisUrl()
  if (!cfg) return () => {}
  let closed = false
  let sock: net.Socket | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  const connect = () => {
    if (closed) return
    sock = net.createConnection({ host: cfg.host, port: cfg.port })
    let buf = ''
    sock.on('connect', () => {
      if (!sock) return
      if (cfg.password) sock.write(encodeCommand(['AUTH', cfg.password]))
      sock.write(encodeCommand(['SUBSCRIBE', channel]))
    })
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8')
      // Parse simple RESP2 array frames for pub/sub messages: *3\r\n$7\r\nmessage\r\n$...\r\n<ch>\r\n$<len>\r\n<payload>\r\n
      while (true) {
        const marker = buf.indexOf('$7\r\nmessage\r\n')
        if (marker === -1) {
          if (buf.length > 65536) buf = buf.slice(-8192)
          break
        }
        const afterType = buf.slice(marker + 13)
        const chLenEnd = afterType.indexOf('\r\n')
        if (chLenEnd === -1) break
        const chLen = Number(afterType.slice(1, chLenEnd))
        const afterCh = afterType.slice(chLenEnd + 2 + chLen + 2)
        if (!afterCh.startsWith('$')) break
        const pLenEnd = afterCh.indexOf('\r\n')
        if (pLenEnd === -1) break
        const pLen = Number(afterCh.slice(1, pLenEnd))
        const payloadStart = pLenEnd + 2
        if (afterCh.length < payloadStart + pLen + 2) break
        const payload = afterCh.slice(payloadStart, payloadStart + pLen)
        buf = afterCh.slice(payloadStart + pLen + 2)
        try { onMessage(payload) } catch {}
      }
    })
    const reconnect = () => {
      if (closed) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(connect, 3000)
    }
    sock.on('error', reconnect)
    sock.on('close', reconnect)
  }

  connect()
  return () => {
    closed = true
    if (timer) clearTimeout(timer)
    try { sock?.destroy() } catch {}
  }
}
