// "Ajustes" dialog. Plain DOM, native controls, no dependency on the renderer:
// it reads/writes the settings store and asks the host for what is in effect.
// Dialog semantics are explicit (role=dialog, aria-modal, labelled, focus trap,
// Esc, focus returns to the opener) so the same markup ports to a React island.

import {
  GLOW_MAX,
  GLOW_MIN,
  TIER_TABLE,
  type MotionMode,
  type QualityChoice,
  type Settings,
} from '../settings/schema'
import type { Resolved } from '../settings/apply'
import type { SettingsStore } from '../settings/store'
import {
  checkbox,
  h,
  MOTION_OPTIONS,
  nid,
  QUALITY_OPTIONS,
  radioGroup,
  range,
  type RangeControl,
} from './settings-fields'

export interface DebugControls {
  getExposureEv(): number
  setExposureEv(ev: number): void
}

export interface PanelOptions {
  store: SettingsStore
  resolved: () => Resolved
  opener: HTMLElement
  host: HTMLElement // where the dialog is appended
  inertTargets: HTMLElement[] // made inert while open
  debug?: DebugControls
}

interface QualityControls {
  inputs: Map<QualityChoice, HTMLInputElement>
}

interface MotionControls {
  inputs: Map<MotionMode, HTMLInputElement>
  note: HTMLElement
  skip: ReturnType<typeof checkbox>
}

interface EffectControls {
  glow: RangeControl
  haze: ReturnType<typeof checkbox>
  particles: ReturnType<typeof checkbox>
}

interface SoundControls {
  on: ReturnType<typeof checkbox>
  volume: RangeControl
}

interface SceneControls {
  inputs: Map<'on' | 'off', HTMLInputElement>
  note: HTMLElement
}

interface PulsarControls {
  temp: RangeControl
  tiltX: RangeControl
  tiltY: RangeControl
  period: RangeControl
  disk: ReturnType<typeof checkbox>
  diskI: RangeControl
}

interface PanelRefs {
  store: SettingsStore
  resolved: () => Resolved
  debug?: DebugControls
  quality: QualityControls
  qualityNote: HTMLElement
  effects: EffectControls
  motion: MotionControls
  sound: SoundControls
  scene: SceneControls
  pulsar: PulsarControls
  exp?: RangeControl
  dialog: HTMLElement
  root: HTMLElement
}

function buildQuality(store: SettingsStore) {
  const group = radioGroup<QualityChoice>('quality', 'Calidad', QUALITY_OPTIONS, (v) =>
    store.update({ quality: v }),
  )
  const note = h('p', { class: 'note', id: 'quality-note', 'aria-live': 'polite' })
  group.el.append(note)
  return { el: group.el, inputs: group.inputs, note }
}

function buildEffects(store: SettingsStore) {
  const effects = h('fieldset', { class: 'group' }, h('legend', { text: 'Efectos' }))
  const glow = range(
    'Resplandor',
    { min: GLOW_MIN, max: GLOW_MAX, step: 5 },
    (v) => `${v} %`,
    (v) => `${v} por ciento`,
    (v) => store.update({ effects: { glow: v } }),
  )
  const haze = checkbox('Distorsión de calor', (v) => store.update({ effects: { haze: v } }))
  const particles = checkbox('Partículas', (v) => store.update({ effects: { particles: v } }))
  effects.append(glow.el, haze.el, particles.el)
  return { el: effects, glow, haze, particles }
}

function buildMotion(store: SettingsStore) {
  const group = radioGroup<MotionMode>('motion', 'Movimiento', MOTION_OPTIONS, (v) =>
    store.update({ motion: { mode: v } }),
  )
  const note = h('p', { class: 'note', id: 'motion-note', 'aria-live': 'polite' })
  const skip = checkbox('Saltar los viajes', (v) => store.update({ motion: { skipTravel: v } }))
  group.el.append(note, skip.el)
  return { el: group.el, inputs: group.inputs, note, skip }
}

