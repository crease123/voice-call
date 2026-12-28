/** One throwaway Seeduplex session used only to synthesize a short hold phrase. */
import WebSocket, { type RawData } from 'ws'
import { randomUUID } from 'node:crypto'
import { RealtimeProtocolFailure, realtimeClose, realtimeEvent, realtimeSessionCreate, realtimeSpeak } from './realtime.ts'

/** Options for one same-voice phrase synthesis; credentials stay resolved by the caller. */
export interface RealtimeSpeechOptions {
  url: string
  headers: Readonly<Record<string, string>>
  text: string
  speaker: string
  /** Provider rate in [-50, 100]; omission keeps the provider default. */
  speed?: number
  maxFrameBytes: number
  maxAudioBytes: number
  timeoutMs: number
  signal: AbortSignal
}

/**
 * Open a short-lived realtime session, ask it to speak one phrase, and collect
 * the PCM. The main call's tool invocation is never touched.
 * @param options - endpoint, credentials, phrase, voice and limits.
 * @returns PCM16 little-endian mono audio at 24 kHz.
 */
export async function synthesizeRealtimeSpeech(options: RealtimeSpeechOptions): Promise<Buffer> {
  options.signal.throwIfAborted()
  const socket = new WebSocket(options.url, { headers: {
    ...options.headers,
    'X-Api-Request-Id': randomUUID(),
    'X-Api-Connect-Id': randomUUID(),
  } })
  const chunks: Buffer[] = []
  let bytes = 0
  let settled = false
  const outcome = Promise.withResolvers<Buffer>()
  const settle = (error?: Error): void => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    if (error !== undefined) { try { socket.terminate() } catch (_closed) { /* already closed */ } ; outcome.reject(error); return }
    try { socket.send(JSON.stringify(realtimeClose())) } catch (_closed) { /* best effort */ }
    settleTimer = setTimeout(() => { try { socket.terminate() } catch (_closed) { /* already closed */ } }, 120)
    outcome.resolve(Buffer.concat(chunks))
  }
  let settleTimer: ReturnType<typeof setTimeout> | undefined
  const timer = setTimeout(() => { settle(new Error('Realtime speech timed out')) }, options.timeoutMs)
  const abort = (): void => { settle(options.signal.reason instanceof Error ? options.signal.reason : new Error('Realtime speech cancelled')) }
  options.signal.addEventListener('abort', abort, { once: true })
  socket.on('open', () => {
    socket.send(JSON.stringify(realtimeSessionCreate({
      instructions: '只朗读给定的短句，不添加、不解释。', voice: options.speaker,
      ...(options.speed === undefined ? {} : { speed: options.speed }),
    })))
  })
  socket.on('message', (data: RawData, isBinary: boolean) => {
    if (isBinary) { settle(new RealtimeProtocolFailure('protocol')); return }
    let event
    try { event = realtimeEvent(data.toString(), options.maxFrameBytes) }
    catch (error) { settle(error instanceof Error ? error : new RealtimeProtocolFailure('protocol')); return }
    if (event === undefined) return
    switch (event.type) {
      case 'session.created':
        try { socket.send(JSON.stringify(realtimeSpeak(options.text, randomUUID()))) } catch (_closed) { /* close event settles */ }
        return
      case 'response.output_audio.delta': {
        const audio = Buffer.from(event.audio, 'base64')
        bytes += audio.length
        if (bytes > options.maxAudioBytes) { settle(new RealtimeProtocolFailure('limit')); return }
        chunks.push(audio)
        return
      }
      case 'response.output_audio.done':
      case 'response.done':
        settle()
        return
      case 'error':
        settle(new Error(event.message))
        return
      default:
        return
    }
  })
  socket.on('error', (error: Error) => { settle(error) })
  socket.on('close', () => { if (!settled) settle(new Error('Realtime speech session closed')) })
  try {
    return await outcome.promise
  } finally {
    options.signal.removeEventListener('abort', abort)
    if (settleTimer !== undefined) clearTimeout(settleTimer)
    try { socket.terminate() } catch (_closed) { /* already closed */ }
  }
}