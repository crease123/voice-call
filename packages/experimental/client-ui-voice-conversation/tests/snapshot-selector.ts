/** Local selector binding for component tests: one React instance, no Harness renderer. */
import { useSyncExternalStore } from 'react'
import type { ObservableSnapshot, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'

/**
 * Bind a snapshot store to a selector hook the way the slot renderer does.
 * @param store - observable snapshot source.
 * @returns a hook selecting from the current snapshot.
 */
export function bindSnapshotSelector<T>(store: ObservableSnapshot<T>): SnapshotSelectorHook<T> {
  return function useSelector<S>(selector: (value: T) => S): S {
    const value = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    // Selectors are pure and session-scoped; running them per render keeps a
    // changed selector argument (such as another session id) observable.
    return selector(value)
  }
}
