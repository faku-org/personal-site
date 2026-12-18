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

type Attrs = Record<string, string | number | boolean | undefined>
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'text') el.textContent = String(v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  el.append(...kids)
  return el
}

let uid = 0
const nid = (p: string) => `${p}-${++uid}`

const QUALITY_OPTIONS: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Automática' },
  { value: 'baja', label: 'Baja' },
  { value: 'media', label: 'Media' },
  { value: 'alta', label: 'Alta' },
  { value: 'ultra', label: 'Ultra' },
]
const MOTION_OPTIONS: { value: MotionMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'full', label: 'Completo' },
  { value: 'reduced', label: 'Reducido' },
]

function radioGroup<T extends string>(
  name: string,
  legend: string,
  options: { value: T; label: string }[],
  onPick: (v: T) => void,
) {
  const set = h('fieldset', { class: 'group' }, h('legend', { text: legend }))
  const inputs = new Map<T, HTMLInputElement>()
  const list = h('div', { class: 'choices', role: 'presentation' })
  for (const o of options) {
    const input = h('input', { type: 'radio', name, value: o.value })
    input.addEventListener('change', () => input.checked && onPick(o.value))
    inputs.set(o.value, input)
    list.append(h('label', { class: 'choice' }, input, h('span', { text: o.label })))
  }
  set.append(list)
  return { el: set, inputs, list }
}

function checkbox(label: string, onChange: (v: boolean) => void) {
  const input = h('input', { type: 'checkbox' })
  input.addEventListener('change', () => onChange(input.checked))
  return { input, el: h('label', { class: 'choice' }, input, h('span', { text: label })) }
}

function range(
  label: string,
  o: { min: number; max: number; step: number },
  fmt: (v: number) => string,
  spoken: (v: number) => string,
  onInput: (v: number) => void,
) {
  const id = nid('rng')
  const input = h('input', { type: 'range', id, min: o.min, max: o.max, step: o.step })
  const out = h('output', { for: id, class: 'value' })
  const show = (v: number) => {
    out.value = fmt(v)
    input.setAttribute('aria-valuetext', spoken(v))
  }
  input.addEventListener('input', () => {
    const v = Number(input.value)
    show(v)
    onInput(v)
  })
  const el = h(
    'div',
    { class: 'field' },
    h('label', { for: id, text: label }),
    h('div', { class: 'rangeline' }, input, out),
  )
  return {
    el,
    input,
    out,
    set(v: number) {
      if (document.activeElement !== input || Number(input.value) !== v) input.value = String(v)
      show(v)
    },
  }
}

