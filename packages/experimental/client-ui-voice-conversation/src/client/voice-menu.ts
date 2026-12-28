/** Voice-deck state and built-in speaker labels shared by the call sheet and settings. */
import type { VoicePreferences, VoiceSpeaker } from '@deepseek-ai/dsh-voice-speech-doubao/types'

/** Translation keys for the built-in speakers; a custom speaker shows its configured name. */
export type VoiceKey = 'xiaohe' | 'vivi' | 'yunzhou' | 'xiaotian'
/** Built-in speaker identifier to its label key. */
export const VOICE_KEYS: Readonly<Record<string, VoiceKey>> = {
  zh_female_xiaohe_uranus_bigtts: 'xiaohe', zh_female_vv_uranus_bigtts: 'vivi',
  zh_male_m191_uranus_bigtts: 'yunzhou', zh_male_taocheng_uranus_bigtts: 'xiaotian',
}

/** Host catalog the call sheet reads for its voice deck. */
export interface VoiceMenuState {
  /** Idle before the first read; ready once the catalog has been shown. */
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Selection currently saved on the Host; a call reads it when it starts. */
  voice?: VoicePreferences
  /** Speakers the Host admits for the next call. */
  voices?: readonly VoiceSpeaker[]
  /** Loader entry that owns the persisted voice preferences, when mounted by one. */
  namespace?: string
  /** Whether the profile admits writing the persisted selection. */
  writable?: boolean
}
