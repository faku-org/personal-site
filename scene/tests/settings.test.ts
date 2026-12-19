import { describe, expect, test } from 'bun:test'
import {
  ALTA_CONFIG,
  effectiveEffects,
  pickInitialTier,
  renderConfigFor,
  resolveSettings,
} from '../src/settings/apply'
import {
  BLIND_UP_DWELL_MS,
  DOWN_HOLD_MS,
  initAuto,
  predictedGpuMs,
  rollingMean,
  SETTLE_MS,
  stepAuto,
  UP_DWELL_MS,
  UP_HOLD_MS,
  type AutoState,
} from '../src/settings/auto'
import {
  BASE_ARC_PER_LOOP,
  BASE_CME,
  BASE_FTL,
  cloneSettings,
  DEFAULT_SETTINGS,
  FTL_OFF_SCALE,
  MAX_BLOOM_MIPS,
  MAX_PARTICLE_SCALE,
  TIER_TABLE,
  TIERS,
  type Settings,
  type SystemPrefs,
} from '../src/settings/schema'
import {
  createSettingsStore,
  LEGACY_KEY_V0,
  migrateSettings,
  STORAGE_KEY,
  type MediaQueryLike,
  type StorageLike,
} from '../src/settings/store'

class MemStorage implements StorageLike {
  data = new Map<string, string>()
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.data.set(k, v)
  }
  removeItem(k: string) {
    this.data.delete(k)
  }
}

class FakeMq implements MediaQueryLike {
  matches: boolean
  cbs = new Set<() => void>()
  constructor(m: boolean) {
    this.matches = m
  }
  addEventListener(_t: 'change', cb: () => void) {
    this.cbs.add(cb)
  }
  removeEventListener(_t: 'change', cb: () => void) {
    this.cbs.delete(cb)
  }
  flip(m: boolean) {
    this.matches = m
    for (const cb of [...this.cbs]) cb()
  }
}

const SYS: SystemPrefs = { reducedMotion: false, webgpu: true }

describe('schema', () => {
  test('defaults', () => {
    expect(DEFAULT_SETTINGS.quality).toBe('auto')
    expect(DEFAULT_SETTINGS.effects).toEqual({ glow: null, haze: null, particles: null })
    expect(DEFAULT_SETTINGS.motion).toEqual({ mode: 'system', skipTravel: false })
    expect(DEFAULT_SETTINGS.sound.enabled).toBe(false)
    expect(DEFAULT_SETTINGS.scene3d).toBe(true)
  })

  test('tier table is monotonic in cost and quality', () => {
    for (let i = 1; i < TIERS.length; i++) {
      const lo = TIER_TABLE[TIERS[i - 1]!]
      const hi = TIER_TABLE[TIERS[i]!]
      expect(hi.cost).toBeGreaterThan(lo.cost)
      expect(hi.bloomMips).toBeGreaterThanOrEqual(lo.bloomMips)
      expect(hi.particleScale).toBeGreaterThan(lo.particleScale)
      expect(hi.coronaSteps).toBeGreaterThan(lo.coronaSteps)
      expect(hi.atmoView * hi.atmoLight).toBeGreaterThan(lo.atmoView * lo.atmoLight)
      expect(hi.dprCap).toBeGreaterThanOrEqual(lo.dprCap)
    }
    expect(TIER_TABLE.baja.haze).toBe(false)
    expect(TIER_TABLE.ultra.bloomMips).toBe(MAX_BLOOM_MIPS)
    expect(TIER_TABLE.ultra.particleScale).toBe(MAX_PARTICLE_SCALE)
  })
})

