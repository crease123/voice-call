---
description: "Realtime full-duplex voice and video calls in the existing conversation composer, with live captions, Agent delegation, and a call receipt."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-voice-conversation

English | [中文](README.zh.md)

## Summary

Talk to the current agent in a realtime full-duplex call and hear replies as they are spoken. The provider decides when a turn ends and when you interrupt, live captions follow the exchange, and anything that needs the computer is delegated to this conversation’s Agent. The call keeps the Session’s model, tools, permissions, and visible history. Starting a call requires microphone access and the optional Doubao realtime service.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The [voice conversation bundle](../voice-conversation-bundle/README.md) pairs this Client with its Host realtime service. Disable the separate [Voice input](the separate Voice input bundle) bundle first because both use the same single composer activity slot. The Client reads the saved voice from the [realtime catalog](../voice-speech-doubao/README.md#use-this-package).

Choose Start voice call in the composer and grant microphone access. Speak naturally; the provider detects the end of your turn, and the assistant replies aloud while captions follow the exchange. The existing conversation displays delegated Agent work and any tool approval.

Settings → Voice call edits the call mode, voice, speech rate, and playback volume. Preview speaks the draft text with the draft voice and volume; it neither saves preferences nor adds a Session message. During a call, preview pauses microphone admission and playback, then restores the call without cancelling Agent work. Apply saves Host voice preferences through writable profile configuration and separately stores this Client’s playback volume. Use the bundle’s [source profile setup](../voice-conversation-bundle/README.md#source-checkout) when running from this checkout.

### Realtime call

One call holds one Doubao Seeduplex session: 20 ms microphone packets go up, 24 kHz PCM comes back, and the provider owns turn detection and interruption. Starting a call opens a centered call sheet: a sound-blob avatar and activity dots, phase and timer, two live caption lines, microphone and playback mute, a camera toggle in video calls, and one red hangup. Its gear reveals a voice deck — a speed slider and voice cards with one-tap previews; selecting a voice or speed saves the Host preference for the next call. The chat button collapses the sheet to the composer call bar, which reopens it; the call keeps running either way.

The voice model declares one tool, `delegate_to_agent`. A request that needs the computer is submitted as an ordinary queued user message to the same Session, and the call waits for that turn to end. The Agent’s final text returns to the voice model, which summarizes it aloud. A task-appropriate holding phrase is spoken in the call voice while the Agent works. Small talk never reaches the Session, so it adds no Session history or tool work.

Speaking during a reply stops playback and sends a cancel to the provider. Speaking while a delegated task runs releases the voice model immediately: the Agent turn keeps running, and its result remains in the conversation for text follow-up. Approval prompts still appear in the app.

Hanging up queues a short call receipt built from the bounded voice transcript, so the conversation records the decisions and next steps that were actually confirmed. If the receipt cannot be queued, the call ends normally and the call button shows a localized warning.

### Video call mode

Choose **Video call (Doubao SeedRealtime)** as the call mode. Starting a call requests the camera, shows a local preview above the captions, and adds a camera toggle. The Client samples JPEG at a 720p short edge and at most 2 FPS, lowering quality step by step when a frame exceeds roughly 100 KB; frames and microphone packets share one SeedRealtime connection. Sampling stops while the page is hidden, a preview plays, or the camera is off; turning it off releases the device.

SeedRealtime playback follows `response.created`, `response.canceled`, and `response.done`; transcription events are captions only. The model replies with voice only and generates no video avatar. A denied camera permission, an interrupted device, or an unsupported browser ends the call with a matching error, and you can switch back to voice mode and retry. This mode needs a Doubao API Key and the SeedRealtime 1.0 resource; legacy console credentials cannot open it.

### Visibility and teardown

Hiding the page pauses microphone input and playback while retaining the call; returning resumes it. A settings preview pauses the call the same way. Session changes and plugin unloading close the call without cancelling Agent work. Microphone, playback, camera, hold phrase, delegation wait, and provider stream all close on hangup; late microphone grants and callbacks from a closed call cannot affect a replacement Session.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin mounts the generated realtime Remote and contributes one `conversation.input.activity` control plus a settings section. One call retains its exact Session binding and owns its microphone, playback, camera, and provider stream; it cancels no Agent work.

[The call controller](src/client/realtime-call.ts) owns the provider stream, 20 ms packetization, captions, phases, muting, delegation, the receipt, and pause leases. [Audio](src/client/audio.ts) owns the AudioWorklet microphone and ordered PCM playback through one master gain. [Camera](src/client/camera.ts) samples bounded JPEG frames. [Agent delegation](src/client/agent-delegate.ts) submits one queued Session prompt and collects exactly that turn’s final text.

The Client imports sibling functionality only through declared public package exports. Run the Client tests with `pnpm exec vitest run --config scripts/vitest.config.mts`; set `DSH_HARNESS_ROOT` when the matching Harness checkout is not the adjacent `deepseek-harness` directory. The UI suites resolve Harness client sources through that checkout, so they do not load against published package copies alone.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Voice conversation bundle](../voice-conversation-bundle/README.md): opt-in profile composition.
- [Doubao realtime service](../voice-speech-doubao/README.md): credentials, voice, and provider limits.
- [Voice conversation subsystem](../../../docs/voice-conversation.md): transient audio and Session ownership.

-----

<a id="model-experience"></a>
## Model Experience

### Delegated work

#### What the model sees

The Session Agent receives the delegated task as an ordinary `user/message` in the existing conversation. The voice model itself only sees the declared `delegate_to_agent` tool and the returned text.

#### Token effect

Each delegation adds its task and the Agent’s turn to the conversation, exactly like typed input. Small talk inside the realtime session adds no tokens to the conversation history.

#### KV Cache effect

Delegated messages extend existing Session history through the ordinary submission path. The plugin does not rewrite earlier model messages.

### Call receipt

Hanging up queues one ordinary user message containing the bounded voice transcript and asks for a short receipt. That is a normal Agent turn: it can be inspected, stopped, or ignored like any other message, and it is the only message the call adds to the conversation.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The call depends on the provider’s full-duplex service and its tool-call support. A delegated task that needs approval, or one that takes longer than two minutes, cannot be completed entirely by voice; its result stays in the conversation for text follow-up.
- Hold phrases are Chinese; other languages fall back to the same pools until translated pools are added.
- Browsers need AudioWorklet, WebAudio, and secure-context microphone access. Audio is transient and cannot be replayed from Session history. Host credentials and provider resources require separate configuration.
- Video sessions accept only a Doubao API Key with SeedRealtime enabled.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The Client bundle is built by `tsdown.client.config.ts` against the module table pinned in the root repository guide. Regenerate the Remote contract with the repository’s `pnpm run regen:typert` whenever a Host `@Remote` method or its request type changes.

</details>