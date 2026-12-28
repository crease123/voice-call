---
description: "语音通话插件的豆包实时会话、凭据与口头提示合成。"
kind: "package-reference"
---

# @deepseek-ai/dsh-voice-speech-doubao

[English](README.md) | 中文

## 摘要

持有豆包凭据，并为每次语音通话维护一条实时 WebSocket。将这个可选包与语音通话组合包配合使用，即可与现有 Agent 进行免手动操作的实时交谈。语音凭据保留在 Host，音频仅用于当前请求，服务商用量由你自己的账号承担。

## 目录

- [使用这个包](#use-this-package)
- [实现理解](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发说明](#dev-note)

-----

<a id="use-this-package"></a>
## 使用这个包

[语音通话组合包](../voice-conversation-bundle/README.zh.md)把本包与浏览器控件组合在一起；自定义组合时与 Credentials、Typert 一起挂载。

在「设置 → 语音通话」中选择豆包音色和语速。试听使用当前草稿，不会保存或创建会话消息。点击应用后通过当前 Host profile 的可写配置保存偏好；播放音量单独存放在 Client。请按组合包的[源码 profile 设置](../voice-conversation-bundle/README.zh.md#source-checkout)操作，确保写入能够生效。

```yaml
- id: voice-speech-doubao
  name: '@deepseek-ai/dsh-voice-speech-doubao'
```

通过[凭据服务](../../../README.zh.md#凭据)配置凭据。`apiKeyEnv` 是新控制台语音 API Key 的引用名，默认 `SPEECH_API_KEY`；该引用没有值时，`appIdEnv` 与 `accessTokenEnv` 指向旧控制台的 App ID 与 Access Token，默认 `SPEECH_APP_ID` 与 `SPEECH_ACCESS_TOKEN`。这些字段只包含引用名，绝不包含密钥值。同一个语音账号需要开通实时对话资源。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `speaker` | `zh_female_xiaohe_uranus_bigtts` | 实时会话与口头提示使用的音色。 |
| `speed` | `0` | 服务商语速，`-50` 到 `100` 的整数。 |
| `realtimeUrl` | `wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue` | 全双工对话端点。 |
| `realtimeResourceId` | `volc.speech.dialog` | 实时对话被授予的资源。 |
| `realtimeAppKey` | `PlgvMymc7f3tQnJ6` | 旧控制台固定应用键；API Key 引用有值时忽略。 |
| `realtimeMaxQueueBytes` | `4194304` | 单次通话归一化事件的最大排队字节数。 |
| `realtimeVideoUrl` | `wss://openspeech.bytedance.com/api/v3/realtime` | SeedRealtime 1.0 视频通话端点。 |
| `realtimeVideoModel` | `1.3.0.0` | 固定的 SeedRealtime 1.0 会话模型。 |
| `realtimeMaxImageBytes` | `163840` | 单帧摄像头画面的最大解码字节数。 |
| `timeoutMs` | `60000` | 单次口头提示或试听的总时限。 |
| `maxTextLength` / `maxSynthesisBytes` | `600` / `8388608` | 单条提示的 Unicode 码点数与单次合成的最大 PCM 字节数。 |

配置了 `SPEECH_API_KEY` 时，Host 使用 `X-Api-Key` 鉴权；否则使用旧控制台凭据对加上 `realtimeResourceId` 与 `realtimeAppKey`。工具声明、`delegate_to_agent` 执行和浏览器通话控件都属于 Client。

`RealtimeCallRequest.video` 会选择 SeedRealtime 1.0。Host 切换端点与模型，在 `session.create` 根级声明 `extension.video`（JPEG、每秒 2 帧），并转发 `input_image_buffer.append` 帧。该端点只接受 API Key，旧控制台凭据会被拒绝。下行 `response.created`、`response.canceled` 与 `response.done` 驱动播放状态；转写事件只用于字幕。

[语音通话子系统](../../../docs/voice-conversation.zh.md)记录了可接受字段与集成行为。服务商地址要求 TLS，只有本地协议测试使用的回环 WebSocket 例外。缺少凭据、输入非法、服务商错误与超时都会产生带类型的 Remote 失败；本包不会自动重试或回退服务商。

音色包含小何 2.0、Vivi 2.0、云舟 2.0 和小天 2.0；部署配置的自定义音色同样可用。音色字段更新不会替换服务；每次新通话和新试听都会在开始时捕获当前保存的选择。

-----

<a id="understand-the-implementation"></a>
## 实现理解

<details>
<summary>实现细节 — 点击展开</summary>

`realtime` 为调用的 Client 打开一条全双工 Seeduplex 会话，作为带 Client→Host 上行的 Typert 流。Client 发送 20 毫秒、16 kHz 的 PCM16 包、按服务商 call id 回传的工具结果、静音与取消命令，以及可选的 JPEG 摄像头帧；Host 持有凭据、双向转发并归一化服务商事件。实时会话没有总时限：挂断由 Client 负责，`timeoutMs` 只限制连接建立。

`waitSpeech` 打开一条一次性 Seeduplex 会话，只朗读一句短提示，返回 24 kHz PCM16。它不会触碰主通话中挂起的工具调用，因此 Agent 仍在执行时也能用完全相同的通话音色播放。

每个服务商帧都有上限，二进制或畸形流量会以稳定的协议错误失败，消费过慢会触发有界下行队列而不是增长内存。调用方取消与插件卸载会中止已接受的操作并等待传输清理。

[index.ts](src/index.ts)负责配置、Remote 调用、凭据与生命周期；[realtime.ts](src/realtime.ts)负责会话帧与事件归一化；[realtime-call.ts](src/realtime-call.ts)负责单条服务商连接；[realtime-tts.ts](src/realtime-tts.ts)负责口头提示合成。只导入已发布的包导出，因此本包可以独立维护。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [语音通话组合包](../voice-conversation-bundle/README.zh.md)：可选组合。
- [语音通话子系统](../../../docs/voice-conversation.zh.md)：浏览器与会话行为。
- [凭据](../../../README.zh.md#凭据)：密钥引用与存储归属。

-----

<a id="model-experience"></a>
## 模型体验

实时会话中的语音模型会看到会话指令和一个声明的工具 `delegate_to_agent`。本包不构造普通模型请求；任务转交和通话记录由 Client 负责。

#### KV Cache 影响

没有直接影响；Agent 的普通文字消息决定模型历史。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 服务商可用性、资源开通与音色效果需要真实账号验证；本地测试使用 WebSocket fixture，不产生付费调用。
- 会话帧遵循 Seeduplex 3.0 协议；服务商变更可能需要更新插件版本而不是修改配置。
- 口头提示目前是按任务措辞选择的中文短句；其他语言暂时复用同一组短句，后续可补充多语言短句池。

-----

<a id="dev-note"></a>
### 开发说明

<details>
<summary>维护者说明 — 点击展开</summary>

协议测试使用本地 WebSocket fixture。要验证真实账号，请在进程环境中设置 `SPEECH_API_KEY`（或 `SPEECH_APP_ID` 与 `SPEECH_ACCESS_TOKEN`），然后在应用中手动拨打通话；仓库不再提供付费的端到端语音测试。

</details>