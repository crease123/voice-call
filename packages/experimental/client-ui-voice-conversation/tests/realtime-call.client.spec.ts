/** The realtime client streams microphone packets, captions replies, and delegates work. */
import { expect, it, vi } from 'vitest'
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { RealtimeEvent, RealtimeUplink } from '@deepseek-ai/dsh-voice-speech-doubao/types'
import type { CallAudio } from '../src/client/audio.ts'
import type { CallState } from '../src/client/call.ts'
import { chooseWaitPhrase, classifyTask, RealtimeVoiceCall, WAIT_PHRASES } from '../src/client/realtime-call.ts'

class Queue {
  private readonly items: Array<{ event: RealtimeEvent } | { done: true }> = []
  private wake: (() => void) | undefined
  push(event: RealtimeEvent): void { this.items.push({ event }); this.wake?.(); this.wake = undefined }
  end(): void { this.items.push({ done: true }); this.wake?.(); this.wake = undefined }
  async *[Symbol.asyncIterator](): AsyncIterableIterator<RealtimeEvent> {
    while (true) {
      const next = this.items.shift()
      if (next === undefined) { await new Promise<void>((resolve) => { this.wake = resolve }); continue }
      if ('done' in next) return
      yield next.event
    }
  }
}

class Source {
  private revision = 0
  private readonly listeners = new Set<() => void>()
  private window: Record<string, unknown> = { entries: [], hasMore: false, revision: 0, change: { kind: 'append', entries: [] } }
  getSnapshot() { return this.window as never }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  push(entries: Array<{ type: 'event'; event: Record<string, unknown> }>): void {
    this.revision += 1
    this.window = { entries, hasMore: false, revision: this.revision, change: { kind: 'append', entries } }
    for (const listener of this.listeners) listener()
  }
}

class Audio implements CallAudio {
  readonly appended: Array<{ audio: string; rate: number }> = []
  readonly muted: boolean[] = []
  frame: ((samples: Float32Array) => void) | undefined
  async activate(): Promise<void> {}
  async capture(frame: (samples: Float32Array) => void): Promise<void> { this.frame = frame }
  append(audio: string, rate: number): void { this.appended.push({ audio, rate }) }
  async drain(): Promise<void> {}
  stops = 0
  stopPlayback(): void { this.stops += 1 }
  setMuted(muted: boolean): void { this.muted.push(muted) }
  async pause(): Promise<void> {}
  async resume(): Promise<void> {}
  async dispose(): Promise<void> {}
}

/** A presence stream that stays open until the call's signal aborts. */
async function* presence(_sessionId: string, signal: AbortSignal): AsyncIterable<{ active: true }> {
  yield { active: true }
  await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
}

function fixture(options: { prompt?: () => Promise<{ ok: boolean }> } = {}) {
  const queue = new Queue(), audio = new Audio(), states: CallState[] = []
  const send = vi.fn<(item: RealtimeUplink) => void>()
  const waitSpeech = vi.fn(async () => ({ ok: true, value: { audio: 'WAIT', sampleRate: 24000 } }))
  const remote = {
    catalog: async () => ({ ok: true, value: { voice: { speaker: 'voice', speed: 0 } } }),
    realtime: () => ({ [Symbol.asyncIterator]: () => queue[Symbol.asyncIterator](), send, dispose: vi.fn(() => { queue.end() }) }),
    waitSpeech,
  }
  const source = new Source()
  const prompt = vi.fn(options.prompt ?? (async () => {
    setTimeout(() => {
      source.push([{ type: 'event', event: { type: 'turn/start', data: { turn: 1 } } }])
      source.push([{ type: 'event', event: { type: 'user/message', data: { content: [{ type: 'text', text: 'list files' }], source: { kind: 'user', rpcId: 'request-1' } } } }])
      source.push([{ type: 'event', event: { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: '目录里有两个文件。' }] } } } }])
      source.push([{ type: 'event', event: { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } } }])
    }, 0)
    return { ok: true, value: { accepted: true } }
  }))
  const binding = {
    sessionId: 'session-1', eventSource: source,
    session: {
      beginSubmission: () => ({ requestId: 'request-1', abandon: vi.fn() }), prompt,
    },
  } as unknown as SessionBinding
  const call = new RealtimeVoiceCall(binding, remote as never, { call: presence } as never, audio,
    (state) => { states.push(state) }, () => {}, Promise.resolve(binding), 'voice', () => {},
    (transcript, seconds) => `receipt after ${seconds}: ${transcript}`)
  return { call, queue, audio, states, send, waitSpeech, prompt, binding }
}

it('classifies delegated work and never repeats the previous phrase in that family', () => {
  expect(classifyTask('查看当前目录下的文件')).toBe('files')
  expect(classifyTask('运行 npm test')).toBe('command')
  expect(classifyTask('修复这段代码的 bug')).toBe('code')
  expect(classifyTask('查一下明天天气')).toBe('research')
  expect(classifyTask('陪我聊聊天')).toBe('general')
  const first = chooseWaitPhrase('查看当前目录下的文件'), second = chooseWaitPhrase('查看当前目录下的文件')
  expect(WAIT_PHRASES.files).toContain(first)
  expect(second).not.toBe(first)
})

