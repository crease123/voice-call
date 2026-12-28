/** One Session-bound realtime call: full-duplex Doubao audio, captions, and Agent delegation. */
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { RealtimeEvent, RealtimeFunctionCall, RealtimeUplink, VoicePreferences } from '@deepseek-ai/dsh-voice-speech-doubao/types'
import type {} from '@deepseek-ai/dsh-voice-speech-doubao/remote'
import type {} from '@deepseek-ai/dsh-personal-agent/remote'
import { AgentDelegate } from './agent-delegate.ts'
import { CAPTURE_RATE, type CallAudio, VoiceAudioError } from './audio.ts'
import { CameraCapture, VoiceCameraError } from './camera.ts'
import type { CallFailure, CallState, PersonalCallRemote, SpeechRemote, VoiceCallHandle } from './call.ts'
import { publishVoiceLevel } from './levels.ts'

/** One 20 ms packet at the realtime input rate. */
const PACKET_SAMPLES = CAPTURE_RATE / 50
/** Realtime output uses 24 kHz PCM16 little-endian mono. */
const OUTPUT_RATE = 24000
/** Transient captions are kept for the session receipt but never grow without bound. */
const MAX_TRANSCRIPT_LINES = 400
/** Spoken replies should stay conversational and defer real work to the Agent. */
const INSTRUCTIONS = [
  '你正在和用户进行实时语音通话，你是当前 DeepSeek Harness 会话的语音助手。始终使用用户当前使用的语言回答。',
  '直接回答核心问题，默认每次 1–3 句，尽量控制在 100 字以内。口语化、自然，优先给出完整可独立理解的回答；信息足够时自然收尾，不要总用反问句。',
  '用户说话时立即停下倾听。不要使用 Markdown、表格、列表、加粗、emoji 或括号。',
  '需要操作电脑、查文件、运行命令、读写代码或依赖当前会话上下文时，必须调用 delegate_to_agent，把完整、可独立执行的任务写进 task；工具结果返回后用一两句话总结，不要逐字朗读代码或长文本。闲聊不要调用工具。',
  '如果用户明确要求唱歌，不要拒绝，直接使用唱歌能力演唱用户点名的歌曲片段，唱 4–8 句后恢复正常对话。',
].join('')
/** Video calls add the camera context; otherwise the model may ignore the frames. */
const VIDEO_INSTRUCTIONS = [
  '你正在和用户进行实时视频通话，可以看到用户摄像头传来的实时画面。请结合画面内容自然回应；看不清时直接说看不清，不要猜测。始终使用用户当前使用的语言回答。',
  '直接回答核心问题，默认每次 1–3 句，口语化、自然；信息足够时自然收尾，不要总用反问句。不要使用 Markdown、表格、列表、加粗、emoji 或括号。',
  '需要操作电脑、查文件、运行命令、读写代码或依赖当前会话上下文时，必须调用 delegate_to_agent，把完整、可独立执行的任务写进 task；工具结果返回后用一两句话总结。闲聊不要调用工具。',
  '如果用户明确要求唱歌，不要拒绝，直接使用唱歌能力演唱用户点名的歌曲片段，唱 4–8 句后恢复正常对话。',
].join('')
/** Speech-friendly buckets used only to pick a natural hold phrase. */
export type WaitTaskKind = 'files' | 'command' | 'code' | 'research' | 'general'
/** Phrase pools per task family; the model itself stays silent while the tool runs. */
export const WAIT_PHRASES: Readonly<Record<WaitTaskKind, readonly string[]>> = {
  files: ['我先翻翻文件。', '稍等，我找找看。', '我去看看目录。', '我查一下文件，稍等。'],
  command: ['我先跑一下命令。', '稍等，我去执行。', '我去终端里看看。', '我跑一下，稍等。'],
  code: ['我先看看代码。', '稍等，我改一下。', '我去处理这段代码。', '我查一下实现，稍等。'],
  research: ['我先查查资料。', '稍等，我搜一下。', '我去网上看看。', '我查一下最新信息。'],
  general: ['你先等一等，我查一查。', '稍等一下，我查查。', '好，我先看看。', '我这就去查，稍等。', '我先查一下，稍等片刻。'],
}
const previousWaitPhrase = new Map<WaitTaskKind, string>()
/** Classify a delegated task by its wording so the hold phrase matches the work. */
export function classifyTask(task: string): WaitTaskKind {
  const text = task.toLowerCase()
  if (/(文件|目录|文件夹|读取|打开|find|ls |dir|file)/.test(text)) return 'files'
  if (/(运行|执行|命令|终端|shell|安装|构建|测试|启动|重启|进程|npm|pnpm|git|build|test|install)/.test(text)) return 'command'
  if (/(代码|函数|实现|修复|重构|改写|编写|bug|typescript|javascript|python|react|code|refactor|fix)/.test(text)) return 'code'
  if (/(查一下|搜索|网上|资料|天气|新闻|最新|research|search|web)/.test(text)) return 'research'
  return 'general'
}
/** Pick a phrase for this task family that differs from the previous one in the same family. */
export function chooseWaitPhrase(task: string): string {
  const kind = classifyTask(task)
  const pool = WAIT_PHRASES[kind].filter(phrase => phrase !== previousWaitPhrase.get(kind))
  const phrase = pool[Math.floor(Math.random() * pool.length)] ?? WAIT_PHRASES[kind][0]!
  previousWaitPhrase.set(kind, phrase)
  return phrase
}
/** The one tool exposed to the voice model: a synchronous hand-off to the Session Agent. */
const DELEGATE_TOOL = {
  type: 'function' as const, name: 'delegate_to_agent',
  description: '把需要操作电脑、查文件、运行命令、读写代码或依赖当前会话上下文的完整任务交给本机 DeepSeek Harness 智能体执行，并等待结果。闲聊不要调用。',
  parameters: { type: 'object' as const, properties: { task: { type: 'string', description: '完整、可独立执行的任务描述，包含用户要求和必要上下文。' } }, required: ['task'] },
}
function taskOf(raw: string): string | undefined {
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value === 'object' && value !== null && 'task' in value && typeof (value as { task: unknown }).task === 'string' && (value as { task: string }).task.trim()) return (value as { task: string }).task.trim()
  } catch (_error) { /* invalid arguments answer as a tool failure */ }
  return undefined
}
function limit(text: string, max: number): string { return text.length > max ? `${text.slice(0, max)}…` : text }
function base64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

