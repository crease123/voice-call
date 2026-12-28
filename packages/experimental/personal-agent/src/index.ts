/** Session-bound call guidance; legacy service identity is retained for installed clients. */
import { Context, type Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-include'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-subagent'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings/types'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { Remote, RemoteError, TypertRemoteService, type RemoteStream } from '@deepseek-ai/dsh-typert-protocol'
import z from '@deepseek-ai/schemastery'
import type { PersonalAgentCallState, PersonalAgentCatalog } from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Personal preset guidance and Session-bound voice state. */
    personalAgent: PersonalAgent
  }
}

/** Deployment defaults and live-editable personal guidance. */
export interface Config {
  /** Legacy compatibility field; no preset is registered or mounted. */
  basePreset: string
  /** Legacy compatibility field; never injected into model requests. */
  basePrompt: Volatile<string>
  /** User-editable speech guidance, applied to every Session in a call. */
  callPrompt: Volatile<string>
}

/** Plain Loader configuration before volatile fields become live references. */
export interface Options { basePreset?: string; basePrompt?: string; callPrompt?: string }

/** Built-in call guidance, independent of saved user overrides. */
const CALL_TASK_GUIDANCE = '通话中的耗时、多步任务优先交给可用的 subagent。把目标、必要上下文和交付要求一次说清，避免转交无关内容。收到启动回执后简短确认并结束当前回答，继续接受用户输入，不调用 wait_agent 等待；启动失败要如实说明。用 list_agents 核对状态，用 send_message 把补充要求转给同一个子 Agent。只有用户明确要求停止某个任务、且目标明确时，才调用 voice_cancel_task；只确认已发出停止请求，实际结果以任务回报为准。收到子 Agent 结束通知时，先回答当下用户的问题（如果有），并简短报告任务的真实结果，细节留在原聊天。'

const DEFAULT_CALL_PROMPT = '用户正在通过实时语音与你交谈。先直接回答核心问题，默认每次说 1–3 句，尽量控制在 100 字以内。使用自然口语，避免标题、表格和长列表。复杂问题先讲关键结论，用户要求展开时再详细解释。执行任务时简短说明进展，完成后报告结果。代码、长路径和详细资料留在文字中，不逐字朗读。'

type Lease = { release(): void }

/** No state transition starts a model turn; the next ordinary request records the current channel. */
export default class PersonalAgent extends TypertRemoteService {
  static inject = ['sessions', 'systemPrompt', 'typert']
  static Config: z<Options, Config> = z.object({
    basePreset: z.string().min(1).default('standard'),
    basePrompt: z.string().min(1).default('你是用户的语音通话助手，协助处理日常事务、学习讨论、资料整理和具体任务。先理解用户的目标，直接回答核心问题，使用自然、清晰的中文。简单问题简短回答；复杂问题先给结论，再按需要展开。执行任务时沿用当前会话的工具和权限，简短说明必要进展，并在完成后报告实际结果；未完成或不确定的事情如实说明。尊重用户明确表达的偏好，不反复确认已经授权的常规步骤。').volatile(),
    callPrompt: z.string().min(1).default(DEFAULT_CALL_PROMPT).volatile(),
  })

