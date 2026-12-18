// Settings store: one versioned localStorage key, subscribe/notify, and the
// live system preferences (prefers-reduced-motion, WebGPU availability).
// No framework, no globals: storage and the media query are injectable, so it
// works the same under bun test, Astro SSR (no window) and in a React island
// (wrap `subscribe`/`getSnapshot` with useSyncExternalStore).

import {
  clamp,
  cloneSettings,
  DEFAULT_SETTINGS,
  GLOW_MAX,
  GLOW_MIN,
  isMotionMode,
  isQuality,
  SETTINGS_VERSION,
  type Settings,
  type SystemPrefs,
} from './schema'

export const STORAGE_KEY = `sun-ftl:settings:v${SETTINGS_VERSION}`
export const LEGACY_KEY_V0 = 'sun-ftl:settings' // pre-versioned flat shape

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface MediaQueryLike {
  readonly matches: boolean
  addEventListener(type: 'change', cb: () => void): void
  removeEventListener(type: 'change', cb: () => void): void
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined)

// Old (v0) quality names -> current tiers.
const V0_QUALITY: Record<string, Settings['quality']> = {
  auto: 'auto',
  low: 'baja',
  medium: 'media',
  high: 'alta',
  ultra: 'ultra',
}

// Accepts anything: garbage -> defaults; partial / older shapes -> merged field by field.
export function migrateSettings(raw: unknown): Settings {
  const out = cloneSettings(DEFAULT_SETTINGS)
  if (!isObj(raw)) return out

  const v = num(raw.v)
  const legacy = v === undefined || v < 1 // flat v0 shape: { quality, reducedMotion, sound }
  if (legacy) {
    const q = typeof raw.quality === 'string' ? V0_QUALITY[raw.quality] : undefined
    if (q) out.quality = q
    const rm = bool(raw.reducedMotion)
    if (rm !== undefined) out.motion.mode = rm ? 'reduced' : 'system'
    const snd = bool(raw.sound)
    if (snd !== undefined) out.sound.enabled = snd
    return out
  }

  if (isQuality(raw.quality)) out.quality = raw.quality
  if (isObj(raw.effects)) {
    const g = num(raw.effects.glow)
    if (g !== undefined) out.effects.glow = clamp(Math.round(g), GLOW_MIN, GLOW_MAX)
    const h = bool(raw.effects.haze)
    if (h !== undefined) out.effects.haze = h
    const p = bool(raw.effects.particles)
    if (p !== undefined) out.effects.particles = p
  }
  if (isObj(raw.motion)) {
    if (isMotionMode(raw.motion.mode)) out.motion.mode = raw.motion.mode
    const s = bool(raw.motion.skipTravel)
    if (s !== undefined) out.motion.skipTravel = s
  }
  if (isObj(raw.sound)) {
    const e = bool(raw.sound.enabled)
    if (e !== undefined) out.sound.enabled = e
    const vol = num(raw.sound.volume)
    if (vol !== undefined) out.sound.volume = clamp(Math.round(vol), 0, 100)
  }
  if (isObj(raw.pulsar)) {
    const t = num(raw.pulsar.tempK)
    if (t !== undefined) out.pulsar.tempK = clamp(Math.round(t), 3000, 60000)
    const tx = num(raw.pulsar.axisTiltX)
    if (tx !== undefined) out.pulsar.axisTiltX = clamp(tx, -90, 90)
    const ty = num(raw.pulsar.axisTiltY)
    if (ty !== undefined) out.pulsar.axisTiltY = clamp(ty, -90, 90)
    const sp = num(raw.pulsar.spinPeriod)
    if (sp !== undefined) out.pulsar.spinPeriod = clamp(sp, 0.2, 4)
    const dk = bool(raw.pulsar.disk)
    if (dk !== undefined) out.pulsar.disk = dk
    const di = num(raw.pulsar.diskIntensity)
    if (di !== undefined) out.pulsar.diskIntensity = clamp(Math.round(di), 0, 100)
  }
  const s3 = bool(raw.scene3d)
  if (s3 !== undefined) out.scene3d = s3
  return out
}

export function serializeSettings(s: Settings): string {
  return JSON.stringify({ v: SETTINGS_VERSION, ...s })
}

export function loadSettings(storage: StorageLike | null | undefined): Settings {
  if (!storage) return cloneSettings(DEFAULT_SETTINGS)
  try {
    const cur = storage.getItem(STORAGE_KEY)
    if (cur !== null) return migrateSettings(JSON.parse(cur))
    const old = storage.getItem(LEGACY_KEY_V0)
    if (old !== null) return migrateSettings(JSON.parse(old))
  } catch {
    // corrupt JSON or blocked storage: fall through to defaults
  }
  return cloneSettings(DEFAULT_SETTINGS)
}

export function mergeSettings(base: Settings, patch: DeepPartial<Settings>): Settings {
  // Round-trip through migrateSettings so every write is sanitised the same way as every read.
  const merged = {
    v: SETTINGS_VERSION,
    quality: patch.quality ?? base.quality,
    pulsar: { ...base.pulsar, ...patch.pulsar },
    effects: { ...base.effects, ...patch.effects },
    motion: { ...base.motion, ...patch.motion },
    sound: { ...base.sound, ...patch.sound },
    scene3d: patch.scene3d ?? base.scene3d,
  }
  return migrateSettings(merged)
}

export interface StoreOptions {
  storage?: StorageLike | null
  reducedMotionQuery?: MediaQueryLike | null
  webgpu?: boolean
}

export type Listener = (settings: Settings, system: SystemPrefs) => void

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
