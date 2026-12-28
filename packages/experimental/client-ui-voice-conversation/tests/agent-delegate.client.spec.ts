/** Delegation owns exactly the turn it submitted and returns its final text. */
import { expect, it, vi } from 'vitest'
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import { AgentDelegate } from '../src/client/agent-delegate.ts'

type Entry = { type: 'event'; event: Record<string, unknown> }

class Source {
  private revision = 0
  private readonly listeners = new Set<() => void>()
  private window: Record<string, unknown> = { entries: [], hasMore: false, revision: 0, change: { kind: 'append', entries: [] } }
  getSnapshot() { return this.window as never }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  push(entries: Entry[]): void {
    this.revision += 1
    this.window = { entries, hasMore: false, revision: this.revision, change: { kind: 'append', entries } }
    for (const listener of this.listeners) listener()
  }
}

function bindingWith(source: Source, prompt: (push: (entry: Entry) => void) => void, requestId = 'request-1'): SessionBinding {
  return {
    sessionId: 'session-1',
    eventSource: source,
    session: {
      beginSubmission: () => ({ requestId, abandon: vi.fn() }),
      prompt: vi.fn(async () => { prompt((entry) => { source.push([entry]) }); return { ok: true, value: { accepted: true } } }),
    },
  } as unknown as SessionBinding
}

const entry = (event: Record<string, unknown>): Entry => ({ type: 'event', event })

it('returns the last assistant text of the submitted turn only', async () => {
  const source = new Source()
  const binding = bindingWith(source, (push) => {
    setTimeout(() => {
      push(entry({ type: 'turn/start', data: { turn: 1 } }))
      push(entry({ type: 'user/message', data: { content: [{ type: 'text', text: 'task' }], source: { kind: 'user', rpcId: 'other' } } }))
      push(entry({ type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'unrelated' }] } } }))
      push(entry({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }))
      push(entry({ type: 'turn/start', data: { turn: 2 } }))
      push(entry({ type: 'user/message', data: { content: [{ type: 'text', text: 'task' }], source: { kind: 'user', rpcId: 'request-1' } } }))
      push(entry({ type: 'assistant/message', data: { turn: 2, step: 1, message: { content: [{ type: 'tool-call' }] } } }))
      push(entry({ type: 'assistant/message', data: { turn: 2, step: 2, message: { content: [{ type: 'text', text: '最终结果' }] } } }))
      push(entry({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } }))
    }, 0)
  })
  await expect(new AgentDelegate(binding).run('task', new AbortController().signal)).resolves.toBe('最终结果')
})

it('reports a rejected prompt instead of waiting forever', async () => {
  const binding = {
    sessionId: 'session-1', eventSource: new Source(),
    session: {
      beginSubmission: () => ({ requestId: 'request-1', abandon: vi.fn() }),
      prompt: vi.fn(async () => ({ ok: false, error: new Error('refused') })),
    },
  } as unknown as SessionBinding
  await expect(new AgentDelegate(binding).run('task', new AbortController().signal)).rejects.toMatchObject({ kind: 'rejected' })
})

it('interrupts the wait when the caller aborts, leaving the submitted turn running', async () => {
  const source = new Source()
  const binding = bindingWith(source, () => {})
  const controller = new AbortController()
  const running = new AgentDelegate(binding).run('task', controller.signal)
  await vi.waitFor(() => { expect((binding.session.prompt as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1) })
  controller.abort()
  await expect(running).rejects.toMatchObject({ name: 'AbortError' })
})