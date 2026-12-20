// Stored-shape migration and validation: garbage -> defaults, partial / older shapes -> merged
// field by field, every write sanitised the same way as every read.

import type { MotionMode, QualityChoice } from './tiers'
import { QUALITY_CHOICES } from './tiers'
import { clamp } from './budgets'
import { GLOW_MAX, GLOW_MIN } from './tier-table'
import { cloneSettings, DEFAULT_SETTINGS, SETTINGS_VERSION, type Settings } from './settings-core'
import { LEGACY_KEY_V0, STORAGE_KEY } from './keys'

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

const isQuality = (v: unknown): v is QualityChoice =>
  typeof v === 'string' && (QUALITY_CHOICES as readonly string[]).includes(v)
const MOTION_MODES: readonly MotionMode[] = ['system', 'full', 'reduced']
const isMotionMode = (v: unknown): v is MotionMode =>
  typeof v === 'string' && (MOTION_MODES as readonly string[]).includes(v)

// Old (v0) quality names -> current tiers.
const V0_QUALITY: Record<string, Settings['quality']> = {
  auto: 'auto',
  low: 'baja',
  medium: 'media',
  high: 'alta',
  ultra: 'ultra',
}

function applyLegacy(raw: Record<string, unknown>, out: Settings) {
  const q = typeof raw.quality === 'string' ? V0_QUALITY[raw.quality] : undefined
  if (q) out.quality = q
  const rm = bool(raw.reducedMotion)
  if (rm !== undefined) out.motion.mode = rm ? 'reduced' : 'system'
  const snd = bool(raw.sound)
  if (snd !== undefined) out.sound.enabled = snd
}

function applyEffects(raw: Record<string, unknown>, out: Settings) {
  if (!isObj(raw.effects)) return
  const g = num(raw.effects.glow)
  if (g !== undefined) out.effects.glow = clamp(Math.round(g), GLOW_MIN, GLOW_MAX)
  const h = bool(raw.effects.haze)
  if (h !== undefined) out.effects.haze = h
  const p = bool(raw.effects.particles)
  if (p !== undefined) out.effects.particles = p
}

function applyMotion(raw: Record<string, unknown>, out: Settings) {
  if (!isObj(raw.motion)) return
  if (isMotionMode(raw.motion.mode)) out.motion.mode = raw.motion.mode
  const s = bool(raw.motion.skipTravel)
  if (s !== undefined) out.motion.skipTravel = s
}

function applySound(raw: Record<string, unknown>, out: Settings) {
  if (!isObj(raw.sound)) return
  const e = bool(raw.sound.enabled)
  if (e !== undefined) out.sound.enabled = e
  const vol = num(raw.sound.volume)
  if (vol !== undefined) out.sound.volume = clamp(Math.round(vol), 0, 100)
}

function applyPulsar(raw: Record<string, unknown>, out: Settings) {
  if (!isObj(raw.pulsar)) return
  const p = raw.pulsar
  const t = num(p.tempK)
  if (t !== undefined) out.pulsar.tempK = clamp(Math.round(t), 3000, 60000)
  const tx = num(p.axisTiltX)
  if (tx !== undefined) out.pulsar.axisTiltX = clamp(tx, -90, 90)
  const ty = num(p.axisTiltY)
  if (ty !== undefined) out.pulsar.axisTiltY = clamp(ty, -90, 90)
  const sp = num(p.spinPeriod)
  if (sp !== undefined) out.pulsar.spinPeriod = clamp(sp, 0.2, 4)
  const dk = bool(p.disk)
  if (dk !== undefined) out.pulsar.disk = dk
  const di = num(p.diskIntensity)
  if (di !== undefined) out.pulsar.diskIntensity = clamp(Math.round(di), 0, 100)
}

// Accepts anything: garbage -> defaults; partial / older shapes -> merged field by field.
export function migrateSettings(raw: unknown): Settings {
  const out = cloneSettings(DEFAULT_SETTINGS)
  if (!isObj(raw)) return out
  const v = num(raw.v)
  const legacy = v === undefined || v < 1 // flat v0 shape: { quality, reducedMotion, sound }
  if (legacy) {
    applyLegacy(raw, out)
    return out
  }
  if (isQuality(raw.quality)) out.quality = raw.quality
  applyEffects(raw, out)
  applyMotion(raw, out)
  applySound(raw, out)
  applyPulsar(raw, out)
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
