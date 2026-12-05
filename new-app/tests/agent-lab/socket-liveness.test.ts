/**
 * The chat host's stream socket going quiet without a close (Dec 5 2026 freeze): the stock harness client keeps such a
 * socket OPEN forever and a follow on it waits forever. Reproduced here with a real `ws` server that stops answering
 * (no pings, no pongs, no frames, no close) and the stock stream client (dsh-api-gateway RemoteStreamMuxClient, as the
 * transovo.ai server uses it for `interactions=none`).
 */
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { watchSocketLiveness } from '@/lib/server/agent-lab-socket-liveness'

// The stock stream client is not in the package's public exports; load its published source (package export "./src/*").
// A non-literal specifier keeps tsc (no .ts-extension imports in this app) out of the vendored source.
const STOCK_STREAM_CLIENT = '@deepseek-ai/dsh-api-gateway/src/client/stream-client.ts'
const stock = () => import(/* @vite-ignore */ STOCK_STREAM_CLIENT) as Promise<{ RemoteStreamMuxClient: new (open: () => any, wait: boolean) => any }>

const servers: WebSocketServer[] = []
afterEach(async () => {
  for (const s of servers.splice(0)) {
    for (const c of s.clients) c.terminate()
    await new Promise((r) => s.close(r))
  }
})

/** A host that accepts the socket and the stream's `open` frame, then goes silent: no frames, no pongs, no close. */
async function silentHost(answerPings: boolean) {
  const wss = new WebSocketServer({ port: 0, autoPong: answerPings })
  servers.push(wss)
  await once(wss, 'listening')
  return `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`
}

async function followUntilSettled(url: string, watch: boolean, waitMs: number) {
  const { RemoteStreamMuxClient } = await stock()
  const opened: WebSocket[] = []
  const mux = new RemoteStreamMuxClient(() => {
    const ws = new WebSocket(url)
    if (watch) watchSocketLiveness(ws, 'test socket', { pingMs: 100, silentMs: 400, log: { warn: () => {} } })
    opened.push(ws)
    return ws as any
  }, false)
  mux.start()
  const abort = new AbortController()
  const result = (async () => {
    try {
      for await (const _ of mux.open('session.follow', { args: {} }, abort.signal)) {
        /* nothing arrives */
      }
      return 'ended'
    } catch (err) {
      return `failed: ${String((err as Error).message)}`
    }
  })()
  const outcome = await Promise.race([result, new Promise<string>((r) => setTimeout(() => r('still waiting'), waitMs))])
  abort.abort()
  await mux.close()
  return outcome
}

describe('chat host socket liveness', () => {
  it('without the watchdog, a follow on a silent host socket never settles (the freeze)', async () => {
    const url = await silentHost(false)
    expect(await followUntilSettled(url, false, 1500)).toBe('still waiting')
  })

  it('with the watchdog, the silent socket is dropped and the follow fails with the stock carrier-lost error', async () => {
    const url = await silentHost(false)
    expect(await followUntilSettled(url, true, 1500)).toMatch(/^failed: api gateway: Remote stream WebSocket/)
  })

  it('a quiet but healthy host (answers pings) is kept: no false drop while a turn runs without events', async () => {
    const url = await silentHost(true)
    expect(await followUntilSettled(url, true, 1500)).toBe('still waiting')
  })
})
