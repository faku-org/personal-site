import { describe, expect, test } from 'bun:test'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { BODY_IDS } from '../scene/src/api/contract'
import {
  createAudioState,
  cueForTick,
  radioTarget,
  reduceAudioEvent,
  syncAudioState,
} from '../src/space/audio/cues'
import { equalPowerCurves, planCrossfade, scaleCurve } from '../src/space/audio/crossfade'
import { audioGate, FADE_MS, volumeToGain } from '../src/space/audio/gate'

describe('audio event -> sound mapping', () => {
  test('FTL travel-start spools over the trip, holds cruise, ticks and drops radio', () => {
    const state = { ...createAudioState('tierra', 'focus') }
    const { state: next, cues } = reduceAudioEvent(state, {
      type: 'travel-start',
      from: 'tierra',
      to: 'marte',
      mode: 'ftl',
      durationMs: 6500,
      arrival: false,
    })
    expect(next).toMatchObject({
      body: 'marte',
      traveling: true,
      phase: 'spooling',
      tripMode: 'ftl',
    })
    expect(cues).toEqual([
      { kind: 'radio', body: null },
      { kind: 'tick', variant: 'route' },
      { kind: 'spool', durationMs: 6500 },
      { kind: 'cruise', on: true },
    ])
  })

  test('FTL arrival enters already at cruise (no spool)', () => {
    const { cues, state } = reduceAudioEvent(createAudioState('tierra', 'map'), {
      type: 'travel-start',
      from: 'tierra',
      to: 'sol',
      mode: 'ftl',
      durationMs: 6500,
      arrival: true,
    })
    expect(state.phase).toBe('cruising')
    expect(cues.some((c) => c.kind === 'spool')).toBe(false)
    expect(cues).toContainEqual({ kind: 'cruise', on: true })
    expect(cues).toContainEqual({ kind: 'radio', body: null })
  })

  test('fade/cut travel-start has no FTL layer', () => {
    const { cues, state } = reduceAudioEvent(createAudioState('tierra', 'focus'), {
      type: 'travel-start',
      from: 'tierra',
      to: 'luna',
      mode: 'fade',
      durationMs: 500,
      arrival: false,
    })
    expect(state.phase).toBe('idle')
    expect(
      cues.some((c) => c.kind === 'spool' || c.kind === 'cruise' || c.kind === 'release'),
    ).toBe(false)
    expect(cues).toContainEqual({ kind: 'tick', variant: 'route' })
  })

  test('FTL travel-end releases, stops cruise and fades in the new body radio', () => {
    const started = reduceAudioEvent(createAudioState('tierra', 'focus'), {
      type: 'travel-start',
      from: 'tierra',
      to: 'jupiter',
      mode: 'ftl',
      durationMs: 6500,
      arrival: false,
    })
    const { state, cues } = reduceAudioEvent(started.state, {
      type: 'travel-end',
      at: 'jupiter',
      skipped: false,
    })
    expect(state.traveling).toBe(false)
    expect(state.body).toBe('jupiter')
    expect(cues).toEqual([
      { kind: 'release' },
      { kind: 'cruise', on: false },
      { kind: 'radio', body: 'jupiter' },
    ])
  })

  test('non-FTL travel-end has no release', () => {
    const started = reduceAudioEvent(createAudioState('tierra', 'focus'), {
      type: 'travel-start',
      from: 'tierra',
      to: 'luna',
      mode: 'cut',
      durationMs: 0,
      arrival: false,
    })
    const { cues } = reduceAudioEvent(started.state, {
      type: 'travel-end',
      at: 'luna',
      skipped: true,
    })
    expect(cues).toEqual([{ kind: 'radio', body: 'luna' }])
  })

  test('approach active silences radio until the approach ends', () => {
    let s = createAudioState('saturno', 'focus')
    const a = reduceAudioEvent(s, { type: 'approach', active: true })
    s = a.state
    expect(a.cues).toEqual([{ kind: 'radio', body: null }])
    expect(radioTarget(s)).toBeNull()
    const b = reduceAudioEvent(s, { type: 'approach', active: false })
    expect(b.cues).toEqual([{ kind: 'radio', body: 'saturno' }])
    expect(radioTarget(b.state)).toBe('saturno')
  })

  test('map mode is silent; focus/orbit bring the body radio back', () => {
    const toMap = reduceAudioEvent(createAudioState('marte', 'focus'), {
      type: 'camera',
      mode: 'map',
    })
    expect(toMap.cues).toEqual([{ kind: 'radio', body: null }])
    expect(toMap.state.camera).toBe('map')
    const toOrbit = reduceAudioEvent(toMap.state, { type: 'camera', mode: 'orbit' })
    expect(toOrbit.cues).toEqual([{ kind: 'radio', body: 'marte' }])
    expect(radioTarget(toOrbit.state)).toBe('marte')
  })

  test('camera change while travelling does not start radio', () => {
    const started = reduceAudioEvent(createAudioState('tierra', 'map'), {
      type: 'travel-start',
      from: 'tierra',
      to: 'sol',
      mode: 'ftl',
      durationMs: 4000,
      arrival: false,
    }).state
    const { state, cues } = reduceAudioEvent(started, { type: 'camera', mode: 'focus' })
    expect(radioTarget(state)).toBeNull()
    expect(cues).toEqual([{ kind: 'radio', body: null }])
  })

  test('pick, ready and resolved produce no cues', () => {
    const s = createAudioState('tierra', 'focus')
    expect(reduceAudioEvent(s, { type: 'pick', body: 'marte', circle: null }).cues).toEqual([])
    expect(reduceAudioEvent(s, { type: 'resolved' } as never).cues).toEqual([])
    expect(cueForTick('panel')).toEqual({ kind: 'tick', variant: 'panel' })
  })

  test('sync picks up the controller body/camera when idle', () => {
    const s = syncAudioState(createAudioState('sol', 'map'), {
      body: 'tierra',
      cameraMode: 'focus',
      phase: 'idle',
    })
    expect(radioTarget(s)).toBe('tierra')
    const busy = syncAudioState(createAudioState('sol', 'focus'), {
      body: 'tierra',
      cameraMode: 'focus',
      phase: 'traveling',
    })
    expect(busy.body).toBe('sol')
  })
})

