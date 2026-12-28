/** Seeduplex 3.0 realtime session framing and event decoding; no network access. */
import { z } from 'zod'
import type { RealtimeEvent, RealtimeFunctionCall, RealtimeTool } from './types.ts'

/** Endpoint of the full-duplex realtime dialogue service. */
export const REALTIME_URL = 'wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue'
/** Model value fixed by the Seeduplex 3.0 protocol. */
export const REALTIME_MODEL = '1.2.6.1'
/** Endpoint of the omni-modal realtime service used by SeedRealtime 1.0. */
export const REALTIME_VIDEO_URL = 'wss://openspeech.bytedance.com/api/v3/realtime'
/** Model value fixed by the SeedRealtime 1.0 protocol. */
export const REALTIME_VIDEO_MODEL = '1.3.0.0'
/** Input sample rate the service accepts. */
export const REALTIME_INPUT_RATE = 16000
/** Output sample rate the service emits. */
export const REALTIME_OUTPUT_RATE = 24000
/** One 20 ms input packet in bytes at 16 kHz mono PCM16. */
export const REALTIME_PACKET_BYTES = 640

/** Malformed or oversized provider traffic, translated by the owning service. */
export class RealtimeProtocolFailure extends Error {
  /** @param reason - stable failure category without provider or credential contents. */
  constructor(readonly reason: 'protocol' | 'limit') { super(`Realtime voice ${reason} failure`) }
}

/** Session instruction, voice and tool choice for one call. */
export interface RealtimeSessionOptions {
  /** System message guiding chat and audio style. */
  instructions: string
  /** Seeduplex voice identifier. */
  voice: string
  /** Provider speech rate in [-50, 100]. */
  speed?: number
  /** Provider output loudness in [-50, 100]. */
  loudness?: number
  /** Function tools callable by the model. */
  tools?: readonly RealtimeTool[]
  /** Existing dialog id to continue; omitted starts a fresh context. */
  dialogId?: string
  /** Provider model value; omitted uses the audio-only Seeduplex model. */
  model?: string
  /** Protocol family: Seeduplex uses `sample_rate`, SeedRealtime uses `rate`. */
  protocol?: 'duplex' | 'realtime'
  /** Camera declaration required by the SeedRealtime 1.0 session. */
  video?: { frameFormat: 'JPEG' | 'PNG'; frameRate: 2 }
  /** Ask the provider to retrieve songs and sing when the user requests it. */
  enableMusic?: boolean
  /** Let the model speak up proactively when it has something useful to add. */
  proactiveSpeak?: boolean
}

/** One tool result returned to a pending function call. */
export interface RealtimeToolResult {
  /** Provider call id copied from the request. */
  callId: string
  /** JSON-serialized tool output. */
  output: string
}

const envelope = z.object({ type: z.string() }).passthrough()
const audio = z.object({ audio: z.string().optional(), delta: z.string().optional() }).passthrough()
const text = z.object({ text: z.string().optional(), delta: z.string().optional(), transcript: z.string().optional() }).passthrough()

function textOf(value: unknown): string {
  const parsed = text.safeParse(value)
  if (!parsed.success) return ''
  return parsed.data.text ?? parsed.data.delta ?? parsed.data.transcript ?? ''
}

function audioOf(value: unknown): string {
  const parsed = audio.safeParse(value)
  if (!parsed.success) return ''
  return parsed.data.audio ?? parsed.data.delta ?? ''
}

function boundedInteger(name: string, value: number | undefined, low: number, high: number): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isInteger(value) || value < low || value > high) throw new Error(`${name} must be an integer in [${low}, ${high}]`)
  return value
}

/**
 * Build the session.create request for one call.
 * @param options - instructions, voice, rate, loudness, tools and optional continuation id.
 * @returns JSON body sent as the first upstream text frame.
 */
