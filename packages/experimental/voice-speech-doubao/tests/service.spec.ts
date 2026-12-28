/** The realtime service exposes safe voice choices and one provider boundary. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import VoiceSpeechDoubao, { type Options } from '../src/index.ts'

function fixture(credentials: Record<string, string> = {}, patch: Options = {}) {
  const ctx = new Context()
  ctx.provide('credentials', {
    resolve: async (key: string) => credentials[key] === undefined ? undefined : { value: credentials[key], source: 'test' },
  } as never)
  const api = new VoiceSpeechDoubao(ctx, VoiceSpeechDoubao.Config(patch))
  return { ctx, api }
}

it('reports the saved voice, compatible speakers, and credential references without secrets', () => {
  const { api } = fixture({ SPEECH_API_KEY: 'private-key' }, { speaker: 'custom-voice', speed: 15 })
  const catalog = api.catalog(new AbortController().signal)
  expect(catalog.voice).toEqual({ speaker: 'custom-voice', speed: 15 })
  expect(catalog.voices.map(voice => voice.speaker)).toEqual([
    'zh_female_xiaohe_uranus_bigtts', 'zh_female_vv_uranus_bigtts', 'zh_male_m191_uranus_bigtts', 'zh_male_taocheng_uranus_bigtts', 'custom-voice',
  ])
  expect(catalog.credentialRefs).toEqual({ apiKey: 'SPEECH_API_KEY', appId: 'SPEECH_APP_ID', accessToken: 'SPEECH_ACCESS_TOKEN' })
  expect(catalog.maxTextLength).toBe(600)
  expect(JSON.stringify(catalog)).not.toContain('private-key')
})

it('requires configured realtime credentials before a call or preview starts', async () => {
  const { api } = fixture()
  await expect(api.waitSpeech({ text: '稍等。' }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'voice-speech/missing-credentials', details: { operation: 'realtime' } })
  const stream = api.realtime({ instructions: 'Talk briefly.', speaker: 'zh_female_xiaohe_uranus_bigtts' }, new AbortController().signal)
  await expect((async () => { for await (const _event of stream) { /* provider never opens */ } })())
    .rejects.toThrow('Realtime voice requires a Remote invocation')
})

it('rejects empty, oversized and unknown-voice hold phrases before any provider call', async () => {
  const { api } = fixture({ SPEECH_API_KEY: 'test-key' })
  await expect(api.waitSpeech({ text: '   ' }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'voice-speech/invalid-request', details: { reason: 'text' } })
  await expect(api.waitSpeech({ text: '这是一段很长的提示语'.repeat(100) }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'voice-speech/invalid-request', details: { reason: 'text' } })
  await expect(api.waitSpeech({ text: '稍等。', speaker: 'unknown-voice' }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'voice-speech/invalid-request', details: { reason: 'voice' } })
})

it('accepts only secure or loopback realtime endpoints and bounded rates', () => {
  const ctx = new Context()
  ctx.provide('credentials', { resolve: async () => undefined } as never)
  expect(() => new VoiceSpeechDoubao(ctx, VoiceSpeechDoubao.Config({ realtimeUrl: 'https://example.com/realtime' } as Options))).toThrow()
  expect(() => VoiceSpeechDoubao.Config({ speed: 101 } as Options)).toThrow()
  expect(VoiceSpeechDoubao.Config({ speed: -50 } as Options).speed.get()).toBe(-50)
  expect(VoiceSpeechDoubao.Config({ realtimeUrl: 'ws://127.0.0.1:8765' } as Options).realtimeUrl).toBe('ws://127.0.0.1:8765')
})