describe('apply: tier mapping', () => {
  test('alta reproduces the art-directed constants', () => {
    expect(ALTA_CONFIG).toEqual({
      dprCap: 2,
      bloomMips: 7,
      bloomGain: 1,
      veilGain: 1,
      hazeStrength: 1,
      particles: true,
      arcPerLoop: BASE_ARC_PER_LOOP,
      cmeCount: BASE_CME,
      ftlStars: BASE_FTL,
      coronaSteps: 14,
      atmoViewSteps: 16,
      atmoLightSteps: 6,
      exposure: 1,
      fxaa: true,
      ftlRing: true,
      ftlBlurHalf: false,
      motion: true,
    })
  })

  test('baja is genuinely lighter than ultra on every axis', () => {
    const lo = renderConfigFor('baja')
    const hi = renderConfigFor('ultra')
    expect(lo.hazeStrength).toBe(0)
    expect(lo.arcPerLoop).toBe(600)
    expect(lo.cmeCount).toBe(10000)
    expect(lo.ftlStars).toBe(2500)
    expect(hi.arcPerLoop).toBe(3600)
    expect(hi.cmeCount).toBe(60000)
    expect(hi.ftlStars).toBe(15000)
    expect(lo.coronaSteps).toBeLessThan(hi.coronaSteps)
    expect(lo.atmoViewSteps * lo.atmoLightSteps).toBeLessThan(hi.atmoViewSteps * hi.atmoLightSteps)
    expect(lo.ftlRing).toBe(false)
    expect(lo.ftlBlurHalf).toBe(true)
    expect(hi.ftlRing).toBe(true)
    expect(hi.ftlBlurHalf).toBe(false)
  })

  test('effects follow the tier unless overridden', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    expect(effectiveEffects(s, 'baja')).toEqual({ glow: 100, haze: false, particles: true })
    expect(effectiveEffects(s, 'alta')).toEqual({ glow: 100, haze: true, particles: true })
    s.effects.haze = true
    s.effects.glow = 150
    expect(effectiveEffects(s, 'baja')).toEqual({ glow: 150, haze: true, particles: true })
  })

  test('overrides reach the render config; particles off keeps a few FTL stars', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    s.effects = { glow: 50, haze: false, particles: false }
    const r = resolveSettings(s, SYS, 'alta')
    expect(r.render.bloomGain).toBe(0.5)
    expect(r.render.veilGain).toBe(0.5)
    expect(r.render.hazeStrength).toBe(0)
    expect(r.render.particles).toBe(false)
    expect(r.render.ftlStars).toBe(Math.round(BASE_FTL * FTL_OFF_SCALE))
  })

  test('glow is clamped to 0..150', () => {
    expect(renderConfigFor('alta', { glow: 999 }).bloomGain).toBe(1.5)
    expect(renderConfigFor('alta', { glow: -5 }).bloomGain).toBe(0)
  })

  test('auto uses the supplied tier, manual wins', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    expect(resolveSettings(s, SYS, 'media').tier).toBe('media')
    expect(resolveSettings(s, SYS, 'media').auto).toBe(true)
    s.quality = 'ultra'
    const r = resolveSettings(s, SYS, 'media')
    expect(r.tier).toBe('ultra')
    expect(r.auto).toBe(false)
  })

  test('exposure multiplier is passed through', () => {
    expect(resolveSettings(DEFAULT_SETTINGS as Settings, SYS, 'alta', 2).render.exposure).toBe(2)
  })
})

describe('apply: motion + scene', () => {
  test('system follows prefers-reduced-motion; explicit modes ignore it', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    expect(resolveSettings(s, { reducedMotion: false, webgpu: true }, 'alta').motion).toBe('full')
    expect(resolveSettings(s, { reducedMotion: true, webgpu: true }, 'alta').motion).toBe('reduced')
    s.motion.mode = 'full'
    expect(resolveSettings(s, { reducedMotion: true, webgpu: true }, 'alta').motion).toBe('full')
    s.motion.mode = 'reduced'
    expect(resolveSettings(s, { reducedMotion: false, webgpu: true }, 'alta').motion).toBe(
      'reduced',
    )
  })

  test('reduced motion implies skipping travel', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    expect(resolveSettings(s, SYS, 'alta').skipTravel).toBe(false)
    s.motion.skipTravel = true
    expect(resolveSettings(s, SYS, 'alta').skipTravel).toBe(true)
    s.motion.skipTravel = false
    expect(resolveSettings(s, { reducedMotion: true, webgpu: true }, 'alta').skipTravel).toBe(true)
  })

  test('3D scene is forced off without WebGPU, with a reason', () => {
    const s = cloneSettings(DEFAULT_SETTINGS)
    const r = resolveSettings(s, { reducedMotion: false, webgpu: false }, 'alta')
    expect(r.sceneEnabled).toBe(false)
    expect(r.sceneBlockedReason).toBe('no-webgpu')
    s.scene3d = false
    const off = resolveSettings(s, SYS, 'alta')
    expect(off.sceneEnabled).toBe(false)
    expect(off.sceneBlockedReason).toBeNull()
  })
})

