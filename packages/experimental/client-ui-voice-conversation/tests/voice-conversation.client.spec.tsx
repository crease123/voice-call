// @vitest-environment jsdom
/** Call toolbar behavior uses the renderer's ordinary observable selector binding. */
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { bindSnapshotSelector } from './snapshot-selector.ts'
import { VoiceConversation, type VoiceConversationProps } from '../src/client/VoiceConversation.tsx'
import { en } from '../src/client/locales.ts'
import { publishVoiceLevel } from '../src/client/levels.ts'
import type { CallState } from '../src/client/call.ts'
import type { VoiceCallMode } from '../src/client/settings-controller.ts'

afterEach(cleanup)
const id = 'call-session' as SessionId
function fixture(state?: CallState, mode: VoiceCallMode = 'voice') {
  const store = createSnapshotStore<ReadonlyMap<SessionId, CallState>>(new Map(state ? [[id, state]] : []))
  const modeStore = createSnapshotStore({ mode })
  const previews = createSnapshotStore<ReadonlyMap<SessionId, MediaStream>>(new Map())
  const props: VoiceConversationProps = { sessionId: id, locked: false, onActiveChange: vi.fn(), start: vi.fn(), hangup: vi.fn(),
    setCamera: vi.fn(), setMuted: vi.fn(), setSpeakerMuted: vi.fn(), expand: vi.fn(),
    useVoiceCalls: bindSnapshotSelector(store), useCallMode: bindSnapshotSelector(modeStore), useCameraPreviews: bindSnapshotSelector(previews), t: makeTranslate(en) }
  return { store, modeStore, previews, props }
}

it('starts a video call from the video mode and toggles the camera', () => {
  const b = fixture({ phase: 'listening' }, 'video'), view = render(createElement(VoiceConversation, b.props))
  expect(screen.getByText('Camera off')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Turn camera off' }))
  expect(b.props.setCamera).toHaveBeenCalledWith(id, false)
  fireEvent.click(screen.getByRole('button', { name: 'Hang up video call' }))
  expect(b.props.hangup).toHaveBeenCalledWith(id)
  view.unmount()
})

it('starts from a user gesture and keeps the hangup action available during a response', () => {
  const b = fixture(), view = render(createElement(VoiceConversation, b.props))
  fireEvent.click(screen.getByRole('button', { name: 'Start voice call' }))
  expect(b.props.start).toHaveBeenCalledWith(id)
  act(() => { b.store.set(new Map([[id, { phase: 'listening' }]])) })
  expect(screen.getByRole('status').textContent).toBe('Listening')
  expect(b.props.onActiveChange).toHaveBeenLastCalledWith(true)
  act(() => { b.store.set(new Map([[id, { phase: 'speaking' }]])) })
  fireEvent.click(screen.getByRole('button', { name: 'Hang up voice call' }))
  expect(b.props.hangup).toHaveBeenCalledWith(id)
  view.unmount(); expect(b.props.onActiveChange).toHaveBeenLastCalledWith(false)
})

it('mutes the microphone and call audio from the call controls', () => {
  const b = fixture({ phase: 'listening' }), view = render(createElement(VoiceConversation, b.props))
  fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }))
  expect(b.props.setMuted).toHaveBeenCalledWith(id, true)
  fireEvent.click(screen.getByRole('button', { name: 'Mute call audio' }))
  expect(b.props.setSpeakerMuted).toHaveBeenCalledWith(id, true)
  view.unmount()
})

it('shows recovery advice with retry and disables starting in a locked composer', () => {
  const b = fixture({ phase: 'error', failure: 'connection' })
  const view = render(createElement(VoiceConversation, b.props))
  expect(screen.getByRole('alert').textContent).toContain('voice connection failed')
  fireEvent.click(screen.getByRole('button', { name: 'Retry voice call' })); expect(b.props.start).toHaveBeenCalledWith(id)
  view.rerender(createElement(VoiceConversation, { ...b.props, locked: true }))
  expect(screen.getByRole('button', { name: 'Retry voice call' }).hasAttribute('disabled')).toBe(true)
})

it('keeps a receipt warning visible after the call ends', () => {
  const b = fixture({ phase: 'idle', warning: 'receipt' })
  render(createElement(VoiceConversation, b.props))
  expect(screen.getByRole('status').textContent).toContain('summary could not be saved')
  fireEvent.click(screen.getByRole('button', { name: 'Start voice call' }))
  expect(b.props.start).toHaveBeenCalledWith(id)
})

it('hangs up the old Session when switching and releases toolbar expansion on unmount', () => {
  const b = fixture({ phase: 'thinking' }), view = render(createElement(VoiceConversation, b.props))
  view.rerender(createElement(VoiceConversation, { ...b.props, sessionId: 'another-session' as SessionId }))
  expect(b.props.hangup).toHaveBeenCalledWith(id)
  expect(screen.getByRole('button', { name: 'Start voice call' })).toBeTruthy()
  view.unmount(); expect(b.props.hangup).toHaveBeenCalledWith('another-session')
})

it('renders the microphone level on the active call and releases its subscription', () => {
  const b = fixture({ phase: 'listening' }), view = render(createElement(VoiceConversation, b.props))
  const panel = view.container.querySelector<HTMLElement>('[data-voice-active]')
  expect(panel).not.toBeNull()
  expect(panel?.querySelector('[data-voice-bars]')?.children).toHaveLength(5)
  act(() => publishVoiceLevel(id, .6))
  expect(panel?.style.getPropertyValue('--voice-level')).toBe('0.6')
  view.unmount()
  act(() => publishVoiceLevel(id, .9))
  expect(panel?.style.getPropertyValue('--voice-level')).toBe('0.6')
})

it('shows live captions and a call timer, and opens the full call sheet on request', () => {
  const b = fixture({ phase: 'speaking', startedAt: Date.now() - 65_000, userCaption: '帮我看看文件', assistantCaption: '目录里有两个文件。' })
  const view = render(createElement(VoiceConversation, b.props))
  expect(screen.getByText('帮我看看文件')).toBeTruthy()
  expect(screen.getByText('目录里有两个文件。')).toBeTruthy()
  expect(screen.getByLabelText('Call duration').textContent).toBe('1:05')
  fireEvent.click(screen.getByRole('button', { name: 'Expand call view' }))
  expect(b.props.expand).toHaveBeenCalledWith(id)
  view.unmount()
})