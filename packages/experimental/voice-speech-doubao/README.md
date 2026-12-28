---
description: "Doubao realtime voice sessions, credentials, and hold-phrase synthesis for the voice call plugin."
kind: "package-reference"
---

# @deepseek-ai/dsh-voice-speech-doubao

English | [中文](README.zh.md)

## Summary

Own Doubao credentials and one realtime WebSocket per voice call. Use this optional package with the voice conversation bundle for hands-free realtime conversations with the existing Agent. Speech credentials stay on the Host, audio is transient, and provider usage is charged to your own account.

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

The [voice conversation bundle](../voice-conversation-bundle/README.md) composes this package with its browser controls; custom compositions mount it alongside Credentials and Typert.

Open Settings → Voice call to choose the Doubao voice and speech rate. Preview uses the current draft without saving or creating a Session message. Apply saves preferences through the current Host profile’s writable configuration. Playback volume is stored separately in the Client. Follow the bundle’s [source profile setup](../voice-conversation-bundle/README.md#source-checkout) to keep these writes effective.

```yaml
- id: voice-speech-doubao
  name: '@deepseek-ai/dsh-voice-speech-doubao'
```

Configure credentials through the [credential service](../../../README.md#credentials). `apiKeyEnv` names the new-console speech API key reference and defaults to `SPEECH_API_KEY`. When that reference has no value, `appIdEnv` and `accessTokenEnv` name the old-console application and access-token references, defaulting to `SPEECH_APP_ID` and `SPEECH_ACCESS_TOKEN`. These fields contain reference names, never secret values. The realtime dialogue resource must be enabled for the same speech account.

| Field | Default | Meaning |
|---|---|---|
| `speaker` | `zh_female_xiaohe_uranus_bigtts` | Voice used by the realtime session and by hold phrases. |
| `speed` | `0` | Integer provider rate from `-50` to `100`. |
| `realtimeUrl` | `wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue` | Full-duplex dialogue endpoint. |
| `realtimeResourceId` | `volc.speech.dialog` | Resource granted to realtime dialogue. |
| `realtimeAppKey` | `PlgvMymc7f3tQnJ6` | Fixed old-console application key; ignored when the API-key reference has a value. |
| `realtimeMaxQueueBytes` | `4194304` | Maximum queued normalized events for one call. |
| `realtimeVideoUrl` | `wss://openspeech.bytedance.com/api/v3/realtime` | SeedRealtime 1.0 video-call endpoint. |
| `realtimeVideoModel` | `1.3.0.0` | Fixed SeedRealtime 1.0 session model. |
| `realtimeMaxImageBytes` | `163840` | Maximum decoded camera-frame bytes. |
| `timeoutMs` | `60000` | Overall deadline for one hold phrase or preview. |
| `maxTextLength` / `maxSynthesisBytes` | `600` / `8388608` | Unicode code points per phrase and decoded PCM bytes per synthesis. |

With `SPEECH_API_KEY`, the Host authenticates with `X-Api-Key`. Otherwise it uses the legacy console pair plus `realtimeResourceId` and `realtimeAppKey`. Tool declarations, `delegate_to_agent` execution, and browser call controls belong to the Client.

A video request selects SeedRealtime 1.0 through `RealtimeCallRequest.video`. The Host switches endpoint and model, declares `extension.video` (JPEG at 2 FPS) at the root of `session.create`, and forwards `input_image_buffer.append` frames. This endpoint accepts API Keys only; legacy console credentials are rejected. Downstream `response.created`, `response.canceled`, and `response.done` drive playback state; transcription events are captions only.

The [voice conversation subsystem](../../../docs/voice-conversation.md) documents the accepted fields and integration behavior. Provider URLs require TLS, except loopback WebSocket addresses used for local protocol fixtures. Missing credentials, invalid input, provider errors, and deadlines produce typed Remote failures; the package performs no automatic provider retry or fallback.

The voice choices include Xiaohe 2.0, Vivi 2.0, Yunzhou 2.0, and Xiaotian 2.0. A deployment’s custom speaker remains available. Voice fields update without replacing the service; each new call and preview captures the saved selection when it starts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`realtime` opens one full-duplex Seeduplex session for the calling Client as a Typert stream with a Client-to-Host uplink. The Client sends 20 ms PCM16 packets at 16 kHz, tool results under the provider call id, mute and cancel commands, and optional JPEG camera frames; the Host holds credentials, forwards both directions, and normalizes provider events. There is no overall realtime deadline: the Client owns hang-up, while the configured `timeoutMs` bounds connection setup.

`waitSpeech` opens a throwaway Seeduplex session, asks it to read one short phrase, and returns 24 kHz PCM16. It never touches the live call’s pending tool invocation, so the phrase can play while the Agent still runs and keeps the exact call voice.

Each provider frame is bounded, binary or malformed traffic fails with a stable protocol identity, and a slow consumer trips the bounded downlink queue instead of growing memory. Caller cancellation and plugin disposal abort accepted operations and await transport cleanup.

[index.ts](src/index.ts) owns configuration, Remote calls, credentials, and lifetimes; [realtime.ts](src/realtime.ts) owns session framing and event normalization; [realtime-call.ts](src/realtime-call.ts) owns one provider socket; [realtime-tts.ts](src/realtime-tts.ts) owns hold-phrase synthesis. Only published package exports are imported, so the package can be maintained in an independent workspace.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Voice conversation bundle](../voice-conversation-bundle/README.md): optional composition.
- [Voice conversation subsystem](../../../docs/voice-conversation.md): browser and Session behavior.
- [Credentials](../../../README.md#credentials): secret references and storage ownership.

-----

<a id="model-experience"></a>
## Model Experience

The voice model inside the realtime session sees the session instructions and one declared tool, `delegate_to_agent`. This package does not construct ordinary model requests; the Client owns delegation and the call receipt.

#### KV Cache effect

No direct effect; the Agent's ordinary text messages determine model history.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Provider availability, resource access, and voice quality require real-account verification; local tests use WebSocket fixtures without paid API calls.
- Session framing follows the Seeduplex 3.0 protocol; provider changes can require a package update rather than configuration.
- Hold phrases are fixed Chinese pools chosen by task wording; other languages fall back to the same pools until translated pools are added.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer context — click to expand</summary>

Protocol tests use local WebSocket fixtures. To exercise a real account, set `SPEECH_API_KEY` (or `SPEECH_APP_ID` and `SPEECH_ACCESS_TOKEN`) in the process environment and run a manual call from the app; the repository no longer ships a paid end-to-end speech test.

</details>