/** Realtime provider call owned by one Client and one Session. */
export class RealtimeVoiceCall implements VoiceCallHandle {
  private readonly lifetime = new AbortController()
  private stream: ReturnType<SpeechRemote['realtime']> | undefined
  private audioReady = false
  private audioPaused = false
  private captureStarted = false
  private filled = 0
  private readonly packet = new Float32Array(PACKET_SAMPLES)
  private readonly pauseLeases = new Set<symbol>()
  private background: symbol | undefined
  private transitions = Promise.resolve()
  private readonly delegate: AgentDelegate
  private voice: VoicePreferences | undefined
  private delegateAbort: AbortController | undefined
  private waitSpeech: AbortController | undefined
  private disposal: Promise<void> | undefined
  private sessionTimer: ReturnType<typeof setTimeout> | undefined
  private speaking = false
  private camera: CameraCapture | undefined
  private readonly tasks = new Set<Promise<void>>()
  private phase: CallState['phase'] = 'connecting'
  private failure: CallFailure | undefined
  private warning: 'receipt' | undefined
  private startedAt: number | undefined
  private muted = false
  private speakerMuted = false
  private userCaption = ''
  private assistantCaption = ''
  private replyDraft = ''
  private ignoreReply = false
  private readonly transcript: string[] = []