describe('apply: initial tier from the adapter', () => {
  test('discrete desktop GPUs start at alta, never ultra', () => {
    expect(
      pickInitialTier({
        vendor: 'nvidia',
        architecture: 'blackwell',
        description: 'NVIDIA GeForce RTX 5070',
      }),
    ).toBe('alta')
    expect(pickInitialTier({ vendor: 'amd', architecture: 'rdna-3' })).toBe('alta')
  })
  test('fallback adapter and phones start low', () => {
    expect(pickInitialTier({ isFallback: true, vendor: 'nvidia' })).toBe('baja')
    expect(
      pickInitialTier({ vendor: 'qualcomm', architecture: 'adreno-7xx', coarsePointer: true }),
    ).toBe('baja')
    expect(
      pickInitialTier({ vendor: 'arm', architecture: 'mali-g710', coarsePointer: false }),
    ).toBe('media')
  })
  test('integrated intel is media, intel arc alta, unknown is media', () => {
    expect(pickInitialTier({ vendor: 'intel', architecture: 'gen-12lp' })).toBe('media')
    expect(
      pickInitialTier({ vendor: 'intel', architecture: 'xe-hpg', description: 'Intel Arc A750' }),
    ).toBe('alta')
    expect(pickInitialTier({})).toBe('media')
  })
})

describe('store: persistence and migration', () => {
  test('fresh store returns defaults and does not write', () => {
    const st = new MemStorage()
    const store = createSettingsStore({ storage: st })
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
    expect(st.data.size).toBe(0)
  })

  test('update persists under one versioned key and round-trips', () => {
    const st = new MemStorage()
    const a = createSettingsStore({ storage: st })
    a.update({
      quality: 'baja',
      effects: { glow: 80 },
      motion: { skipTravel: true },
      sound: { enabled: true, volume: 30 },
    })
    expect([...st.data.keys()]).toEqual([STORAGE_KEY])
    expect(STORAGE_KEY).toMatch(/:v1$/)
    const b = createSettingsStore({ storage: st })
    expect(b.get().quality).toBe('baja')
    expect(b.get().effects.glow).toBe(80)
    expect(b.get().effects.haze).toBeNull()
    expect(b.get().motion.skipTravel).toBe(true)
    expect(b.get().sound).toEqual({ enabled: true, volume: 30 })
  })

  test('setting an override back to null follows the tier again', () => {
    const store = createSettingsStore({ storage: new MemStorage() })
    store.update({ effects: { haze: true } })
    expect(store.get().effects.haze).toBe(true)
    store.update({ effects: { haze: null } })
    expect(store.get().effects.haze).toBeNull()
  })

  test('reset restores defaults and clears storage', () => {
    const st = new MemStorage()
    const store = createSettingsStore({ storage: st })
    store.update({ quality: 'ultra', scene3d: false })
    store.reset()
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
    expect(st.data.has(STORAGE_KEY)).toBe(false)
  })

  test('garbage, wrong types and unknown future fields fall back safely', () => {
    for (const raw of [null, undefined, 42, 'x', [], {}, { v: 1, quality: 'turbo' }]) {
      expect(migrateSettings(raw)).toEqual(DEFAULT_SETTINGS)
    }
    const m = migrateSettings({
      v: 99,
      quality: 'alta',
      effects: { glow: 9999, haze: 'yes', particles: false, future: 1 },
      motion: { mode: 'weird', skipTravel: true },
      sound: { enabled: true, volume: -20 },
      scene3d: 'no',
      somethingNew: { a: 1 },
    })
    expect(m.quality).toBe('alta')
    expect(m.effects).toEqual({ glow: 150, haze: null, particles: false })
    expect(m.motion).toEqual({ mode: 'system', skipTravel: true })
    expect(m.sound).toEqual({ enabled: true, volume: 0 })
    expect(m.scene3d).toBe(true)
  })

  test('migrates the v0 flat shape from the legacy key', () => {
    const st = new MemStorage()
    st.setItem(LEGACY_KEY_V0, JSON.stringify({ quality: 'high', reducedMotion: true, sound: true }))
    const s = createSettingsStore({ storage: st }).get()
    expect(s.quality).toBe('alta')
    expect(s.motion.mode).toBe('reduced')
    expect(s.sound.enabled).toBe(true)
    expect(s.scene3d).toBe(true)
    // unknown v0 quality name -> default
    expect(migrateSettings({ quality: 'ludicrous' }).quality).toBe('auto')
  })

  test('current key wins over the legacy key; corrupt JSON -> defaults', () => {
    const st = new MemStorage()
    st.setItem(LEGACY_KEY_V0, JSON.stringify({ quality: 'low' }))
    st.setItem(STORAGE_KEY, JSON.stringify({ v: 1, quality: 'media' }))
    expect(createSettingsStore({ storage: st }).get().quality).toBe('media')
    st.setItem(STORAGE_KEY, '{not json')
    expect(createSettingsStore({ storage: st }).get()).toEqual(DEFAULT_SETTINGS)
  })

  test('works with no storage (SSR) and with a throwing storage', () => {
    const store = createSettingsStore({})
    store.update({ quality: 'alta' })
    expect(store.get().quality).toBe('alta')
    const bad: StorageLike = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('quota')
      },
      removeItem() {
        throw new Error('blocked')
      },
    }
    const s2 = createSettingsStore({ storage: bad })
    s2.update({ quality: 'baja' })
    expect(s2.get().quality).toBe('baja')
    s2.reset()
    expect(s2.get()).toEqual(DEFAULT_SETTINGS)
  })

  test('subscribe/notify and unsubscribe', () => {
    const store = createSettingsStore({ storage: new MemStorage() })
    const seen: string[] = []
    const off = store.subscribe((s) => seen.push(s.quality))
    store.update({ quality: 'baja' })
    store.update({ quality: 'ultra' })
    off()
    store.update({ quality: 'media' })
    expect(seen).toEqual(['baja', 'ultra'])
  })
})

