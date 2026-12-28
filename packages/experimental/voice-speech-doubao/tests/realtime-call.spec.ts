/** One realtime provider connection forwards audio, tools and normalized events. */
import type { AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'
import { afterEach, expect, it, vi } from 'vitest'
import { RealtimeCall } from '../src/realtime-call.ts'

const servers: WebSocketServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
})

async function fixture() {
  const server = new WebSocketServer({ port: 0 })
  servers.push(server)
  await new Promise<void>((resolve) => { server.once('listening', () => { resolve() }) })
  const port = (server.address() as AddressInfo).port
  const received: Array<Record<string, unknown>> = []
  const connected = Promise.withResolvers<WebSocket>()
  server.on('connection', (socket) => {
    connected.resolve(socket)
    socket.on('message', (data) => { received.push(JSON.parse(data.toString()) as Record<string, unknown>) })
  })
  const controller = new AbortController()
  const call = new RealtimeCall({
    url: `ws://127.0.0.1:${port}`, headers: {}, request: { instructions: 'Test call.', speaker: 'zh_female_vv_jupiter_bigtts' },
    maxImageBytes: 160 * 1024, maxFrameBytes: 1 << 20, maxQueueBytes: 1 << 20, timeoutMs: 5000, signal: controller.signal,
  })
  await call.connect()
  return { call, socket: await connected.promise, received, controller }
}

it('sends session.create, audio packets, tool results and a graceful close', async () => {
  const b = await fixture()
  const iterator = b.call.events[Symbol.asyncIterator]()
  await vi.waitFor(() => { expect(b.received.some(message => message.type === 'session.create')).toBe(true) })
  expect(b.received[0]).toMatchObject({ type: 'session.create', session: { model: '1.2.6.1' } })

  b.call.append(Buffer.alloc(640, 1).toString('base64'))
  await vi.waitFor(() => { expect(b.received.some(message => message.type === 'input_audio_buffer.append')).toBe(true) })
  const appended = b.received.find(message => message.type === 'input_audio_buffer.append')!
  expect(Buffer.from(String(appended.audio), 'base64').length).toBe(640)

  const jpeg = Buffer.from('fake-jpeg').toString('base64')
  b.call.appendImage(jpeg, 'frame_1')
  await vi.waitFor(() => { expect(b.received.some(message => message.type === 'input_image_buffer.append')).toBe(true) })
  expect(b.received.find(message => message.type === 'input_image_buffer.append')).toEqual({
    type: 'input_image_buffer.append', frame_id: 'frame_1', image: jpeg,
  })

  b.call.toolResult('call-1', '{"ok":true}')
  await vi.waitFor(() => { expect(b.received.some(message => message.type === 'conversation.item.create')).toBe(true) })
  const result = b.received.find(message => message.type === 'conversation.item.create')!
  expect(result.items).toEqual([{ call_id: 'call-1', role: 'tool', content: [{ type: 'input_text', text: '{"ok":true}' }] }])

  b.socket.send(JSON.stringify({ type: 'session.created', session: { id: 'dialog-1' } }))
  expect(await iterator.next()).toMatchObject({ value: { type: 'session.created', id: 'dialog-1' } })

  b.socket.send(JSON.stringify({ type: 'response.output_audio.delta', audio: 'AAAA' }))
  expect(await iterator.next()).toMatchObject({ value: { type: 'response.output_audio.delta', audio: 'AAAA' } })

  await b.call.close()
  await vi.waitFor(() => { expect(b.received.some(message => message.type === 'session.close')).toBe(true) })
})

it('rejects packets the provider cannot accept and stops on provider close', async () => {
  const b = await fixture()
  expect(() => b.call.append(Buffer.alloc(641).toString('base64'))).toThrow(/protocol/)
  expect(() => b.call.appendImage(Buffer.alloc(160 * 1024 + 1).toString('base64'))).toThrow(/protocol/)
  const iterator = b.call.events[Symbol.asyncIterator]()
  b.socket.send(JSON.stringify({ type: 'session.closed' }))
  expect(await iterator.next()).toMatchObject({ value: { type: 'session.closed' } })
  await expect(iterator.next()).resolves.toMatchObject({ done: true })
  await b.call.close()
})