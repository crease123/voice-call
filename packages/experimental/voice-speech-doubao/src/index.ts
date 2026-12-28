/** Authenticated Doubao realtime voice sessions for the optional browser call. */
import { Context, type Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-settings'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings/types'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import z from '@deepseek-ai/schemastery'
import { Remote, RemoteError, TypertRemoteService, type RemoteStream } from '@deepseek-ai/dsh-typert-protocol'
import type { RealtimeCallRequest, RealtimeEvent, RealtimeUplink, RealtimeWaitSpeechRequest, VoiceAudioChunk, VoicePreferences, VoiceSpeechCatalog } from './types.ts'
import { RealtimeCall } from './realtime-call.ts'
import { synthesizeRealtimeSpeech } from './realtime-tts.ts'
import { REALTIME_URL, REALTIME_VIDEO_MODEL, REALTIME_VIDEO_URL, RealtimeProtocolFailure } from './realtime.ts'
import { voicePreferences, voiceSpeakers } from './preferences.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Doubao realtime voice for calls and voice previews. */
    voiceSpeech: VoiceSpeechDoubao
  }
}

/** Host connection, request limits, and saved voice selection. */
export interface Config {
  /** Full-duplex realtime dialogue WebSocket URL. */
  realtimeUrl: string
  /** SeedRealtime 1.0 omni-modal WebSocket URL that accepts camera frames. */
  realtimeVideoUrl: string
  /** Model value fixed by the SeedRealtime 1.0 protocol. */
  realtimeVideoModel: string
  /** Maximum decoded camera frame bytes accepted from the Client. */
  realtimeMaxImageBytes: number
  /** Resource granted to the realtime dialogue service. */
  realtimeResourceId: string
  /** Fixed application key used by old-console realtime authentication. */
  realtimeAppKey: string
  /** Maximum queued normalized events for one realtime call. */
  realtimeMaxQueueBytes: number
  /** Seeduplex speaker identifier. */
  speaker: Volatile<string>
  /** Provider speech rate, captured when each session starts. */
  speed: Volatile<number>
  /** Credential reference for new-console authentication. */
  apiKeyEnv: string
  /** Credential reference for the old-console application identifier. */
  appIdEnv: string
  /** Credential reference for the old-console access token. */
  accessTokenEnv: string
  /** Overall deadline for each provider operation. */
  timeoutMs: number
  /** Maximum decoded synthesized PCM bytes per hold phrase or preview. */
  maxSynthesisBytes: number
  /** Maximum buffered provider message or SSE frame bytes. */
  maxProviderFrameBytes: number
  /** Maximum Unicode code points per hold phrase or preview. */
  maxTextLength: number
}

/** Raw plugin configuration; volatile values become stable references after validation. */
export type Options = Partial<{ [K in keyof Config]: Config[K] extends Volatile<infer T> ? T : Config[K] }>

interface Operation {
  controller: AbortController
  signal: AbortSignal
  finish(): void
}

/** Realtime speech audio is transient; the Client owns the call UI and delegation. */
export default class VoiceSpeechDoubao extends TypertRemoteService {
  static inject = ['credentials', 'typert']
  static Config: z<Options, Config> = z.object({
    realtimeUrl: z.string().default(REALTIME_URL),
    realtimeVideoUrl: z.string().default(REALTIME_VIDEO_URL),
    realtimeVideoModel: z.string().min(1).default(REALTIME_VIDEO_MODEL),
    realtimeMaxImageBytes: z.natural().min(1024).default(160 * 1024),
    realtimeResourceId: z.string().min(1).default('volc.speech.dialog'),
    realtimeAppKey: z.string().min(1).default('PlgvMymc7f3tQnJ6'),
    realtimeMaxQueueBytes: z.natural().min(1024).default(4 * 1024 * 1024),
    speaker: z.string().min(1).default('zh_female_xiaohe_uranus_bigtts').volatile(),
    speed: z.number().step(1).min(-50).max(100).default(0).volatile(),
    apiKeyEnv: z.string().role('credential-ref').default('SPEECH_API_KEY'),
    appIdEnv: z.string().role('credential-ref').default('SPEECH_APP_ID'),
    accessTokenEnv: z.string().role('credential-ref').default('SPEECH_ACCESS_TOKEN'),
    timeoutMs: z.natural().min(1).max(2147483647).default(60000),
    maxSynthesisBytes: z.natural().min(2).default(8 * 1024 * 1024),
    maxProviderFrameBytes: z.natural().min(128).default(1024 * 1024),
    maxTextLength: z.natural().min(1).default(600),
  })