describe('store: system preferences merge', () => {
  test('reduced-motion is read at start and follows the query live', () => {
    const mq = new FakeMq(false)
    const store = createSettingsStore({
      storage: new MemStorage(),
      reducedMotionQuery: mq,
      webgpu: true,
    })
    const resolved = () => resolveSettings(store.get(), store.getSystem(), 'alta')
    expect(resolved().motion).toBe('full')
    let calls = 0
    store.subscribe(() => calls++)
    mq.flip(true)
    expect(calls).toBe(1)
    expect(resolved().motion).toBe('reduced')
    // an explicit "Completo" overrides the system
    store.update({ motion: { mode: 'full' } })
    expect(resolved().motion).toBe('full')
    // flipping to the same value does not notify
    const before = calls
    mq.flip(true)
    expect(calls).toBe(before)
    mq.flip(false)
    store.update({ motion: { mode: 'system' } })
    expect(resolved().motion).toBe('full')
  })

  test('webgpu flag is part of the system prefs and can be updated', () => {
    const store = createSettingsStore({ storage: new MemStorage(), webgpu: true })
    expect(resolveSettings(store.get(), store.getSystem(), 'alta').sceneEnabled).toBe(true)
    store.setSystem({ webgpu: false })
    expect(resolveSettings(store.get(), store.getSystem(), 'alta').sceneEnabled).toBe(false)
  })

  test('dispose detaches the media query listener', () => {
    const mq = new FakeMq(false)
    const store = createSettingsStore({ reducedMotionQuery: mq })
    expect(mq.cbs.size).toBe(1)
    store.dispose()
    expect(mq.cbs.size).toBe(0)
  })
})

// --- Auto quality (pure) -------------------------------------------------------

