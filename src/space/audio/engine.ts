// Live audio engine: one AudioContext created on the first user gesture, master gain from
// settings, ship layer cues from scene events, and lazily loaded radio beds that crossfade.
import type { BodyId, SceneController, SceneEvent } from '@site/scene/api'
import {
  createAudioState,
  radioTarget,
  reduceAudioEvent,
  syncAudioState,
  type AudioCue,
  type AudioSceneState,
  type TickVariant,
} from './cues'
import { equalPowerCurves, planCrossfade, RADIO_CROSSFADE_MS, scaleCurve } from './crossfade'
import { audioGate, FADE_MS, type SoundSettings } from './gate'
import { RADIO_SEEDS } from './seeds'
import {
  createMasterChain,
  createRadioVoice,
  FADE_SECONDS,
  RADIO_BUS_LEVEL,
  scheduleRelease,
  scheduleSpool,
  scheduleTick,
  startCruise,
  startHum,
  type MasterChain,
  type RadioVoice,
  type RunningVoice,
} from './synth'

const SEEDS: Record<BodyId, number> = RADIO_SEEDS

interface ActiveRadio {
  body: BodyId
  voice: RadioVoice
}

export class AudioEngine {
  private readonly scene: SceneController
  private state: AudioSceneState
  private sound: SoundSettings = { enabled: false, volume: 60 }
  private unlocked = false
  private hidden = false
  private disposed = false

  private ctx: AudioContext | null = null
  private chain: MasterChain | null = null
  private radioBus: GainNode | null = null
  private hum: RunningVoice | null = null
  private cruise: RunningVoice | null = null
  private activeRadio: ActiveRadio | null = null
  private readonly radioCache = new Map<BodyId, AudioBuffer>()
  private readonly loading = new Map<BodyId, Promise<AudioBuffer>>()

  private pendingRadio: BodyId | null = null
  private radioTimer: ReturnType<typeof setTimeout> | null = null
  private radioGen = 0
  private suspendTimer: ReturnType<typeof setTimeout> | null = null
  private audioExt: 'ogg' | 'm4a' | null = null

  constructor(scene: SceneController) {
    this.scene = scene
    this.state = createAudioState(scene.body, scene.cameraMode)
  }

  private gate() {
    return audioGate(this.sound, { unlocked: this.unlocked, hidden: this.hidden })
  }

  /** Called from the first user gesture; never creates a context before one. */
  unlock(): void {
    if (this.unlocked || this.disposed) return
    this.unlocked = true
    if (this.gate().active) {
      this.ensureContext()
      if (this.ctx && this.chain) {
        this.rampMaster(this.gate().targetGain)
        this.sync()
      }
    }
  }

  applySettings(sound: SoundSettings): void {
    const wasEnabled = this.sound.enabled
    this.sound = { enabled: sound.enabled, volume: sound.volume }
    if (!this.unlocked || this.disposed) return
    if (this.gate().active) this.activateOutput(wasEnabled)
    else if (this.ctx) this.fadeOutOutput()
  }

  private activateOutput(wasEnabled: boolean): void {
    this.clearSuspendTimer()
    if (!this.ctx) this.ensureContext()
    if (!this.ctx || !this.chain) return
    if (this.ctx.state === 'suspended' && !this.hidden) void this.ctx.resume()
    this.rampMaster(this.gate().targetGain)
    if (!wasEnabled || !this.activeRadio) this.sync()
  }

  private fadeOutOutput(): void {
    this.rampMaster(0)
    this.clearSuspendTimer()
    this.suspendTimer = setTimeout(() => this.finishSuspend(), FADE_MS + 60)
  }

  private finishSuspend(): void {
    this.suspendTimer = null
    if (this.gate().active || !this.ctx) return
    this.stopRadioNow()
    if (!this.hidden) void this.ctx.suspend().catch(() => {})
  }

  handleEvent(event: SceneEvent): void {
    const { state, cues } = reduceAudioEvent(this.state, event)
    this.state = state
    for (const cue of cues) this.runCue(cue)
  }

