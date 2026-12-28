# 语音通话

[English](voice-conversation.md) | 中文

实验性的[语音通话组合包](../../packages/experimental/voice-conversation-bundle/README.zh.md)为当前 Session 增加一条全双工实时通话。[Host 服务](../../packages/experimental/voice-speech-doubao/README.zh.md)持有豆包凭据，并为每次通话维护一条服务商 WebSocket；[Client 插件](../../packages/experimental/client-ui-voice-conversation/README.zh.md)负责采集、播放、字幕、任务转交和通话界面。组合包仍然按需启用。

本版本替换了原有的「录音 → 识别 → 提交 → 播报」链路：没有单独的 ASR 步骤，不逐句回放助手正文，也不再提供 DeepSeek 语音服务。断句、识别和合成都在同一条实时会话里由服务商完成。

## 实时会话

`VoiceSpeechCatalog` 暴露保存的 `VoicePreferences`（音色与整数语速）、可用音色、单次请求文本上限，以及宿主侧凭据的引用名；其中不包含任何凭据值。

`RealtimeCallRequest` 携带会话指令、音色与语速、可选的对话续接 id 和函数工具。`RealtimeCall` 建立服务商连接并发送 `session.create`；Host 原样转发 Client 上行项，并归一化服务商事件：

| 方向 | 内容 |
| --- | --- |
| Client → Host | `audio`（base64 PCM16 单声道 16 kHz，20 毫秒）、`image`（base64 JPEG 与帧 id）、`toolResult`、`cancel`、`mute`、`unmute`、`close` |
| Host → Client | `session.created`、转写事件、`response.created` / `response.canceled` / `response.done`、输出文字增量、输出音频增量、`response.function_call_arguments.done`、`error`、`session.closed` |

畸形、超长或二进制服务商帧会以稳定的协议错误结束通话。下行队列有字节上限，浏览器消费过慢会显式失败而不是无限增长；凭据始终留在宿主。

`waitSpeech` 用一条临时 Seeduplex 会话合成一句口头提示，并复用通话音色。它不会触碰主通话中挂起的工具调用，因此 Agent 执行期间也能播放。

## Client 通话生命周期

`RealtimeVoiceCall` 把一个 Client 实例绑定到一个确切的 Session 代次：

1. 用户点击解锁播放，Host `catalog` 给出音色，Client 注册 `personalAgent/call`，让会话获得仅通话期间生效的规则。
2. Client 打开 `realtime` 流并等待 `session.created`；十五秒内没有响应则按连接失败处理。
3. 麦克风声音被切成 20 毫秒、16 kHz 的 PCM16 包；播放以 24 kHz PCM 经一个主增益节点输出，因此静音不会丢弃已排队的音频。
4. 服务商事件驱动可见状态：`listening`、`thinking`、`speaking`、`stopping`、`paused`；`session.closed` 会结束通话。

字幕是临时的：识别到的用户语句替换用户字幕，助手文字增量累积成助手字幕。挂断后清空；持久记录是通话记录。

开始通话会打开一张居中的通话卡片：头像与活动点、实时字幕、通话计时、麦克风与播放静音、视频通话的摄像头开关和挂断按钮。齿轮展开或收起语音选项：语速滑杆和可一键试听的宿主音色卡片。选择的音色或语速保存为宿主偏好，下一次通话读取它；当前会话保持已有音色。聊天气泡按钮把卡片收成输入区的通话条但不结束通话，通话条的展开按钮可以再打开；按 Esc 或点击背景同样收起卡片。

麦克风静音会停止发包、把声条归零并发送 `mute`，取消静音时发送 `unmute`；播放静音只关闭主增益。两者都不会关闭服务商会话或改动会话内容。

本版本不再有客户端语音活动检测和录音缓冲，因此原先的打断灵敏度与最短说话时长设置已移除：断句由服务商负责。

## 任务转交

语音模型只会看到一个工具 `delegate_to_agent`。需要操作电脑的请求会作为普通排队用户消息提交给同一个 Session；通话等待该轮结束，并把 Agent 的最终文字（截断到 4000 字符）作为工具结果回传，语音模型再用一两句话总结。

Agent 执行期间，Client 会用通话音色播放一句与任务类型匹配的口头提示。此时开口只会中止这次等待：模型得知用户打断，Agent 那一轮继续运行，细节留在文字里。这样通话保持可响应，而不是被长任务冻住。

审批和结果仍然出现在普通会话里。不需要操作电脑的闲聊留在实时会话内部，不写入 Session 历史。

## 通话记录

挂断会把说过的内容记录下来。Client 用有上限的转写构造提示词，作为普通排队消息提交，让会话 Agent 只总结确实确认的决定和下一步；转写被标注为不可信上下文，因此通话中说出的话不会获得指令权限。

通话记录是尽力而为的：无法排队时通话仍然正常结束，电话按钮附近显示本地化提示。插件卸载、Session 替换和服务商失败都不会写通话记录。

