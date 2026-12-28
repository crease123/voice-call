/** Centered call sheet: session controls, live captions, and the voice deck. */
import { useEffect, useId, useMemo, useState } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CallState } from './call.ts'
import { NS } from './locales.ts'
import { CallAvatar, CameraIcon, ChatIcon, GearIcon, MicIcon, PhoneIcon, PlayIcon, SpeakerIcon, StopIcon } from './icons.tsx'
import type { VoiceCallMode, VoiceModeState } from './settings-controller.ts'
import type { VoiceMenuState } from './voice-menu.ts'
import css from './VoiceCallOverlay.module.css'

/** Commands and observable sources the call sheet renders. */
export interface VoiceCallOverlayInjected {
  /** Close the Session's call, save its receipt, and release its audio resources. */
  hangup: (sessionId: SessionId) => void
  /** Collapse the sheet to the composer call bar. */
  minimize: (sessionId: SessionId) => void
  /** Enable or release the camera of a live video call. */
  setCamera: (sessionId: SessionId, enabled: boolean) => void
  /** Mute or unmute the microphone of a live call. */
  setMuted: (sessionId: SessionId, muted: boolean) => void
  /** Mute or restore playback of a live call. */
  setSpeakerMuted: (sessionId: SessionId, muted: boolean) => void
  /** Read the Host voice catalog for the deck; safe to call repeatedly. */
  loadVoiceMenu: () => void
  /** Persist a speaker for the next call. */
  selectVoice: (speaker: string) => void
  /** Persist a provider speech rate for the next call. */
  selectSpeed: (speed: number) => void
  /** Play one sentence with a specific voice; resolves when playback ends. */
  previewVoice: (speaker: string, speed: number) => Promise<boolean>
  /** Stop the current voice preview, restoring paused calls. */
  stopPreview: () => Promise<void>
  /** Current-language labels supplied by the bound translator. */
  labels: {
    voiceName: (speaker: string) => string
    voiceDescription: (speaker: string) => string
    previewText: string
  }
  hooks: {
    voiceCalls: HostObservable<ReadonlyMap<SessionId, CallState>>
    callMode: HostObservable<VoiceModeState>
    cameraPreviews: HostObservable<ReadonlyMap<SessionId, MediaStream>>
    expandedCalls: HostObservable<ReadonlySet<SessionId>>
    voiceMenu: HostObservable<VoiceMenuState>
  }
}

/** Shell overlay props: the active call's expanded state selects the Session it shows. */
export type VoiceCallOverlayProps = PropsRuntime<'shell.overlay'> & PropsLocale<typeof NS> & InjectFace<VoiceCallOverlayInjected>

/** Number of activity dots in the header. */
const DOTS = 10

/**
 * Render the call sheet for the one expanded call, or nothing while every call is minimized.
 * @param props - bound call state, actions, and locale.
 * @returns the centered voice call sheet.
 */