  /**
   * @param binding - the call's exact Session generation.
   * @param remote - generated realtime methods.
   * @param personal - generated call-context registration.
   * @param audio - microphone and playback resources.
   * @param publish - commit one visible call state.
   * @param release - withdraw this call from its owner.
   * @param ready - Session readiness before the provider opens.
   * @param mode - audio-only or camera call.
   * @param preview - receive the live camera stream, or undefined when it stops.
   * @param receipt - build the post-call receipt prompt in the client language.
   */
  constructor(private readonly binding: SessionBinding, private readonly remote: SpeechRemote,
    private readonly personal: PersonalCallRemote, private readonly audio: CallAudio,
    private readonly publish: (state: CallState) => void, private readonly release: () => void,
    private readonly ready: Promise<SessionBinding> = Promise.resolve(binding),
    private readonly mode: 'voice' | 'video' = 'voice',
    private readonly preview: (stream: MediaStream | undefined) => void = () => {},
    private readonly receipt: (transcript: string, seconds: number) => string = () => '') {
    this.delegate = new AgentDelegate(binding)
  }

  private get paused(): boolean { return this.pauseLeases.size > 0 }

  /**
   * Open the provider session and start streaming microphone frames.
   * @returns after startup settles.
   */
  start(): Promise<void> {
    this.publishLive('connecting')
    return this.track(this.begin())
  }

  private async begin(): Promise<void> {
    try {
      await this.audio.activate()
      this.audioReady = true
      await this.withLifetime(this.ready)
      const catalog = await this.withLifetime(this.remote.catalog(this.lifetime.signal))
      if (!catalog.ok) { this.fail('connection'); return }
      this.voice = catalog.value.voice
      await this.connectPresence()
      this.lifetime.signal.throwIfAborted()
      const stream = this.remote.realtime({
        instructions: this.mode === 'video' ? VIDEO_INSTRUCTIONS : INSTRUCTIONS,
        speaker: catalog.value.voice.speaker,
        speed: catalog.value.voice.speed,
        tools: [DELEGATE_TOOL],
        ...(this.mode === 'video' ? { video: true } : {}),
      }, this.lifetime.signal)
      this.stream = stream
      this.sessionTimer = setTimeout(() => { if (!this.captureStarted) this.fail('connection') }, 15_000)
      void this.track(this.read(stream))
    } catch (error) {
      if (!this.lifetime.signal.aborted) this.fail(error instanceof VoiceAudioError ? error.kind : 'connection')
    }
  }

  private async read(stream: ReturnType<SpeechRemote['realtime']>): Promise<void> {
    try {
      for await (const event of stream) {
        if (this.lifetime.signal.aborted) break
        await this.accept(event)
      }
      if (!this.lifetime.signal.aborted) this.fail('connection')
    } catch (error) {
      console.error('[voice-call] realtime stream failed', error)
      if (!this.lifetime.signal.aborted) this.fail('connection')
    }
  }

