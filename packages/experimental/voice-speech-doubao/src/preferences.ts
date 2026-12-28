/** Verified Seeduplex speakers and request-local voice validation. */
import { z } from 'zod'
import type { VoicePreferences, VoiceSpeaker } from './types.ts'

const speakers = [
  { speaker: 'zh_female_xiaohe_uranus_bigtts', name: '小何 2.0' },
  { speaker: 'zh_female_vv_uranus_bigtts', name: 'Vivi 2.0' },
  { speaker: 'zh_male_m191_uranus_bigtts', name: '云舟 2.0' },
  { speaker: 'zh_male_taocheng_uranus_bigtts', name: '小天 2.0' },
] as const

const preferenceSchema = z.object({
  speaker: z.string().min(1),
  speed: z.number().int().min(-50).max(100),
})

/**
 * Describe compatible built-in speakers and the deployment's own selected speaker.
 * @param configuredSpeaker - saved custom speaker, when outside the verified presets.
 * @returns detached choices.
 */
export function voiceSpeakers(configuredSpeaker: string): VoiceSpeaker[] {
  const choices: VoiceSpeaker[] = speakers.map(voice => ({ ...voice }))
  if (!choices.some(voice => voice.speaker === configuredSpeaker)) {
    choices.push({ speaker: configuredSpeaker, name: configuredSpeaker })
  }
  return choices
}

/**
 * Validate a complete voice selection, including a deployment-owned custom speaker.
 * @param value - preview JSON or resolved saved preferences.
 * @param configuredSpeaker - deployment-owned custom speaker admitted alongside presets.
 * @returns detached validated preferences; an unknown speaker throws.
 */
export function voicePreferences(value: unknown, configuredSpeaker: string): VoicePreferences {
  const voice = preferenceSchema.parse(value)
  if (!voiceSpeakers(configuredSpeaker).some(item => item.speaker === voice.speaker)) {
    throw new Error('Unsupported realtime voice')
  }
  return voice
}