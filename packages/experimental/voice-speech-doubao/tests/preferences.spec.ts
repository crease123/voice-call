/** Realtime voice choices admit verified speakers and one deployment-owned custom voice. */
import { expect, it } from 'vitest'
import { voicePreferences, voiceSpeakers } from '../src/preferences.ts'

it('lists the verified speakers followed by the configured custom voice', () => {
  expect(voiceSpeakers('zh_female_xiaohe_uranus_bigtts').map(voice => voice.speaker)).toEqual([
    'zh_female_xiaohe_uranus_bigtts', 'zh_female_vv_uranus_bigtts', 'zh_male_m191_uranus_bigtts', 'zh_male_taocheng_uranus_bigtts',
  ])
  expect(voiceSpeakers('custom-voice').at(-1)).toEqual({ speaker: 'custom-voice', name: 'custom-voice' })
})

it('validates complete preferences and refuses unknown voices or unbounded rates', () => {
  expect(voicePreferences({ speaker: 'zh_male_taocheng_uranus_bigtts', speed: 40 }, 'custom-voice'))
    .toEqual({ speaker: 'zh_male_taocheng_uranus_bigtts', speed: 40 })
  expect(voicePreferences({ speaker: 'custom-voice', speed: 0 }, 'custom-voice')).toEqual({ speaker: 'custom-voice', speed: 0 })
  expect(() => voicePreferences({ speaker: 'unknown', speed: 0 }, 'custom-voice')).toThrow('Unsupported realtime voice')
  expect(() => voicePreferences({ speaker: 'zh_male_taocheng_uranus_bigtts', speed: 101 }, 'custom-voice')).toThrow()
  expect(() => voicePreferences({ speaker: 'zh_male_taocheng_uranus_bigtts' }, 'custom-voice')).toThrow()
})