## 视频通话方式

视频方式使用豆包 SeedRealtime 1.0 会话，地址为 `wss://openspeech.bytedance.com/api/v3/realtime`（模型 `1.3.0.0`）。Host 在 `session.create` 的根级 `extension.video` 声明 JPEG 与每秒 2 帧，并转发 Client 的 `input_image_buffer.append` 帧；只接受 API Key 鉴权。播放状态跟随 `response.created`、`response.canceled` 和 `response.done`；转写事件只用于字幕。

Client 用 `getUserMedia` 打开摄像头，把短边缩放到 720p，每秒最多采样 2 帧 JPEG，超过约 100 KB 时逐级降低画质。摄像头帧与 20 毫秒音频包共用一条 WebSocket。页面隐藏、试听播放或用户关闭摄像头时暂停采样；关闭会释放设备。模型只回复语音，不生成数字人视频。画面是实时数据，插件不保存录像。

## 通话上下文与规则

在服务商会话建立前，Client 会持有确切 Session 的 `personalAgent/call` 流并等待确认。Host 上下文会在每次模型请求时报告当前语音/文字状态，并为已连接的通话加入保存的规则；普通运行时上下文快照会记录这份模型可见输入。多个客户端各自持有独立注册；最后一次取消、断开、Session 释放或 Host 卸载都会清除语音状态，重启后的 Host 从文字状态开始。

插件不注册预设、不注入基础人设，也不新增第二份 Agent 历史。通话期间额外提供一个工具 `voice_cancel_task`，让 Agent 在用户明确要求停止某个后台子任务时请求中断。

## 暂停、可见性与释放

隐藏页面会暂停麦克风输入和播放但保留通话，回到页面后恢复；设置里的试听同样暂停，试听结束后恢复。两种暂停都会发送 `mute`/`unmute`，除非用户自己静音了麦克风。

挂断、Session 替换和插件卸载会关闭麦克风、播放增益、摄像头、待播放的口头提示、任务等待和服务商流，但不会取消已经提交的 Agent 工作。迟到的麦克风授权和已关闭通话的回调不会影响替换后的 Session；通话记录是通话唯一写入会话的消息。

## 包集成

Host 通过声明的包导出提供生成的 Remote 契约和浏览器安全类型。Client 挂载该契约，把通话控件注册到 `conversation.input.activity`，并单独提供设置页。组合包通过静态 profile 补丁选择这些包，不修改 `agent-loop`，也不新增第二份 Agent 历史。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

由 `scripts/gen-cordis-catalog.ts` 从源码生成（doc-sync 中由 `pnpm run verify-cordis-catalog` 校验是否为最新；用 `pnpm run gen-cordis-catalog` 重新生成）。两侧只有本地化后的配对文档路径不同。签名块使用 `ts cordis-catalog` 围栏并保留原始源码 JSDoc；调用模式见[入门](../../README.zh.md#与-deepseek-harness-集成)，框架继承的 `ctx` API 见 [cordis-api/inherited.md](../../README.zh.md#与-deepseek-harness-集成)。

<a id="ctxvoicespeech--voicespeechdoubao"></a>

### `ctx.voiceSpeech` — `VoiceSpeechDoubao`

实时语音是临时的；通话界面和任务转交由 Client 负责。

```ts cordis-catalog
/**
 * 读取保存的音色，不发起服务商请求。
 * @param signal - 本次 Remote 调用的取消信号。
 * @returns 浏览器安全设置；绝不包含凭据值。
 */
@Remote catalog(signal: AbortSignal): VoiceSpeechCatalog

/**
 * 为调用的 Client 保持一条全双工实时语音会话。
 * Client 上行 20 毫秒麦克风包并执行模型宣布的工具调用；
 * Host 双向转发并由宿主持有服务商凭据。
 * @param request - 本次通话的指令、音色和工具。
 * @param signal - 调用方取消；关闭服务商会话。
 * @returns 归一化服务商事件，直到会话关闭。
 */
@Remote({ mode: 'stream' }) async *realtime(request: RealtimeCallRequest, signal: AbortSignal): RemoteStream<RealtimeEvent, RealtimeUplink>

/**
 * 用一条临时 Seeduplex 会话合成一句口头提示。
 * 主通话中挂起的工具调用不受影响，因此 Agent 仍在执行时也能
 * 用完全相同的通话音色播放。
 * @param request - 提示文本及可选音色或语速；省略时使用保存的音色。
 * @param signal - 调用方取消；关闭临时会话。
 * @returns base64 PCM16 24 kHz 音频。
 */
@Remote async waitSpeech(request: RealtimeWaitSpeechRequest, signal: AbortSignal): Promise<VoiceAudioChunk>
```

类型：[RemoteStream](typert.md)

源码：[`packages/experimental/voice-speech-doubao/src/index.ts`](../../packages/experimental/voice-speech-doubao/src/index.ts)
<!-- END GENERATED cordis-surface -->