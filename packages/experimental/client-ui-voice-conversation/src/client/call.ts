/** Shared call state, localized failures, and the command surface the composer binds. */
import type { TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'

/** Localized call failure identity; provider details never enter this browser error. */
export type CallFailure = 'unavailable' | 'permission' | 'microphone' | 'playback' | 'connection'
  | 'camera' | 'cameraPermission' | 'cameraUnavailable'

/** Visible call phase; the provider owns turn detection, so there is no recording phase. */
export type CallPhase = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'stopping' | 'paused'

/** One complete call state; the composer renders it in place of the text editor. */
export interface CallState {
  /** Current phase; `failure` is set only when phase is `error`. */
  phase: CallPhase | 'error'
  /** Localized failure shown with a retry action. */
  failure?: CallFailure
  /** Non-blocking warning that survives the end of the call. */
  warning?: 'receipt'
  /** Milliseconds since the provider session opened. */
  startedAt?: number
  /** Microphone is muted by the user. */
  muted?: boolean
  /** Call audio is muted by the user. */
  speakerMuted?: boolean
  /** Last transcribed user utterance. */
  userCaption?: string
  /** Assistant text of the current or previous reply. */
  assistantCaption?: string
}

/** Generated realtime methods, shared by the mounted Client namespace. */
export type SpeechRemote = TypertClientRemote['voiceSpeech']

/** Host call registration; the stream owns the current Session's voice state. */
export type PersonalCallRemote = Pick<TypertClientRemote['personalAgent'], 'call'>

/** Commands the composer uses for one live call. */
export interface VoiceCallHandle {
  /** Open the provider session and start the call. */
  start(): Promise<void>
  /** End the call from a user gesture, saving its receipt. */
  hangup(): Promise<void>
  /** Stop owned resources without cancelling Agent work. */
  dispose(showIdle?: boolean): Promise<void>
  /** Keep the call alive while its page is hidden. */
  setBackgrounded(hidden: boolean): Promise<void>
  /** Pause microphone admission and playback for a voice preview. */
  pauseForPreview(): Promise<() => Promise<void>>
  /** Turn this call's camera on or off; audio-only calls ignore it. */
  setCameraEnabled(enabled: boolean): Promise<void>
  /** Mute or unmute the microphone without ending the call. */
  setMuted(muted: boolean): void
  /** Mute or unmute call playback without ending the call. */
  setSpeakerMuted(muted: boolean): void
}