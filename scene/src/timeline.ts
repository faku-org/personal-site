// Shared scene clock helpers: still-frame times, transitions and eye-adaptation curve.
import { LOOK, type SceneId } from './renderer'

export const BASE_JUMP_S = 2.5
export const FADE_S = 0.5
export const ADAPT_TAU = 0.8

export const STILL_TIME: Record<SceneId, number> = {
  sol: 9.0,
  pulsar: 0.31,
  tierra: 4.0,
  luna: 30.0,
  marte: 30.0,
  jupiter: 30.0,
  saturno: 32.0,
  neptuno: 30.0,
  ftl: 2.0,
  map: 9.0,
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

export const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

export const adaptDelta = (from: SceneId, to: SceneId) =>
  Math.max(-1, Math.min(1, Math.log2(LOOK[from].exposure / LOOK[to].exposure))) * 0.7