export function realtimeSessionCreate(options: RealtimeSessionOptions): Record<string, unknown> {
  const voice = options.voice.trim()
  if (!voice || voice.length > 200) throw new Error('voice must be a nonempty voice identifier')
  if (options.instructions.length > 200_000) throw new Error('instructions are too long for one session')
  const model = options.model?.trim() || REALTIME_MODEL
  if (options.protocol === 'realtime' && !options.video) throw new Error('SeedRealtime sessions must declare their video format')
  const rateKey = options.protocol === 'realtime' ? 'rate' : 'sample_rate'
  const session: Record<string, unknown> = {
    model,
    instructions: options.instructions,
    audio: {
      input: { format: { type: 'pcm', [rateKey]: REALTIME_INPUT_RATE } },
      output: {
        format: { type: 'pcm_s16le', [rateKey]: REALTIME_OUTPUT_RATE },
        voice,
        ...(options.speed === undefined ? {} : { speed: boundedInteger('speed', options.speed, -50, 100) }),
        ...(options.loudness === undefined ? {} : { loudness: boundedInteger('loudness', options.loudness, -50, 100) }),
      },
    },
    ...(options.tools === undefined || options.tools.length === 0 ? {} : { tools: options.tools }),
  }
  if (options.dialogId !== undefined && options.dialogId.trim() !== '') session.id = options.dialogId.trim()
  const frame = { type: 'session.create', session } as Record<string, unknown>
  const extension: Record<string, unknown> = {}
  if (options.video !== undefined) extension.video = { frame_format: options.video.frameFormat, frame_rate: options.video.frameRate }
  if (options.enableMusic === true) {
    // Seeduplex accepts music under session.extension.dialog.extra; SeedRealtime uses the root extension.
    if (options.protocol === 'realtime') extension.dialog = { extra: { enable_music: true } }
    else session.extension = { dialog: { extra: { enable_music: true } } }
  }
  if (options.proactiveSpeak === true) extension.extra = { enable_proactive_speak: true }
  if (Object.keys(extension).length > 0) frame.extension = extension
  return frame
}

/**
 * Build one 20 ms microphone packet.
 * @param pcm - PCM16 little-endian mono samples at 16 kHz; exactly 640 bytes are expected.
 * @param eventId - optional trace id echoed by the provider.
 * @returns input_audio_buffer.append body.
 */
export function realtimeAudioAppend(pcm: Buffer, eventId?: string): Record<string, unknown> {
  if (pcm.length === 0 || pcm.length > REALTIME_PACKET_BYTES) throw new Error(`audio packet must be 1..${REALTIME_PACKET_BYTES} bytes`)
  return { type: 'input_audio_buffer.append', ...(eventId === undefined ? {} : { event_id: eventId }), audio: pcm.toString('base64') }
}

/**
 * Build one camera frame packet for SeedRealtime 1.0.
 * @param image - canonical base64 JPEG or PNG matching the session frame_format.
 * @param frameId - optional client sequence id echoed by the provider for tracing.
 * @returns input_image_buffer.append body.
 */
export function realtimeImageAppend(image: string, frameId?: string): Record<string, unknown> {
  if (!image) throw new Error('image must be nonempty')
  return { type: 'input_image_buffer.append', ...(frameId === undefined ? {} : { frame_id: frameId }), image }
}

/**
 * Build the packet that keeps the upstream alive while the microphone is muted.
 * @returns input_audio_mute.commit body.
 */
export function realtimeAudioMuted(): Record<string, unknown> { return { type: 'input_audio_mute.commit' } }

/**
 * Build the packet that resumes microphone input after a mute.
 * @returns input_audio_unmute.commit body.
 */
export function realtimeAudioUnmuted(): Record<string, unknown> { return { type: 'input_audio_unmute.commit' } }

/**
 * Build a barge-in request that cancels the response in progress.
 * @returns response.cancel body.
 */
export function realtimeCancelResponse(): Record<string, unknown> { return { type: 'response.cancel' } }

/**
 * Build the graceful session close frame.
 * @returns session.close body.
 */
export function realtimeClose(): Record<string, unknown> { return { type: 'session.close' } }

/**
 * Build the function-call result frame; every call id must match its request.
 * @param results - executed tool outputs paired with provider call ids.
 * @returns conversation.item.create body carrying tool-role items.
 */
