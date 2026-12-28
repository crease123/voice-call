---
description: "在现有会话输入区里进行实时全双工语音与视频通话，带实时字幕、Agent 任务转交与通话记录。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-voice-conversation

[English](README.md) | 中文

## 摘要

通过会话输入区与当前智能体进行实时全双工通话，并边听边看字幕。断句和打断由服务商判断，实时字幕跟随对话；需要操作电脑的事情交给当前会话的 Agent。通话沿用 Session 的模型、工具、权限与可见历史。开始通话需要麦克风权限和可选的豆包实时语音服务。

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

[语音通话组合包](../voice-conversation-bundle/README.zh.md)把本 Client 与 Host 实时语音服务组合在一起。请先关闭独立的[语音输入](独立的语音输入组合包)组合包，因为两者使用同一个输入区活动插槽。Client 从[实时语音目录](../voice-speech-doubao/README.zh.md#use-this-package)读取保存的音色。

在输入区选择「开始语音通话」并授予麦克风权限，然后自然说话。服务商判断你何时说完，助手边回答边显示字幕；会话里会显示转交给 Agent 的工作和工具审批。

「设置 → 语音通话」可调整通话方式、音色、语速和播放音量。试听用当前草稿的文本、音色和音量播放，既不保存偏好也不产生会话消息。通话中试听会暂停收音和播放，结束后恢复，不取消 Agent 工作。点击应用后通过可写 profile 配置保存 Host 音色偏好，播放音量单独保存在本 Client。从源码运行时请按组合包的[源码 profile 设置](../voice-conversation-bundle/README.zh.md#source-checkout)操作。

### 实时通话

一次通话保持一条豆包 Seeduplex 会话：上行 20 毫秒麦克风包，下行 24 kHz PCM，断句与打断由服务商负责。开始通话会打开一张居中的通话卡片：声音头像与活动点、状态和计时、两行实时字幕、麦克风与播放静音、视频通话的摄像头开关，以及一个红色挂断按钮。齿轮展开语音选项：语速滑杆和可一键试听的音色卡片；选择的音色或语速会保存为宿主偏好，从下一次通话开始生效。聊天气泡按钮把卡片收成输入区的通话条，之后可以再展开；通话在两种状态下都继续。

语音模型只会看到一个工具 `delegate_to_agent`。需要操作电脑的请求会作为普通排队用户消息提交给同一个 Session，通话等待该轮结束；Agent 的最终文字回传给语音模型，由它用一两句话总结。Agent 执行期间会用通话音色说一句与任务匹配的口头提示。闲聊不会进入 Session，因此不产生历史或工具调用。

回复中开口会停止播放并向服务商发送取消。任务执行期间开口会立即释放语音模型：Agent 那一轮继续运行，结果留在会话里供文字追问；审批仍然出现在应用中。

挂断会用有上限的语音转写排队一条简短的通话记录，让会话记下确实确认的决定和下一步。无法排队时通话仍正常结束，电话按钮处显示本地化提示。

### 视频通话方式

选择 **视频通话（豆包 SeedRealtime）**。开始通话会请求摄像头，在字幕上方显示本地预览，并增加摄像头开关。Client 按 720p 短边、每秒最多 2 帧采样 JPEG，超过约 100 KB 时逐级降低画质；画面与麦克风包共用一条 SeedRealtime 连接。页面隐藏、试听播放或摄像头关闭时暂停采样，关闭会释放设备。

SeedRealtime 的播放状态跟随 `response.created`、`response.canceled` 和 `response.done`；转写事件只用于字幕。模型只回复语音，不生成数字人视频。摄像头权限被拒、设备中断或浏览器不支持时会以对应错误结束通话，你可以切回语音方式重试。该方式需要已开通 SeedRealtime 的豆包 API Key；旧控制台凭据无法打开。

### 可见性与释放

隐藏页面会暂停麦克风输入和播放但保留通话，回到页面后恢复；设置试听同样暂停。切换 Session 和卸载插件会关闭通话但不取消 Agent 工作。挂断会关闭麦克风、播放、摄像头、口头提示、任务等待和服务商流；迟到的麦克风授权和已关闭通话的回调不会影响替换后的 Session。

-----

<a id="understand-the-implementation"></a>
## 实现理解

<details>
<summary>实现细节 — 点击展开</summary>

插件挂载生成的实时语音 Remote，并贡献一个 `conversation.input.activity` 控件和设置页。每次通话保留确切 Session 绑定，管理麦克风、播放、摄像头和服务商流；它不取消任何 Agent 工作。

[通话控制器](src/client/realtime-call.ts)负责服务商流、20 毫秒分包、字幕、状态、静音、任务转交、通话记录与暂停租约；[音频](src/client/audio.ts)负责 AudioWorklet 麦克风与经单个主增益节点的有序 PCM 播放；[摄像头](src/client/camera.ts)负责有界 JPEG 采样；[任务转交](src/client/agent-delegate.ts)提交一条排队 Session 提示并只收集该轮的最终文字。

Client 只通过已发布的包导出引用同级功能。运行 Client 测试用 `pnpm exec vitest run --config scripts/vitest.config.mts`；当匹配的 Harness checkout 不在相邻的 `deepseek-harness` 目录时设置 `DSH_HARNESS_ROOT`。UI 测试通过该 checkout 解析 Harness 客户端源码，仅靠已发布包副本无法加载。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [语音通话组合包](../voice-conversation-bundle/README.zh.md)：可选 profile 组合。
- [豆包实时语音服务](../voice-speech-doubao/README.zh.md)：凭据、音色与服务商限制。
- [语音通话子系统](../../../docs/voice-conversation.zh.md)：临时音频与会话归属。

-----

<a id="model-experience"></a>
## 模型体验

### 任务转交

#### 模型看到什么

会话 Agent 把转交的任务当作现有会话里的普通 `user/message`；语音模型本身只看到声明的 `delegate_to_agent` 工具和返回的文字。

#### Token 影响

每次转交都会把任务和 Agent 这一轮加入会话，和手动输入一样。实时会话里的闲聊不会向会话历史增加 token。

#### KV Cache 影响

转交消息通过普通提交路径扩展现有 Session 历史；插件不会改写更早的模型消息。

### 通话记录

挂断会排队一条普通用户消息，包含有上限的语音转写，并要求补一段简短记录。这是一个正常的 Agent 轮次：可以查看、停止或忽略，也是通话唯一写入会话的消息。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 通话依赖服务商的全双工服务及其工具调用能力。需要审批或超过两分钟的转交任务无法完全靠语音完成，结果留在会话里供文字追问。
- 口头提示为中文；其他语言暂时复用同一组短句，后续可补充多语言短句池。
- 浏览器需要 AudioWorklet、WebAudio 与安全上下文的麦克风权限。音频是临时的，无法从 Session 历史重放；Host 凭据和服务商资源需要单独配置。
- 视频会话只接受已开通 SeedRealtime 的豆包 API Key。

-----

<a id="dev-note"></a>
### 开发说明

<details>
<summary>维护者说明 — 点击展开</summary>

Client 由 `tsdown.client.config.ts` 按根仓库指南固定的模块表构建。Host 的 `@Remote` 方法或其请求类型变化后，用仓库的 `pnpm run regen:typert` 重新生成 Remote 契约。

</details>