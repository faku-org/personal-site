// System map rendering: procedural galaxy background + orbit arcs (mapFx/mapOrbits),
// then the real scene objects as viewport-clipped transparent layer tiles
// (sun/earth/planets/pulsar shaders with layer >= 1), sorted back to front. The body the camera is
// parked at, leaving or entering is the focus tile: drawn at scene quality (with the Sun's loops and
// plasma, the pulsar's field lines) and, when the camera is close, over the whole viewport.
import type * as V from 'vgpu'
import { PLANET_BODY } from './camera-scenes'
import { clamp } from './camera'
import { CLEAR, PULSAR_THETA_E } from './renderer-const'
import { LOOK, PLANET_SPIN, PLANET_SPIN0, PLANET_TILT, mapLook } from './renderer-look'
import { parkCameraDefault } from './map-park'
import type { RendererState } from './renderer-state'
import { SPIN_RATE, eruptAt } from './renderer-sun'
import { setSunPlasma } from './renderer-update'
import {
  PULSAR_DEFAULT_STATE,
  PULSAR_K,
  type MapRenderBody,
  type RenderState,
  type SceneId,
} from './renderer-types'
import { spanOf } from './renderer-scene'

/** Tile half-size in radii, past the farthest thing the shader draws: Saturn's rings, Jupiter's moons. */
const PLANET_PAD: Partial<Record<string, number>> = { saturno: 2.7, jupiter: 4.0 }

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
  /** Distance from the map camera to the body in body radii (true up to TILE_D_MAX). */
  dist: number
  /** Camera depth (world units): larger is farther; draw descending. */
  depth: number
  world: [number, number, number]
  /** Focus weight (0..1) when this is the focused body's tile, else 0. */
  focus: number
}

// Farthest a tile's camera is placed, in body radii. The world puts far bodies thousands of radii
// away; a ray test at that range loses its sphere to f32 cancellation (D^2 against a unit radius), and
// at that range the view is the same pinhole anyway: the silhouette size is pinned to the screen
// radius, so only the parallax of the moons inside the shader changes (sub-pixel there).
const TILE_D_MAX = 90

// Per-body tile padding (in projected radii) and camera distance. The edge fade
// in the layer shaders hides the tile borders. A planet's pad covers its moons' orbits: they are
// drawn by its shader and fade out with the tile's edge.
function tileSpec(b: MapRenderBody): { kind: TileKind; pad: number; body: number } | null {
  switch (b.id) {
    case 'sol':
      return { kind: 'sun', pad: 4.0, body: -1 }
    case 'tierra':
      return { kind: 'earth', pad: 1.7, body: -1 }
    case 'luna':
    case 'marte':
    case 'jupiter':
    case 'saturno':
    case 'neptuno': {
      const body = PLANET_BODY[b.id]
      if (body === undefined) return null
      return { kind: 'planet', pad: PLANET_PAD[b.id] ?? 1.6, body }
    }
    case 'pulsar':
      return { kind: 'pulsar', pad: 9, body: -1 }
    // Salto (probe) is drawn as a symbol by map.wgsl.
    default:
      return null
  }
}

