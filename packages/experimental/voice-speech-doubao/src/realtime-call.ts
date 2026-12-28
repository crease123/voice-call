/** One Seeduplex WebSocket session owned by a single Remote stream generation. */
import WebSocket, { type RawData } from 'ws'
import { randomUUID } from 'node:crypto'
import {
  RealtimeProtocolFailure, realtimeAudioAppend, realtimeAudioMuted, realtimeAudioUnmuted, realtimeCancelResponse,
  realtimeClose, realtimeEvent, realtimeImageAppend, realtimeSessionCreate, realtimeToolResults,
} from './realtime.ts'
import type { RealtimeEvent, RealtimeUplink } from './types.ts'
import type { RealtimeCallRequest } from './types.ts'

/** Bounded downlink queue; a slow browser fails explicitly instead of growing without limit. */
export class RealtimeQueue {
  private readonly items: RealtimeEvent[] = []
  private bytes = 0
  private closed = false
  private failure: Error | undefined
  private wake: (() => void) | undefined

  /** @param maxBytes - maximum queued JSON bytes for one call. */
  constructor(private readonly maxBytes: number) {}

  /** Queue one event or fail this call when its byte limit is exceeded. */
  push(event: RealtimeEvent): void {
    if (this.closed) return
    const bytes = Buffer.byteLength(JSON.stringify(event), 'utf8')
    if (this.bytes + bytes > this.maxBytes) { this.fail(new Error('Realtime audio consumer fell behind')); return }
    this.items.push(event); this.bytes += bytes; this.wake?.()
  }

  /** Stop with a stable failure; late failures are ignored. */
  fail(error: Error): void {
    if (this.closed) return
    this.failure ??= error
    this.finish()
  }

  /** Stop after delivering every queued event. */
  finish(): void { this.closed = true; this.wake?.(); this.wake = undefined }

  /**
   * Drain until closed or aborted.
   * @param signal - Remote generation cancellation.
   * @returns ordered normalized provider events.
   */
  async *read(signal: AbortSignal): AsyncIterable<RealtimeEvent> {
    const abort = (): void => { this.finish() }
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    try {
      while (this.items.length > 0 || !this.closed) {
        const event = this.items.shift()
        if (event !== undefined) { this.bytes -= Buffer.byteLength(JSON.stringify(event), 'utf8'); yield event; continue }
        if (this.closed) break
        await new Promise<void>((resolve) => { this.wake = resolve })
        this.wake = undefined
      }
      if (this.failure !== undefined) throw this.failure
    } finally {
      signal.removeEventListener('abort', abort)
      this.finish()
    }
  }
}

/** Options for one provider connection; credentials are resolved by the owning service. */
export interface RealtimeCallOptions {
  url: string
  headers: Readonly<Record<string, string>>
  request: RealtimeCallRequest
  /** Provider model value; omitted uses the audio-only protocol default. */
  model?: string
  /** Whether this session accepts camera frames (SeedRealtime 1.0). */
  video?: boolean
  /** Maximum decoded JPEG/PNG bytes accepted per frame. */
  maxImageBytes: number
  maxFrameBytes: number
  maxQueueBytes: number
  timeoutMs: number
  signal: AbortSignal
}

/** Provider connection plus uplink commands; the Client owns audio and tool execution. */
export class RealtimeCall {
  private socket: WebSocket | undefined
  private closing: Promise<void> | undefined
  private readonly queue: RealtimeQueue
  private failed: Error | undefined

  /** @param options - endpoint, request and limits for one call. */
  constructor(private readonly options: RealtimeCallOptions) {
    this.queue = new RealtimeQueue(options.maxQueueBytes)
  }

  /** Downstream events for this generation. */
  get events(): AsyncIterable<RealtimeEvent> { return this.queue.read(this.options.signal) }

  /**
   * Open the provider socket and send session.create.
   * @returns after the handshake and first frame are written.
   */
  async connect(): Promise<void> {
    const socket = new WebSocket(this.options.url, { headers: {
      ...this.options.headers,
      'X-Api-Request-Id': randomUUID(),
      'X-Api-Connect-Id': randomUUID(),
    } })
    this.socket = socket
    socket.on('message', (data: RawData, isBinary: boolean) => { this.receive(data, isBinary) })
    socket.on('close', () => { this.finish() })
    socket.on('error', (error: Error) => { this.fail(error) })
    await this.open(socket)
    if (socket.readyState !== WebSocket.OPEN) throw new Error('Realtime connection closed during startup')
    this.send(realtimeSessionCreate({
      instructions: this.options.request.instructions,
      voice: this.options.request.speaker,
      speed: this.options.request.speed,
      loudness: this.options.request.loudness,
      tools: this.options.request.tools,
      dialogId: this.options.request.dialogId,
      ...(this.options.model === undefined ? {} : { model: this.options.model }),
      enableMusic: true,
      proactiveSpeak: true,
      protocol: this.options.video === true ? 'realtime' : 'duplex',
      ...(this.options.video === true ? { video: { frameFormat: 'JPEG' as const, frameRate: 2 as const } } : {}),
    }))
  }

