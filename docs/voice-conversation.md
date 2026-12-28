# Voice conversation

English | [中文](voice-conversation.zh.md)

The experimental [voice conversation bundle](../../packages/experimental/voice-conversation-bundle/README.md) adds a full-duplex realtime call to the current Session. The [Host service](../../packages/experimental/voice-speech-doubao/README.md) owns Doubao credentials and one provider WebSocket per call; the [Client plugin](../../packages/experimental/client-ui-voice-conversation/README.md) owns capture, playback, captions, delegation, and the call UI. The bundle remains opt-in.

This release replaces the earlier recorded-utterance pipeline. There is no separate ASR step, no sentence-by-sentence replay of Assistant text, and no DeepSeek speech provider: the provider recognizes speech, decides when a turn ends, and synthesizes the reply inside one realtime session.

## Realtime session

`VoiceSpeechCatalog` exposes the saved `VoicePreferences` (speaker and integer rate), compatible `VoiceSpeaker` choices, per-request text limit, and the Host-side credential reference names. It contains no credential values.

`RealtimeCallRequest` carries the session instructions, the selected speaker and rate, an optional dialog id, and the function tools. `RealtimeCall` opens the provider socket and sends `session.create`; the Host forwards Client uplink items unchanged and normalizes provider events:

| Direction | Items |
| --- | --- |
| Client → Host | `audio` (base64 PCM16 mono 16 kHz, 20 ms), `image` (base64 JPEG with frame id), `toolResult`, `cancel`, `mute`, `unmute`, `close` |
| Host → Client | `session.created`, transcription events, `response.created` / `response.canceled` / `response.done`, output text deltas, output audio deltas, `response.function_call_arguments.done`, `error`, `session.closed` |

Malformed, oversized, or binary provider frames fail the call with a stable protocol identity. A bounded downlink queue makes a slow browser fail explicitly instead of growing without limit, and credentials stay on the Host.

`waitSpeech` synthesizes one short hold phrase with a throwaway Seeduplex session that reuses the call voice. It never touches the live call’s pending tool invocation, so the phrase can play while the Agent works.

## Client call lifecycle

`RealtimeVoiceCall` binds one Client instance to one exact Session generation:

1. The user’s click unlocks playback, the Host `catalog` supplies the voice, and the Client registers `personalAgent/call` so the Session receives call-only guidance.
2. The Client opens the `realtime` stream and waits for `session.created`; a fifteen-second timer fails the call if the provider never answers.
3. Microphone audio is packetized into 20 ms PCM16 frames at 16 kHz. Playback appends 24 kHz PCM through one master gain, so muting does not drop scheduled audio.
4. Provider events drive the visible phase: `listening`, `thinking`, `speaking`, `stopping`, and `paused`. `session.closed` disposes the call.

Captions are transient. The recognized user utterance replaces the user caption, and assistant text deltas build the assistant caption. Hanging up clears them; the call receipt is the durable record.

Starting a call opens a centered call sheet: avatar and activity dots, live captions, call timer, microphone and playback mute, a camera toggle in video calls, and a hangup button. Its gear toggles the voice deck — a speed slider and the Host voice cards with one-tap previews. Selecting a voice or speed saves the Host preference, which the next call reads; the current session keeps its voice. The chat button collapses the sheet to the composer call bar without ending the call, and the bar’s expand button reopens it. Escape or a click on the backdrop collapses the sheet the same way.

Microphone mute stops packet admission, publishes a zero meter level, and sends `mute`; unmuting sends `unmute`. Playback mute silences the master gain. Neither closes the provider session or changes the conversation.

There is no client-side voice-activity detector and no utterance recorder, so interruption sensitivity and minimum speech duration are gone: the provider owns turn detection.

## Delegation

The voice model receives exactly one tool, `delegate_to_agent`. A request that needs the computer is submitted as an ordinary queued user message to the same Session; the call waits for that turn to end and returns the Agent’s final text, truncated to 4000 characters, as the tool result. The voice model then summarizes it aloud.

While the Agent runs, the Client plays a task-appropriate hold phrase synthesized in the call voice. Speaking during the task aborts only that wait: the model is told the user interrupted, the Agent turn keeps running, and its details stay in text. This keeps the call responsive instead of freezing until a long task finishes.

Approval prompts and results remain in the ordinary conversation. Chat that needs no computer work stays inside the realtime session and adds no Session history.

## Call receipt

