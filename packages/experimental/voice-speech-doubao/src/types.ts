/** Browser-safe request, catalog, and event types for Doubao realtime voice calls. */
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings/types'

/** One compatible realtime speaker. */
export interface VoiceSpeaker {
  /** Doubao speaker identifier. */
  speaker: string
  /** Official speaker name; a custom speaker uses its configured identifier. */
  name: string
}

/** Complete voice selection, saved on the Host or supplied for one preview. */
export interface VoicePreferences {
  /** Doubao speaker identifier. */
  speaker: string
  /** Integer provider rate from -50 through 100; zero keeps the original rate. */
  speed: number
}

/** Voice choices shared with the voice-call Client; credential values never appear here. */
export interface VoiceSpeechCatalog {
  /** Reference names only; secret values never leave the Host. */
  credentialRefs?: { apiKey: string; appId: string; accessToken: string }
  /** Current saved selection; a request preview never changes it. */
  voice: VoicePreferences
  /** Compatible speaker presets, including the configured custom speaker when needed. */
  voices: VoiceSpeaker[]
  /** Loader entry id used by ConfigForm; absent outside a profile composition. */
  settingsNamespace?: SettingsNamespace
  /** Maximum Unicode code points accepted by one hold phrase or preview. */
  maxTextLength: number
}

/** One consecutive PCM16 little-endian mono audio chunk. */
export interface VoiceAudioChunk {
  /** Actual rate for this request; always 24 kHz for the realtime provider. */
  sampleRate?: number
  /** Canonical base64 audio at the reported sample rate. */
  audio: string
}

/** One declared string argument inside a function tool schema. */
export interface RealtimeToolProperty {
  /** JSON Schema scalar type. */
  type: string
  /** Optional argument description shown to the model. */
  description?: string
}

/** Argument object schema for one function tool; nested objects are intentionally unsupported for now. */
export interface RealtimeToolParameters {
  /** Always an object argument. */
  type: 'object'
  /** Named string arguments. */
  properties: Readonly<Record<string, RealtimeToolProperty>>
  /** Required argument names. */
  required?: readonly string[]
}

/**
 * One function tool declared to the realtime voice model.
 * The model only emits call arguments; the Client executes them and returns
 * the result under the same call id.
 */
export interface RealtimeTool {
  /** Provider tool kind; always a function. */
  type: 'function'
  /** Function name the model must call. */
  name: string
  /** Natural-language description of when to call it. */
  description: string
  /** JSON Schema describing the argument object. */
  parameters: RealtimeToolParameters
}

/** One function call announced by the realtime model. */
export interface RealtimeFunctionCall {
  /** Provider call id; the result must reuse it. */
  callId: string
  /** Declared function name. */
  name: string
  /** Raw JSON argument string. */
  arguments: string
}

/**
 * Normalized downstream event. ASR `delta` events repeat the full hypothesis
 * so far, while assistant text deltas are incremental.
 */
export type RealtimeEvent =
  | { type: 'session.created'; id?: string }
  | { type: 'session.updated' | 'session.closed' | 'input_audio_buffer.committed' | 'response.canceled' }
  | { type: 'response.created' }
  | { type: 'conversation.item.input_audio_transcription.started' }
  | { type: 'conversation.item.input_audio_transcription.delta' | 'conversation.item.input_audio_transcription.completed' | 'conversation.item.input_audio_transcription.failed'; text: string }
  | { type: 'response.output_text.delta' | 'response.output_text.done'; text: string }
  | { type: 'response.output_audio.started' | 'response.output_audio.done' }
  | { type: 'response.output_audio.delta'; audio: string }
  | { type: 'response.function_call_arguments.done'; items: readonly RealtimeFunctionCall[] }
  | { type: 'response.done' }
  | { type: 'error'; code?: number; message: string }

/** Client-to-Host items carried on the same logical realtime stream. */
export type RealtimeUplink =
  | { type: 'audio'; audio: string }
  | { type: 'image'; image: string; frameId?: string }
  | { type: 'toolResult'; callId: string; output: string }
  | { type: 'cancel' }
  | { type: 'mute' }
  | { type: 'unmute' }
  | { type: 'close' }

/** One short phrase synthesized by a throwaway Seeduplex session in the call's voice. */
export interface RealtimeWaitSpeechRequest {
  /** Plain phrase to speak. */
  text: string
  /** Speaker to reuse; omission uses the saved Host voice. */
  speaker?: string
  /** Provider rate to reuse; omission uses the saved Host voice. */
  speed?: number
}

/** Session instructions, voice and tools for one realtime call. */
export interface RealtimeCallRequest {
  /** System message guiding chat and audio style. */
  instructions: string
  /** Seeduplex voice identifier. */
  speaker: string
  /** Provider speech rate in [-50, 100]. */
  speed?: number
  /** Provider loudness in [-50, 100]. */
  loudness?: number
  /** Function tools callable by the model. */
  tools?: readonly RealtimeTool[]
  /** Existing dialog id to continue; omitted starts a fresh context. */
  dialogId?: string
  /** Request the SeedRealtime 1.0 session that accepts camera frames. */
  video?: boolean
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** Invalid realtime request, hold phrase, or configured limit. */
    'voice-speech/invalid-request': { reason: 'audio' | 'text' | 'voice' | 'limit' }
    /** Neither supported credential combination resolved. */
    'voice-speech/missing-credentials': { operation: 'realtime' }
    /** Speech provider failure; a call or preview may already have started. */
    'voice-speech/provider-failed': { operation: 'realtime'; reason: 'network' | 'protocol' | 'rejected' | 'timeout' }
  }
}