export function mapTiles(st: RenderState, TW: number, TH: number): MapTile[] {
  const m = st.map
  if (!m) return []
  const sx = TW / Math.max(m.w, 1)
  const sy = TH / Math.max(m.h, 1)
  const out: MapTile[] = []
  const cam = m.cam
  for (const b of m.bodies) {
    const isFocus = m.focus !== undefined && m.focus.id === b.id && m.focus.w > 0
    // The focused body is drawn at full opacity whatever the camera's near fade says.
    if (!b.visible || (b.fade < 0.01 && !isFocus)) continue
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
    // A tile whose padded square covers the whole viewport has no edge to hide: no radial fade.
    const full = x0 === 0 && y0 === 0 && x1 === TW && y1 === TH
    // Radial fade outer radius in the tile's isotropic NDC units (centred on the body).
    const lensZ = full ? 0 : (spec.pad * rT) / (vh / 2)
    // True distance from the map camera to the body, in body radii: an exact perspective render.
    const D = clamp(
      Math.hypot(b.world[0] - cam.pos[0], b.world[1] - cam.pos[1], b.world[2] - cam.pos[2]) /
        Math.max(b.radius, 1e-6),
      1.05,
      TILE_D_MAX,
    )
    // Exact pinhole scale so the unit sphere's silhouette radius is rT pixels:
    // tan(asin(1/dist)) = 1 / sqrt(dist^2 - 1).
    const tanHalf = vh / 2 / (rT * Math.sqrt(Math.max(D * D - 1, 1e-3)))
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
      opacity: isFocus ? 1 : b.fade,
      tanHalf,
      dist: D,
      depth: b.depth,
      world: b.world,
      focus: isFocus ? Math.min(m.focus!.w, 1) : 0,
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
// Spin that faces +18E to the parked camera at its default view (the Earth scene's framing).
let earthSpin0: number | undefined
function earthSpinAtPark(): number {
  if (earthSpin0 === undefined) {
    const c = parkCameraDefault('tierra', 0, 1280, 800, {}, 0)
    const cp = Math.cos(c.pitch)
    const v = norm3([cp * Math.sin(c.yaw), Math.sin(c.pitch), cp * Math.cos(c.yaw)])
    earthSpin0 = Math.atan2(dot3(v, EARTH_EAST), dot3(v, EARTH_PRIME)) - (18 * Math.PI) / 180
  }
  return earthSpin0
}

/** Spin axis and phase of the pulsar from its state: shared by the tile and its field lines. */
function pulsarSpin(st: RenderState) {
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
  const phase = (st.time * Math.PI * 2) / Math.max(ps.spinPeriod, 0.05)
  return { ps, omega, phase }
}

function setTileUniform(s: RendererState, st: RenderState, tile: MapTile) {
  const m = st.map
  if (!m) return
  const cam = m.cam
  const D = tile.dist
  const focus = tile.focus > 0
  // Per-body view basis: the tile camera looks at the body from the map camera's place.
  const P = tile.world
  const fwd = norm3([P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]])
  // Light from the Sun at the world origin, in the body's world-aligned frame.
  const toSun = norm3([-P[0], -P[1], -P[2]])
  const right = norm3(cross3(fwd, [0, 1, 0]))
  const up = cross3(right, fwd)
  const camPos = [-fwd[0] * D, -fwd[1] * D, -fwd[2] * D]
  const camRight = [right[0], right[1], right[2], 0]
  const camUp = [up[0], up[1], up[2], 0]
  const camFwd = [fwd[0], fwd[1], fwd[2], 0]
  const lens = [tile.lensX, tile.lensY, tile.lensZ, Math.max(tile.opacity, 1e-3)]
  const t = st.time
  const sunDir = [toSun[0], toSun[1], toSun[2], 0]
  // Every tile keeps its own scene's exposure under the composite's (which follows the focused body).
  const ratio = LOOK[tile.id as SceneId].exposure / mapLook(m.focus).exposure
  // The focus tile is drawn like its scene: the scene's quality settings, not the tile defaults.
  const layer = 1 + tile.focus
  if (tile.kind === 'sun') {
    const cme = focus ? eruptAt(t) : null
    s.sunMapFx.set({
      params: {
        time: t,
        aspect: tile.aspect,
        tanHalf: tile.tanHalf,
        dist: D,
        spin: t * SPIN_RATE,
        flash: cme ? cme.flash : 0,
        white: 6500,
        radiance: 9 * ratio,
        flashDir: cme ? [cme.dir[0], cme.dir[1], cme.dir[2], 0] : [0, 1, 0, 0],
        quality: [focus ? s.cfg.coronaSteps : Math.min(s.cfg.coronaSteps, 4), 0, 0, 0],
        camPos: [...camPos, 0],
        camRight,
        camUp,
        camFwd,
        lens,
        layer,
      },
    })
    return
  }
  if (tile.kind === 'earth') {
    s.earthMapFx.set({
      params: {
        time: t,
        aspect: tile.aspect,
        tanHalf: tile.tanHalf,
        sunE: 3.2 * ratio,
        spin: earthSpinAtPark() + t * 0.004,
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
        quality: focus ? [s.cfg.atmoViewSteps, s.cfg.atmoLightSteps, 0, 0] : [3, 1, 0, 0],
        lens,
        layer,
      },
    })
    return
  }
  if (tile.kind === 'planet') {
    const body = tile.body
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
        quality: focus ? [s.cfg.atmoViewSteps, s.cfg.atmoLightSteps, 0, 0] : [3, 1, 0, 0],
        lens,
        layer,
      },
    })
    return
  }
  // Pulsar: same state mapping as the focused scene.
  const { ps, omega, phase } = pulsarSpin(st)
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
      beamLen: focus ? 12 : 7,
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
      layer,
    },
  })
  if (!focus) return
  s.pulsarLines.set({
    params: {
      time: t,
      aspect: tile.aspect,
      tanHalf: tile.tanHalf,
      dist: D,
      phase,
      incl: 0.9,
      thetaE: PULSAR_THETA_E * Math.sqrt(s.cfg.hazeStrength),
      widthPx: 0.9,
      resolution: [tile.vw, tile.vh],
      radiance: 6 * ratio,
      pad1: 0,
      omega: [omega[0], omega[1], omega[2], 0],
      camPos: [...camPos, 0],
      camRight: [right[0], right[1], right[2], 0],
      camUp: [up[0], up[1], up[2], 0],
      camFwd: [fwd[0], fwd[1], fwd[2], 0],
      lens: [tile.lensX, tile.lensY, 0, 0],
    },
  })
}

/** What else the focus tile draws in its pass: the Sun's loops and plasma, the pulsar's field lines. */
function drawFocusExtras(s: RendererState, st: RenderState, tile: MapTile, p: V.FramePass) {
  if (tile.focus <= 0) return
  if (tile.kind === 'sun' && s.cfg.particles) {
    const m = st.map!
    const P = tile.world
    const fwd = norm3([P[0] - m.cam.pos[0], P[1] - m.cam.pos[1], P[2] - m.cam.pos[2]])
    const right = norm3(cross3(fwd, [0, 1, 0]))
    const up = cross3(right, fwd)
    const D = tile.dist
    setSunPlasma(s, st, {
      aspect: tile.aspect,
      tanHalf: tile.tanHalf,
      cam: { pos: [-fwd[0] * D, -fwd[1] * D, -fwd[2] * D], fwd, right, up },
      lx: tile.lensX,
      ly: tile.lensY,
      gain: LOOK.sol.exposure / mapLook(m.focus).exposure,
    })
    p.draw(s.sunLoops)
    p.draw(s.sunParticles, { instances: s.cfg.cmeCount })
  } else if (tile.kind === 'pulsar') {
    p.draw(s.pulsarLines)
  }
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
        drawFocusExtras(s, st, tile, p)
      },
    )
  }
}
