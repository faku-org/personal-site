// Autosave for the scene settings: the scene's store writes through this storage, which debounces
// each write, reports a visible state and keeps the last value queued when the write fails (quota,
// private mode, storage blocked) so "Reintentar" or the next change can send it again.
// Settings only live on this device (localStorage), so there is no network to wait for: "offline"
// here means "storage refused the write".

export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: number }
  | { kind: 'error'; message: string }

export interface BackingStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AutosaveStorage extends BackingStorage {
  status(): SaveStatus
  subscribe(listener: () => void): () => void
  /** Write what is queued now (Reintentar). */
  flush(): void
}

export const SAVE_DEBOUNCE_MS = 500

export function createAutosaveStorage(
  backing: BackingStorage | null,
  opts: {
    debounceMs?: number
    setTimer?: (fn: () => void, ms: number) => unknown
    clearTimer?: (id: unknown) => void
    now?: () => number
  } = {},
): AutosaveStorage {
  const debounceMs = opts.debounceMs ?? SAVE_DEBOUNCE_MS
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = opts.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>))
  const now = opts.now ?? (() => Date.now())

  const queue = new Map<string, string | null>() // null = remove
  const memory = new Map<string, string>()
  let state: SaveStatus = { kind: 'idle' }
  let timer: unknown
  const listeners = new Set<() => void>()

  const set = (next: SaveStatus) => {
    state = next
    for (const l of [...listeners]) l()
  }

  function flush() {
    if (timer !== undefined) clearTimer(timer)
    timer = undefined
    if (queue.size === 0) return
    if (!backing) {
      set({ kind: 'error', message: 'storage-unavailable' })
      return
    }
    try {
      for (const [key, value] of queue) {
        if (value === null) backing.removeItem(key)
        else backing.setItem(key, value)
        queue.delete(key)
      }
      set({ kind: 'saved', at: now() })
    } catch (err) {
      set({ kind: 'error', message: (err as Error)?.name ?? 'write-failed' })
    }
  }

  function schedule() {
    if (timer !== undefined) clearTimer(timer)
    timer = setTimer(flush, debounceMs)
    if (state.kind !== 'saving') set({ kind: 'saving' })
  }

  return {
    getItem(key) {
      if (queue.has(key)) return queue.get(key) ?? null
      try {
        return backing?.getItem(key) ?? memory.get(key) ?? null
      } catch {
        return memory.get(key) ?? null
      }
    },
    setItem(key, value) {
      memory.set(key, value)
      queue.set(key, value)
      schedule()
    },
    removeItem(key) {
      memory.delete(key)
      queue.set(key, null)
      schedule()
    },
    status: () => state,
    subscribe(l) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    flush,
  }
}

export function browserStorage(): BackingStorage | null {
  try {
    const s = window.localStorage
    const probe = '__space_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    return s
  } catch {
    return null
  }
}