  uiTick(variant: TickVariant): void {
    if (!this.ctx || !this.chain || this.disposed) return
    if (!this.gate().active) return
    scheduleTick(this.ctx, this.chain.input, variant, this.ctx.currentTime)
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return
    this.hidden = hidden
    if (!this.ctx) return
    if (hidden) {
      void this.ctx.suspend().catch(() => {})
    } else if (this.gate().active) {
      void this.ctx
        .resume()
        .then(() => {
          if (!this.ctx || this.hidden || !this.gate().active) return
          this.rampMaster(this.gate().targetGain)
          this.schedulePendingRadio()
        })
        .catch(() => {})
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearSuspendTimer()
    if (this.radioTimer) clearTimeout(this.radioTimer)
    this.radioGen++
    try {
      this.hum?.stop()
      this.cruise?.stop()
      this.stopRadioNow()
      if (this.ctx) void this.ctx.close().catch(() => {})
    } catch {
      // ignore teardown errors
    }
    this.ctx = null
    this.chain = null
    this.radioBus = null
  }

  // --- internals ---------------------------------------------------------------------------

  private clearSuspendTimer(): void {
    if (this.suspendTimer) {
      clearTimeout(this.suspendTimer)
      this.suspendTimer = null
    }
  }

  private ensureContext(): void {
    if (this.ctx) return
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      const ctx = new Ctor({ latencyHint: 'interactive' })
      this.ctx = ctx
      this.chain = createMasterChain(ctx)
      this.chain.master.gain.value = 0
      this.radioBus = ctx.createGain()
      this.radioBus.gain.value = RADIO_BUS_LEVEL
      this.radioBus.connect(this.chain.input)
      this.hum = startHum(ctx, this.chain.input, ctx.currentTime)
      if (this.hidden) void ctx.suspend().catch(() => {})
    } catch {
      this.ctx = null
      this.chain = null
    }
  }

  private rampMaster(target: number): void {
    const ctx = this.ctx
    const chain = this.chain
    if (!ctx || !chain) return
    const now = ctx.currentTime
    const g = chain.master.gain
    const current = g.value
    g.cancelScheduledValues(now)
    g.setValueAtTime(current, now)
    g.linearRampToValueAtTime(target, now + FADE_SECONDS)
  }

  private sync(): void {
    if (!this.ctx || this.disposed) return
    this.state = syncAudioState(this.state, this.scene)
    this.queueRadio(radioTarget(this.state))
  }

  private runCue(cue: AudioCue): void {
    switch (cue.kind) {
      case 'radio':
        this.queueRadio(cue.body)
        return
      case 'tick':
        this.uiTick(cue.variant)
        return
      default:
        break
    }
    const ctx = this.ctx
    const chain = this.chain
    if (!ctx || !chain || this.disposed || !this.gate().active) return
    const now = ctx.currentTime
    if (cue.kind === 'spool') {
      scheduleSpool(ctx, chain.input, cue.durationMs, now)
    } else if (cue.kind === 'cruise') {
      if (cue.on) {
        if (!this.cruise) this.cruise = startCruise(ctx, chain.input, now)
      } else {
        this.cruise?.stop(now)
        this.cruise = null
      }
    } else if (cue.kind === 'release') {
      scheduleRelease(ctx, chain.input, now)
    }
  }

  private queueRadio(target: BodyId | null): void {
    this.pendingRadio = target
    if (!this.ctx || this.hidden || !this.gate().active) return
    this.schedulePendingRadio()
  }

  private schedulePendingRadio(): void {
    if (this.radioTimer) clearTimeout(this.radioTimer)
    const ctx = this.ctx
    if (!ctx || this.hidden || !this.gate().active) return
    // Coalesce the synchronous travel-end + approach events into one decision.
    this.radioTimer = setTimeout(() => {
      this.radioTimer = null
      void this.applyRadio(this.pendingRadio)
    }, 0)
  }

  private canPlayRadio(): boolean {
    return !this.disposed && !this.hidden && this.gate().active
  }

