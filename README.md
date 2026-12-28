# Voice call · 语音通话

**Talk to your current DSH conversation in real time.**

Open a call and just speak: a full-duplex Doubao Seeduplex session listens while it answers, so you can interrupt naturally and hear replies as they are spoken. Work that needs the computer is delegated to the same conversation’s Agent, approvals still appear in the app, and hanging up leaves a short call receipt in the text history. Text and voice share one conversation; no separate Agent preset is needed.

[中文指南](README.zh.md) · [npm](https://www.npmjs.com/package/voice-call) · [GitHub](https://github.com/crease123/voice-call) · [Releases](https://github.com/crease123/voice-call/releases)

## Video tutorial · 使用教学视频

**[▶ Watch the author’s Voice call tutorial on Bilibili / 观看作者的语音通话使用教学](https://www.bilibili.com/video/BV1t9sJ6NErV/)**

The recording predates the realtime-only call, so the on-screen call view differs; installation and settings placement still apply.

![Voice call in a Standard conversation; the red arrow marks the phone button beside the composer](docs/images/voice-call-overview.png)

*The phone button beside the composer starts a call. The model shown is an example; screenshots use the Chinese interface.*

![Connected voice call with five voice bars, listening status, and a hangup control](docs/images/voice-call-active.png)

*Earlier call view: the text editor gives way to the call panel. The current panel also shows live captions, a call timer, and mute controls.*

## What you can do

| Feature | Experience |
| --- | --- |
| Real-time conversation | A full-duplex provider session, so you can speak and hear a reply at the same time; pauses are detected server-side instead of by “record then submit” |
| Interrupt by speaking | Start talking and playback stops; the provider keeps listening for the new request |
| Live captions | Your recognized words and the assistant’s reply appear in the call panel, with a running call timer |
| Work stays in the conversation | Anything needing files, commands, code, or session context is delegated to this conversation’s Agent through `delegate_to_agent`; approvals and details stay in text |
| Call receipt | Hanging up saves a short, bounded voice transcript so the conversation records what was actually settled |
| Call sheet | A centered call panel with a sound-blob avatar, activity dots, live captions, a timer, microphone and playback mute, camera toggle, and one red hangup; gear reveals a voice deck with speed and voice cards, each voice previewable |
| Video call (experimental) | A video mode streams 720p camera frames at up to 2 FPS so the model can see and discuss the scene, with a local preview and camera toggle |
| Voice deck | Pick one of the Doubao voices from cards with one-tap preview, drag the speed slider, and change voice or rate for the next call without leaving the call sheet |
| Call-only instructions | Automatically add concise, conversational guidance during a call and withdraw it afterward; edit the rules in **Voice call instructions** |

## Get started in three steps

### 1. Install

Requires **DSH 0.4.0-rc.1 or later in the 0.4.x line**, a microphone, and working audio output.

In DSH, open **Plugins → Add plugin** and add this npm package:

```text
voice-call
```

Check that the source repository is **`crease123/voice-call`** to distinguish it from similarly named projects. Once installed and enabled, the composer should show a phone icon, and Settings should include “Voice call” and “Voice call instructions.”

Alternatively, get the prebuilt package from [GitHub Releases](https://github.com/crease123/voice-call/releases) and add its download URL in DSH. There is no need to download or build the source.

<details>
<summary>CLI installation</summary>

```sh
dsh plugin --profile <your-profile> add voice-call
```

Replace `<your-profile>` with your actual profile name. Desktop users should install through the app’s plugin manager.

</details>

### 2. Configure Doubao realtime credentials

Open **Settings → Voice call**. Enter a Doubao **API key**, or the legacy **App ID + Access token**, then **Apply**. The API key takes priority; an unconfigured API key does not prevent legacy authentication when both legacy fields are set.

Credentials stay in your DSH Host credential store, and saved secrets are never displayed again. Enable the realtime dialogue service (Seeduplex) in the Doubao speech console; the plugin supplies no shared key or free quota, and your provider account covers usage.

This release uses Doubao for the whole call. It no longer offers DeepSeek or Doubao ASR/TTS pipelines, so no DeepSeek speech key is needed.

### 3. Tap the phone and talk

Open an ordinary conversation and click the phone icon at the lower right of the composer. On first use, allow microphone access for DSH or your browser. Start speaking when the status says “Listening.”

![Phone button; the red arrow marks the control that starts a voice call](docs/images/voice-call-start.png)

*Click the phone button inside the red outline to start a call.*

Speak naturally; the provider detects the end of your turn, and the assistant replies aloud while captions follow the conversation. Speak over a reply to interrupt it. Ask for something that takes a while, such as “check why these tests fail”: the voice model hands the task to the conversation’s Agent, says a short holding phrase, and reports the result once the Agent finishes. The full result stays in the text history.

Click **Hang up voice call** to end the call. The call receipt is queued as an ordinary message so the Agent can record what was settled; your unsent text draft is preserved and background work keeps running.

## Make it work for you

### Call mode

**Settings → Voice call** switches between:

- **Voice call (Doubao Seeduplex)** — the default, audio-only realtime call.
- **Video call (Doubao SeedRealtime)** — the same conversation with camera frames; replies are still voice-only.

The choice is stored in this client and applies to the next call.

### Voice, rate, and volume

- **Voice**: Xiaohe 2.0, Vivi 2.0, Yunzhou 2.0, Xiaotian 2.0, or a custom speaker configured on the Host.
- **Speech rate**: −50 % to +100 %, sent to the provider with each new session.
- **Playback volume**: affects speech in this client only, without changing system volume.
- **Preview**: checks the draft voice. In an active call, microphone input and playback pause until preview ends.

Headphones help, though provider echo cancellation usually handles speaker playback.

### Video call mode (experimental)

Choose **Video call (Doubao SeedRealtime)**, then press the camera button:

- The camera streams JPEG frames at a 720p short edge and at most two frames per second. Frames above roughly 100 KB are re-encoded at lower quality.
- The call shows a local preview. You can turn the camera off and on during the call; frame upload pauses while the page is hidden or a voice preview plays.
- The model replies with **voice only**. It does not generate a video avatar.
- Video sessions accept only a Doubao **API key** with SeedRealtime enabled; legacy App ID + Access Token cannot open this endpoint.
- Frames are sent to Doubao as live data; the plugin stores no recording. Keep sensitive material out of view.

### Instructions that apply only during calls

Open **Settings → Voice call instructions**, edit the rules, and save. For example:

> Answer the main question first, usually in 1–3 natural sentences. Leave code and long lists in text; speak only the key points.

Saved rules apply to the next model request, without rewriting a response already in progress. They apply to any connected voice conversation and are withdrawn on hangup or disconnect. They do not replace the existing persona, tools, or permissions.

## How the call is wired

The browser and the DSH Host split the call cleanly:

| Layer | Responsibility |
| --- | --- |
| Client | Microphone capture and 20 ms PCM uplink, 24 kHz playback, captions, mute, camera frames, delegation and the call receipt |
| Host | Doubao credentials, one provider WebSocket per call, event normalization, hold-phrase synthesis, and the call-context registration |
| Provider | Turn detection, interruption, speech recognition and synthesis inside one full-duplex session |

The voice model receives exactly one tool, `delegate_to_agent`. The Client submits the described task as an ordinary queued user message to the same Session, waits for that turn, and returns the Agent’s final text as the tool result. Speaking while the task runs releases the voice model immediately: the Agent turn keeps running, its details stay in the conversation, and the next question is answered right away.

The conversation’s own model, tools, permissions, and approval prompts are untouched. The call adds no second Agent history; captions and audio are transient until the call receipt summarizes them.

## Troubleshooting

| Symptom | Check first |
| --- | --- |
| No microphone after installation | Confirm the plugin is enabled and DSH is compatible; reopen the app |
| Microphone unavailable | Check system/browser permissions and input device; the Web client needs AudioWorklet and a secure browser context |
| The call connects but stays silent | Check the Doubao realtime service is enabled for your account, credentials are applied, and playback is not muted |
| No answer audio | Check the output device and playback volume; try Preview in settings |
| The assistant talks over you | Check for background noise; interruption is decided by the provider, and headphones help |
| Video call shows no picture | Check camera permission in the browser and OS; if the desktop app is not authorized, use the Web UI or grant it in system settings |
| The call receipt is missing | A receipt is only queued when the call captured speech; check the conversation for the warning beside the call button |
| Replies remain long | Save your call instructions and confirm the request began after connecting; instructions do not retroactively change an existing generation |
| Work continues after hanging up | Hangup ends the speech session, not Agent work. Use the conversation’s Stop action to stop it |

## Development and architecture

Users only need to install `voice-call`. The main release embeds its three runtime components. It declares shared Harness packages as peer dependencies so the Desktop plugin installer can use the host’s copies.

| Internal component | Responsibility |
| --- | --- |
| `voice-speech-doubao` | Realtime session transport, credentials, voice catalog, and hold-phrase synthesis |
| `personal-agent` (legacy internal name) | Session-bound call state and instruction injection |
| `client-ui-voice-conversation` | Capture, playback, captions, delegation, camera, settings, and call UI |
| `voice-conversation-bundle` | Composes the runtime components into one installable plugin |

Source builds require a matching Harness checkout. First run `pnpm run build:artifacts` there, then run in this repository:

```sh
pnpm install
DSH_HARNESS_ROOT=/absolute/path/to/deepseek-harness pnpm run build
```

For local watching, use `pnpm run dev:watch` with the same `DSH_HARNESS_ROOT`. Configure source entries in the profile’s own `cordis.patch.yml` so plugin settings can be persisted. Remote generation temporarily changes Harness build configuration; do not run it alongside other edits to that configuration.

Read more: [Realtime call design](docs/voice-conversation.md) · [Call context](packages/experimental/personal-agent/README.md) · [Bundle](packages/experimental/voice-conversation-bundle/README.md).

MIT License. Never commit API keys or tokens, or include them in issues or screenshots.

Version 0.8.0 redesigns the call view into a centered call sheet with activity dots, live captions, a voice deck with previews and speed control, and one red hangup.

Version 0.7.0 adapts the plugin to DSH 0.4.0-rc.1 (including the 0.3.0 client runtime and Agent tool registry changes).

Version 0.6.0 replaces the recorded-utterance pipeline with a realtime-only call: live captions, microphone and playback mute, Agent delegation, and a call receipt written back into the conversation.