export function createSettingsPanel(opts: PanelOptions) {
  const { store, opener, host, inertTargets, debug } = opts
  const settingsNow = (): Settings => store.get()
  let open = false

  // --- Calidad ---
  const quality = radioGroup<QualityChoice>('quality', 'Calidad', QUALITY_OPTIONS, (v) =>
    store.update({ quality: v }),
  )
  const qualityNote = h('p', { class: 'note', id: 'quality-note', 'aria-live': 'polite' })
  quality.el.append(qualityNote)

  // --- Efectos ---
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

  // --- Movimiento ---
  const motion = radioGroup<MotionMode>('motion', 'Movimiento', MOTION_OPTIONS, (v) =>
    store.update({ motion: { mode: v } }),
  )
  const motionNote = h('p', { class: 'note', id: 'motion-note', 'aria-live': 'polite' })
  const skip = checkbox('Saltar los viajes', (v) => store.update({ motion: { skipTravel: v } }))
  motion.el.append(motionNote, skip.el)

  // --- Sonido ---
  const sound = h('fieldset', { class: 'group' }, h('legend', { text: 'Sonido' }))
  const soundOn = checkbox('Encendido', (v) => store.update({ sound: { enabled: v } }))
  const volume = range(
    'Volumen',
    { min: 0, max: 100, step: 5 },
    (v) => `${v} %`,
    (v) => `${v} por ciento`,
    (v) => store.update({ sound: { volume: v } }),
  )
  sound.append(
    soundOn.el,
    volume.el,
    h('p', { class: 'note', text: 'Todavía no hay sonido: solo se guarda la preferencia.' }),
  )

  // --- Escena 3D ---
  const scene = radioGroup<'on' | 'off'>(
    'scene3d',
    'Escena 3D',
    [
      { value: 'on', label: 'Activada' },
      { value: 'off', label: 'Desactivada' },
    ],
    (v) => store.update({ scene3d: v === 'on' }),
  )
  const sceneNote = h('p', { class: 'note', id: 'scene-note' })
  scene.el.append(sceneNote)
  scene.el.setAttribute('aria-describedby', 'scene-note')
  quality.el.setAttribute('aria-describedby', 'quality-note')
  motion.el.setAttribute('aria-describedby', 'motion-note')

  // --- Púlsar ---
  const pulsar = h(
    'fieldset',
    { class: 'group', id: 'pulsar-group' },
    h('legend', { text: 'Púlsar' }),
  )
  const pTemp = range(
    'Temperatura',
    { min: 3000, max: 60000, step: 500 },
    (v) => `${Math.round(v)} K`,
    (v) => `${Math.round(v)} kelvin`,
    (v) => store.update({ pulsar: { tempK: Math.round(v) } }),
  )
  const presetBtn = (label: string, k: number) => {
    const b = h('button', { type: 'button', text: label })
    b.addEventListener('click', () => {
      store.update({ pulsar: { tempK: k } })
      pTemp.set(k)
    })
    return b
  }
  const presets = h(
    'div',
    { class: 'choices' },
    presetBtn('Azul', 54000),
    presetBtn('Blanco', 10000),
    presetBtn('Dorado', 5800),
    presetBtn('Rojo', 3200),
  )
  const pTiltX = range(
    'Eje X',
    { min: -90, max: 90, step: 1 },
    (v) => `${Math.round(v)}°`,
    (v) => `${Math.round(v)} grados`,
    (v) => store.update({ pulsar: { axisTiltX: v } }),
  )
  const pTiltY = range(
    'Eje Y',
    { min: -90, max: 90, step: 1 },
    (v) => `${Math.round(v)}°`,
    (v) => `${Math.round(v)} grados`,
    (v) => store.update({ pulsar: { axisTiltY: v } }),
  )
  const pPeriod = range(
    'Periodo de rotación',
    { min: 0.2, max: 4, step: 0.05 },
    (v) => `${v.toFixed(2)} s`,
    (v) => `${v.toFixed(2)} segundos por vuelta`,
    (v) => store.update({ pulsar: { spinPeriod: v } }),
  )
  const pDisk = checkbox('Disco de acreción', (v) => store.update({ pulsar: { disk: v } }))
  const pDiskI = range(
    'Intensidad del disco',
    { min: 0, max: 100, step: 5 },
    (v) => `${v} %`,
    (v) => `${v} por ciento`,
    (v) => store.update({ pulsar: { diskIntensity: v } }),
  )
  pulsar.append(pTemp.el, presets, pTiltX.el, pTiltY.el, pPeriod.el, pDisk.el, pDiskI.el)

  // --- Debug ---
  let debugEl: HTMLElement | undefined
  let exp: ReturnType<typeof range> | undefined
  if (debug) {
    exp = range(
      'Exposición',
      { min: -2, max: 2, step: 0.25 },
      (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`,
      (v) => `${v.toFixed(2)} pasos de exposición`,
      (v) => debug.setExposureEv(v),
    )
    debugEl = h(
      'fieldset',
      { class: 'group', id: 'debug-group' },
      h('legend', { text: 'Debug' }),
      exp.el,
    )
    exp.set(debug.getExposureEv())
  }

  // --- Frame ---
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
      quality.el,
      effects,
      motion.el,
      pulsar,
      sound,
      scene.el,
      ...(debugEl ? [debugEl] : []),
    ),
    h('footer', {}, resetBtn, doneBtn),
  )
  const root = h('div', { id: 'settings-root', hidden: true }, h('div', { class: 'scrim' }), dialog)
  host.append(root)

  const focusables = () =>
    [
      ...dialog.querySelectorAll<HTMLElement>(
        "button, input, [href], [tabindex]:not([tabindex='-1'])",
      ),
    ].filter((e) => !(e as HTMLInputElement).disabled && e.offsetParent !== null)

  function refresh() {
    const s = settingsNow()
    const r = opts.resolved()
    for (const [v, el] of quality.inputs) el.checked = s.quality === v
    qualityNote.textContent =
      s.quality === 'auto'
        ? `En uso: ${TIER_TABLE[r.tier].label} (la calidad se ajusta sola según el rendimiento).`
        : ''
    glow.set(r.effects.glow)
    haze.input.checked = r.effects.haze
    particles.input.checked = r.effects.particles
    for (const [v, el] of motion.inputs) el.checked = s.motion.mode === v
    motionNote.textContent =
      s.motion.mode === 'system'
        ? `Sigue la preferencia del sistema (ahora: ${r.motion === 'reduced' ? 'reducido' : 'completo'}).`
        : ''
    skip.input.checked = s.motion.skipTravel || r.motion === 'reduced'
    skip.input.disabled = r.motion === 'reduced'
    soundOn.input.checked = s.sound.enabled
    volume.set(s.sound.volume)
    volume.input.disabled = !s.sound.enabled
    const blocked = r.sceneBlockedReason !== null
    scene.inputs.get('on')!.checked = r.sceneEnabled
    scene.inputs.get('off')!.checked = !r.sceneEnabled
    for (const el of scene.inputs.values()) el.disabled = blocked
    sceneNote.textContent = blocked
      ? 'Tu navegador no tiene WebGPU, así que se muestra una imagen fija de cada escena.'
      : r.sceneEnabled
        ? ''
        : 'Se muestra una imagen fija de la escena actual y se detiene el dibujo.'
    pTemp.set(s.pulsar.tempK)
    pTiltX.set(s.pulsar.axisTiltX)
    pTiltY.set(s.pulsar.axisTiltY)
    pPeriod.set(s.pulsar.spinPeriod)
    pDisk.input.checked = s.pulsar.disk
    pDiskI.set(s.pulsar.diskIntensity)
    pDiskI.input.disabled = !s.pulsar.disk
    if (debug && exp) {
      exp.set(debug.getExposureEv())
    }
  }

  function onKey(e: KeyboardEvent) {
    if (!open) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    if (e.key !== 'Tab') return
    const f = focusables()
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

  function openPanel() {
    if (open) return
    open = true
    refresh()
    root.hidden = false
    for (const t of inertTargets) t.inert = true
    opener.setAttribute('aria-expanded', 'true')
    // First control in the dialog; the dialog itself is the fallback.
    ;(focusables()[0] ?? dialog).focus()
  }

  function close() {
    if (!open) return
    open = false
    root.hidden = true
    for (const t of inertTargets) t.inert = false
    opener.setAttribute('aria-expanded', 'false')
    opener.focus()
  }

  closeBtn.addEventListener('click', close)
  doneBtn.addEventListener('click', close)
  root.querySelector('.scrim')!.addEventListener('click', close)
  resetBtn.addEventListener('click', () => {
    store.reset()
    refresh()
  })
  document.addEventListener('keydown', onKey, true)
  opener.addEventListener('click', openPanel)
  opener.setAttribute('aria-haspopup', 'dialog')
  opener.setAttribute('aria-expanded', 'false')
  // The host calls refresh() after it has applied a change (it owns the resolved state).
  refresh()

  return { open: openPanel, close, refresh, isOpen: () => open, el: dialog }
}

export type SettingsPanel = ReturnType<typeof createSettingsPanel>