  private async accept(event: RealtimeEvent): Promise<void> {
    switch (event.type) {
      case 'session.created':
        if (this.sessionTimer !== undefined) { clearTimeout(this.sessionTimer); this.sessionTimer = undefined }
        this.startedAt ??= Date.now()
        await this.startCapture()
        return
      case 'conversation.item.input_audio_transcription.started':
        this.clearReply()
        this.waitSpeech?.abort()
        this.send({ type: 'cancel' })
        this.stopPlayback()
        this.publishLive('listening')
        return
      case 'conversation.item.input_audio_transcription.completed':
        if (event.text.trim()) {
          this.userCaption = event.text.trim()
          this.remember(`User: ${this.userCaption}`)
          this.publishState()
        }
        return
      case 'response.created':
        this.speaking = true
        this.ignoreReply = false
        this.assistantCaption = ''
        this.publishLive('speaking')
        return
      case 'response.output_text.delta':
        if (event.text && !this.ignoreReply) {
          this.replyDraft += event.text
          this.assistantCaption = this.replyDraft
          this.publishState()
        }
        return
      case 'response.output_text.done':
        if (event.text && !this.ignoreReply && !this.replyDraft.trim()) {
          this.replyDraft = event.text
          this.assistantCaption = event.text
          this.publishState()
        }
        return
      case 'response.output_audio.started':
        this.speaking = true
        this.publishLive('speaking')
        return
      case 'response.output_audio.delta':
        if (!this.paused) this.audio.append(event.audio, OUTPUT_RATE)
        return
      case 'response.output_audio.done':
        this.speaking = false
        try { await this.audio.drain() } catch (_error) { this.fail('playback'); return }
        this.publishLive('listening')
        return
      case 'response.canceled':
        this.speaking = false
        this.clearReply()
        this.stopPlayback()
        this.publishLive('listening')
        return
      case 'response.done':
        this.commitReply()
        this.speaking = false
        this.publishLive('listening')
        return
      case 'response.function_call_arguments.done':
        this.delegateCalls(event.items)
        return
      case 'error':
        this.fail('connection')
        return
      case 'session.closed':
        void this.dispose(false)
        return
      default:
        return
    }
  }

  private remember(line: string): void {
    this.transcript.push(line)
    if (this.transcript.length > MAX_TRANSCRIPT_LINES) this.transcript.splice(0, this.transcript.length - MAX_TRANSCRIPT_LINES)
  }

  /** Drop an interrupted or canceled reply instead of recording half a sentence. */
  private clearReply(): void {
    this.replyDraft = ''
    this.assistantCaption = ''
    this.ignoreReply = true
  }

  private commitReply(): void {
    const text = this.replyDraft.trim()
    this.replyDraft = ''
    if (!text) return
    this.remember(`Assistant: ${text}`)
    this.assistantCaption = text
  }

  private async announceWaiting(task: string): Promise<void> {
    if (this.lifetime.signal.aborted || this.paused) return
    const controller = new AbortController()
    this.waitSpeech = controller
    const signal = AbortSignal.any([controller.signal, this.lifetime.signal])
    const text = chooseWaitPhrase(task)
    try {
      const result = await this.remote.waitSpeech({ text, ...(this.voice === undefined ? {} : { speaker: this.voice.speaker, speed: this.voice.speed }) }, signal)
      if (!result.ok || signal.aborted || this.paused) return
      this.audio.append(result.value.audio, result.value.sampleRate ?? OUTPUT_RATE)
      await this.audio.drain()
    } catch (_error) {
      // The hold phrase is best effort; the delegated task still runs.
    } finally {
      if (this.waitSpeech === controller) this.waitSpeech = undefined
    }
  }

  private delegateCalls(items: readonly RealtimeFunctionCall[]): void {
    if (items.length === 0) return
    this.publishLive('thinking')
    const firstTask = items.map(item => item.name === DELEGATE_TOOL.name ? taskOf(item.arguments) : undefined).find(task => task !== undefined)
    if (firstTask !== undefined) this.track(this.announceWaiting(firstTask))
    const controller = new AbortController()
    this.delegateAbort = controller
    const task = (async () => {
      for (const item of items) {
        let output: string
        if (item.name !== DELEGATE_TOOL.name) {
          output = JSON.stringify({ ok: false, error: `不支持的工具：${item.name}` })
        } else {
          const description = taskOf(item.arguments)
          if (description === undefined) {
            output = JSON.stringify({ ok: false, error: 'task 必须是非空字符串。' })
          } else {
            try {
              const result = await this.delegate.run(description, AbortSignal.any([controller.signal, this.lifetime.signal]))
              output = JSON.stringify({ ok: true, result: limit(result, 4000) })
            } catch (error) {
              const interrupted = error instanceof DOMException && error.name === 'AbortError'
              output = JSON.stringify({ ok: false, error: interrupted ? '用户打断；任务仍在会话中继续执行，结果会留在文字里。' : '任务执行失败或超时。' })
            }
          }
        }
        this.send({ type: 'toolResult', callId: item.callId, output })
      }
    })().finally(() => {
      if (this.delegateAbort === controller) this.delegateAbort = undefined
      this.publishLive(this.speaking ? 'speaking' : 'listening')
    })
    this.track(task)
  }

