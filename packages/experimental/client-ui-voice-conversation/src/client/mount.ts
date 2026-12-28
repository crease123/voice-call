/** Plugin-owned call instances, Session references, and Remote contribution. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-settings-controller/remote'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-voice-speech-doubao/remote'
import type {} from '@deepseek-ai/dsh-personal-agent/remote'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { publishVoiceLevel } from './levels.ts'
import { BrowserCallAudio } from './audio.ts'
import type { CallState, VoiceCallHandle } from './call.ts'
import { RealtimeVoiceCall } from './realtime-call.ts'
import { VoiceConversation, type VoiceConversationInjected } from './VoiceConversation.tsx'
import { VoiceCallOverlay, type VoiceCallOverlayInjected } from './VoiceCallOverlay.tsx'
import { VOICE_KEYS, type VoiceMenuState } from './voice-menu.ts'
import { NS, en, zh, ja, es, fr, de, ru, pt } from './locales.ts'
import { createVoiceMode, VoiceSettingsController, createVoiceVolume, type VoiceSettingsValues } from './settings-controller.ts'
import { VoiceSettingsPage, type VoiceSettingsInjected } from './VoiceSettings.tsx'
import { SETTINGS_NS, settingsEn, settingsZh, settingsJa, settingsEs, settingsFr, settingsDe, settingsRu, settingsPt } from './settings-locales.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** A Client microphone call retains its exact Session generation until cleanup. */
    voiceConversation: true
  }
}

