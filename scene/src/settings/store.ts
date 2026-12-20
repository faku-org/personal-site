// Settings store: one versioned localStorage key, subscribe/notify, and the
// live system preferences (prefers-reduced-motion, WebGPU availability).
// No framework, no globals: storage and the media query are injectable, so it
// works the same under bun test, Astro SSR (no window) and in a React island
// (wrap `subscribe`/`getSnapshot` with useSyncExternalStore).

import { LEGACY_KEY_V0, STORAGE_KEY } from './keys'
import {
  loadSettings,
  mergeSettings,
  serializeSettings,
  type DeepPartial,
  type MediaQueryLike,
  type StorageLike,
} from './migrate'
import { cloneSettings, DEFAULT_SETTINGS, type Settings, type SystemPrefs } from './settings-core'

export { LEGACY_KEY_V0, STORAGE_KEY }
export type { DeepPartial, MediaQueryLike, StorageLike }
export { migrateSettings } from './migrate'

interface StoreOptions {
  storage?: StorageLike | null
  reducedMotionQuery?: MediaQueryLike | null
  webgpu?: boolean
}

type Listener = (settings: Settings, system: SystemPrefs) => void

export function createSettingsStore(opts: StoreOptions = {}) {
  const storage = opts.storage ?? null
  const mq = opts.reducedMotionQuery ?? null
  let settings = loadSettings(storage)
  let system: SystemPrefs = { reducedMotion: mq?.matches ?? false, webgpu: opts.webgpu ?? false }
  const listeners = new Set<Listener>()

  const notify = () => {
    for (const l of [...listeners]) l(settings, system)
  }
  const persist = () => {
    try {
      storage?.setItem(STORAGE_KEY, serializeSettings(settings))
    } catch {
      // quota / private mode: keep working in memory
    }
  }
  const onMq = () => {
    if (!mq || mq.matches === system.reducedMotion) return
    system = { ...system, reducedMotion: mq.matches }
    notify()
  }
  mq?.addEventListener('change', onMq)

  return {
    get: () => settings,
    getSystem: () => system,
    update(patch: DeepPartial<Settings>) {
      settings = mergeSettings(settings, patch)
      persist()
      notify()
    },
    reset() {
      settings = cloneSettings(DEFAULT_SETTINGS)
      try {
        storage?.removeItem(STORAGE_KEY)
      } catch {
        // ignore
      }
      notify()
    },
    setSystem(patch: Partial<SystemPrefs>) {
      system = { ...system, ...patch }
      notify()
    },
    subscribe(l: Listener) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    dispose() {
      mq?.removeEventListener('change', onMq)
      listeners.clear()
    },
  }
}

export type SettingsStore = ReturnType<typeof createSettingsStore>
