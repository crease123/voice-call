/** Delegate one spoken task to the bound Session and wait for its final text. */
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client'

/** Resolved text from the Agent, or a stable failure the caller can report aloud. */
export class DelegationError extends Error {
  /** @param kind - why the delegated turn produced no usable text. */
  constructor(readonly kind: 'rejected' | 'timeout') { super(`Delegated task ${kind}`) }
}

/** Wait for exactly the turn this prompt created, ignoring other Session activity. */
export class AgentDelegate {
  /** @param binding - the call's exact Session generation. */
  constructor(private readonly binding: SessionBinding) {}

  /**
   * Submit a task as an ordinary queued user prompt and collect the final text.
   * @param task - self-contained instruction for the Agent.
   * @param signal - call interruption; the submitted turn keeps running.
   * @param timeoutMs - maximum time to wait for this turn to end.
   * @returns the last assistant text of the delegated turn.
   */
  async run(task: string, signal: AbortSignal, timeoutMs = 120_000): Promise<string> {
    signal.throwIfAborted()
    const submission = this.binding.session.beginSubmission({ text: task, mode: 'queue', attachments: [] })
    const outcome = Promise.withResolvers<string>()
    let turn: number | undefined
    let owned: number | undefined
    let text = ''
    let revision = this.binding.eventSource.getSnapshot().revision
    const accept = (entries: readonly SessionEventLikeEntry[]): void => {
      for (const entry of entries) {
        if (entry.type !== 'event') continue
        const event = entry.event
        if (event.type === 'turn/start') { turn = event.data.turn; continue }
        if (event.type === 'user/message') {
          const source = event.data.source
          if (source.kind === 'user' && 'rpcId' in source && source.rpcId === submission.requestId) owned = turn
          continue
        }
        if (event.type === 'assistant/message') {
          if (owned === undefined || event.data.turn !== owned || event.data.interrupted) continue
          const next = event.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('').trim()
          if (next) text = next
          continue
        }
        if (event.type === 'turn/end' && owned !== undefined && event.data.turn === owned) {
          outcome.resolve(text || '任务已经结束，但没有返回文字结果。')
        }
      }
    }
    const unsubscribe = this.binding.eventSource.subscribe(() => {
      const snapshot = this.binding.eventSource.getSnapshot()
      if (snapshot.revision === revision) return
      revision = snapshot.revision
      if (snapshot.change.kind === 'append') accept(snapshot.change.entries)
      else if (snapshot.change.kind === 'settle-assistant' && snapshot.change.entry) accept([snapshot.change.entry])
    })
    const abort = (): void => { outcome.reject(new DOMException('Delegated task interrupted', 'AbortError')) }
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => { outcome.reject(new DelegationError('timeout')) }, timeoutMs)
    try {
      const accepted = await this.binding.session.prompt([{ type: 'text', text: task }], 'queue', signal, submission.requestId)
      if (!accepted.ok) { submission.abandon(); throw new DelegationError('rejected') }
      return await outcome.promise
    } finally {
      clearTimeout(timer); signal.removeEventListener('abort', abort); unsubscribe()
    }
  }
}