const S = 1000
// Drives the state machine with a constant frame/gpu time every 250 ms.
function run(state: AutoState, from: number, ms: number, frameMs: number, gpuMs?: number) {
  let s = state
  let t = from
  const end = from + ms
  while (t < end) {
    t += 250
    s = stepAuto(s, { now: t, frameMs, gpuMs })
  }
  return { s, t }
}

describe('auto quality', () => {
  test('stays put at a healthy frame time', () => {
    const s0 = initAuto('alta', 0)
    const { s } = run(s0, 0, 60 * S, 16.7, 8)
    expect(s.tier).toBe('alta')
  })

  test('drops one tier only after the frame time stays > 18 ms for 3 s', () => {
    const s0 = initAuto('alta', 0)
    // 2.5 s over after the settle window: not yet
    const a = run(s0, SETTLE_MS, 2500, 22)
    expect(a.s.tier).toBe('alta')
    // a good sample resets the timer
    const reset = stepAuto(a.s, { now: a.t + 250, frameMs: 16 })
    expect(reset.overSince).toBeNull()
    // 3 s continuous -> one step down
    const b = run(reset, a.t + 250, DOWN_HOLD_MS + 250, 22)
    expect(b.s.tier).toBe('media')
  })

  test('keeps stepping down while slow, one tier per 3 s, and bottoms out', () => {
    let s = initAuto('ultra', 0)
    let t = 0
    const seen: string[] = [s.tier]
    for (let i = 0; i < 80; i++) {
      t += 250
      s = stepAuto(s, { now: t, frameMs: 40 })
      if (seen[seen.length - 1] !== s.tier) seen.push(s.tier)
    }
    expect(seen).toEqual(['ultra', 'alta', 'media', 'baja'])
    expect(s.tier).toBe('baja')
  })

  test('ignores samples during the settle window after a change', () => {
    const s0 = initAuto('alta', 0)
    const r = stepAuto(s0, { now: SETTLE_MS - 1, frameMs: 100 })
    expect(r).toBe(s0)
  })

  test('never climbs above the adapter-picked ceiling', () => {
    let s = initAuto('alta', 0)
    ;({ s } = run(s, 0, 6 * S, 30)) // forced down to media
    expect(s.tier).toBe('media')
    const t0 = s.lastChange
    ;({ s } = run(s, t0, 90 * S, 12, 2)) // plenty of headroom
    expect(s.tier).toBe('alta')
    ;({ s } = run(s, s.lastChange, 120 * S, 8, 1))
    expect(s.tier).toBe('alta') // ceiling, never ultra
  })

  test('goes back up only with predicted headroom, after the dwell and the hold', () => {
    let s = initAuto('alta', 0)
    ;({ s } = run(s, 0, 6 * S, 30))
    expect(s.tier).toBe('media')
    const t0 = s.lastChange
    // before the dwell nothing happens even with huge headroom
    const early = run(s, t0, UP_DWELL_MS - 500, 10, 1)
    expect(early.s.tier).toBe('media')
    // prediction too high (gpu 9 ms at media -> 13.8 at alta): no upgrade
    const tight = run(s, t0, 60 * S, 16.7, 9)
    expect(tight.s.tier).toBe('media')
    // enough headroom: upgrade after dwell + hold
    const ok = run(s, t0, UP_DWELL_MS + UP_HOLD_MS + 1000, 16.7, 4)
    expect(ok.s.tier).toBe('alta')
    expect(ok.s.lastWasUp).toBe(true)
  })

  test('hysteresis: an upgrade that does not hold is never retried', () => {
    let s = initAuto('alta', 0)
    ;({ s } = run(s, 0, 6 * S, 30))
    ;({ s } = run(s, s.lastChange, UP_DWELL_MS + UP_HOLD_MS + 1000, 16.7, 4))
    expect(s.tier).toBe('alta')
    // now alta is slow -> back down, ceiling drops to media
    ;({ s } = run(s, s.lastChange, 6 * S, 30, 12))
    expect(s.tier).toBe('media')
    expect(s.ceiling).toBe('media')
    // even with endless headroom, it stays at media
    const r = run(s, s.lastChange, 10 * 60 * S, 12, 1)
    expect(r.s.tier).toBe('media')
  })

  test('a normal downgrade (not after an upgrade) keeps the ceiling', () => {
    let s = initAuto('alta', 0)
    ;({ s } = run(s, 0, 6 * S, 30))
    expect(s.ceiling).toBe('alta')
  })

  test('no oscillation over a long noisy run around the threshold', () => {
    let s = initAuto('alta', 0)
    let t = 0
    let changes = 0
    for (let i = 0; i < 4 * 60 * 20; i++) {
      t += 250
      const frameMs = i % 6 < 3 ? 19 : 15 // averages out near threshold, never > 3 s continuous
      const next = stepAuto(s, { now: t, frameMs, gpuMs: 7 })
      if (next.tier !== s.tier) changes++
      s = next
    }
    expect(changes).toBe(0)
  })

  test('without GPU timing the upgrade is blind and only after a long dwell', () => {
    let s = initAuto('alta', 0)
    ;({ s } = run(s, 0, 6 * S, 30))
    const t0 = s.lastChange
    const early = run(s, t0, BLIND_UP_DWELL_MS - 1000, 16.6)
    expect(early.s.tier).toBe('media')
    const late = run(s, t0, BLIND_UP_DWELL_MS + 1000, 16.6)
    expect(late.s.tier).toBe('alta')
  })

  test('predicted GPU time scales by the tier cost ratio', () => {
    expect(predictedGpuMs(5, 'alta', 'alta')).toBe(5)
    expect(predictedGpuMs(5, 'baja', 'alta')).toBeCloseTo(
      (5 * TIER_TABLE.alta.cost) / TIER_TABLE.baja.cost,
    )
  })

  test('rollingMean', () => {
    expect(rollingMean([])).toBe(0)
    expect(rollingMean([10, 20, 30], 2)).toBe(25)
  })
})