  /**
   * Forward one 20 ms PCM16 packet; exactly 640 bytes are expected by the provider.
   * @param audio - canonical base64 PCM16 mono 16 kHz samples.
   */
  append(audio: string): void {
    const pcm = Buffer.from(audio, 'base64')
    if (pcm.length === 0 || pcm.length > 640) throw new RealtimeProtocolFailure('protocol')
    this.send(realtimeAudioAppend(pcm, randomUUID()))
  }

  /**
   * Forward one JPEG camera frame; the provider samples at most two per second.
   * @param image - canonical base64 JPEG bytes.
   * @param frameId - optional client sequence id.
   */
  appendImage(image: string, frameId?: string): void {
    const bytes = Buffer.from(image, 'base64')
    if (bytes.length === 0 || bytes.length > this.options.maxImageBytes || bytes.toString('base64') !== image) {
      throw new RealtimeProtocolFailure('protocol')
    }
    this.send(realtimeImageAppend(image, frameId))
  }

  /**
   * Return one executed function result under its provider call id.
   * @param callId - id from response.function_call_arguments.done.
   * @param output - JSON-serialized result text.
   */
  toolResult(callId: string, output: string): void {
    this.send(realtimeToolResults([{ callId, output }]))
  }

  /** Cancel the response currently being spoken. */
  cancel(): void { this.send(realtimeCancelResponse()) }

  /** Keep the upstream alive while the microphone is muted. */
  mute(): void { this.send(realtimeAudioMuted()) }

  /** Resume microphone input after a mute. */
  unmute(): void { this.send(realtimeAudioUnmuted()) }

  /** Read one uplink command and apply it; unknown items are ignored by the gateway. */
  apply(item: RealtimeUplink): void {
    switch (item.type) {
      case 'audio': this.append(item.audio); return
      case 'image': this.appendImage(item.image, item.frameId); return
      case 'toolResult': this.toolResult(item.callId, item.output); return
      case 'cancel': this.cancel(); return
      case 'mute': this.mute(); return
      case 'unmute': this.unmute(); return
      case 'close': this.finish(); return
      default: return
    }
  }

  /** Report a connection or protocol failure to the event reader. */
  fail(error: Error): void { this.failed = error; this.queue.fail(error); this.finish() }

  /** Stop the provider socket; the graceful close frame is best effort. */
  close(): Promise<void> {
    if (this.closing !== undefined) return this.closing
    this.closing = (async () => {
      this.queue.finish()
      const socket = this.socket
      if (socket === undefined) return
      if (socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify(realtimeClose())) } catch (_error) { /* best effort */ }
        await new Promise<void>((resolve) => { setTimeout(resolve, 150) })
      }
      try { socket.terminate() } catch (_error) { /* already closed */ }
    })()
    return this.closing
  }

  private open(socket: WebSocket): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('Realtime connection timed out')) }, this.options.timeoutMs)
      const settle = (error?: Error): void => { clearTimeout(timer); if (error) reject(error); else resolve() }
      socket.once('open', () => { settle() })
      socket.once('error', (error: Error) => { settle(error) })
      socket.once('unexpected-response', (_request, response) => {
        response.resume()
        settle(new Error(`Realtime connection rejected with ${response.statusCode}`))
      })
    })
  }

  private receive(data: RawData, isBinary: boolean): void {
    if (isBinary) { this.fail(new RealtimeProtocolFailure('protocol')); return }
    try {
      const event = realtimeEvent(data.toString(), this.options.maxFrameBytes)
      if (event === undefined) return
      this.queue.push(event)
      if (event.type === 'session.closed') this.finish()
      if (event.type === 'error') this.fail(new Error(event.message))
    } catch (error) { this.fail(error instanceof Error ? error : new RealtimeProtocolFailure('protocol')) }
  }

  private send(body: Record<string, unknown>): void {
    const socket = this.socket
    if (this.failed !== undefined || socket === undefined || socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify(body))
  }

  private finish(): void { this.queue.finish() }
}
