// @vitest-environment jsdom
/** The centered call sheet mirrors the reference: controls, captions, and the voice deck. */
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { bindSnapshotSelector } from './snapshot-selector.ts'
import { VoiceCallOverlay, type VoiceCallOverlayProps } from '../src/client/VoiceCallOverlay.tsx'
import { en } from '../src/client/locales.ts'
import type { CallState } from '../src/client/call.ts'
import type { VoiceMenuState } from '../src/client/voice-menu.ts'

afterEach(() => { cleanup(); vi.useRealTimers() })
const id = 'call-session' as SessionId
const listening: CallState = { phase: 'listening', startedAt: Date.now() - 5000 }
const menuState: VoiceMenuState = {
  status: 'ready', writable: true, namespace: 'voice-speech-doubao',
  voice: { speaker: 'zh_female_vv_uranus_bigtts', speed: 0 },
  voices: [
    { speaker: 'zh_female_xiaohe_uranus_bigtts', name: '小何 2.0' },
    { speaker: 'zh_female_vv_uranus_bigtts', name: 'Vivi 2.0' },
  ],
}
function fixture(options: { state?: CallState; expanded?: boolean; menu?: VoiceMenuState; mode?: 'voice' | 'video' } = {}) {
  const calls = createSnapshotStore<ReadonlyMap<SessionId, CallState>>(new Map([[id, options.state ?? listening]]))
  const mode = createSnapshotStore({ mode: options.mode ?? 'voice' })
  const previews = createSnapshotStore<ReadonlyMap<SessionId, MediaStream>>(new Map())
  const expanded = createSnapshotStore<ReadonlySet<SessionId>>(new Set(options.expanded === false ? [] : [id]))
  const menu = createSnapshotStore<VoiceMenuState>(options.menu ?? menuState)
  const actions = {
    hangup: vi.fn(), minimize: vi.fn(), setCamera: vi.fn(), setMuted: vi.fn(), setSpeakerMuted: vi.fn(),
    loadVoiceMenu: vi.fn(), selectVoice: vi.fn(), selectSpeed: vi.fn(),
    previewVoice: vi.fn(async () => true), stopPreview: vi.fn(async () => {}),
  }
  const props = {
    ...actions,
    labels: { voiceName: (speaker: string) => speaker, voiceDescription: (speaker: string) => `about ${speaker}`, previewText: 'Example' },
    useVoiceCalls: bindSnapshotSelector(calls), useCallMode: bindSnapshotSelector(mode),
    useCameraPreviews: bindSnapshotSelector(previews), useExpandedCalls: bindSnapshotSelector(expanded),
    useVoiceMenu: bindSnapshotSelector(menu), t: makeTranslate(en),
  } as unknown as VoiceCallOverlayProps
  return { calls, mode, previews, expanded, menu, props, actions }
}

it('renders nothing until a call is expanded and loads the voice deck on open', () => {
  const b = fixture({ expanded: false })
  const view = render(createElement(VoiceCallOverlay, b.props))
  expect(screen.queryByRole('dialog')).toBeNull()
  b.expanded.set(new Set([id]))
  view.rerender(createElement(VoiceCallOverlay, b.props))
  expect(screen.getByRole('dialog', { name: 'Voice call' })).toBeTruthy()
  expect(b.actions.loadVoiceMenu).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: /zh_female_vv_uranus_bigtts/ }).getAttribute('aria-pressed')).toBe('true')
})

it('shows captions, the timer, and the phase; muting and hanging up use the call actions', () => {
  const b = fixture({ state: { phase: 'speaking', startedAt: Date.now() - 65_000, userCaption: '帮我看看文件', assistantCaption: '目录里有两个文件。' } })
  render(createElement(VoiceCallOverlay, b.props))
  expect(screen.getByText('帮我看看文件')).toBeTruthy()
  expect(screen.getByText('目录里有两个文件。')).toBeTruthy()
  expect(screen.getByLabelText('Call duration').textContent).toBe('1:05')
  expect(screen.getAllByRole('status').some(element => element.textContent?.includes('Speaking'))).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }))
  expect(b.actions.setMuted).toHaveBeenCalledWith(id, true)
  fireEvent.click(screen.getByRole('button', { name: 'Mute call audio' }))
  expect(b.actions.setSpeakerMuted).toHaveBeenCalledWith(id, true)
  fireEvent.click(screen.getByRole('button', { name: 'Hang up voice call' }))
  expect(b.actions.hangup).toHaveBeenCalledWith(id)
})

it('collapses from the chat button, the backdrop, or Escape and hides the deck from the gear', () => {
  const b = fixture()
  const view = render(createElement(VoiceCallOverlay, b.props))
  fireEvent.click(screen.getByRole('button', { name: 'Minimize call view' }))
  expect(b.actions.minimize).toHaveBeenCalledWith(id)
  fireEvent.mouseDown(view.container.querySelector('[data-voice-overlay]')!)
  expect(b.actions.minimize).toHaveBeenCalledTimes(2)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(b.actions.minimize).toHaveBeenCalledTimes(3)
  expect(screen.getByRole('group', { name: 'Voices' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Voice options' }))
  expect(screen.queryByRole('group', { name: 'Voices' })).toBeNull()
})

it('selects a voice, previews it, and persists a speed change after the drag settles', async () => {
  const b = fixture()
  const preview = Promise.withResolvers<boolean>()
  b.actions.previewVoice.mockReturnValueOnce(preview.promise)
  render(createElement(VoiceCallOverlay, b.props))
  fireEvent.click(screen.getByRole('button', { name: /zh_female_xiaohe_uranus_bigtts/ }))
  expect(b.actions.selectVoice).toHaveBeenCalledWith('zh_female_xiaohe_uranus_bigtts')
  fireEvent.click(screen.getAllByRole('button', { name: 'Preview voice' })[0]!)
  expect(b.actions.previewVoice).toHaveBeenCalledWith('zh_female_xiaohe_uranus_bigtts', 0)
  fireEvent.click(screen.getAllByRole('button', { name: 'Preview voice' })[0]!)
  expect(b.actions.stopPreview).toHaveBeenCalledOnce()
  preview.resolve(true)
  fireEvent.change(screen.getByRole('slider', { name: 'Speed' }), { target: { value: '50' } })
  expect(screen.getByText('1.5x')).toBeTruthy()
  await waitFor(() => { expect(b.actions.selectSpeed).toHaveBeenCalledWith(50) }, { timeout: 1500 })
})

it('offers a camera toggle in video calls and shows a camera-off placeholder', () => {
  const b = fixture({ mode: 'video' })
  render(createElement(VoiceCallOverlay, b.props))
  expect(screen.getByText('Camera off')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Turn camera on' }))
  expect(b.actions.setCamera).toHaveBeenCalledWith(id, true)
})
