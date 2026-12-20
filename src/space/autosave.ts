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

interface Timer {
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (id: unknown) => void
  now?: () => number
}

interface Options extends Timer {
  debounceMs?: number
}

class AutosaveStore implements AutosaveStorage {
  private readonly queue = new Map<string, string | null>()
  private readonly memory = new Map<string, string>()
  private readonly listeners = new Set<() => void>()
  private readonly setTimer: (fn: () => void, ms: number) => unknown
  private readonly clearTimer: (id: unknown) => void
  private readonly now: () => number
  private readonly debounceMs: number
  private state: SaveStatus = { kind: 'idle' }
  private timer: unknown
  private readonly backing: BackingStorage | null

  constructor(backing: BackingStorage | null, opts: Options) {
    this.backing = backing
    this.debounceMs = opts.debounceMs ?? SAVE_DEBOUNCE_MS
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = opts.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>))
    this.now = opts.now ?? (() => Date.now())
  }

  getItem(key: string): string | null {
    if (this.queue.has(key)) return this.queue.get(key) ?? null
    try {
      return this.backing?.getItem(key) ?? this.memory.get(key) ?? null
    } catch {
      return this.memory.get(key) ?? null
    }
  }

  setItem(key: string, value: string): void {
    this.memory.set(key, value)
    this.queue.set(key, value)
    this.schedule()
  }

  removeItem(key: string): void {
    this.memory.delete(key)
    this.queue.set(key, null)
    this.schedule()
  }

  status(): SaveStatus {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  flush(): void {
    if (this.timer !== undefined) this.clearTimer(this.timer)
    this.timer = undefined
    if (this.queue.size === 0) return
    if (!this.backing) {
      this.set({ kind: 'error', message: 'storage-unavailable' })
      return
    }
    this.writeQueue()
  }

  private set(next: SaveStatus): void {
    this.state = next
    for (const listener of [...this.listeners]) listener()
  }

  private writeQueue(): void {
    try {
      for (const [key, value] of this.queue) {
        if (value === null) this.backing?.removeItem(key)
        else this.backing?.setItem(key, value)
        this.queue.delete(key)
      }
      this.set({ kind: 'saved', at: this.now() })
    } catch (err) {
      this.set({ kind: 'error', message: (err as Error)?.name ?? 'write-failed' })
    }
  }

  private schedule(): void {
    if (this.timer !== undefined) this.clearTimer(this.timer)
    this.timer = this.setTimer(() => this.flush(), this.debounceMs)
    if (this.state.kind !== 'saving') this.set({ kind: 'saving' })
  }
}

export function createAutosaveStorage(
  backing: BackingStorage | null,
  opts: Timer & { debounceMs?: number } = {},
): AutosaveStorage {
  return new AutosaveStore(backing, opts)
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