  private readonly lifetime = new AbortController()
  private readonly pending = new Map<AbortController, Promise<void>>()
  private readonly settingsNamespace: SettingsNamespace | undefined

  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'voiceSpeech')
    this.settingsNamespace = ctx.fiber.entry?.options.id as SettingsNamespace | undefined
    credentialRef(config.apiKeyEnv)
    credentialRef(config.appIdEnv)
    credentialRef(config.accessTokenEnv)
    this.validateUrl(config.realtimeUrl)
    this.validateUrl(config.realtimeVideoUrl)
    voicePreferences(this.savedVoice(config), config.speaker.get())
    ctx.on('internal/config', (fiber, next) => {
      const raw: unknown = next()
      if (fiber === ctx.fiber) this.validate(VoiceSpeechDoubao.Config(raw as Options))
      return raw
    })
    ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
    ctx.effect(() => async () => {
      this.lifetime.abort(new Error('Doubao voice service unloaded'))
      await Promise.all(this.pending.values())
    })
  }

  /**
   * Read the saved voice without starting a provider request.
   * @param signal - caller cancellation for this Remote request.
   * @returns safe browser settings; credential values are never included.
   */
  @Remote
  catalog(signal: AbortSignal): VoiceSpeechCatalog {
    signal.throwIfAborted()
    this.lifetime.signal.throwIfAborted()
    const voice = this.savedVoice()
    const settingsNamespace = this.settingsNamespace
    return { credentialRefs: { apiKey: this.config.apiKeyEnv, appId: this.config.appIdEnv, accessToken: this.config.accessTokenEnv },
      voice, voices: voiceSpeakers(voice.speaker), maxTextLength: this.config.maxTextLength,
      ...settingsNamespace === undefined ? {} : { settingsNamespace } }
  }

  /**
   * Hold one full-duplex realtime voice session for the calling Client.
   * The Client streams 20 ms microphone packets and executes announced tool
   * calls; this Host forwards both directions and owns provider credentials.
   * @param request - instructions, voice and tools for this call.
   * @param signal - caller cancellation; closes the provider session.
   * @returns normalized provider events until the session closes.
   */
  @Remote({ mode: 'stream' })
  async *realtime(request: RealtimeCallRequest, signal: AbortSignal): RemoteStream<RealtimeEvent, RealtimeUplink> {
    const invocation = this.ctx.invocation
    if (invocation === undefined) throw new Error('Realtime voice requires a Remote invocation')
    signal.throwIfAborted()
    this.lifetime.signal.throwIfAborted()
    if (!request.instructions.trim() || request.instructions.length > 200_000) {
      throw new RemoteError('voice-speech/invalid-request', 'Realtime instructions must be nonempty and bounded.', { reason: 'text' })
    }
    let voice: VoicePreferences
    try {
      voice = voicePreferences({ speaker: request.speaker, speed: request.speed ?? this.savedVoice().speed }, this.config.speaker.get())
    } catch (_invalidVoice) {
      throw new RemoteError('voice-speech/invalid-request', 'Choose a supported realtime voice.', { reason: 'voice' })
    }
    const session = { ...request, speaker: voice.speaker, speed: voice.speed }
    const operation = this.begin(signal, 0)
    const created = Promise.withResolvers<RealtimeCall>()
    const abort = Promise.withResolvers<never>()
    const onAbort = (): void => { abort.reject(operation.signal.reason) }
    operation.signal.addEventListener('abort', onAbort, { once: true })
    void abort.promise.catch(() => {})
    let ready = false
    const video = request.video === true
    const producer = (async () => {
      let call: RealtimeCall | undefined
      try {
        if (video) await this.requireApiKey()
        const headers = await this.realtimeAuth()
        operation.signal.throwIfAborted()
        call = new RealtimeCall({ url: video ? this.config.realtimeVideoUrl : this.config.realtimeUrl, headers, request: session,
          ...(video ? { model: this.config.realtimeVideoModel, video: true } : {}),
          maxImageBytes: this.config.realtimeMaxImageBytes,
          maxFrameBytes: this.config.maxProviderFrameBytes, maxQueueBytes: this.config.realtimeMaxQueueBytes,
          timeoutMs: this.config.timeoutMs, signal: operation.signal })
        await call.connect()
        created.resolve(call); ready = true
        const iterator = invocation.uplink<RealtimeUplink>()[Symbol.asyncIterator]()
        while (true) {
          const next = await Promise.race([iterator.next(), abort.promise])
          if (next.done) break
          if (next.value.type === 'close') break
          call.apply(next.value)
        }
      } catch (error) {
        console.error('[voice-speech] realtime stream failed', error)
        if (!operation.signal.aborted) {
          const failure = this.failure(error, operation.signal, signal)
          if (call !== undefined) call.fail(failure)
          else if (!ready) created.reject(failure)
        }
      } finally {
        operation.signal.removeEventListener('abort', onAbort)
        await call?.close()
        operation.finish()
      }
    })()
    try {
      const call = await created.promise
      for await (const event of call.events) yield event
    } finally {
      operation.controller.abort(new Error('Realtime voice reader closed'))
      await producer.catch(() => {})
    }
  }

  /**
   * Synthesize one short hold phrase with a throwaway Seeduplex session.
   * The main call's pending tool invocation is not touched, so the phrase can
   * play while the Agent still runs and keeps the exact call voice.
   * @param request - phrase and optional speaker or rate; omission uses the saved voice.
   * @param signal - caller cancellation; closes the temporary session.
   * @returns PCM16 24 kHz audio in base64.
   */
  @Remote
  async waitSpeech(request: RealtimeWaitSpeechRequest, signal: AbortSignal): Promise<VoiceAudioChunk> {
    const operation = this.begin(signal)
    try {
      const text = request.text.trim()
      if (!text || Array.from(text).length > this.config.maxTextLength) {
        throw new RemoteError('voice-speech/invalid-request', 'Use a shorter nonempty hold phrase.', { reason: 'text' })
      }
      const saved = this.savedVoice()
      let voice: VoicePreferences
      try {
        voice = voicePreferences({ speaker: request.speaker?.trim() || saved.speaker,
          speed: request.speed === undefined ? saved.speed : request.speed }, this.config.speaker.get())
      } catch (_invalidVoice) {
        throw new RemoteError('voice-speech/invalid-request', 'Choose a supported realtime voice.', { reason: 'voice' })
      }
      const headers = await this.realtimeAuth()
      operation.signal.throwIfAborted()
      const audio = await synthesizeRealtimeSpeech({
        url: this.config.realtimeUrl, headers, text, speaker: voice.speaker, speed: voice.speed,
        maxFrameBytes: this.config.maxProviderFrameBytes,
        maxAudioBytes: this.config.maxSynthesisBytes,
        timeoutMs: this.config.timeoutMs, signal: operation.signal,
      })
      if (audio.length === 0) throw new Error('Realtime speech produced no audio')
      return { audio: audio.toString('base64'), sampleRate: 24000 }
    } catch (error) { throw this.failure(error, operation.signal, signal) }
    finally { operation.finish() }
  }

  private savedVoice(config = this.config): VoicePreferences {
    return { speaker: config.speaker.get(), speed: config.speed.get() }
  }

  private validate(config: Config): void {
    voicePreferences(this.savedVoice(config), config.speaker.get())
  }

  private begin(signal: AbortSignal, timeoutMs = this.config.timeoutMs): Operation {
    signal.throwIfAborted()
    this.lifetime.signal.throwIfAborted()
    const controller = new AbortController()
    const done = Promise.withResolvers<void>()
    this.pending.set(controller, done.promise)
    const timer = timeoutMs > 0
      ? setTimeout(() => { controller.abort(new DOMException('Speech request timed out', 'TimeoutError')) }, timeoutMs)
      : undefined
    return {
      controller, signal: AbortSignal.any([signal, controller.signal, this.lifetime.signal]),
      finish: () => { if (timer !== undefined) clearTimeout(timer); this.pending.delete(controller); done.resolve() },
    }
  }

  private async realtimeAuth(): Promise<Record<string, string>> {
    const key = await this.ctx.credentials.resolve(credentialRef(this.config.apiKeyEnv))
    if (key?.value) return { 'X-Api-Key': key.value }
    const [app, token] = await Promise.all([
      this.ctx.credentials.resolve(credentialRef(this.config.appIdEnv)),
      this.ctx.credentials.resolve(credentialRef(this.config.accessTokenEnv)),
    ])
    if (!app?.value || !token?.value) {
      throw new RemoteError('voice-speech/missing-credentials', 'Configure a realtime speech API key or old-console App ID and Access Token.', { operation: 'realtime' })
    }
    return {
      'X-Api-App-Id': app.value,
      'X-Api-Access-Key': token.value,
      'X-Api-Resource-Id': this.config.realtimeResourceId,
      'X-Api-App-Key': this.config.realtimeAppKey,
    }
  }

  /** SeedRealtime 1.0 accepts API Keys only; old-console app credentials cannot open it. */
  private async requireApiKey(): Promise<void> {
    const key = await this.ctx.credentials.resolve(credentialRef(this.config.apiKeyEnv))
    if (!key?.value) {
      throw new RemoteError('voice-speech/missing-credentials', 'SeedRealtime video calls require a Doubao API Key from the speech console.', { operation: 'realtime' })
    }
  }

  private failure(error: unknown, signal: AbortSignal, caller: AbortSignal): Error {
    if (caller.aborted) return caller.reason instanceof Error ? caller.reason : new Error('Speech request cancelled')
    if (this.lifetime.signal.aborted) return new Error('Doubao voice service unloaded')
    if (signal.aborted) return new RemoteError('voice-speech/provider-failed', 'Speech service timed out. Try a shorter phrase or retry the call.', { operation: 'realtime', reason: 'timeout' })
    if (error instanceof RemoteError) return error
    const reason = error instanceof RealtimeProtocolFailure ? 'protocol' : 'network'
    return new RemoteError('voice-speech/provider-failed', 'Speech service failed. Check the configured credentials, resource access, and network before retrying.', { operation: 'realtime', reason })
  }

  private validateUrl(value: string): void {
    const url = new URL(value)
    if (url.username || url.password || url.hash || (url.protocol !== 'wss:'
      && !(url.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
      throw new Error('Doubao realtime URL must use wss: or a loopback ws: address without URL credentials')
    }
  }
}