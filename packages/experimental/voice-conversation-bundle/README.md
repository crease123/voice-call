---
description: "Opt-in realtime voice and video calls with the current Web or Desktop agent, using Doubao Seeduplex and SeedRealtime."
kind: "package-bundle"
---

# @deepseek-ai/dsh-voice-conversation-bundle

English | [中文](README.zh.md)

## Summary

Add a realtime full-duplex call to the current agent without pressing Send after each sentence. The call uses Doubao Seeduplex for conversation and SeedRealtime for the experimental video mode, while keeping the Session’s model, tools, and approvals. This bundle is opt-in and does not activate in shipped profiles.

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

The [speech plugin](../voice-speech-doubao/README.md#use-this-package) owns credential and voice configuration. Configure its realtime credentials on the Host before starting a call; the browser receives no credential values. Model credentials remain those of the existing Session.

Disable [Voice input](the separate Voice input bundle) before enabling this bundle. Both contribute to the composer’s single activity slot and cannot be active together. If the existing Web profile references an outdated plugin package name, disable or correct that entry first.

### Source checkout

<a id="source-checkout"></a>

Build the workspace using the [repository guide](../../../README.md#build-the-local-client-bundle). From the matching Harness checkout’s root, create a custom Web profile with an unused name; `voice-conversation` below is an example:

```sh
pnpm dsh voice-conversation --from-default-profile web --dump-config
```

For source development, build the local Client bundle using the [repository guide](../../../README.md#build-the-local-client-bundle) before starting the profile.

Run this initialization only once: `--from-default-profile` replaces the named profile directory, including its existing patch and dependencies. Edit `$DSH_HOME/profiles/voice-conversation/cordis.patch.yml` (`~/.dsh/profiles/voice-conversation/cordis.patch.yml` by default) and insert all three plugins there, replacing `/absolute/path/to/voice-call` with this checkout’s absolute path:

```yaml
- insert:
    - id: voice-speech-doubao
      name: '/absolute/path/to/voice-call/packages/experimental/voice-speech-doubao/src/index.ts'
    - id: personal-agent
      name: '/absolute/path/to/voice-call/packages/experimental/personal-agent/src/index.ts'
    - id: client-ui-voice-conversation
      name: '/absolute/path/to/voice-call/packages/experimental/client-ui-voice-conversation/src/index.ts'
```

Start this profile without the initialization flag:

```sh
pnpm dsh voice-conversation --no-open --port 0
```

Open the URL printed in the terminal. To inspect composition without starting the app or a model request, run `pnpm dsh voice-conversation --dump-config`; the output includes `voice-speech-doubao` and `client-ui-voice-conversation`. Keeping the inserts in the profile’s own patch lets Settings save their preferences there. A plugin inserted only by a command-line `--patch` overlay cannot accept those profile writes. The browser half still requires the workspace’s built Client artifact. The installable bundle declares the same three rows by package name in [its patch](cordis.patch.yml).

### Talk to the agent

Open a conversation, start a call from the composer, and grant microphone access. The provider detects the end of each turn; the assistant answers aloud while captions follow the exchange. Speaking during a reply stops playback and sends a cancel. Work that needs the computer is delegated to this conversation’s Agent through `delegate_to_agent`; a short holding phrase plays while it runs, and the Agent’s result is summarized aloud. Existing tool permissions and approval prompts still apply.

Hang up to release the microphone and close the provider session. The call queues a short receipt built from the voice transcript so the conversation records what was settled. Switching Sessions or unloading the Client closes the call. Hiding the page pauses microphone input and playback while retaining the call; returning to the page resumes it.

Use Settings → Voice call for the call mode, voice, speech rate, and playback volume. The [Client settings](../client-ui-voice-conversation/README.md#use-this-package) support draft previews during calls without adding Session messages; Apply saves the accepted preferences. Settings → Voice call instructions edits the guidance injected only while a call is connected.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

The bundle composes a [Doubao realtime Host service](../voice-speech-doubao/README.md) and a [Client call controller](../client-ui-voice-conversation/README.md). Each package owns its behavior; the bundle carries no Agent loop or conversation history. The plugins integrate through declared package exports, the authenticated Remote transport, and registered conversation slots.

This repository keeps the Host, Client, and bundle packages in one workspace. The bundle uses `workspace:*` dependencies locally; publishing the packages requires replacing those selectors with published version ranges and verifying the supported Harness version.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

[Voice conversation subsystem](../../../docs/voice-conversation.md) · [Repository guide](../../../README.md) · [Profile management](../../../README.md#deepseek-harness-integration)

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through delegation and the call receipt: the voice model answers conversation itself, while anything requiring the computer becomes an ordinary queued user message in the existing Session. The Session’s model, tools, and permissions own that turn.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The call needs a Doubao account with the realtime dialogue resource enabled; the video mode additionally needs an API Key with SeedRealtime 1.0.
- Provider turn detection, tool-call latency, and approval prompts can pause a spoken exchange; details stay in the conversation for text follow-up.
- Captions and audio are transient; only the call receipt is written to the Session by the call itself.

## Dev Note

None.
