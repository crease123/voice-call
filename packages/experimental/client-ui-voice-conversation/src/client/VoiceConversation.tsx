/** Compact call activity within the existing composer toolbar. */
import { useEffect, useRef, useState } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { CallState } from './call.ts'
import { NS } from './locales.ts'
import { subscribeVoiceLevel } from './levels.ts'
import type { VoiceCallMode, VoiceModeState } from './settings-controller.ts'
import { CameraIcon, ChevronIcon, MicIcon, PhoneIcon, SpeakerIcon } from './icons.tsx'
import css from './VoiceConversation.module.css'

/** Plain call commands and the renderer-bound state source. */
export interface VoiceConversationInjected {
  /** Begin a call or replace one that ended with an error. */
  start: (sessionId: SessionId) => void
  /** Close the Session's call, save its receipt, and release its audio resources. */
  hangup: (sessionId: SessionId) => void
  /** Enable or release the camera of a live video call. */
  setCamera: (sessionId: SessionId, enabled: boolean) => void
  /** Mute or unmute the microphone of a live call. */
  setMuted: (sessionId: SessionId, muted: boolean) => void
  /** Mute or restore playback of a live call. */
  setSpeakerMuted: (sessionId: SessionId, muted: boolean) => void
  /** Open the full call sheet for a live call. */
  expand: (sessionId: SessionId) => void
  hooks: {
    voiceCalls: HostObservable<ReadonlyMap<SessionId, CallState>>
    callMode: HostObservable<VoiceModeState>
    cameraPreviews: HostObservable<ReadonlyMap<SessionId, MediaStream>>
  }
}

/** Composer activity props derived from its declared slot and injected contribution. */
export type VoiceConversationProps = Pick<PropsRuntime<'conversation.input.activity'>, 'sessionId' | 'locked' | 'onActiveChange'>
  & PropsLocale<typeof NS> & InjectFace<VoiceConversationInjected>

/** Render a call action, its live captions, and recoverable failures. */
export function VoiceConversation({
  sessionId, locked, onActiveChange, start, hangup, setCamera, setMuted, setSpeakerMuted, expand,
  useVoiceCalls, useCallMode, useCameraPreviews, t,
}: VoiceConversationProps) {
  const panel = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLVideoElement>(null)
  const state = useVoiceCalls(calls => calls.get(sessionId))
  const mode: VoiceCallMode = useCallMode(value => value.mode)
  const camera = useCameraPreviews(value => value.get(sessionId))
  const [cameraOn, setCameraOn] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const active = state !== undefined && state.phase !== 'idle' && state.phase !== 'error'
  useEffect(() => { const element = preview.current; if (element) element.srcObject = camera ?? null }, [camera])
  useEffect(() => { if (!active) setCameraOn(true) }, [active])
  useEffect(() => {
    if (!active) return
    return subscribeVoiceLevel(sessionId, level => { panel.current?.style.setProperty('--voice-level', String(level)) })
  }, [active, sessionId])
  useEffect(() => { onActiveChange(active); return () => { onActiveChange(false) } }, [active, onActiveChange])
  useEffect(() => () => { hangup(sessionId) }, [sessionId, hangup])
  useEffect(() => {
    if (!active || state?.startedAt === undefined) return
    const timer = setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [active, state?.startedAt])
  if (state === undefined || state.phase === 'idle' || state.phase === 'error') {
    const label = t(state?.phase === 'error' ? 'retry' : mode === 'video' ? 'startVideo' : 'start')
    return <div className={css.row} data-voice-conversation={state?.phase ?? 'idle'}>
      <Tooltip label={label} portal side="top">
        <Button type="button" size="sm" disabled={locked} aria-label={label}
          onClick={() => { start(sessionId) }}>{mode === 'video' ? <CameraIcon /> : <PhoneIcon />}</Button>
      </Tooltip>
      {state?.phase === 'error' && <span className={css.error} role="alert">{t(state.failure ?? 'connection')}</span>}
      {state?.warning === 'receipt' && <span className={css.warning} role="status">{t('receiptWarning')}</span>}
    </div>
  }
  const seconds = state.startedAt === undefined ? 0 : Math.max(0, Math.floor((now - state.startedAt) / 1000))
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const muted = state.muted === true, speakerMuted = state.speakerMuted === true
  const phase = state.phase
  return <div ref={panel} className={css.call} data-voice-active data-video={mode === 'video' ? '' : undefined}
    data-voice-conversation={phase}>
    {mode === 'video' && <div className={css.preview} data-camera={camera === undefined ? 'off' : 'live'}>
      {camera === undefined ? <span>{t('cameraOff')}</span> : <video ref={preview} autoPlay muted playsInline />}
    </div>}
    <div className={css.head}>
      <span className={css.status} role="status"><i className={css.live} aria-hidden="true" />{t(phase)}</span>
      {state.startedAt !== undefined && <span className={css.timer} aria-label={t('duration')}>{duration}</span>}
      <Tooltip label={t('expand')} portal side="top">
        <Button type="button" size="sm" aria-label={t('expand')}
          onClick={() => { expand(sessionId) }}><ChevronIcon up /></Button>
      </Tooltip>
    </div>
    <div className={css.captions} aria-live="polite">
      <p className={css.caption} data-caption="user"><small>{t('you')}</small>{state.userCaption || t('captionIdle')}</p>
      <p className={css.caption} data-caption="assistant"><small>{t('assistant')}</small>{state.assistantCaption || t('assistantCaptionIdle')}</p>
    </div>
    <div className={css.bars} aria-hidden="true" data-voice-bars>
      <span /><span /><span /><span /><span />
    </div>
    {state.warning === 'receipt' && <p className={css.warning} role="status">{t('receiptWarning')}</p>}
    <div className={css.actions}>
      <Tooltip label={t(muted ? 'unmute' : 'mute')} portal side="top">
        <Button type="button" size="sm" aria-label={t(muted ? 'unmute' : 'mute')} aria-pressed={muted}
          onClick={() => { setMuted(sessionId, !muted) }}><MicIcon off={muted} /></Button>
      </Tooltip>
      <Tooltip label={t(speakerMuted ? 'unmuteSpeaker' : 'muteSpeaker')} portal side="top">
        <Button type="button" size="sm" aria-label={t(speakerMuted ? 'unmuteSpeaker' : 'muteSpeaker')} aria-pressed={speakerMuted}
          onClick={() => { setSpeakerMuted(sessionId, !speakerMuted) }}><SpeakerIcon off={speakerMuted} /></Button>
      </Tooltip>
      {mode === 'video' && <Tooltip label={t(cameraOn ? 'turnCameraOff' : 'turnCameraOn')} portal side="top">
        <Button type="button" size="sm" data-camera-toggle aria-label={t(cameraOn ? 'turnCameraOff' : 'turnCameraOn')}
          onClick={() => { const next = !cameraOn; setCameraOn(next); setCamera(sessionId, next) }}><CameraIcon off={!cameraOn} /></Button>
      </Tooltip>}
      <Tooltip label={t(mode === 'video' ? 'hangupVideo' : 'hangup')} portal side="top">
        <Button type="button" size="sm" className={css.hangup} disabled={phase === 'stopping'} aria-label={t(mode === 'video' ? 'hangupVideo' : 'hangup')}
          onClick={() => { hangup(sessionId) }}><PhoneIcon hangup /><span>{t(mode === 'video' ? 'hangupVideo' : 'hangup')}</span></Button>
      </Tooltip>
    </div>
    <p className={css.footer}>{t('footer')}</p>
  </div>
}