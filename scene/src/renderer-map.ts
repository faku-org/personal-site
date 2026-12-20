// System map rendering: procedural galaxy background + orbit arcs (mapFx/mapOrbits),
// then the real scene objects as viewport-clipped transparent layer tiles
// (sun/earth/planets/pulsar shaders with layer = 1), sorted back to front.
import type * as V from 'vgpu'
import { PLANET_BODY, PLANET_DIST, PULSAR, SUN } from './camera-scenes'
import { sphericalDir } from './camera-orbit'
import { CLEAR, PULSAR_THETA_E } from './renderer-const'
import { LOOK, PLANET_SPIN, PLANET_SPIN0, PLANET_TILT, SUN_DIR } from './renderer-look'
import type { RendererState } from './renderer-state'
import { SPIN_RATE } from './renderer-sun'
import {
  PULSAR_DEFAULT_STATE,
  PULSAR_K,
  type MapRenderBody,
  type RenderState,
  type SceneId,
} from './renderer-types'
import { spanOf } from './renderer-scene'

type TileKind = 'sun' | 'earth' | 'planet' | 'pulsar'

interface MapTile {
  id: string
  kind: TileKind
  /** Planet shader body index (0 Luna, 1 Marte, 2 Júpiter, 3 Saturno, 4 Neptuno). */
  body: number
  /** Integer target pixels. */
  x: number
  y: number
  vw: number
  vh: number
  aspect: number
  lensX: number
  lensY: number
  /** Radial fade outer radius in the shader's isotropic NDC units. */
  lensZ: number
  /** Near-camera opacity (0..1). */
  opacity: number
  tanHalf: number
  /** Fixed scene-like camera distance in body radii. */
  dist: number
  /** Camera depth (world units): larger is farther; draw descending. */
  depth: number
  world: [number, number, number]
}

// Per-body tile padding (in projected radii) and camera distance. The edge fade
// in the layer shaders hides the tile borders.
function tileSpec(
  b: MapRenderBody,
): { kind: TileKind; pad: number; dist: number; body: number } | null {
  switch (b.id) {
    case 'sol':
      return { kind: 'sun', pad: 4.0, dist: SUN.dist, body: -1 }
    case 'tierra':
      return { kind: 'earth', pad: 1.7, dist: 3.75, body: -1 }
    case 'luna':
    case 'marte':
    case 'jupiter':
    case 'saturno':
    case 'neptuno': {
      const body = PLANET_BODY[b.id]
      if (body === undefined) return null
      return {
        kind: 'planet',
        pad: b.id === 'saturno' ? 2.7 : 1.6,
        dist: PLANET_DIST[body]!,
        body,
      }
    }
    case 'pulsar':
      return { kind: 'pulsar', pad: 9, dist: PULSAR.dist, body: -1 }
    // Salto (probe) is drawn as a symbol by map.wgsl.
    default:
      return null
  }
}

function mapTiles(st: RenderState, TW: number, TH: number): MapTile[] {
  const m = st.map
  if (!m) return []
  const sx = TW / Math.max(m.w, 1)
  const sy = TH / Math.max(m.h, 1)
  const out: MapTile[] = []
  for (const b of m.bodies) {
    if (!b.visible || b.fade < 0.01) continue
    // Luna only shows close to Earth (same reveal as the old map).
    if (b.id === 'luna' && m.moon < 0.02) continue
    const spec = tileSpec(b)
    if (!spec) continue
    const rT = b.r * sy
    if (rT < 1) continue
    const cxT = b.x * sx
    const cyT = b.y * sy
    const half = spec.pad * rT
    const x0 = Math.max(0, Math.floor(cxT - half))
    const y0 = Math.max(0, Math.floor(cyT - half))
    const x1 = Math.min(TW, Math.ceil(cxT + half))
    const y1 = Math.min(TH, Math.ceil(cyT + half))
    if (x1 <= x0 || y1 <= y0) continue
    const vw = x1 - x0
    const vh = y1 - y0
    // Principal point inside the (possibly clipped) tile so the body centre lands
    // on its projected location.
    const lensX = (2 * (cxT - x0)) / vw - 1
    const lensY = 1 - (2 * (cyT - y0)) / vh
    // Radial fade outer radius in the tile's isotropic NDC units (centred on the body).
    const lensZ = (spec.pad * rT) / (vh / 2)
    // Exact pinhole scale so the unit sphere's silhouette radius is rT pixels:
    // tan(asin(1/dist)) = 1 / sqrt(dist^2 - 1).
    const tanHalf = vh / 2 / (rT * Math.sqrt(Math.max(spec.dist * spec.dist - 1, 1e-3)))
    out.push({
      id: b.id,
      kind: spec.kind,
      body: spec.body,
      x: x0,
      y: y0,
      vw,
      vh,
      aspect: vw / vh,
      lensX,
      lensY,
      lensZ,
      opacity: b.fade,
      tanHalf,
      dist: spec.dist,
      depth: b.depth,
      world: b.world,
    })
  }
  // Back to front: larger camera depth is farther away.
  out.sort((a, b) => b.depth - a.depth)
  return out
}