export function realtimeToolResults(results: readonly RealtimeToolResult[]): Record<string, unknown> {
  if (results.length === 0) throw new Error('at least one tool result is required')
  const items = results.map(({ callId, output }) => {
    if (!callId.trim()) throw new Error('callId must be nonempty')
    return { call_id: callId, role: 'tool', content: [{ type: 'input_text', text: output }] }
  })
  return { type: 'conversation.item.create', items }
}

/**
 * Build a text-to-speech frame used for greetings and delegated results.
 * @param speech - plain text to speak with the session voice.
 * @param eventId - optional trace id.
 * @returns speech_text_buffer.commit body.
 */
export function realtimeSpeak(speech: string, eventId?: string): Record<string, unknown> {
  if (!speech.trim()) throw new Error('speech text must be nonempty')
  return { type: 'speech_text_buffer.commit', ...(eventId === undefined ? {} : { event_id: eventId }), text: speech }
}

/**
 * Decode one downstream text frame into the normalized event union.
 * @param raw - complete text message.
 * @param maxBytes - maximum admitted UTF-8 frame size.
 * @returns normalized event, or undefined for an unrecognized type.
 */
export function realtimeEvent(raw: string, maxBytes: number): RealtimeEvent | undefined {
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new RealtimeProtocolFailure('limit')
  let value: unknown
  try { value = JSON.parse(raw) } catch (_error) { throw new RealtimeProtocolFailure('protocol') }
  const parsed = envelope.safeParse(value)
  if (!parsed.success) throw new RealtimeProtocolFailure('protocol')
  const event = parsed.data
  switch (event.type) {
    case 'session.created': {
      const session = z.object({ session: z.object({ id: z.string().optional() }).optional() }).passthrough().safeParse(value)
      const id = session.success ? session.data.session?.id : undefined
      return id === undefined ? { type: 'session.created' } : { type: 'session.created', id }
    }
    case 'session.updated':
    case 'session.closed':
    case 'input_audio_buffer.committed':
    case 'response.canceled':
      return { type: event.type }
    case 'response.created':
      return { type: 'response.created' }
    case 'conversation.item.input_audio_transcription.started':
      return { type: event.type }
    case 'conversation.item.input_audio_transcription.delta':
    case 'conversation.item.input_audio_transcription.completed':
    case 'conversation.item.input_audio_transcription.failed':
      return { type: event.type, text: textOf(value) }
    case 'response.output_text.delta':
    case 'response.output_text.done':
      return { type: event.type, text: textOf(value) }
    case 'response.output_audio.started':
    case 'response.output_audio.done':
      return { type: event.type }
    case 'response.output_audio.delta':
      return { type: event.type, audio: audioOf(value) }
    case 'response.function_call_arguments.done': {
      const items = z.object({ items: z.union([z.array(z.record(z.string(), z.unknown())), z.record(z.string(), z.unknown())]).optional() }).passthrough().safeParse(value)
      const rows = items.success ? (Array.isArray(items.data.items) ? items.data.items : items.data.items === undefined ? [] : [items.data.items]) : []
      const calls = rows.flatMap<RealtimeFunctionCall>(row => {
        const callId = typeof row.call_id === 'string' ? row.call_id : typeof row.callId === 'string' ? row.callId : ''
        const name = typeof row.name === 'string' ? row.name : ''
        const rawArguments = row.arguments
        const args = typeof rawArguments === 'string' ? rawArguments : JSON.stringify(rawArguments ?? {})
        return callId && name ? [{ callId, name, arguments: args }] : []
      })
      return { type: event.type, items: calls }
    }
    case 'response.done':
      return { type: event.type }
    case 'error': {
      const code = typeof event.code === 'number' ? event.code : typeof event.status_code === 'number' ? event.status_code : undefined
      const message = typeof event.message === 'string' ? event.message : 'Realtime provider error'
      return { type: 'error', ...(code === undefined ? {} : { code }), message }
    }
    default:
      return undefined
  }
}