it('streams 20 ms PCM packets, captions the spoken turn, and appends provider audio', async () => {
  const b = fixture()
  await b.call.start()
  expect(b.states.at(-1)?.phase).toBe('connecting')

  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })
  expect(b.states.at(-1)?.startedAt).toBeTypeOf('number')
  b.audio.frame!(new Float32Array(320).fill(0.5))
  await vi.waitFor(() => { expect(b.send).toHaveBeenCalled() })
  const uplink = b.send.mock.calls.at(-1)![0]
  expect(uplink.type).toBe('audio')
  expect(Buffer.from((uplink as { audio: string }).audio, 'base64').length).toBe(640)

  b.queue.push({ type: 'conversation.item.input_audio_transcription.completed', text: '帮我查一下文件' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.userCaption).toBe('帮我查一下文件') })

  b.queue.push({ type: 'response.created' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.phase).toBe('speaking') })
  b.queue.push({ type: 'response.output_text.delta', text: '目录里' })
  b.queue.push({ type: 'response.output_text.delta', text: '有两个文件。' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.assistantCaption).toBe('目录里有两个文件。') })
  b.queue.push({ type: 'response.output_audio.delta', audio: 'AAAA' })
  await vi.waitFor(() => { expect(b.audio.appended).toHaveLength(1) })
  expect(b.audio.appended[0]).toEqual({ audio: 'AAAA', rate: 24000 })
  b.queue.push({ type: 'response.done' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.phase).toBe('listening') })

  b.queue.end()
  await b.call.dispose()
})

it('plays a hold phrase and returns the delegated Agent result under the provider call id', async () => {
  const b = fixture()
  await b.call.start()
  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })

  b.queue.push({ type: 'response.function_call_arguments.done', items: [{ callId: 'call-1', name: 'delegate_to_agent', arguments: '{"task":"list files"}' }] })
  await vi.waitFor(() => { expect(b.waitSpeech).toHaveBeenCalled() })
  const request = (b.waitSpeech.mock.calls[0] as unknown[])[0] as { text: string; speaker?: string; speed?: number }
  expect(Object.values(WAIT_PHRASES).flat()).toContain(request.text)
  expect(request.speaker).toBe('voice')
  expect(request.speed).toBe(0)
  await vi.waitFor(() => { expect(b.audio.appended.some(item => item.audio === 'WAIT')).toBe(true) })
  await vi.waitFor(() => { expect(b.send.mock.calls.some(([item]) => item.type === 'toolResult')).toBe(true) })
  const result = b.send.mock.calls.find(([item]) => item.type === 'toolResult')![0] as { callId: string; output: string }
  expect(result.callId).toBe('call-1')
  expect(JSON.parse(result.output)).toEqual({ ok: true, result: '目录里有两个文件。' })

  b.queue.end()
  await b.call.dispose()
})

it('mutes the microphone and call audio without closing the provider session', async () => {
  const b = fixture()
  await b.call.start()
  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })
  b.call.setMuted(true)
  expect(b.send).toHaveBeenCalledWith({ type: 'mute' })
  expect(b.states.at(-1)?.muted).toBe(true)
  const before = b.send.mock.calls.length
  b.audio.frame!(new Float32Array(320).fill(0.5))
  expect(b.send.mock.calls.length).toBe(before)
  b.call.setMuted(false)
  expect(b.send).toHaveBeenCalledWith({ type: 'unmute' })
  b.call.setSpeakerMuted(true)
  expect(b.audio.muted).toEqual([true])
  expect(b.states.at(-1)?.speakerMuted).toBe(true)
  b.queue.end()
  await b.call.dispose()
})

it('saves a spoken call receipt in the conversation when the user hangs up', async () => {
  const b = fixture()
  await b.call.start()
  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })
  b.queue.push({ type: 'conversation.item.input_audio_transcription.completed', text: '把周报改短一点' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.userCaption).toBe('把周报改短一点') })
  await b.call.hangup()
  expect(b.prompt).toHaveBeenCalledOnce()
  const text = (b.prompt.mock.calls[0] as unknown[])[0] as Array<{ type: 'text'; text: string }>
  expect(text[0]!.text).toContain('receipt after')
  expect(text[0]!.text).toContain('User: 把周报改短一点')
  expect(b.states.at(-1)?.phase).toBe('idle')
})

it('reports a visible warning when the call receipt cannot be queued', async () => {
  const b = fixture({ prompt: async () => ({ ok: false }) })
  await b.call.start()
  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })
  b.queue.push({ type: 'conversation.item.input_audio_transcription.completed', text: '你好' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.userCaption).toBe('你好') })
  await b.call.hangup()
  expect(b.states.at(-1)).toMatchObject({ phase: 'idle', warning: 'receipt' })
})
it('drops an interrupted reply instead of recording half a sentence', async () => {
  const b = fixture()
  await b.call.start()
  b.queue.push({ type: 'session.created' })
  await vi.waitFor(() => { expect(b.audio.frame).toBeTypeOf('function') })
  b.queue.push({ type: 'response.created' })
  b.queue.push({ type: 'response.output_text.delta', text: '这句话说到一半' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.assistantCaption).toBe('这句话说到一半') })
  b.queue.push({ type: 'conversation.item.input_audio_transcription.started' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.assistantCaption).toBeUndefined() })
  expect(b.send).toHaveBeenCalledWith({ type: 'cancel' })
  b.queue.push({ type: 'response.output_text.done', text: '这句话说到一半就停了' })
  b.queue.push({ type: 'response.done' })
  b.queue.push({ type: 'conversation.item.input_audio_transcription.completed', text: '换个问题' })
  await vi.waitFor(() => { expect(b.states.at(-1)?.userCaption).toBe('换个问题') })
  await b.call.hangup()
  const text = ((b.prompt.mock.calls[0] as unknown[])[0] as Array<{ text: string }>)[0]!.text
  expect(text).toContain('User: 换个问题')
  expect(text).not.toContain('这句话说到一半')
})