function buildSound(store: SettingsStore) {
  const sound = h('fieldset', { class: 'group' }, h('legend', { text: 'Sonido' }))
  const on = checkbox('Encendido', (v) => store.update({ sound: { enabled: v } }))
  const volume = range(
    'Volumen',
    { min: 0, max: 100, step: 5 },
    (v) => `${v} %`,
    (v) => `${v} por ciento`,
    (v) => store.update({ sound: { volume: v } }),
  )
  sound.append(
    on.el,
    volume.el,
    h('p', { class: 'note', text: 'Todavía no hay sonido: solo se guarda la preferencia.' }),
  )
  return { el: sound, on, volume }
}

function buildScene(store: SettingsStore) {
  const group = radioGroup<'on' | 'off'>(
    'scene3d',
    'Escena 3D',
    [
      { value: 'on', label: 'Activada' },
      { value: 'off', label: 'Desactivada' },
    ],
    (v) => store.update({ scene3d: v === 'on' }),
  )
  const note = h('p', { class: 'note', id: 'scene-note' })
  group.el.append(note)
  group.el.setAttribute('aria-describedby', 'scene-note')
  return { el: group.el, inputs: group.inputs, note }
}

function presetButton(label: string, k: number, store: SettingsStore, temp: RangeControl) {
  const b = h('button', { type: 'button', text: label })
  b.addEventListener('click', () => {
    store.update({ pulsar: { tempK: k } })
    temp.set(k)
  })
  return b
}

function buildPulsar(store: SettingsStore) {
  const pulsar = h(
    'fieldset',
    { class: 'group', id: 'pulsar-group' },
    h('legend', { text: 'Púlsar' }),
  )
  const temp = range(
    'Temperatura',
    { min: 3000, max: 60000, step: 500 },
    (v) => `${Math.round(v)} K`,
    (v) => `${Math.round(v)} kelvin`,
    (v) => store.update({ pulsar: { tempK: Math.round(v) } }),
  )
  const presets = h(
    'div',
    { class: 'choices' },
    presetButton('Azul', 54000, store, temp),
    presetButton('Blanco', 10000, store, temp),
    presetButton('Dorado', 5800, store, temp),
    presetButton('Rojo', 3200, store, temp),
  )
  const tiltX = range(
    'Eje X',
    { min: -90, max: 90, step: 1 },
    (v) => `${Math.round(v)}°`,
    (v) => `${Math.round(v)} grados`,
    (v) => store.update({ pulsar: { axisTiltX: v } }),
  )
  const tiltY = range(
    'Eje Y',
    { min: -90, max: 90, step: 1 },
    (v) => `${Math.round(v)}°`,
    (v) => `${Math.round(v)} grados`,
    (v) => store.update({ pulsar: { axisTiltY: v } }),
  )
  const period = range(
    'Periodo de rotación',
    { min: 0.2, max: 4, step: 0.05 },
    (v) => `${v.toFixed(2)} s`,
    (v) => `${v.toFixed(2)} segundos por vuelta`,
    (v) => store.update({ pulsar: { spinPeriod: v } }),
  )
  const disk = checkbox('Disco de acreción', (v) => store.update({ pulsar: { disk: v } }))
  const diskI = range(
    'Intensidad del disco',
    { min: 0, max: 100, step: 5 },
    (v) => `${v} %`,
    (v) => `${v} por ciento`,
    (v) => store.update({ pulsar: { diskIntensity: v } }),
  )
  pulsar.append(temp.el, presets, tiltX.el, tiltY.el, period.el, disk.el, diskI.el)
  return { el: pulsar, temp, tiltX, tiltY, period, disk, diskI }
}