describe('radio crossfade scheduling', () => {
  test('same body needs no crossfade', () => {
    expect(planCrossfade({ from: 'sol', to: 'sol' })).toMatchObject({
      kind: 'none',
      fadeOut: false,
      fadeIn: false,
      stopOldAfterMs: null,
    })
  })

  test('body to body fades both ways over 1.5 s and stops the old source after', () => {
    const p = planCrossfade({ from: 'sol', to: 'tierra' })
    expect(p).toEqual({
      kind: 'fade',
      from: 'sol',
      to: 'tierra',
      durationMs: 1500,
      fadeOut: true,
      fadeIn: true,
      stopOldAfterMs: 1550,
    })
  })

  test('to null fades out only; from null fades in only', () => {
    expect(planCrossfade({ from: 'sol', to: null })).toMatchObject({
      fadeOut: true,
      fadeIn: false,
      stopOldAfterMs: 1550,
    })
    expect(planCrossfade({ from: null, to: 'marte' })).toMatchObject({
      fadeOut: false,
      fadeIn: true,
      stopOldAfterMs: null,
    })
  })

  test('equal-power curves hit 0 and 1 and keep constant power', () => {
    const { in: fadeIn, out: fadeOut } = equalPowerCurves(64)
    expect(fadeIn.length).toBe(64)
    expect(fadeIn[0]).toBeCloseTo(0)
    expect(fadeIn[63]).toBeCloseTo(1)
    expect(fadeOut[0]).toBeCloseTo(1)
    expect(fadeOut[63]! < 1e-6).toBe(true)
    for (let i = 0; i < 64; i++) {
      expect(fadeIn[i]! ** 2 + fadeOut[i]! ** 2).toBeCloseTo(1, 5)
    }
    const scaled = scaleCurve(fadeOut, 0.5)
    expect(scaled[0]).toBeCloseTo(0.5)
    expect(scaled[63]! < 1e-6).toBe(true)
  })
})

describe('settings gating', () => {
  test('default is off and suspended', () => {
    const g = audioGate({ enabled: false, volume: 60 }, { unlocked: true, hidden: false })
    expect(g).toEqual({ active: false, targetGain: 0, suspend: true })
  })

  test('enabled + unlocked + visible lets sound through at the volume gain', () => {
    const g = audioGate({ enabled: true, volume: 60 }, { unlocked: true, hidden: false })
    expect(g.active).toBe(true)
    expect(g.suspend).toBe(false)
    expect(g.targetGain).toBeCloseTo(Math.sqrt(0.6))
  })

  test('never active before the first gesture', () => {
    const g = audioGate({ enabled: true, volume: 100 }, { unlocked: false, hidden: false })
    expect(g.active).toBe(false)
    expect(g.targetGain).toBe(0)
    expect(g.suspend).toBe(true)
  })

  test('hidden tab is silent and suspends regardless of settings', () => {
    const g = audioGate({ enabled: true, volume: 80 }, { unlocked: true, hidden: true })
    expect(g.active).toBe(false)
    expect(g.targetGain).toBe(0)
    expect(g.suspend).toBe(true)
  })

  test('volume clamps to 0..100 and handles NaN', () => {
    expect(volumeToGain(-10)).toBe(0)
    expect(volumeToGain(250)).toBe(1)
    expect(volumeToGain(Number.NaN)).toBe(0)
    expect(FADE_MS).toBe(150)
  })
})

describe('audio assets', () => {
  const root = join(import.meta.dir, '..')

  test('every body has OGG and M4A beds under 300 KB', () => {
    for (const body of BODY_IDS) {
      for (const ext of ['ogg', 'm4a']) {
        const size = statSync(join(root, 'public', 'audio', `${body}.${ext}`)).size
        expect(size).toBeGreaterThan(1000)
        expect(size).toBeLessThanOrEqual(300 * 1024)
      }
    }
  })

  test('credits exist (docs + generated page template)', () => {
    expect(statSync(join(root, 'docs', 'audio-credits.md')).size).toBeGreaterThan(500)
    expect(statSync(join(root, 'vite-plugins', 'audio-credits.html')).size).toBeGreaterThan(500)
  })
})