  private readonly lifetime = new AbortController()
  private readonly calls = new Map<SessionId, Set<Lease>>()
  private cancelRegistry: AgentToolRegistry | undefined
  private agentOf: ((sessionId: SessionId) => Agent | undefined) | undefined
  private readonly cancelTools = new Map<SessionId, { count: number; agent: Agent }>()
  private readonly settingsNamespace: SettingsNamespace | undefined

  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'personalAgent')
    this.settingsNamespace = ctx.fiber.entry?.options.id as SettingsNamespace | undefined
    ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
    ctx.inject(['tools', 'subagents', 'agents'], (child) => {
      const tools = new AgentToolRegistry()
      tools.register(defineTool({
        name: 'voice_cancel_task',
        host: 'independent',
        description: 'Request interruption of an identified background child after the user explicitly asks to stop that task.',
        parameters: { target: { type: 'string', required: true, description: 'Direct child name or session ID from list_agents.' } },
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
        execute: async (args, execution) => {
          const parent = execution.agent
          if (!parent || !this.calls.has(parent.id)) throw new Error('An active voice call is required.')
          const children = await child.subagents.listDescendants(parent.id, execution.signal)
          execution.signal.throwIfAborted()
          if (!this.calls.has(parent.id)) throw new Error('The voice call ended before cancellation.')
          const match = children.find(row => row.depth === 1 && (row.id === args.target || row.path === args.target))
          if (match === undefined) throw new Error('No direct child matches that name or session ID.')
          if (child.agents.get(match.id)?.status !== 'running') throw new Error('That child has no running turn to stop.')
          child.subagents.interrupt(match.id, { kind: 'ancestor', agent: parent })
          return 'Stop requested. Wait for the child’s actual outcome before reporting that it stopped.'
        },
      }))
      child.tools.include(tools)
      this.cancelRegistry = tools
      this.agentOf = sessionId => child.agents.get(sessionId)
      child.effect(() => () => {
        this.cancelRegistry = undefined
        this.agentOf = undefined
        this.cancelTools.clear()
      })
    })
    ctx.effect(() => ctx.systemPrompt.context({
      name: 'personal-agent:channel', order: 1000, required: true, interpolate: false,
      text: ({ agent }) => {
        if (agent === undefined) return ''
        const session = agent.session
        if (!this.calls.has(session.id)) return '当前交流方式：文字。之前的语音通话状态和仅限通话的表达要求已结束；按当前用户请求决定回答长度。'
        return `当前交流方式：实时语音通话。以下表达要求仅在当前通话期间生效。\n\n${config.callPrompt.get()}\n\n${CALL_TASK_GUIDANCE}`
      },
    }))
    ctx.on('session/disposed', (session) => {
      for (const lease of [...this.calls.get(session.id) ?? []]) lease.release()
      const tool = this.cancelTools.get(session.id)
      this.cancelTools.delete(session.id)
      if (tool !== undefined) this.cancelRegistry?.set(tool.agent, [])
    })
    ctx.effect(() => () => { this.lifetime.abort() })
  }


  /**
   * Read saved guidance and its configuration namespace without starting a conversation.
   * @param signal - request cancellation.
   * @returns saved prompts and the addressable settings entry, when present.
   */
  @Remote
  catalog(signal: AbortSignal): PersonalAgentCatalog {
    signal.throwIfAborted(); this.lifetime.signal.throwIfAborted()
    return { basePrompt: this.config.basePrompt.get(), callPrompt: this.config.callPrompt.get(), defaultCallPrompt: DEFAULT_CALL_PROMPT,
      ...(this.settingsNamespace === undefined ? {} : { settingsNamespace: this.settingsNamespace }) }
  }

  /**
   * Hold voice context until the caller disconnects, the Session closes, or this service unloads.
   * @param sessionId - existing live Session whose next request receives the voice state.
   * @param signal - call lifetime; cancellation synchronously withdraws this registration.
   * @returns one acknowledgement after registration; closing the stream withdraws only its own call.
   */
  @Remote({ mode: 'stream', resources: { session: (sessionId: SessionId) => sessionId } })
  async *call(sessionId: SessionId, signal: AbortSignal): RemoteStream<PersonalAgentCallState> {
    signal.throwIfAborted(); this.lifetime.signal.throwIfAborted()
    const session = this.ctx.sessions.get(sessionId)
    if (session === undefined) throw new RemoteError('personal-agent/session-unavailable', 'Reopen the conversation before starting a voice call.', { sessionId })
    const stopped = Promise.withResolvers<void>()
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    const leases = this.calls.get(sessionId) ?? new Set<Lease>()
    const lease: Lease = { release: () => {
      if (!leases.delete(lease)) return
      if (leases.size === 0) this.calls.delete(sessionId)
      stopped.resolve()
    } }
    leases.add(lease); this.calls.set(sessionId, leases)
    lifetime.addEventListener('abort', lease.release, { once: true })
    this.attachCancelTool(sessionId, leases.size > 1)
    try {
      yield { active: true }
      await stopped.promise
    } finally {
      lifetime.removeEventListener('abort', lease.release); lease.release()
      this.detachCancelTool(sessionId)
    }
  }

  /** Offer cancellation only while a call is connected; concurrent calls share one registration. */
  private attachCancelTool(sessionId: SessionId, concurrent: boolean): void {
    const existing = this.cancelTools.get(sessionId)
    if (existing !== undefined) { if (concurrent) existing.count++; return }
    const agent = this.agentOf?.(sessionId)
    if (agent === undefined || this.cancelRegistry === undefined) return
    this.cancelRegistry.set(agent, ['voice_cancel_task'])
    this.cancelTools.set(sessionId, { count: 1, agent })
  }

  private detachCancelTool(sessionId: SessionId): void {
    const entry = this.cancelTools.get(sessionId)
    if (entry === undefined) return
    if (--entry.count > 0) return
    this.cancelTools.delete(sessionId)
    this.cancelRegistry?.set(entry.agent, [])
  }
}
