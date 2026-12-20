// Plain-DOM controls for the Ajustes dialog: element helper, radio group, checkbox and slider.
// Framed to match what main.ts / check-settings.ts expect in the markup.

import type { MotionMode, QualityChoice } from '../settings/schema'

interface Attrs {
  [key: string]: string | number | boolean | undefined
}

export function h<K extends keyof HTMLElementTagNameMap>(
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
export const nid = (p: string) => `${p}-${++uid}`

export const QUALITY_OPTIONS: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Automática' },
  { value: 'baja', label: 'Baja' },
  { value: 'media', label: 'Media' },
  { value: 'alta', label: 'Alta' },
  { value: 'ultra', label: 'Ultra' },
]
export const MOTION_OPTIONS: { value: MotionMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'full', label: 'Completo' },
  { value: 'reduced', label: 'Reducido' },
]

export function radioGroup<T extends string>(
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

export function checkbox(label: string, onChange: (v: boolean) => void) {
  const input = h('input', { type: 'checkbox' })
  input.addEventListener('change', () => onChange(input.checked))
  return { input, el: h('label', { class: 'choice' }, input, h('span', { text: label })) }
}

export function range(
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

export type RangeControl = ReturnType<typeof range>
