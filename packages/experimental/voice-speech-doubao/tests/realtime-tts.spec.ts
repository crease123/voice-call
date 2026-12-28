/** The throwaway Seeduplex session returns exactly the phrase audio and closes. */
import type { AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'
import { afterEach, expect, it } from 'vitest'
import { synthesizeRealtimeSpeech } from '../src/realtime-tts.ts'

const servers: WebSocketServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
})

it('collects PCM from one temporary realtime session', async () => {
  const server = new WebSocketServer({ port: 0 })
  servers.push(server)
  await new Promise<void>((resolve) => { server.once('listening', () => { resolve() }) })
  const port = (server.address() as AddressInfo).port
  const received: Array<Record<string, unknown>> = []
  server.on('connection', (socket: WebSocket) => {
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as Record<string, unknown>
      received.push(message)
      if (message.type === 'session.create') socket.send(JSON.stringify({ type: 'session.created', session: { id: 'temp' } }))
      if (message.type === 'speech_text_buffer.commit') {
        socket.send(JSON.stringify({ type: 'response.output_audio.started' }))
        socket.send(JSON.stringify({ type: 'response.output_audio.delta', audio: Buffer.from([1, 2]).toString('base64') }))
        socket.send(JSON.stringify({ type: 'response.output_audio.delta', audio: Buffer.from([3, 4]).toString('base64') }))
        socket.send(JSON.stringify({ type: 'response.output_audio.done' }))
      }
    })
  })
  const controller = new AbortController()
  const audio = await synthesizeRealtimeSpeech({
    url: `ws://127.0.0.1:${port}`, headers: {}, text: '稍等。', speaker: 'voice',
    maxFrameBytes: 1 << 20, maxAudioBytes: 1 << 20, timeoutMs: 5000, signal: controller.signal,
  })
  expect([...audio]).toEqual([1, 2, 3, 4])
  expect(received.some(message => message.type === 'session.create')).toBe(true)
  expect(received.some(message => message.type === 'speech_text_buffer.commit')).toBe(true)
})