  private async applyRadio(target: BodyId | null): Promise<void> {
    const ctx = this.ctx
    const radioBus = this.radioBus
    if (!ctx || !radioBus || !this.canPlayRadio() || target !== this.pendingRadio) return
    const current = this.activeRadio?.body ?? null
    const plan = planCrossfade({ from: current, to: target, durationMs: RADIO_CROSSFADE_MS })
    if (plan.kind === 'none') return
    const gen = ++this.radioGen
    const now = ctx.currentTime
    const fadeSec = plan.durationMs / 1000
    const curves = equalPowerCurves(64)
    if (plan.fadeOut) this.fadeOutRadio(now, fadeSec, curves)
    if (!plan.fadeIn || !target) return
    const buffer = await this.loadRadioBuffer(target)
    if (!buffer || !this.radioStillWanted(gen, target)) return
    this.startRadio(radioBus, target, buffer, curves, fadeSec)
  }

  private fadeOutRadio(
    now: number,
    fadeSec: number,
    curves: ReturnType<typeof equalPowerCurves>,
  ): void {
    const old = this.activeRadio
    if (!old) return
    const g = old.voice.gain.gain
    const startGain = Math.max(0.0001, g.value)
    g.cancelScheduledValues(now)
    g.setValueAtTime(startGain, now)
    g.setValueCurveAtTime(scaleCurve(curves.out, startGain), now, fadeSec)
    old.voice.stop(now + fadeSec + 0.08)
    this.activeRadio = null
  }

  private async loadRadioBuffer(target: BodyId): Promise<AudioBuffer | null> {
    try {
      return await this.loadBuffer(target)
    } catch {
      return null
    }
  }

  private radioStillWanted(gen: number, target: BodyId): boolean {
    return (
      !this.disposed &&
      gen === this.radioGen &&
      target === this.pendingRadio &&
      !this.hidden &&
      this.gate().active &&
      this.activeRadio?.body !== target
    )
  }

  private startRadio(
    radioBus: GainNode,
    target: BodyId,
    buffer: AudioBuffer,
    curves: ReturnType<typeof equalPowerCurves>,
    fadeSec: number,
  ): void {
    const ctx = this.ctx
    if (!ctx) return
    const voice = createRadioVoice(ctx, radioBus, buffer, SEEDS[target])
    const t = ctx.currentTime
    const g = voice.gain.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(0, t)
    g.setValueCurveAtTime(curves.in, t, fadeSec)
    voice.start(t)
    this.activeRadio = { body: target, voice }
  }

  private stopRadioNow(): void {
    this.radioGen++
    if (this.radioTimer) {
      clearTimeout(this.radioTimer)
      this.radioTimer = null
    }
    const ctx = this.ctx
    const old = this.activeRadio
    this.activeRadio = null
    if (!ctx || !old) return
    const now = ctx.currentTime
    const g = old.voice.gain.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(0, now)
    old.voice.stop(now + 0.02)
  }

  private chooseExt(): 'ogg' | 'm4a' {
    if (this.audioExt) return this.audioExt
    let canOgg = ''
    try {
      const probe = new Audio()
      canOgg = probe.canPlayType('audio/ogg; codecs="opus"')
    } catch {
      canOgg = ''
    }
    this.audioExt = canOgg ? 'ogg' : 'm4a'
    return this.audioExt
  }

  private loadBuffer(body: BodyId): Promise<AudioBuffer> {
    const cached = this.radioCache.get(body)
    if (cached) return Promise.resolve(cached)
    const inflight = this.loading.get(body)
    if (inflight) return inflight
    const ctx = this.ctx
    if (!ctx) return Promise.reject(new Error('no audio context'))
    const base = import.meta.env.BASE_URL || '/'
    const url = `${base}audio/${body}.${this.chooseExt()}`
    const p = (async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`radio ${body}: HTTP ${res.status}`)
      const data = await res.arrayBuffer()
      const buffer = await ctx.decodeAudioData(data)
      this.radioCache.set(body, buffer)
      return buffer
    })().finally(() => {
      this.loading.delete(body)
    })
    this.loading.set(body, p)
    return p
  }
}
