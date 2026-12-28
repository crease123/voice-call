/** Seeduplex framing and event decoding stay pure and bounded. */
import { expect, it } from 'vitest'
import {
  REALTIME_MODEL, REALTIME_OUTPUT_RATE, REALTIME_VIDEO_MODEL, RealtimeProtocolFailure, realtimeAudioAppend, realtimeCancelResponse,
  realtimeClose, realtimeEvent, realtimeImageAppend, realtimeSessionCreate, realtimeSpeak, realtimeToolResults,
} from '../src/realtime.ts'

const tool = { type: 'function' as const, name: 'delegate_to_agent', description: 'Run a task', parameters: { type: 'object' } }

it('builds a Seeduplex session with PCM audio, one voice and declared tools', () => {
  const frame = realtimeSessionCreate({ instructions: 'Be brief.', voice: 'zh_female_vv_jupiter_bigtts', speed: 10, loudness: -5, tools: [tool], dialogId: 'dialog-1' })
  expect(frame.type).toBe('session.create')
  expect(frame.session).toMatchObject({
    id: 'dialog-1', model: REALTIME_MODEL, instructions: 'Be brief.',
    audio: {
      input: { format: { type: 'pcm', sample_rate: 16000 } },
      output: { format: { type: 'pcm_s16le', sample_rate: REALTIME_OUTPUT_RATE }, voice: 'zh_female_vv_jupiter_bigtts', speed: 10, loudness: -5 },
    },
    tools: [tool],
  })
})

it('builds a SeedRealtime session with the camera extension and rate fields', () => {
  const frame = realtimeSessionCreate({
    instructions: 'Watch the scene.', voice: 'zh_female_vv_jupiter_bigtts', model: REALTIME_VIDEO_MODEL,
    protocol: 'realtime', video: { frameFormat: 'JPEG', frameRate: 2 },
  })
  expect(frame).toMatchObject({
    type: 'session.create',
    session: {
      model: REALTIME_VIDEO_MODEL,
      audio: {
        input: { format: { type: 'pcm', rate: 16000 } },
        output: { format: { type: 'pcm_s16le', rate: REALTIME_OUTPUT_RATE } },
      },
    },
    extension: { video: { frame_format: 'JPEG', frame_rate: 2 } },
  })
  expect((frame.session as { audio: { input: { format: Record<string, unknown> } } }).audio.input.format.sample_rate).toBeUndefined()
  expect(() => realtimeSessionCreate({ instructions: '', voice: 'v', protocol: 'realtime' })).toThrow(/video format/)
})

it('rejects unsupported speech rates and empty voices', () => {
  expect(() => realtimeSessionCreate({ instructions: '', voice: 'v', speed: 101 })).toThrow(/speed/)
  expect(() => realtimeSessionCreate({ instructions: '', voice: '  ' })).toThrow(/voice/)
})

it('encodes exactly one 20 ms PCM packet per append', () => {
  const pcm = Buffer.alloc(640, 1)
  const frame = realtimeAudioAppend(pcm, 'e1')
  expect(frame.type).toBe('input_audio_buffer.append')
  expect(frame.event_id).toBe('e1')
  expect(Buffer.from(String(frame.audio), 'base64')).toEqual(pcm)
  expect(() => realtimeAudioAppend(Buffer.alloc(641))).toThrow(/audio packet/)
  expect(() => realtimeAudioAppend(Buffer.alloc(0))).toThrow(/audio packet/)
})

it('encodes one camera frame with its optional sequence id', () => {
  expect(realtimeImageAppend('AAAA', 'frame_7')).toEqual({ type: 'input_image_buffer.append', frame_id: 'frame_7', image: 'AAAA' })
  expect(() => realtimeImageAppend('')).toThrow(/image/)
})

it('pairs every tool result with its provider call id', () => {
  expect(realtimeToolResults([{ callId: 'call-1', output: '{"ok":true}' }])).toEqual({
    type: 'conversation.item.create',
    items: [{ call_id: 'call-1', role: 'tool', content: [{ type: 'input_text', text: '{"ok":true}' }] }],
  })
  expect(() => realtimeToolResults([])).toThrow(/tool result/)
  expect(() => realtimeToolResults([{ callId: ' ', output: '' }])).toThrow(/callId/)
})

it('speaks delegated text and closes gracefully', () => {
  expect(realtimeSpeak('done')).toMatchObject({ type: 'speech_text_buffer.commit', text: 'done' })
  expect(realtimeClose()).toEqual({ type: 'session.close' })
  expect(realtimeCancelResponse()).toEqual({ type: 'response.cancel' })
})

it('decodes audio, transcription and text deltas', () => {
  expect(realtimeEvent('{"type":"response.output_audio.delta","audio":"AAAA"}', 4096)).toEqual({ type: 'response.output_audio.delta', audio: 'AAAA' })
  expect(realtimeEvent('{"type":"response.output_audio.delta","delta":"BBBB"}', 4096)).toEqual({ type: 'response.output_audio.delta', audio: 'BBBB' })
  expect(realtimeEvent('{"type":"conversation.item.input_audio_transcription.delta","text":"你好"}', 4096)).toEqual({ type: 'conversation.item.input_audio_transcription.delta', text: '你好' })
  expect(realtimeEvent('{"type":"response.output_text.delta","delta":"在的"}', 4096)).toEqual({ type: 'response.output_text.delta', text: '在的' })
})

it('normalizes function call items from arrays or a single object', () => {
  const call = { call_id: 'c1', name: 'delegate_to_agent', arguments: '{"task":"list files"}' }
  expect(realtimeEvent(JSON.stringify({ type: 'response.function_call_arguments.done', items: [call] }), 8192)).toEqual({
    type: 'response.function_call_arguments.done', items: [{ callId: 'c1', name: 'delegate_to_agent', arguments: '{"task":"list files"}' }],
  })
  expect(realtimeEvent(JSON.stringify({ type: 'response.function_call_arguments.done', items: { ...call, arguments: { task: 'x' } } }), 8192)).toMatchObject({
    items: [{ callId: 'c1', arguments: '{"task":"x"}' }],
  })
})

it('exposes SeedRealtime response boundaries separately from ASR events', () => {
  expect(realtimeEvent('{"type":"response.created","event_id":"e1"}', 4096)).toEqual({ type: 'response.created' })
  expect(realtimeEvent('{"type":"response.canceled","event_id":"e2"}', 4096)).toEqual({ type: 'response.canceled' })
  expect(realtimeEvent('{"type":"response.done","response":{"usage":{}}}', 4096)).toEqual({ type: 'response.done' })
})

it('reports provider errors and drops unknown event types', () => {
  expect(realtimeEvent('{"type":"error","status_code":40000010,"message":"empty"}', 4096)).toEqual({ type: 'error', code: 40000010, message: 'empty' })
  expect(realtimeEvent('{"type":"future.event","x":1}', 4096)).toBeUndefined()
})

it('bounds oversized or malformed provider frames', () => {
  expect(() => realtimeEvent('{"type":"response.done","padding":"xxxxxxxxxx"}', 16)).toThrow(RealtimeProtocolFailure)
  expect(() => realtimeEvent('not json', 4096)).toThrow(RealtimeProtocolFailure)
})