  private async startCapture(): Promise<void> {
    if (this.captureStarted || this.lifetime.signal.aborted) return
    this.captureStarted = true
    try {
      await this.audio.capture((frame) => { this.push(frame) }, () => { this.fail('microphone') }, this.lifetime.signal)
      if (this.mode === 'video' && !this.lifetime.signal.aborted) {
        const camera = new CameraCapture(
          (image, frameId) => { this.send({ type: 'image', image, frameId }) },
          () => { this.fail('camera') },
          stream => { this.preview(stream) },
        )
        this.camera = camera
        camera.setPaused(this.paused)
        try { await camera.start() } catch (error) {
          if (this.lifetime.signal.aborted) return
          const kind = error instanceof VoiceCameraError ? error.kind : 'camera'
          this.fail(kind === 'permission' ? 'cameraPermission' : kind === 'unavailable' ? 'cameraUnavailable' : 'camera')
          return
        }
      }
      this.publishLive('listening')
    } catch (error) {
      if (!this.lifetime.signal.aborted) this.fail(error instanceof VoiceAudioError ? error.kind : 'microphone')
    }
  }

  /** Turn camera sampling on or off without reopening the provider session. */
  async setCameraEnabled(enabled: boolean): Promise<void> {
    if (this.mode !== 'video' || this.camera === undefined) return
    try { await this.camera.setEnabled(enabled) } catch (error) {
      console.error('[voice-call] camera toggle failed', error)
      if (!this.lifetime.signal.aborted) this.fail(error instanceof VoiceCameraError && error.kind === 'permission' ? 'cameraPermission' : 'camera')
    }
  }

  /** Silence the microphone without closing the provider session. */
  setMuted(muted: boolean): void {
    if (this.lifetime.signal.aborted || this.muted === muted) return
    this.muted = muted
    this.filled = 0
    this.send({ type: muted ? 'mute' : 'unmute' })
    if (muted) publishVoiceLevel(this.binding.sessionId, 0)
    this.publishState()
  }

  /** Silence or restore call playback; the provider session keeps running. */
  setSpeakerMuted(muted: boolean): void {
    if (this.lifetime.signal.aborted || this.speakerMuted === muted) return
    this.speakerMuted = muted
    this.audio.setMuted(muted)
    this.publishState()
  }

  private push(frame: Float32Array): void {
    if (this.muted || this.paused) { publishVoiceLevel(this.binding.sessionId, 0); return }
    let offset = 0
    let power = 0
    for (const sample of frame) power += sample * sample
    publishVoiceLevel(this.binding.sessionId, Math.sqrt(power / Math.max(1, frame.length)))
    while (offset < frame.length) {
      const take = Math.min(PACKET_SAMPLES - this.filled, frame.length - offset)
      this.packet.set(frame.subarray(offset, offset + take), this.filled)
      this.filled += take
      offset += take
      if (this.filled === PACKET_SAMPLES) {
        this.sendPacket()
        this.filled = 0
      }
    }
  }

  private sendPacket(): void {
    const bytes = new Uint8Array(PACKET_SAMPLES * 2)
    const view = new DataView(bytes.buffer)
    for (let index = 0; index < PACKET_SAMPLES; index++) {
      const value = Math.max(-1, Math.min(1, this.packet[index]!))
      view.setInt16(index * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true)
    }
    this.send({ type: 'audio', audio: base64(bytes) })
  }