describe('pulsar settings', () => {
  test('defaults: azul 54000 K, disk on at 40 %', () => {
    expect(DEFAULT_SETTINGS.pulsar.tempK).toBe(54000)
    expect(DEFAULT_SETTINGS.pulsar.disk).toBe(true)
    expect(DEFAULT_SETTINGS.pulsar.diskIntensity).toBe(40)
    expect(DEFAULT_SETTINGS.pulsar.spinPeriod).toBe(1.25)
  })

  test('migration clamps pulsar values and keeps valid ones', () => {
    const m = migrateSettings({
      v: 1,
      pulsar: {
        tempK: 999999,
        axisTiltX: -200,
        axisTiltY: 45,
        spinPeriod: 0.01,
        disk: false,
        diskIntensity: 250,
      },
    })
    expect(m.pulsar.tempK).toBe(60000)
    expect(m.pulsar.axisTiltX).toBe(-90)
    expect(m.pulsar.axisTiltY).toBe(45)
    expect(m.pulsar.spinPeriod).toBe(0.2)
    expect(m.pulsar.disk).toBe(false)
    expect(m.pulsar.diskIntensity).toBe(100)
    const ok = migrateSettings({ v: 1, pulsar: { tempK: 5800, diskIntensity: 55 } })
    expect(ok.pulsar.tempK).toBe(5800)
    expect(ok.pulsar.diskIntensity).toBe(55)
    expect(ok.pulsar.disk).toBe(true) // untouched field keeps default
  })

  test('store round-trips pulsar settings through storage', () => {
    const storage = new MemStorage()
    const store = createSettingsStore({ storage })
    store.update({ pulsar: { tempK: 10000, axisTiltX: -30, disk: false } })
    const again = createSettingsStore({ storage })
    expect(again.get().pulsar.tempK).toBe(10000)
    expect(again.get().pulsar.axisTiltX).toBe(-30)
    expect(again.get().pulsar.disk).toBe(false)
    expect(again.get().pulsar.diskIntensity).toBe(40)
  })

  test('cloneSettings deep-copies pulsar', () => {
    const c = cloneSettings(DEFAULT_SETTINGS)
    c.pulsar.tempK = 3200
    expect(DEFAULT_SETTINGS.pulsar.tempK).toBe(54000)
  })
})