/** Dependencies used when mounting the generated namespace and call UI. */
export const inject = ['remote', 'slots', 'locale', 'sessions', 'configForms', 'settingsSchema']

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }))
  const calls = new Map<SessionId, VoiceCallHandle>()
  const volume = createVoiceVolume()
  const callMode = createVoiceMode()
  const settings = new VoiceSettingsController({
    remote: ctx.remote.voiceSpeech,
    credentials: {
      describe: async refs => { const response = await ctx.remote.credentials.describe(refs); if (!response.ok) throw new Error('Credential status unavailable'); return response.value },
      set: async (ref, value) => { const response = await ctx.remote.credentials.set(ref, value); if (!response.ok) throw new Error('Credential could not be saved') },
    },
    form: namespace => ctx.configForms.get<VoiceSettingsValues>(namespace),
    ensure: () => ctx.configForms.describe().ensure(),
    inherited: (namespace, base) => {
      const view = ctx.configForms.describe().getSnapshot().view?.namespaces.find(item => item.ns === namespace)
      if (!view) throw new Error('Voice settings are unavailable')
      return (ctx.settingsSchema.rehydrate(view.schema) as (value: unknown) => VoiceSettingsValues)(base)
    },
    volume,
    audio: gain => new BrowserCallAudio(gain),
    pauseCalls: async () => {
      const resumes = await Promise.allSettled([...calls.values()].map(call => call.pauseForPreview()))
      const resume = async (): Promise<void> => {
        const settled = await Promise.allSettled(resumes.flatMap(result => result.status === 'fulfilled' ? [result.value()] : []))
        if (settled.some(result => result.status === 'rejected')) throw new Error('Voice call could not resume')
      }
      if (resumes.some(result => result.status === 'rejected')) { await resume(); throw new Error('Voice call could not pause') }
      return resume
    },
  })
  const settingsActions: VoiceSettingsInjected = {
    hooks: { voiceSettings: settings.state, callMode }, open: (example) => { settings.open(example) }, leave: () => { settings.close() },
    setMode: (mode) => { callMode.set({ mode }) },
    edit: (key, value) => { settings.edit(key, value) }, credential: (key, value) => { settings.editCredential(key, value) }, example: (text) => { settings.example(text) },
    play: () => { settings.play() }, stop: () => settings.stop(), defaults: () => { settings.defaults() }, apply: () => settings.apply(),
  }
  ctx.effect(() => ctx.locale.register(SETTINGS_NS, {
    en: settingsEn, zh: settingsZh, ja: settingsJa, es: settingsEs, fr: settingsFr, de: settingsDe, ru: settingsRu, pt: settingsPt,
  }))
  const settingsT = ctx.locale.bind(SETTINGS_NS)
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'voice-conversation', order: 16, label: () => settingsT('title'), locale: SETTINGS_NS, inject: () => settingsActions,
  }, VoiceSettingsPage))
  const t = ctx.locale.bind(NS)
  const state = createSnapshotStore<ReadonlyMap<SessionId, CallState>>(new Map())
  const previews = createSnapshotStore<ReadonlyMap<SessionId, MediaStream>>(new Map())
  // Sessions whose full call sheet is open; the composer bar toggles this one id at a time.
  const expanded = createSnapshotStore<ReadonlySet<SessionId>>(new Set())
  const voiceMenu = createSnapshotStore<VoiceMenuState>({ status: 'idle' })
  let voiceMenuRequest: AbortController | undefined
  const closing = new Set<Promise<void>>()
  let disposed = false
  const setExpanded = (id: SessionId, value: boolean): void => {
    const current = expanded.getSnapshot()
    if (current.has(id) === value) return
    const next = new Set(current)
    if (value) next.add(id)
    else next.delete(id)
    expanded.set(next)
  }
  const expand = (id: SessionId): void => { setExpanded(id, true) }
  const collapse = (id: SessionId): void => { setExpanded(id, false) }
  const publish = (id: SessionId, next: CallState): void => {
    state.set(new Map(state.getSnapshot()).set(id, next))
    if (next.phase === 'idle' || next.phase === 'error') collapse(id)
  }
  const publishPreview = (id: SessionId, stream: MediaStream | undefined): void => {
    const next = new Map(previews.getSnapshot())
    if (stream === undefined) next.delete(id)
    else next.set(id, stream)
    previews.set(next)
  }
  const end = (id: SessionId): void => {
    collapse(id)
    const call = calls.get(id)
    if (!call) return
    const task = call.hangup().catch(() => { publish(id, { phase: 'error', failure: 'microphone' }) })
    closing.add(task)
    void task.finally(() => { closing.delete(task) })
  }
  const loadVoiceMenu = (): void => {
    if (voiceMenu.getSnapshot().status === 'loading') return
    voiceMenuRequest?.abort()
    const abort = new AbortController()
    voiceMenuRequest = abort
    voiceMenu.update(menu => ({ ...menu, status: menu.status === 'ready' ? 'ready' : 'loading' }))
    void (async () => {
      try {
        const result = await ctx.remote.voiceSpeech.catalog(abort.signal)
        if (abort.signal.aborted) return
        if (!result.ok) { voiceMenu.update(menu => ({ ...menu, status: 'error' })); return }
        const catalog = result.value
        const namespace = catalog.settingsNamespace
        let writable = false
        if (namespace !== undefined) {
          try {
            await ctx.configForms.describe().ensure()
            const snapshot = ctx.configForms.get<VoiceSettingsValues>(namespace).getSnapshot()
            writable = snapshot.status === 'ready' && snapshot.writable
          } catch (_formFailure) { writable = false }
        }
        if (abort.signal.aborted) return
        voiceMenu.set({ status: 'ready', voice: catalog.voice, voices: catalog.voices,
          ...(namespace === undefined ? {} : { namespace }), writable })
      } catch (_error) {
        if (!abort.signal.aborted) voiceMenu.update(menu => ({ ...menu, status: 'error' }))
      }
    })()
  }
  const mutateVoice = async (fields: ReadonlyArray<{ field: 'speaker' | 'speed'; value: string | number }>): Promise<void> => {
    const menu = voiceMenu.getSnapshot()
    if (menu.namespace === undefined) return
    try {
      await ctx.configForms.describe().ensure()
      const form = ctx.configForms.get<VoiceSettingsValues>(menu.namespace)
      const snapshot = form.getSnapshot()
      if (snapshot.status !== 'ready' || !snapshot.writable) return
      const accepted = await form.mutate(fields.map(item => ({ op: 'set' as const, path: [item.field], value: item.value })), snapshot.revision)
      if (!accepted) return
      voiceMenu.update(current => {
        if (current.voice === undefined) return current
        let voice = current.voice
        for (const item of fields) {
          voice = item.field === 'speaker' ? { ...voice, speaker: String(item.value) } : { ...voice, speed: Number(item.value) }
        }
        return { ...current, voice }
      })
    } catch (_error) { /* the deck keeps the last accepted selection */ }
  }
  const selectVoice = (speaker: string): void => {
    if (voiceMenu.getSnapshot().voice?.speaker === speaker) return
    void mutateVoice([{ field: 'speaker', value: speaker }])
  }
  const selectSpeed = (speed: number): void => {
    if (voiceMenu.getSnapshot().voice?.speed === speed) return
    void mutateVoice([{ field: 'speed', value: speed }])
  }
  const actions: VoiceConversationInjected = {
    hooks: { voiceCalls: state, callMode, cameraPreviews: previews },
    hangup: end,
    setCamera: (id, enabled) => { void calls.get(id)?.setCameraEnabled(enabled) },
    setMuted: (id, muted) => { calls.get(id)?.setMuted(muted) },
    setSpeakerMuted: (id, muted) => { calls.get(id)?.setSpeakerMuted(muted) },
    expand,
    start: (id) => {
      if (disposed || calls.has(id)) return
      const reference = ctx.sessions.retain(id, { source: 'voiceConversation' })
      const audio = new BrowserCallAudio(() => volume.getSnapshot().volume, level => publishVoiceLevel(id, level))
      const release = (): void => {
        if (calls.get(id) === call) calls.delete(id)
        collapse(id)
        publishPreview(id, undefined)
        reference.release()
      }
      const mode = callMode.getSnapshot().mode
      const call: VoiceCallHandle = new RealtimeVoiceCall(reference.binding, ctx.remote.voiceSpeech, ctx.remote.personalAgent,
        audio, (next) => { publish(id, next) }, release, reference.ready, mode,
        stream => { publishPreview(id, stream) },
        (transcript, seconds) => t('receiptPrompt', { seconds, transcript }))
      calls.set(id, call)
      expand(id)
      void call.setBackgrounded(document.hidden)
      void call.start()
    },
  }
  const overlayActions: VoiceCallOverlayInjected = {
    hooks: { voiceCalls: state, callMode, cameraPreviews: previews, expandedCalls: expanded, voiceMenu },
    hangup: end,
    minimize: collapse,
    setCamera: (id, enabled) => { void calls.get(id)?.setCameraEnabled(enabled) },
    setMuted: (id, muted) => { calls.get(id)?.setMuted(muted) },
    setSpeakerMuted: (id, muted) => { calls.get(id)?.setSpeakerMuted(muted) },
    loadVoiceMenu,
    selectVoice,
    selectSpeed,
    previewVoice: (speaker, speed) => settings.previewSample(settingsT('exampleDefault'), { speaker, speed }),
    stopPreview: () => settings.stop(),
    labels: {
      voiceName: (speaker) => { const key = VOICE_KEYS[speaker]; return key === undefined ? speaker : settingsT(key) },
      voiceDescription: (speaker) => { const key = VOICE_KEYS[speaker]; return key === undefined ? settingsT('customDescription') : settingsT(`${key}Description`) },
      previewText: settingsT('exampleDefault'),
    },
  }
  const synchronizeVisibility = (): void => {
    const hidden = document.hidden
    void Promise.allSettled([...calls.values()].map(call => call.setBackgrounded(hidden)))
  }
  document.addEventListener('visibilitychange', synchronizeVisibility)
  ctx.effect(() => async () => {
    disposed = true
    document.removeEventListener('visibilitychange', synchronizeVisibility)
    await Promise.allSettled([settings.dispose(), ...[...calls.values()].map(call => call.dispose())])
    await Promise.allSettled([...closing])
  })
  ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
    name: 'conversation.input.activity', locale: NS, inject: () => actions,
  }, VoiceConversation))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'voice-conversation.call', locale: NS, inject: () => overlayActions,
  }, VoiceCallOverlay))
}

/**
 * Mount optional Remote and UI.
 * @param ctx - Client owner.
 * @param contribution - generated speech definitions.
 * @returns joined disposer.
 */
export async function mountVoiceConversation(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const remote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote', 'remote.voiceSpeech', 'remote.personalAgent', 'remote.credentials', 'slots', 'locale', 'sessions', 'configForms', 'settingsSchema'], registerUi)
  try { await ui } catch (error) { await ui.dispose(); await remote(); throw error }
  return async () => { await ui.dispose(); await remote() }
}