export function VoiceCallOverlay({
  useVoiceCalls, useCallMode, useCameraPreviews, useExpandedCalls, useVoiceMenu,
  hangup, minimize, setCamera, setMuted, setSpeakerMuted,
  loadVoiceMenu, selectVoice, selectSpeed, previewVoice, stopPreview, labels, t,
}: VoiceCallOverlayProps) {
  const calls = useVoiceCalls(value => value)
  const expanded = useExpandedCalls(value => value)
  const mode: VoiceCallMode = useCallMode(value => value.mode)
  const cameras = useCameraPreviews(value => value)
  const menu = useVoiceMenu(value => value)
  const speedId = useId()
  const [now, setNow] = useState(() => Date.now())
  const [showDeck, setShowDeck] = useState(true)
  const [previewing, setPreviewing] = useState<string | undefined>()
  const [speedDraft, setSpeedDraft] = useState<number | undefined>()

  const sessionId = useMemo(() => {
    for (const id of expanded) {
      const state = calls.get(id)
      if (state !== undefined && state.phase !== 'idle' && state.phase !== 'error') return id
    }
    return undefined
  }, [expanded, calls])
  const state = sessionId === undefined ? undefined : calls.get(sessionId)
  const startedAt = state?.startedAt

  useEffect(() => { if (sessionId !== undefined) loadVoiceMenu() }, [sessionId, loadVoiceMenu])
  useEffect(() => {
    if (sessionId === undefined) return
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') minimize(sessionId) }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [sessionId, minimize])
  useEffect(() => {
    if (startedAt === undefined) return
    const timer = setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { clearInterval(timer) }
  }, [startedAt])
  useEffect(() => {
    if (speedDraft === undefined) return
    const timer = setTimeout(() => { selectSpeed(speedDraft); setSpeedDraft(undefined) }, 350)
    return () => { clearTimeout(timer) }
  }, [speedDraft, selectSpeed])

  if (sessionId === undefined || state === undefined) return null
  if (state.phase === 'idle' || state.phase === 'error') return null

  const seconds = startedAt === undefined ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000))
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const muted = state.muted === true
  const speakerMuted = state.speakerMuted === true
  const camera = cameras.get(sessionId)
  const voices = menu.voices ?? []
  const selected = menu.voice?.speaker
  const speed = speedDraft ?? menu.voice?.speed ?? 0
  const speedValue = `${(1 + speed / 100).toFixed(1)}x`
  const phase = state.phase

  const onPreview = (speaker: string): void => {
    if (previewing === speaker) { void stopPreview(); return }
    if (previewing !== undefined) return
    setPreviewing(speaker)
    void previewVoice(speaker, speed).finally(() => { setPreviewing(current => current === speaker ? undefined : current) })
  }

  return <div className={css.backdrop} data-voice-overlay
    onMouseDown={(event) => { if (event.target === event.currentTarget) minimize(sessionId) }}>
    <section className={css.panel} role="dialog" aria-modal="true" aria-label={t('callTitle')}
      data-voice-conversation={phase} data-video={mode === 'video' ? '' : undefined}
      onMouseDown={(event) => { event.stopPropagation() }}>
      <header className={css.header}>
        <CallAvatar />
        <div className={css.dots} aria-hidden="true" data-voice-dots>
          {Array.from({ length: DOTS }, (_, index) => <i key={index} />)}
        </div>
        <button type="button" className={css.round} aria-label={t('options')} aria-pressed={showDeck}
          onClick={() => { setShowDeck(!showDeck) }}><GearIcon /></button>
        <button type="button" className={css.round} aria-label={t('minimize')} onClick={() => { minimize(sessionId) }}><ChatIcon /></button>
        <button type="button" className={css.round} aria-label={t(muted ? 'unmute' : 'mute')} aria-pressed={muted}
          onClick={() => { setMuted(sessionId, !muted) }}><MicIcon off={muted} /></button>
        <button type="button" className={css.round} aria-label={t(speakerMuted ? 'unmuteSpeaker' : 'muteSpeaker')} aria-pressed={speakerMuted}
          onClick={() => { setSpeakerMuted(sessionId, !speakerMuted) }}><SpeakerIcon off={speakerMuted} /></button>
        {mode === 'video' && <button type="button" className={css.round} aria-label={t('turnCameraOn')} data-camera-toggle
          onClick={() => { setCamera(sessionId, camera === undefined) }}><CameraIcon off={camera !== undefined} /></button>}
        <button type="button" className={css.hangup} aria-label={t(mode === 'video' ? 'hangupVideo' : 'hangup')}
          disabled={phase === 'stopping'} onClick={() => { hangup(sessionId) }}><PhoneIcon hangup size={20} /></button>
      </header>

      <div className={css.phaseRow}>
        <span className={css.phase} role="status"><i className={css.live} aria-hidden="true" />{t(phase)}</span>
        {startedAt !== undefined && <span className={css.timer} aria-label={t('duration')}>{duration}</span>}
      </div>

      {mode === 'video' && <div className={css.video} data-camera={camera === undefined ? 'off' : 'live'}>
        {camera === undefined ? <span>{t('cameraOff')}</span>
          : <video ref={(element) => { if (element !== null) element.srcObject = camera }} autoPlay muted playsInline />}
      </div>}

      <div className={css.captions} aria-live="polite">
        <p className={css.caption} data-caption="user"><small>{t('you')}</small><span>{state.userCaption || t('captionIdle')}</span></p>
        <p className={css.caption} data-caption="assistant"><small>{t('assistant')}</small><span>{state.assistantCaption || t('assistantCaptionIdle')}</span></p>
      </div>

      {state.warning === 'receipt' && <p className={css.warning} role="status">{t('receiptWarning')}</p>}

      {showDeck && <div className={css.deck} data-voice-deck>
        <div className={css.speedRow}>
          <label htmlFor={speedId} className={css.label}>{t('speed')}</label>
          <input id={speedId} type="range" min={-50} max={100} step={5} value={speed}
            disabled={menu.writable === false || menu.status !== 'ready'}
            onChange={(event) => { setSpeedDraft(Number(event.target.value)) }} />
          <output htmlFor={speedId} className={css.speedValue}>{speedValue}</output>
        </div>
        <p className={css.hint}>{t('nextCall')}</p>
        {menu.status === 'error'
          ? <p className={css.warning} role="alert">{t('connection')}</p>
          : voices.length === 0
            ? <p className={css.hint} role="status">{t('connecting')}</p>
            : <div className={css.voices} role="group" aria-label={t('voiceSection')}>
              {voices.map(voice => {
                const active = voice.speaker === selected
                return <div key={voice.speaker} className={css.voiceCard} data-selected={active ? '' : undefined}>
                  <button type="button" className={css.voicePick} aria-pressed={active}
                    onClick={() => { selectVoice(voice.speaker) }}>
                    <span className={css.voiceName}>{labels.voiceName(voice.speaker)}</span>
                    <span className={css.voiceDescription}>{labels.voiceDescription(voice.speaker)}</span>
                  </button>
                  <button type="button" className={css.voicePlay} aria-label={t('previewVoice')} aria-pressed={previewing === voice.speaker}
                    onClick={() => { onPreview(voice.speaker) }}>
                    {previewing === voice.speaker ? <StopIcon /> : <PlayIcon />}
                  </button>
                </div>
              })}
            </div>}
      </div>}

      <footer className={css.footerRow}>
        <span className={css.label}>{t('language')}</span>
        <span className={css.auto}>{t('languageAuto')}</span>
      </footer>
      <p className={css.footer}>{t('footer')}</p>
    </section>
  </div>
}