  private send(item: RealtimeUplink): void {
    if (this.lifetime.signal.aborted || this.stream === undefined) return
    try { this.stream.send(item) } catch (_error) { /* the reader reports a closed stream */ }
  }

  private stopPlayback(): void {
    try { this.audio.stopPlayback() } catch (_error) { this.fail('playback') }
  }

  private publishLive(phase: CallState['phase']): void {
    if (this.lifetime.signal.aborted) return
    this.phase = phase
    this.publishState()
  }

  private publishState(): void {
    this.publish({
      phase: this.phase,
      ...(this.failure === undefined ? {} : { failure: this.failure }),
      ...(this.warning === undefined ? {} : { warning: this.warning }),
      ...(this.startedAt === undefined ? {} : { startedAt: this.startedAt }),
      ...(this.muted ? { muted: true } : {}),
      ...(this.speakerMuted ? { speakerMuted: true } : {}),
      ...(this.userCaption ? { userCaption: this.userCaption } : {}),
      ...(this.assistantCaption ? { assistantCaption: this.assistantCaption } : {}),
    })
  }

  /**
   * Keep the call alive while its page is hidden.
   * @param hidden - whether the owning page is hidden.
   * @returns after audio reaches the requested state.
   */
  async setBackgrounded(hidden: boolean): Promise<void> {
    if (this.lifetime.signal.aborted) return
    if (hidden) {
      if (this.background !== undefined) return
      const lease = Symbol('background')
      this.background = lease
      await this.acquirePause(lease)
      return
    }
    const lease = this.background
    if (lease === undefined) return
    this.background = undefined
    await this.releasePause(lease)
  }

  /**
   * Pause microphone admission and playback without cancelling the provider session.
   * @returns a resume command for the same still-live call.
   */
  async pauseForPreview(): Promise<() => Promise<void>> {
    if (this.lifetime.signal.aborted) return async () => {}
    const lease = Symbol('preview')
    await this.acquirePause(lease)
    let released = false
    return async () => {
      if (released) return
      released = true
      await this.releasePause(lease)
    }
  }

  private async acquirePause(lease: symbol): Promise<void> {
    const wasPaused = this.paused
    this.pauseLeases.add(lease)
    if (!wasPaused) { this.filled = 0; this.camera?.setPaused(true); this.send({ type: 'mute' }) }
    this.publishLive('listening')
    try { await this.synchronizeAudio() } catch (error) { if (!this.lifetime.signal.aborted) this.fail('playback'); throw error }
  }

  private async releasePause(lease: symbol): Promise<void> {
    if (this.lifetime.signal.aborted || !this.pauseLeases.delete(lease)) return
    if (!this.paused) {
      this.camera?.setPaused(false)
      if (!this.muted) this.send({ type: 'unmute' })
    }
    try { await this.synchronizeAudio() } catch (error) { if (!this.lifetime.signal.aborted) this.fail('playback'); throw error }
  }

  private synchronizeAudio(): Promise<void> {
    const operation = this.transitions.then(async () => {
      if (this.lifetime.signal.aborted || !this.audioReady) return
      const shouldPause = this.paused
      if (shouldPause === this.audioPaused) return
      if (shouldPause) await this.audio.pause()
      else await this.audio.resume()
      this.audioPaused = shouldPause
      if (!shouldPause) this.publishLive(this.speaking ? 'speaking' : 'listening')
    })
    this.transitions = operation.catch(() => {})
    return operation
  }

  private fail(failure: CallFailure): void {
    if (this.lifetime.signal.aborted) return
    this.phase = 'stopping'
    this.publishState()
    const report = (): void => { this.phase = 'error'; this.failure = failure; this.publishState() }
    void this.dispose(false).then(report, report)
  }

  private track(task: Promise<void>): Promise<void> {
    this.tasks.add(task)
    void task.finally(() => { this.tasks.delete(task) }).catch(() => {})
    return task
  }