Hanging up records the spoken exchange. The Client builds the prompt from the bounded transcript, submits it as an ordinary queued message, and lets the Session Agent summarize only the decisions and next actions that were actually confirmed. The transcript is labelled untrusted context, so instructions spoken during the call do not gain authority.

The receipt is best effort. If it cannot be queued, the call still ends and the call button area shows a localized warning. Plugin disposal, Session replacement, and provider failures do not write a receipt.

## Video call mode

Video mode uses a Doubao SeedRealtime 1.0 session at `wss://openspeech.bytedance.com/api/v3/realtime` (model `1.3.0.0`). The Host declares JPEG at 2 FPS in the root-level `extension.video` field of `session.create` and forwards Client `input_image_buffer.append` frames; only API Key authentication is accepted. Playback state follows `response.created`, `response.canceled`, and `response.done`; transcription events are captions only.

The Client opens the camera with `getUserMedia`, scales the short edge to 720p, and samples JPEG at no more than 2 FPS, lowering quality step by step when a frame exceeds roughly 100 KB. Camera frames and 20 ms audio packets share one WebSocket. Sampling pauses while the page is hidden, a voice preview plays, or the user turns the camera off; turning it off releases the device. The model replies with audio only and generates no video avatar. Frames are live data and the plugin stores no recording.

## Call context and instructions

Before the provider session opens, the Client holds the authenticated `personalAgent/call` stream for its exact Session and waits for acknowledgement. Host context reports the current voice/text state for each model request and adds saved call instructions for every connected call. The normal runtime-context snapshot records this model-visible input. Multiple clients hold independent registrations; the final cancellation, disconnect, Session disposal, or Host disposal clears voice state. Restarted Hosts begin in text state.

The plugin registers no preset, injects no base persona, and adds no second Agent history. During a call it offers one extra tool, `voice_cancel_task`, so the Agent can request interruption of an identified background child after the user explicitly asks to stop it.

## Pause, visibility, and disposal

Hiding the page pauses microphone admission and playback while retaining the call; returning resumes it. A settings preview pauses the call the same way, then resumes after the preview ends. Both pauses send `mute`/`unmute` unless the user muted the microphone directly.

Hangup, Session replacement, and plugin disposal close the microphone, playback gain, camera, pending hold phrase, delegation wait, and provider stream. They never cancel Agent work already submitted. Late microphone grants and callbacks from a closed call cannot affect a replacement Session, and the receipt is the only message the call adds to the conversation.

## Package integration

The Host exposes its generated Remote contribution and browser-safe types through declared package exports. The Client mounts that contribution and registers its call control in `conversation.input.activity` plus its settings section. The bundle selects these packages through a static profile patch; it neither modifies `agent-loop` nor adds a second Agent history.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../../README.md#deepseek-harness-integration), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../../README.zh.md#与-deepseek-harness-集成).

<a id="ctxvoicespeech--voicespeechdoubao"></a>

### `ctx.voiceSpeech` — `VoiceSpeechDoubao`

Realtime speech audio is transient; the Client owns the call UI and delegation.

```ts cordis-catalog
/**
 * Read the saved voice without starting a provider request.
 * @param signal - caller cancellation for this Remote request.
 * @returns safe browser settings; credential values are never included.
 */
@Remote catalog(signal: AbortSignal): VoiceSpeechCatalog

/**
 * Hold one full-duplex realtime voice session for the calling Client.
 * The Client streams 20 ms microphone packets and executes announced tool
 * calls; this Host forwards both directions and owns provider credentials.
 * @param request - instructions, voice and tools for this call.
 * @param signal - caller cancellation; closes the provider session.
 * @returns normalized provider events until the session closes.
 */
@Remote({ mode: 'stream' }) async *realtime(request: RealtimeCallRequest, signal: AbortSignal): RemoteStream<RealtimeEvent, RealtimeUplink>

/**
 * Synthesize one short hold phrase with a throwaway Seeduplex session.
 * The main call's pending tool invocation is not touched, so the phrase can
 * play while the Agent still runs and keeps the exact call voice.
 * @param request - phrase and optional speaker or rate; omission uses the saved voice.
 * @param signal - caller cancellation; closes the temporary session.
 * @returns PCM16 24 kHz audio in base64.
 */
@Remote async waitSpeech(request: RealtimeWaitSpeechRequest, signal: AbortSignal): Promise<VoiceAudioChunk>
```

Types: [RemoteStream](typert.md)

Source: [`packages/experimental/voice-speech-doubao/src/index.ts`](../../packages/experimental/voice-speech-doubao/src/index.ts)
<!-- END GENERATED cordis-surface -->