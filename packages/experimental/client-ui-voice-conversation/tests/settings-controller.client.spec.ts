/** Draft persistence, preview ownership and teardown use controlled remote completions. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings/types'
import type { VoiceSpeechCatalog } from '@deepseek-ai/dsh-voice-speech-doubao/types'
import { expect, it, vi } from 'vitest'
import { VoiceSettingsController, type VoiceSettingsValues } from '../src/client/settings-controller.ts'
import type { CallAudio } from '../src/client/audio.ts'
import type { SpeechRemote } from '../src/client/call.ts'

const initial: VoiceSettingsValues = { speaker: 'voice', speed: 0 }
function fixture(credentials?: import('../src/client/settings-controller.ts').VoiceSettingsDependencies['credentials']) {
  const snapshot = createSnapshotStore<ConfigFormSnapshot<VoiceSettingsValues>>({ status: 'ready', value: initial,
    base: initial, user: {}, revision: 1, writable: true })
  const mutate = vi.fn<ConfigForm<VoiceSettingsValues>['mutate']>(async (ops) => {
    const next = { ...initial }
    for (const op of ops) if (op.op === 'set') Object.assign(next, { [op.path[0]!]: op.value })
    snapshot.set({ ...snapshot.getSnapshot(), value: next, revision: 2 })
    return true
  })
  const form: ConfigForm<VoiceSettingsValues> = { ...snapshot, mutate, set: vi.fn(async () => true), unset: vi.fn(async () => true) }
  const catalog: VoiceSpeechCatalog = { voice: { speaker: 'voice', speed: 0 },
    voices: [{ speaker: 'voice', name: 'Voice' }], settingsNamespace: 'voice-speech-doubao' as SettingsNamespace, maxTextLength: 600 }
  const waitSpeech = vi.fn<SpeechRemote['waitSpeech']>(async () => ({ ok: true, value: { audio: 'AAA=', sampleRate: 24000 } }))
  const remote: SpeechRemote = { catalog: vi.fn(async () => ({ ok: true, value: catalog })), realtime: vi.fn() as never, waitSpeech }
  const activate = vi.fn(async () => {}), capture = vi.fn(async () => {}), dispose = vi.fn(async () => {})
  const audio: CallAudio = { activate, capture, append: vi.fn(), setMuted: vi.fn(),
    drain: vi.fn(async () => {}), stopPlayback: vi.fn(), pause: vi.fn(async () => {}), resume: vi.fn(async () => {}), dispose }
  const resume = vi.fn(async () => {}), pauseCalls = vi.fn<() => Promise<() => Promise<void>>>(async () => resume)
  const ensure = vi.fn(async () => {})
  const volume = createSnapshotStore({ volume: 0.8 })
  const controller = new VoiceSettingsController({ remote, credentials, form: () => form, ensure, inherited: () => initial,
    volume, audio: () => audio, pauseCalls })
  return { controller, snapshot, form, mutate, catalog, remote, waitSpeech, audio,
    activate, capture, dispose, volume, resume, pauseCalls, ensure }
}
async function opened(b: ReturnType<typeof fixture>): Promise<void> {
  b.controller.open('Example text')
  await vi.waitFor(() => { expect(b.controller.state.getSnapshot().draft).toBeDefined() })
}

it('keeps edits in a draft, previews them, and saves Host fields only on Apply', async () => {
  const b = fixture(); await opened(b)
  b.controller.edit('speed', 25); b.controller.edit('volume', 0.4); b.controller.example('Draft preview')
  expect(b.mutate).not.toHaveBeenCalled(); expect(b.volume.getSnapshot().volume).toBe(0.8)
  b.controller.play()
  await vi.waitFor(() => { expect(b.resume).toHaveBeenCalledOnce() })
  expect(b.waitSpeech).toHaveBeenCalledWith({ text: 'Draft preview', speaker: 'voice', speed: 25 }, expect.any(AbortSignal))
  expect(b.pauseCalls).toHaveBeenCalledOnce(); expect(b.capture).not.toHaveBeenCalled(); expect(b.mutate).not.toHaveBeenCalled()
  await b.controller.apply()
  expect(b.mutate).toHaveBeenCalledOnce(); expect(b.mutate.mock.calls[0]![0]).toHaveLength(2)
  expect(b.mutate.mock.calls[0]![0].some(op => op.path.includes('volume'))).toBe(false)
  expect(b.volume.getSnapshot().volume).toBe(0.4); expect(b.controller.state.getSnapshot().open).toBe(false)
  await b.controller.dispose()
})

it('discards cancelled edits and restores inherited fields through unset operations', async () => {
  const b = fixture(); await opened(b)
  b.controller.edit('speed', 4); b.controller.close(); await opened(b)
  expect(b.controller.state.getSnapshot().draft?.speed).toBe(0); expect(b.mutate).not.toHaveBeenCalled()
  b.controller.defaults(); await b.controller.apply()
  expect(b.mutate.mock.calls[0]![0].every(op => op.op === 'unset')).toBe(true)
  await b.controller.dispose()
})

it('waits for shared form initialization before exposing editable preferences', async () => {
  const b = fixture(), ensured = Promise.withResolvers<undefined>()
  b.snapshot.set({ ...b.snapshot.getSnapshot(), status: 'loading', value: undefined })
  b.ensure.mockReturnValue(ensured.promise)
  b.controller.open('Example')
  await vi.waitFor(() => { expect(b.ensure).toHaveBeenCalledOnce() })
  expect(b.controller.state.getSnapshot().draft).toBeUndefined()
  b.snapshot.set({ ...b.snapshot.getSnapshot(), status: 'ready', value: initial }); ensured.resolve(undefined)
  await vi.waitFor(() => { expect(b.controller.state.getSnapshot().writable).toBe(true) })
  await b.controller.dispose()
})

it('aborts and joins preview before another playback can take ownership', async () => {
  const b = fixture()
  b.waitSpeech.mockReturnValueOnce(new Promise(() => {}) as never)
  await opened(b); b.controller.play()
  await vi.waitFor(() => { expect(b.waitSpeech).toHaveBeenCalledOnce() })
  b.controller.close()
  await vi.waitFor(() => { expect(b.resume).toHaveBeenCalledOnce(); expect(b.controller.state.getSnapshot().preview).toBe(false) })
  b.controller.open('New draft')
  await vi.waitFor(() => { expect(b.controller.state.getSnapshot().draft).toBeDefined() })
  b.controller.play()
  await vi.waitFor(() => { expect(b.waitSpeech).toHaveBeenCalledTimes(2) })
  const disposed = b.controller.dispose()
  await disposed
  expect(b.dispose).toHaveBeenCalled()
})

it('joins an admitted Apply during disposal and ignores its late local continuation', async () => {
  const b = fixture(), accepted = Promise.withResolvers<boolean>()
  b.mutate.mockReturnValueOnce(accepted.promise)
  await opened(b); b.controller.edit('volume', 0.2)
  const applying = b.controller.apply()
  await vi.waitFor(() => { expect(b.mutate).toHaveBeenCalledOnce() })
  let released = false
  const disposed = b.controller.dispose().then(() => { released = true })
  await Promise.resolve(); expect(released).toBe(false)
  const before = b.controller.state.getSnapshot()
  accepted.resolve(true); await applying; await disposed
  expect(b.volume.getSnapshot().volume).toBe(0.8); expect(b.controller.state.getSnapshot()).toBe(before)
})

it('resumes paused calls even when preview audio teardown fails', async () => {
  const b = fixture(); await opened(b)
  b.dispose.mockRejectedValue(new Error('audio closed unexpectedly'))
  b.controller.play()
  await vi.waitFor(() => { expect(b.resume).toHaveBeenCalledOnce() })
  expect(b.controller.state.getSnapshot().preview).toBe(false)
  await b.controller.dispose()
})

it('contains activation failure while pause is pending and restores the call once pause settles', async () => {
  const b = fixture(), paused = Promise.withResolvers<() => Promise<void>>()
  b.pauseCalls.mockReturnValueOnce(paused.promise)
  b.activate.mockRejectedValueOnce(new Error('playback blocked'))
  await opened(b); b.controller.play()
  await vi.waitFor(() => { expect(b.controller.state.getSnapshot().failure).toBe('previewError') })
  expect(b.resume).not.toHaveBeenCalled()
  const closing = b.controller.dispose()
  paused.resolve(b.resume)
  await closing
  expect(b.resume).toHaveBeenCalledOnce(); expect(b.waitSpeech).not.toHaveBeenCalled()
})

it('reports a failed preview without pausing the call for good', async () => {
  const b = fixture(); await opened(b)
  b.waitSpeech.mockResolvedValueOnce({ ok: false } as never)
  b.controller.play()
  await vi.waitFor(() => { expect(b.controller.state.getSnapshot().failure).toBe('previewError') })
  expect(b.resume).toHaveBeenCalledOnce()
  await b.controller.dispose()
})

it('stores new credentials only on Apply and never sends them into profile settings', async () => {
  const set = vi.fn(async () => {}), describe = vi.fn(async (refs: string[]) => Object.fromEntries(refs.map(ref => [ref, { configured: true, writable: true }])))
  const b = fixture({ set, describe })
  b.catalog.credentialRefs = { apiKey: 'CUSTOM_SPEECH_KEY', appId: 'SPEECH_APP_ID', accessToken: 'SPEECH_ACCESS_TOKEN' }
  await opened(b)
  expect(b.controller.state.getSnapshot().credentialDraft).toEqual({})
  b.controller.editCredential('apiKey', 'new-test-credential')
  expect(set).not.toHaveBeenCalled()
  await b.controller.apply()
  expect(set).toHaveBeenCalledWith('CUSTOM_SPEECH_KEY', 'new-test-credential')
  expect(JSON.stringify(b.mutate.mock.calls)).not.toContain('new-test-credential')
  expect(b.controller.state.getSnapshot().credentialDraft).toEqual({})
  await b.controller.dispose()
})
it('discards credential drafts on Cancel without writing or persisting them', async () => {
  const set = vi.fn(async () => {}), b = fixture({ set, describe: async () => ({}) })
  await opened(b)
  b.controller.editCredential('accessToken', 'discard-test-token')
  b.controller.close()
  expect(set).not.toHaveBeenCalled()
  expect(b.controller.state.getSnapshot().credentialDraft).toEqual({})
  await b.controller.dispose()
})
it('plays one explicit call-sheet sample and restores the paused call', async () => {
  const b = fixture()
  await opened(b)
  b.waitSpeech.mockClear()
  const done = b.controller.previewSample('Sample sentence', { speaker: 'other-voice', speed: 30 })
  await vi.waitFor(() => {
    expect(b.waitSpeech).toHaveBeenCalledWith({ text: 'Sample sentence', speaker: 'other-voice', speed: 30 }, expect.any(AbortSignal))
  })
  await done
  expect(b.pauseCalls).toHaveBeenCalled()
  expect(b.resume).toHaveBeenCalled()
})