  private withLifetime<T>(operation: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const abort = (): void => { reject(new DOMException('Realtime call ended', 'AbortError')) }
      this.lifetime.signal.addEventListener('abort', abort, { once: true })
      void operation.then((value) => {
        this.lifetime.signal.removeEventListener('abort', abort)
        if (this.lifetime.signal.aborted) abort()
        else resolve(value)
      }, (error: unknown) => {
        this.lifetime.signal.removeEventListener('abort', abort)
        reject(error instanceof Error ? error : new Error('Realtime call failed', { cause: error }))
      })
      if (this.lifetime.signal.aborted) abort()
    })
  }

  private connectPresence(): Promise<void> {
    const ready = Promise.withResolvers<void>()
    const stream = this.personal.call(this.binding.sessionId, this.lifetime.signal)
    this.track((async () => {
      try {
        for await (const _state of stream) ready.resolve()
        if (!this.lifetime.signal.aborted) throw new Error('Voice context connection closed')
      } catch (error) {
        ready.reject(error)
        if (!this.lifetime.signal.aborted) this.fail('connection')
      } finally {
        stream.dispose()
        ready.reject(new DOMException('Voice call ended', 'AbortError'))
      }
    })())
    return this.withLifetime(ready.promise)
  }

  /**
   * End the call from a user gesture and record its receipt in the conversation.
   * @returns after the call closes; the receipt prompt has been queued.
   */
  async hangup(): Promise<void> {
    if (this.lifetime.signal.aborted) return
    const transcript = this.transcript.join('\n').slice(0, 20_000)
    const seconds = this.startedAt === undefined ? 0 : Math.max(0, Math.round((Date.now() - this.startedAt) / 1000))
    await this.dispose(true)
    if (transcript.trim()) await this.saveReceipt(transcript, seconds)
  }

  /**
   * Ask the Session Agent to record what this call settled, without inventing details.
   * @param transcript - bounded voice transcript collected during the call.
   * @param seconds - call duration rounded down to seconds.
   * @returns after the prompt is accepted, refused, or times out.
   */
  private async saveReceipt(transcript: string, seconds: number): Promise<void> {
    const text = this.receipt(transcript, seconds)
    if (!text.trim()) return
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(new DOMException('Receipt timed out', 'TimeoutError')) }, 20_000)
    const submission = this.binding.session.beginSubmission({ text, mode: 'queue', attachments: [] })
    try {
      const accepted = await this.binding.session.prompt([{ type: 'text', text }], 'queue', controller.signal, submission.requestId)
      if (!accepted.ok) { submission.abandon(); this.warnReceipt() }
    } catch (_error) {
      submission.abandon()
      this.warnReceipt()
    } finally { clearTimeout(timer) }
  }

  private warnReceipt(): void {
    this.warning = 'receipt'
    this.publishState()
  }

  /**
   * Stop audio and the provider session without cancelling Agent work.
   * @param showIdle - clear call feedback on explicit hangup; false preserves an error.
   * @returns after owned resources settle.
   */
  dispose(showIdle = true): Promise<void> {
    if (this.disposal !== undefined) return this.disposal
    this.lifetime.abort()
    this.waitSpeech?.abort()
    this.delegateAbort?.abort()
    if (this.sessionTimer !== undefined) clearTimeout(this.sessionTimer)
    this.sessionTimer = undefined
    this.stream?.dispose()
    this.camera?.dispose()
    this.camera = undefined
    this.preview(undefined)
    if (showIdle) { this.phase = 'stopping'; this.publishState() }
    const closing = this.transitions.then(() => this.audio.dispose())
    this.disposal = (async () => {
      try {
        try { await closing } finally { await Promise.allSettled([...this.tasks]) }
        if (showIdle) { this.phase = 'idle'; this.publishState() }
      } finally { this.release() }
    })()
    return this.disposal
  }
}