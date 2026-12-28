/** Dedicated voice call settings page in the settings navigation. */
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { useEffect, useId } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { VoiceSpeaker } from '@deepseek-ai/dsh-voice-speech-doubao/types'
import type { VoiceCallMode, VoiceModeState, VoiceSettingsController, VoiceSettingsState } from './settings-controller.ts'
import type { VoiceKey } from './voice-menu.ts'
import { VOICE_KEYS } from './voice-menu.ts'
import { SETTINGS_NS } from './settings-locales.ts'
import css from './VoiceSettings.module.css'

/** Commands and observable state owned by the dedicated settings section. */
export interface VoiceSettingsInjected {
  hooks: { voiceSettings: HostObservable<VoiceSettingsState>; callMode: HostObservable<VoiceModeState> }
  open: (example: string) => void
  /**
   * Close this page's draft owner when the section unmounts or its draft is
   * abandoned. Distinct from the shell-supplied `close` owner prop, which
   * closes the whole settings panel.
   */
  leave: () => void
  credential?: (key: 'apiKey' | 'appId' | 'accessToken', value: string) => void
  edit: VoiceSettingsController['edit']
  example: (text: string) => void
  play: () => void
  stop: () => Promise<void>
  defaults: () => void
  apply: () => Promise<void>
  /** Persist the next call's mode; no Host write is involved. */
  setMode: (mode: VoiceCallMode) => void
}
type Locale = PropsLocale<typeof SETTINGS_NS>
function voiceName(voice: VoiceSpeaker, t: Locale['t']): string { const key = VOICE_KEYS[voice.speaker]; return key ? t(key) : voice.name }

/** Localized settings section props; `close` is the shell's panel-close owner prop. */
export type VoiceSettingsPageProps = PropsRuntime<'settings.section'> & Locale & InjectFace<VoiceSettingsInjected>
/** Render voice preferences directly in the settings section; leaving stops previews. */
export function VoiceSettingsPage(props: VoiceSettingsPageProps) {
  const { t, close, leave, edit } = props
  const descriptionId = useId()
  const state = props.useVoiceSettings(value => value), draft = state.draft, catalog = state.catalog
  const mode = props.useCallMode(value => value).mode
  useEffect(() => { if (!state.open) props.open(t('exampleDefault')) }, [state.open, props.open, t])
  useEffect(() => leave, [leave])
  const voice = catalog?.voices.find(option => option.speaker === draft?.speaker)
  const key = voice && VOICE_KEYS[voice.speaker]
  const disabled = state.busy || !state.writable
  const actions = <div className={css.footer}>
      <Button disabled={disabled || !draft} onClick={props.defaults}>{t('defaults')}</Button>
      <div className={css.footerActions}>
        <Button disabled={state.busy} onClick={close}>{t('cancel')}</Button>
        <Button variant="primary" disabled={disabled || !draft} onClick={() => { void props.apply() }}>{t(state.busy ? 'applying' : 'apply')}</Button>
      </div>
    </div>
  return <section className={css.page} data-voice-settings-page>
    <header className={css.header}><h2 className={css.title}>{t('title')}</h2><p className={css.hint}>{t('description')}</p></header>
    {!draft || !catalog ? <p className={css.hint} role={state.failure ? 'alert' : 'status'}>{t(state.failure ?? 'loading')}</p> : <div className={css.fields} data-voice-settings>
      <label className={css.field}><span>{t('callMode')}</span>
        <select aria-label={t('callMode')} value={mode} disabled={state.busy}
          onChange={event => { if (event.target.value === 'voice' || event.target.value === 'video') props.setMode(event.target.value) }}>
          <option value="voice">{t('callModeVoice')}</option>
          <option value="video">{t('callModeVideo')}</option>
        </select>
        <span className={css.hint}>{t(mode === 'video' ? 'callModeVideoHint' : 'callModeHint')}</span>
      </label>
      <section className={css.detection} aria-label={t('doubaoCredentials')}>
        <div className={css.groupTitle}>{t('doubaoCredentials')}</div>
        <p className={css.hint}>{t('credentialHint')}</p>
        {state.credentials ? (['apiKey', 'appId', 'accessToken'] as const).map(field => <label className={css.field} key={field}>
          <span>{t(field)} · {t(state.credentials![field].configured ? 'configured' : 'notConfigured')}</span>
          <input type="password" aria-label={t(field)} autoComplete="new-password" spellCheck={false}
            placeholder={t(state.credentials![field].configured ? 'keepCredential' : 'enterCredential')}
            value={state.credentialDraft?.[field] ?? ''} disabled={disabled || !state.credentials![field].writable}
            onChange={event => props.credential?.(field, event.target.value)} />
        </label>) : <p className={css.hint}>{t('credentialsUnavailable')}</p>}
      </section>
      <label className={css.field}><span>{t('speaker')}</span>
        <select aria-label={t('speaker')} aria-describedby={descriptionId}
          value={draft.speaker} disabled={disabled} onChange={(event) => { edit('speaker', event.target.value) }}>
          {catalog.voices.map(option => <option key={option.speaker} value={option.speaker}>{voiceName(option, t)}</option>)}
        </select>
        <span id={descriptionId} className={css.hint}>{key ? t(`${key}Description`) : t('customDescription')}</span>
      </label>
      <label className={css.field}><span className={css.fieldTitle}>{t('speechRate')}<output>{draft.speed > 0 ? '+' : ''}{draft.speed}%</output></span>
        <input aria-label={t('speechRate')} type="range" min={-50} max={100} step={5} value={draft.speed} disabled={disabled}
          onChange={(event) => { edit('speed', Number(event.target.value)) }} />
      </label>
      <label className={css.field}><span className={css.fieldTitle}>{t('volume')}<output>{Math.round(draft.volume * 100)}%</output></span>
        <input aria-label={t('volume')} type="range" min={0} max={100} step={5} value={Math.round(draft.volume * 100)} disabled={state.busy}
          onChange={(event) => { edit('volume', Number(event.target.value) / 100) }} /><span className={css.hint}>{t('volumeHint')}</span>
      </label>
      <div className={css.preview}>
        <label className={css.field}><span>{t('example')}</span><textarea aria-label={t('example')} rows={2} maxLength={catalog.maxTextLength}
          value={state.example} disabled={state.busy} onChange={(event) => { props.example(event.target.value) }} /></label>
        <div><Button variant="outline" disabled={state.busy || !state.example.trim()} onClick={() => { if (state.preview) void props.stop(); else props.play() }}>
          {t(state.preview ? 'stop' : 'preview')}
        </Button></div><p className={css.hint}>{t('previewHint')}</p>
      </div>
      <p className={css.hint}>{t(state.writable ? 'changed' : 'readonly')}</p>
      {state.failure && <p role="alert" className={css.error}>{t(state.failure)}</p>}
    </div>}
    {actions}
  </section>
}