// --- Earth orientation constants (match renderer-cameras.ts earthCam) --------
function norm3(v: readonly [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
function cross3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function dot3(a: readonly [number, number, number], b: readonly [number, number, number]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
const EARTH_NORTH = norm3([-0.2, 0.96, 0.2])
const EARTH_PRIME = norm3(cross3([0, 0, 1], EARTH_NORTH).map((x) => -x) as [number, number, number])
const EARTH_EAST = cross3(EARTH_NORTH, EARTH_PRIME)
// The Earth scene's fixed Sun (renderer-cameras.ts earthCam.sun).
const EARTH_SUN = norm3([1.0, 0.2, -0.5])
const EARTH_V0 = norm3([0, 0.32, 3.75])
const EARTH_SPIN0 =
  Math.atan2(dot3(EARTH_V0, EARTH_EAST), dot3(EARTH_V0, EARTH_PRIME)) - (18 * Math.PI) / 180

/** Unit vector `w` of the way from `a` to `b` along the great circle (a and b are unit). */
function slerp3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  w: number,
): [number, number, number] {
  const d = Math.min(1, Math.max(-1, dot3(a, b)))
  const th = Math.acos(d)
  if (th < 1e-4) return norm3(a)
  const sa = Math.sin((1 - w) * th) / Math.sin(th)
  const sb = Math.sin(w * th) / Math.sin(th)
  return norm3([a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb])
}

function setTileUniform(s: RendererState, st: RenderState, tile: MapTile) {
  const m = st.map
  if (!m) return
  const cam = m.cam
  const D = tile.dist
  // Per-body view basis: the tile camera looks at the body from the map camera's direction.
  const P = tile.world
  const toBody: [number, number, number] = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]]
  let fwd = norm3(toBody)
  // Light from the Sun at the world origin, in the body's world-aligned frame.
  let toSun = norm3([-P[0], -P[1], -P[2]])
  // The body the camera is leaving or entering is seen as its focus scene sees it (same view
  // direction against the light and the spin axis, same Sun), blended in by the fly's closeness.
  const focus = m.focus && m.focus.id === tile.id && m.focus.w > 0 ? m.focus : null
  if (focus && (tile.kind === 'planet' || tile.kind === 'earth')) {
    const v = sphericalDir(focus.az, focus.el)
    fwd = slerp3(fwd, [-v[0], -v[1], -v[2]], focus.w)
    toSun = slerp3(toSun, tile.kind === 'earth' ? EARTH_SUN : SUN_DIR, focus.w)
  }
  const right = norm3(cross3(fwd, [0, 1, 0]))
  const up = cross3(right, fwd)
  const camPos = [-fwd[0] * D, -fwd[1] * D, -fwd[2] * D]
  const camRight = [right[0], right[1], right[2], 0]
  const camUp = [up[0], up[1], up[2], 0]
  const camFwd = [fwd[0], fwd[1], fwd[2], 0]
  const lens = [tile.lensX, tile.lensY, tile.lensZ, Math.max(tile.opacity, 1e-3)]
  const t = st.time
  const sunDir = [toSun[0], toSun[1], toSun[2], 0]
  if (tile.kind === 'sun') {
    // Match the Sun scene's exposure look under the map's composite exposure.
    const ratio = LOOK.sol.exposure / LOOK.map.exposure
    s.sunMapFx.set({
      params: {
        time: t,
        aspect: tile.aspect,
        tanHalf: tile.tanHalf,
        dist: D,
        spin: t * SPIN_RATE,
        flash: 0,
        white: 6500,
        radiance: 9 * ratio,
        flashDir: [0, 1, 0, 0],
        quality: [Math.min(s.cfg.coronaSteps, 4), 0, 0, 0],
        camPos: [...camPos, 0],
        camRight,
        camUp,
        camFwd,
        lens,
        layer: 1,
      },
    })
    return
  }
  if (tile.kind === 'earth') {
    const ratio = LOOK.tierra.exposure / LOOK.map.exposure
    s.earthMapFx.set({
      params: {
        time: t,
        aspect: tile.aspect,
        tanHalf: tile.tanHalf,
        sunE: 3.2 * ratio,
        spin: EARTH_SPIN0 + t * 0.004,
        cloudDrift: t * 0.0015,
        cityGain: 0.35 * ratio,
        starGain: 0.28,
        camPos: [...camPos, 0],
        camRight,
        camUp,
        camFwd,
        sunDir,
        north: [...EARTH_NORTH, 0],
        prime: [...EARTH_PRIME, 0],
        quality: [3, 1, 0, 0],
        lens,
        layer: 1,
      },
    })
    return
  }
  if (tile.kind === 'planet') {
    const body = tile.body
    const ratio = LOOK[tile.id as SceneId].exposure / LOOK.map.exposure
    s.planetsMapFx.set({
      params: {
        time: t,
        aspect: tile.aspect,
        tanHalf: tile.tanHalf,
        body,
        radiance: 2.0 * ratio,
        spin: t * PLANET_SPIN[body]! + (PLANET_SPIN0[body] ?? 0),
        tilt: PLANET_TILT[body]!,
        refr: 0,
        sunDir,
        camPos: [...camPos, 0],
        camRight,
        camUp,
        camFwd,
        quality: [3, 1, 0, 0],
        lens,
        layer: 1,
      },
    })
    return
  }
  // Pulsar: same state mapping as the focused scene.
  const ps = st.pulsar ?? PULSAR_DEFAULT_STATE
  const txr = (ps.axisTiltX * Math.PI) / 180
  const tyr = (ps.axisTiltY * Math.PI) / 180
  const vAfterX: [number, number, number] = [0, Math.cos(txr), Math.sin(txr)]
  const cy = Math.cos(tyr)
  const sy = Math.sin(tyr)
  const omega: [number, number, number] = [
    cy * vAfterX[0] + sy * vAfterX[2],
    vAfterX[1],
    -sy * vAfterX[0] + cy * vAfterX[2],
  ]
  const phase = (t * Math.PI * 2) / Math.max(ps.spinPeriod, 0.05)
  const ratio = LOOK.pulsar.exposure / LOOK.map.exposure
  s.pulsarMapFx.set({
    params: {
      time: t,
      aspect: tile.aspect,
      tanHalf: tile.tanHalf,
      dist: D,
      phase,
      incl: 0.9,
      compactness: 0.42,
      thetaE: PULSAR_THETA_E * Math.sqrt(s.cfg.hazeStrength),
      beamCore: 0.035,
      beamHalo: 0.16,
      beamLen: 7,
      radiance: 6 * ratio,
      omega: [omega[0], omega[1], omega[2], 0],
      temp: st.pulsar ? ps.tempK : (st.starK ?? PULSAR_K),
      diskI: (ps.diskIntensity / 100) * 1.5,
      diskOn: ps.disk ? 1 : 0,
      pad2: 0,
      camPos: [...camPos, 0],
      camRight,
      camUp,
      camFwd,
      lens,
      layer: 1,
    },
  })
}

function effectFor(s: RendererState, kind: TileKind): V.Effect {
  if (kind === 'sun') return s.sunMapFx
  if (kind === 'earth') return s.earthMapFx
  if (kind === 'planet') return s.planetsMapFx
  return s.pulsarMapFx
}

/** Draw the whole system map into `out`: galaxy + rings + probe, orbit arcs, and real body layer tiles. */
export function drawMapScene(
  s: RendererState,
  f: V.Frame,
  out: V.Target,
  st: RenderState,
  name: string,
) {
  f.pass({ target: out, clear: CLEAR, ...spanOf(s, name) }, (p) => {
    p.draw(s.mapFx)
    if (st.map) p.draw(s.mapOrbits)
  })
  const [TW, TH] = out.size
  const tiles = mapTiles(st, TW, TH)
  for (const tile of tiles) {
    f.pass(
      {
        target: out,
        clear: false,
        viewport: { x: tile.x, y: tile.y, width: tile.vw, height: tile.vh },
        scissor: [tile.x, tile.y, tile.vw, tile.vh],
        ...spanOf(s, `map-${tile.id}`),
      },
      (p) => {
        setTileUniform(s, st, tile)
        p.draw(effectFor(s, tile.kind))
      },
    )
  }
}