function buildDebug(debug?: DebugControls) {
  if (!debug) return {}
  const exp = range(
    'Exposición',
    { min: -2, max: 2, step: 0.25 },
    (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`,
    (v) => `${v.toFixed(2)} pasos de exposición`,
    (v) => debug.setExposureEv(v),
  )
  const el = h(
    'fieldset',
    { class: 'group', id: 'debug-group' },
    h('legend', { text: 'Debug' }),
    exp.el,
  )
  exp.set(debug.getExposureEv())
  return { el, exp }
}

function buildFrame(sections: {
  quality: HTMLElement
  effects: HTMLElement
  motion: HTMLElement
  pulsar: HTMLElement
  sound: HTMLElement
  scene: HTMLElement
  debugEl?: HTMLElement
}) {
  const titleId = nid('settings-title')
  const closeBtn = h('button', {
    type: 'button',
    class: 'close',
    'aria-label': 'Cerrar ajustes',
    text: 'Cerrar',
  })
  const resetBtn = h('button', { type: 'button', id: 'settings-reset', text: 'Restablecer' })
  const doneBtn = h('button', { type: 'button', class: 'primary', text: 'Listo' })
  const dialog = h(
    'div',
    {
      id: 'settings',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
    },
    h('header', {}, h('h2', { id: titleId, text: 'Ajustes' }), closeBtn),
    h(
      'div',
      { class: 'body' },
      sections.quality,
      sections.effects,
      sections.motion,
      sections.pulsar,
      sections.sound,
      sections.scene,
      ...(sections.debugEl ? [sections.debugEl] : []),
    ),
    h('footer', {}, resetBtn, doneBtn),
  )
  const scrim = h('div', { class: 'scrim' })
  const root = h('div', { id: 'settings-root', hidden: true }, scrim, dialog)
  return { closeBtn, resetBtn, doneBtn, dialog, root, scrim }
}

function syncQuality(refs: PanelRefs, s: Settings, r: Resolved) {
  for (const [v, el] of refs.quality.inputs) el.checked = s.quality === v
  refs.qualityNote.textContent =
    s.quality === 'auto'
      ? `En uso: ${TIER_TABLE[r.tier].label} (la calidad se ajusta sola según el rendimiento).`
      : ''
}

function syncEffects(refs: PanelRefs, r: Resolved) {
  refs.effects.glow.set(r.effects.glow)
  refs.effects.haze.input.checked = r.effects.haze
  refs.effects.particles.input.checked = r.effects.particles
}

function syncMotion(refs: PanelRefs, s: Settings, r: Resolved) {
  for (const [v, el] of refs.motion.inputs) el.checked = s.motion.mode === v
  refs.motion.note.textContent =
    s.motion.mode === 'system'
      ? `Sigue la preferencia del sistema (ahora: ${r.motion === 'reduced' ? 'reducido' : 'completo'}).`
      : ''
  refs.motion.skip.input.checked = s.motion.skipTravel || r.motion === 'reduced'
  refs.motion.skip.input.disabled = r.motion === 'reduced'
}

function syncSound(refs: PanelRefs, s: Settings) {
  refs.sound.on.input.checked = s.sound.enabled
  refs.sound.volume.set(s.sound.volume)
  refs.sound.volume.input.disabled = !s.sound.enabled
}

function syncScene(refs: PanelRefs, r: Resolved) {
  const blocked = r.sceneBlockedReason !== null
  refs.scene.inputs.get('on')!.checked = r.sceneEnabled
  refs.scene.inputs.get('off')!.checked = !r.sceneEnabled
  for (const el of refs.scene.inputs.values()) el.disabled = blocked
  refs.scene.note.textContent = blocked
    ? 'Tu navegador no tiene WebGPU, así que se muestra una imagen fija de cada escena.'
    : r.sceneEnabled
      ? ''
      : 'Se muestra una imagen fija de la escena actual y se detiene el dibujo.'
}

function syncPulsar(refs: PanelRefs, s: Settings) {
  refs.pulsar.temp.set(s.pulsar.tempK)
  refs.pulsar.tiltX.set(s.pulsar.axisTiltX)
  refs.pulsar.tiltY.set(s.pulsar.axisTiltY)
  refs.pulsar.period.set(s.pulsar.spinPeriod)
  refs.pulsar.disk.input.checked = s.pulsar.disk
  refs.pulsar.diskI.set(s.pulsar.diskIntensity)
  refs.pulsar.diskI.input.disabled = !s.pulsar.disk
}

function refreshControls(refs: PanelRefs) {
  const s = refs.store.get()
  const r = refs.resolved()
  syncQuality(refs, s, r)
  syncEffects(refs, r)
  syncMotion(refs, s, r)
  syncSound(refs, s)
  syncScene(refs, r)
  syncPulsar(refs, s)
  if (refs.debug && refs.exp) refs.exp.set(refs.debug.getExposureEv())
}

function focusables(dialog: HTMLElement) {
  return [
    ...dialog.querySelectorAll<HTMLElement>(
      "button, input, [href], [tabindex]:not([tabindex='-1'])",
    ),
  ].filter((e) => !(e as HTMLInputElement).disabled && e.offsetParent !== null)
}

function trapTab(e: KeyboardEvent, dialog: HTMLElement) {
  const f = focusables(dialog)
  if (f.length === 0) return
  const first = f[0]!
  const last = f[f.length - 1]!
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === dialog)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  } else if (!dialog.contains(active)) {
    e.preventDefault()
    first.focus()
  }
}

interface PanelSession {
  refs: PanelRefs
  open: boolean
  opener: HTMLElement
  inertTargets: HTMLElement[]
  closeBtn: HTMLElement
  resetBtn: HTMLElement
  doneBtn: HTMLElement
  scrim: HTMLElement
}

function panelKey(session: PanelSession, e: KeyboardEvent) {
  if (!session.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePanel(session)
    return
  }
  if (e.key === 'Tab') trapTab(e, session.refs.dialog)
}

function openPanel(session: PanelSession) {
  if (session.open) return
  session.open = true
  refreshControls(session.refs)
  session.refs.root.hidden = false
  for (const t of session.inertTargets) t.inert = true
  session.opener.setAttribute('aria-expanded', 'true')
  // First control in the dialog; the dialog itself is the fallback.
  ;(focusables(session.refs.dialog)[0] ?? session.refs.dialog).focus()
}

function closePanel(session: PanelSession) {
  if (!session.open) return
  session.open = false
  session.refs.root.hidden = true
  for (const t of session.inertTargets) t.inert = false
  session.opener.setAttribute('aria-expanded', 'false')
  session.opener.focus()
}

function wirePanel(session: PanelSession) {
  session.closeBtn.addEventListener('click', () => closePanel(session))
  session.doneBtn.addEventListener('click', () => closePanel(session))
  session.scrim.addEventListener('click', () => closePanel(session))
  session.resetBtn.addEventListener('click', () => {
    session.refs.store.reset()
    refreshControls(session.refs)
  })
  document.addEventListener('keydown', (e) => panelKey(session, e), true)
  session.opener.addEventListener('click', () => openPanel(session))
  session.opener.setAttribute('aria-haspopup', 'dialog')
  session.opener.setAttribute('aria-expanded', 'false')
}

export function createSettingsPanel(opts: PanelOptions) {
  const { store, opener, host, inertTargets, debug } = opts
  const quality = buildQuality(store)
  const effects = buildEffects(store)
  const motion = buildMotion(store)
  const sound = buildSound(store)
  const scene = buildScene(store)
  const pulsar = buildPulsar(store)
  const dbg = buildDebug(debug)
  const frame = buildFrame({
    quality: quality.el,
    effects: effects.el,
    motion: motion.el,
    pulsar: pulsar.el,
    sound: sound.el,
    scene: scene.el,
    debugEl: dbg.el,
  })
  const { closeBtn, resetBtn, doneBtn, dialog, root, scrim } = frame
  host.append(root)
  const refs: PanelRefs = {
    store,
    resolved: opts.resolved,
    debug,
    quality: { inputs: quality.inputs },
    qualityNote: quality.note,
    effects: { glow: effects.glow, haze: effects.haze, particles: effects.particles },
    motion: { inputs: motion.inputs, note: motion.note, skip: motion.skip },
    sound: { on: sound.on, volume: sound.volume },
    scene: { inputs: scene.inputs, note: scene.note },
    pulsar: {
      temp: pulsar.temp,
      tiltX: pulsar.tiltX,
      tiltY: pulsar.tiltY,
      period: pulsar.period,
      disk: pulsar.disk,
      diskI: pulsar.diskI,
    },
    exp: dbg.exp,
    dialog,
    root,
  }
  const session: PanelSession = {
    refs,
    open: false,
    opener,
    inertTargets,
    closeBtn,
    resetBtn,
    doneBtn,
    scrim,
  }
  wirePanel(session)
  // The host calls refresh() after it has applied a change (it owns the resolved state).
  refreshControls(refs)
  return {
    open: () => openPanel(session),
    close: () => closePanel(session),
    refresh: () => refreshControls(refs),
    isOpen: () => session.open,
    el: dialog,
  }
}

export type SettingsPanel = ReturnType<typeof createSettingsPanel>
