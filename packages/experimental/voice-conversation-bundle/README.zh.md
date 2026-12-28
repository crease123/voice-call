---
description: "在 Web 或 Desktop 中按需启用与当前智能体的实时语音与视频通话，使用豆包 Seeduplex 与 SeedRealtime。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-voice-conversation-bundle

[English](README.md) | 中文

## 摘要

为当前智能体增加一条实时全双工通话，不必每句话后点击发送。通话使用豆包 Seeduplex 对话，视频方式使用 SeedRealtime，同时沿用 Session 的模型、工具与审批。本组合包按需启用，不在随包配置中激活。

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

[语音插件](../voice-speech-doubao/README.zh.md#use-this-package)负责凭据与音色配置。开始通话前先在 Host 上配置实时语音凭据；浏览器不会收到任何凭据值。模型凭据仍沿用现有 Session。

启用本组合包前请关闭[语音输入](独立的语音输入组合包)。两者都占用了输入区唯一的活动插槽，不能同时生效。如果现有 Web profile 引用了过时的插件包名，请先禁用或修正。

### 源码 checkout

<a id="source-checkout"></a>

按[仓库指南](../../../README.zh.md#构建本地客户端打包)构建工作区。在匹配的 Harness checkout 根目录，用未使用的名字创建一个自定义 Web profile；下文的 `voice-conversation` 只是示例：

```sh
pnpm dsh voice-conversation --from-default-profile web --dump-config
```

源码开发时，先按[仓库指南](../../../README.zh.md#构建本地客户端打包)构建本地 Client 打包产物，再启动该 profile。

初始化只运行一次：`--from-default-profile` 会替换该 profile 目录，包括已有的 patch 与依赖。编辑 `$DSH_HOME/profiles/voice-conversation/cordis.patch.yml`（默认 `~/.dsh/profiles/voice-conversation/cordis.patch.yml`），插入三个插件，把 `/absolute/path/to/voice-call` 换成本 checkout 的绝对路径：

```yaml
- insert:
    - id: voice-speech-doubao
      name: '/absolute/path/to/voice-call/packages/experimental/voice-speech-doubao/src/index.ts'
    - id: personal-agent
      name: '/absolute/path/to/voice-call/packages/experimental/personal-agent/src/index.ts'
    - id: client-ui-voice-conversation
      name: '/absolute/path/to/voice-call/packages/experimental/client-ui-voice-conversation/src/index.ts'
```

不带初始化参数启动该 profile：

```sh
pnpm dsh voice-conversation --no-open --port 0
```

打开终端打印的地址。只想检查组合而不启动应用或模型请求时，运行 `pnpm dsh voice-conversation --dump-config`，输出中应包含 `voice-speech-doubao` 与 `client-ui-voice-conversation`。把插入项留在 profile 自己的 patch 里，设置才能写入其中；只由命令行 `--patch` overlay 插入的插件无法接受这些写入。浏览器一侧仍需要工作区构建好的 Client 产物。可安装组合包在[它的 patch](cordis.patch.yml)中按包名声明同样三行。

### 与智能体通话

打开会话，从输入区开始通话并授予麦克风权限。服务商判断每轮何时结束；助手边回答边显示字幕。回复中开口会停止播放并发送取消。需要操作电脑的工作通过 `delegate_to_agent` 交给当前会话的 Agent；执行期间播放一句简短口头提示，完成后用一两句话总结结果，现有工具权限和审批仍然生效。

挂断会释放麦克风并关闭服务商会话，同时用语音转写排队一段简短记录，记下确实确认的事情。切换 Session 或卸载 Client 会关闭通话。隐藏页面会暂停麦克风输入和播放但保留通话，回到页面后恢复。

在「设置 → 语音通话」中调整通话方式、音色、语速和播放音量。[Client 设置](../client-ui-voice-conversation/README.zh.md#use-this-package)支持通话中的草稿试听且不产生会话消息；点击应用后保存接受的偏好。「设置 → 语音通话规则」编辑只在通话连接期间注入的规则。

-----

<a id="understand-the-implementation"></a>
## 实现理解

<details>
<summary>维护者说明 — 点击展开</summary>

组合包把[豆包实时语音 Host 服务](../voice-speech-doubao/README.zh.md)与[Client 通话控制器](../client-ui-voice-conversation/README.zh.md)组合在一起。各包负责自己的行为；组合包不包含 Agent 循环或会话历史。插件通过声明的包导出、带认证的 Remote 传输和注册的会话插槽集成。

本仓库把 Host、Client 与组合包放在同一个工作区。组合包在本地使用 `workspace:*` 依赖；发布这些包时需要替换为已发布版本范围，并验证支持的 Harness 版本。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

[语音通话子系统](../../../docs/voice-conversation.zh.md) · [仓库指南](../../../README.zh.md) · [Profile 管理](../../../README.zh.md#与-deepseek-harness-集成)

-----

<a id="model-experience"></a>
## 模型体验

通过任务转交与通话记录间接影响：语音模型自己完成闲聊，需要操作电脑的事情则变成现有 Session 里一条普通排队用户消息，由 Session 的模型、工具和权限负责那一轮。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 通话需要已开通实时对话资源的豆包账号；视频方式还需要开通 SeedRealtime 1.0 的 API Key。
- 服务商断句、工具调用延迟和审批提示都可能让对话停顿；细节留在会话里供文字追问。
- 字幕和音频都是临时的；通话自身只把通话记录写入 Session。

## 开发说明

无。
