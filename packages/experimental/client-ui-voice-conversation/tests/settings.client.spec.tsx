// @vitest-environment jsdom
/** Settings components keep one fixed entry and edit controlled drafts. */
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { bindSnapshotSelector } from './snapshot-selector.ts'
import { afterEach, expect, it, vi } from 'vitest'
import { VoiceSettingsPage, type VoiceSettingsPageProps } from '../src/client/VoiceSettings.tsx'
import type { VoiceSettingsState } from '../src/client/settings-controller.ts'
import { settingsEn } from '../src/client/settings-locales.ts'

afterEach(cleanup)
function fixture() {
  const state = createSnapshotStore<VoiceSettingsState>({ open: true, example: 'Example', busy: false, preview: false, writable: true,
    catalog: { voice: { speaker: 'voice', speed: 0 }, voices: [{ speaker: 'voice', name: 'Voice' }], maxTextLength: 600 },
    draft: { speaker: 'voice', speed: 0, volume: 1 } })
  const props: VoiceSettingsPageProps = { useVoiceSettings: bindSnapshotSelector(state), useCallMode: () => ({ mode: 'voice' }),
    t: makeTranslate(settingsEn), open: vi.fn(), close: vi.fn(), leave: vi.fn(), setMode: vi.fn(), edit: vi.fn(),
    example: vi.fn(), play: vi.fn(), stop: vi.fn(async () => {}), defaults: vi.fn(), apply: vi.fn(async () => {}) }
  return { state, props }
}

it('renders the dedicated page directly and keeps draft controls labelled', () => {
  const b = fixture()
  const view = render(createElement(VoiceSettingsPage, b.props))
  expect(screen.getByRole('heading', { name: 'Voice call' })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.change(screen.getByRole('slider', { name: 'Speech rate' }), { target: { value: '25' } })
  expect(b.props.edit).toHaveBeenCalledWith('speed', 25)
  fireEvent.change(screen.getByRole('slider', { name: 'Playback volume' }), { target: { value: '60' } })
  expect(b.props.edit).toHaveBeenCalledWith('volume', 0.6)
  fireEvent.change(screen.getByRole('textbox', { name: 'Preview text' }), { target: { value: 'New example' } })
  expect(b.props.example).toHaveBeenCalledWith('New example')
  fireEvent.click(screen.getByRole('button', { name: 'Preview voice' })); expect(b.props.play).toHaveBeenCalledOnce()
  act(() => { b.state.update((state) => { state.preview = true }) })
  fireEvent.click(screen.getByRole('button', { name: 'Stop preview' })); expect(b.props.stop).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(b.props.close).toHaveBeenCalledOnce()
  view.unmount(); expect(b.props.leave).toHaveBeenCalledOnce()
})

it('releases its own draft on unmount without closing the settings panel', () => {
  const b = fixture()
  const view = render(createElement(VoiceSettingsPage, b.props))
  view.unmount()
  expect(b.props.leave).toHaveBeenCalledOnce()
  expect(b.props.close).not.toHaveBeenCalled()
})

it('switches between the voice and video call modes', () => {
  const b = fixture()
  render(createElement(VoiceSettingsPage, b.props))
  expect(screen.getByRole('option', { name: 'Voice call (Doubao Seeduplex)' })).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: 'Call mode' }), { target: { value: 'video' } })
  expect(b.props.setMode).toHaveBeenCalledWith('video')
})

it('offers password-only empty credential inputs and configuration status for Doubao', () => {
  const b = fixture(), credential = vi.fn()
  b.state.update(state => { state.credentials = {
    apiKey: { ref: 'SPEECH_API_KEY', configured: true, writable: true },
    appId: { ref: 'SPEECH_APP_ID', configured: false, writable: true },
    accessToken: { ref: 'SPEECH_ACCESS_TOKEN', configured: false, writable: true },
  } })
  const view = render(createElement(VoiceSettingsPage, { ...b.props, credential }))
  const inputs = view.container.querySelectorAll<HTMLInputElement>('input[type="password"]')
  expect(inputs).toHaveLength(3)
  expect([...inputs].every(input => input.value === '')).toBe(true)
  fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'test-only-key' } })
  expect(credential).toHaveBeenCalledWith('apiKey', 'test-only-key')
})