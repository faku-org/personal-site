import { describe, expect, test } from 'bun:test'
import { describe, expect, test } from 'bun:test'
import { BODY_IDS, type BodyId } from '../src/api/contract'
import { SCENE_OF } from '../src/api/body-scene'
import { focusDisc } from '../src/camera'
import {
  mapEclipticHit,
  mapFocal,
  mapView,
  mapWorldOf,
  overviewCamera,
  projectMap,
  projectMapPoint,
  zoomMapCamera,
  type MapCamera,
} from '../src/map'
import {
  ENTER_FRAC,
  flyCameraAt,
  flyDuration,
  mapBodyView,
  mapZoomEnterBody,
  type FlyPlan,
} from '../src/map-fly'
import { mapBridgeCamera, mapFocusWeight, parkCameraDefault, parkDist } from '../src/map-park'
import { mapTiles } from '../src/renderer-map'
import type { RenderState } from '../src/renderer'

describe('system map 3D world', () => {
  test('sizes and distances compress separately: distances far less than sizes', () => {
    // Distances (km / 6371) ^ 0.5, sizes (km / 6371) ^ 0.42.
    expect(Math.abs(mapWorldOf('tierra').orbitDist - 153.2)).toBeLessThan(0.2)
    expect(Math.abs(mapWorldOf('neptuno').orbitDist - 840)).toBeLessThan(1)
    expect(Math.abs(mapWorldOf('sol').radius - 7.18)).toBeLessThan(0.02)
    expect(mapWorldOf('tierra').radius).toBeCloseTo(1, 9)
    // Earth to the Sun is ~150 Earth radii: well apart, not the 28 of the one-exponent map.
    expect(mapWorldOf('tierra').orbitDist / mapWorldOf('tierra').radius).toBeGreaterThan(120)
  })

  test('Luna is Earth at its real size ratio and orbits on the same distance law', () => {
    const luna = mapWorldOf('luna')
    const earth = mapWorldOf('tierra')
    expect(luna.radius / earth.radius).toBeCloseTo(1737 / 6371, 9)
    expect(luna.orbitDist).toBeCloseTo((384400 / 6371) ** 0.5, 9)
    // Clear of its planet: several Earth radii away, not touching it.
    expect(luna.orbitDist / earth.radius).toBeGreaterThan(6)
  })

  test('parked on a body, no other planet is a big disc next to it (Mars from Earth is a dot)', () => {
    for (const [w, h] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      for (const id of ['tierra', 'marte', 'jupiter', 'saturno', 'neptuno'] as const) {
        const cam = parkCameraDefault(id, 0, w, h, {}, 0)
        const bodies = projectMap(cam, w, h).bodies
        const own = bodies.find((b) => b.id === id)!
        for (const b of bodies) {
          if (b.id === id || b.id === 'sol' || b.id === 'luna') continue
          expect(b.r).toBeLessThan(own.r * 0.12)
        }
      }
    }
  })

  test('overview camera fits every projected body inside 1280x800', () => {
    const cam = overviewCamera(1280, 800)
    const map = projectMap(cam, 1280, 800)
    for (const b of map.layout.bodies) {
      expect(b.visible).toBe(true)
      expect(b.x - b.r).toBeGreaterThanOrEqual(0)
      expect(b.x + b.r).toBeLessThanOrEqual(1280)
      expect(b.y - b.r).toBeGreaterThanOrEqual(0)
      expect(b.y + b.r).toBeLessThanOrEqual(800)
    }
  })

  test('the inner planets read in the overview (Pulsar gone, #39)', () => {
    // Sun-Earth and Earth-Mars well apart so their labels never touch, on a laptop and on a phone.
    for (const [w, h, sunEarth, earthMars] of [
      [1280, 800, 220, 100],
      [390, 844, 140, 120],
    ] as const) {
      const map = projectMap(overviewCamera(w, h), w, h)
      const at = (id: string) => map.bodies.find((b) => b.id === id)!
      const gap = (a: string, b: string) => Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y)
      expect(gap('sol', 'tierra')).toBeGreaterThan(sunEarth)
      expect(gap('tierra', 'marte')).toBeGreaterThan(earthMars)
    }
  })

  test('the overview keeps bodies and labels out of the route column on a wide screen', () => {
    for (const [w, h] of [
      [1280, 800],
      [1920, 1080],
      [768, 1024],
    ] as const) {
      const map = projectMap(overviewCamera(w, h), w, h)
      for (const b of map.layout.bodies) {
        const inColumn = b.x - 32 < 336 && b.y + b.r + 32 > h - 380
        expect(inColumn).toBe(false)
      }
    }
  })

  test('turning yaw 90 degrees spreads bodies off the Sun-Salto line', () => {
    const base = overviewCamera(1280, 800)
    const cam = { ...base, yaw: Math.PI / 2 }
    const map = projectMap(cam, 1280, 800)
    const sun = map.bodies.find((b) => b.id === 'sol')!
    const salto = map.bodies.find((b) => b.id === 'salto')!
    const dx = salto.x - sun.x
    const dy = salto.y - sun.y
    const len = Math.hypot(dx, dy)
    let maxDist = 0
    for (const b of map.bodies) {
      const dist = Math.abs((b.x - sun.x) * dy - (b.y - sun.y) * dx) / len
      maxDist = Math.max(maxDist, dist)
    }
    expect(maxDist).toBeGreaterThan(40)
  })

  test('zooming toward a cursor keeps its ecliptic hit fixed on screen', () => {
    const w = 1280
    const h = 800
    const cam = overviewCamera(w, h)
    const cx = w * 0.56
    const cy = h * 0.46
    const hit = mapEclipticHit(cam, w, h, cx, cy)
    expect(hit).not.toBeNull()
    const next = zoomMapCamera(cam, 0.7, w, h, [cx, cy], cam.dist)
    const p = projectMapPoint(next, w, h, hit!)
    expect(Math.hypot(p.x - cx, p.y - cy)).toBeLessThan(0.5)
  })
})

const W = 1280
const H = 800

/**
 * A camera with a given orientation that shows `id` as a disc of radius `r` at (x, y): target on the
 * ecliptic, distance from the body's depth and screen offset. Test fixture for the deep-zoom entry.
 */
function framing(
  yaw: number,
  pitch: number,
  id: BodyId,
  disc: { x: number; y: number; r: number },
): MapCamera {
  const body = mapWorldOf(id)
  const view = mapView({ yaw, pitch, dist: 1, target: [0, 0, 0] }, W, H)
  const focal = mapFocal(W, H)
  const zv = (body.radius * focal) / Math.max(disc.r, 1)
  const xv = ((disc.x - W * 0.5) * zv) / focal
  const yv = ((H * 0.5 - disc.y) * zv) / focal
  const [rx, , rz] = view.right
  const [ux, uy, uz] = view.up
  const by = yv - uy * body.pos[1]
  const det = rx * uz - rz * ux
  const dx = (xv * uz - rz * by) / det
  const dz = (rx * by - ux * xv) / det
  const dist = zv - (dx * view.fwd[0] + body.pos[1] * view.fwd[1] + dz * view.fwd[2])
  return { yaw, pitch, dist, target: [body.pos[0] - dx, 0, body.pos[2] - dz] }
}

const near = (a: MapCamera, b: MapCamera) => {
  expect(a.dist).toBeCloseTo(b.dist, 9)
  expect(a.pitch).toBeCloseTo(b.pitch, 9)
  expect(Math.cos(a.yaw - b.yaw)).toBeCloseTo(1, 9)
  for (const k of [0, 1, 2] as const) expect(a.target[k]).toBeCloseTo(b.target[k], 9)
}

describe('parked camera (the body view is the map camera)', () => {
  const PARKED = BODY_IDS.filter((id) => id !== 'salto')

  test('draws every body as big as its old scene did, in any canvas shape', () => {
    for (const [w, h] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      for (const id of PARKED) {
        const cam = parkCameraDefault(id, 0, w, h, {}, 0)
        const body = projectMap(cam, w, h).bodies.find((b) => b.id === id)!
        const old = focusDisc(SCENE_OF[id], w, h)!
        expect(Math.abs(body.r - old.r) / old.r).toBeLessThan(0.02)
        // Centred on the canvas, and looking at the body.
        expect(Math.abs(body.x - w / 2)).toBeLessThan(1e-6)
        expect(Math.abs(body.y - h / 2)).toBeLessThan(1e-6)
      }
    }
  })

  test('keeps the old scene size with a panel taking part of the canvas', () => {
    const inset = { left: 0, right: 420, bottom: 0 }
    for (const id of ['jupiter', 'saturno', 'sol'] as const) {
      const cam = parkCameraDefault(id, 0, W, H, inset, 0)
      const body = projectMap(cam, W, H).bodies.find((b) => b.id === id)!
      const old = focusDisc(SCENE_OF[id], W, H, inset)!
      expect(Math.abs(body.r - old.r) / old.r).toBeLessThan(0.02)
    }
  })

  test('is lit like the old scene: the camera sits on the same side of the real Sun', () => {
    // Jupiter's old default view is ~12 degrees off its light in azimuth, on the lit side.
    const cam = parkCameraDefault('jupiter', 0, W, H, {}, 0)
    const p = mapWorldOf('jupiter').pos
    const toCam = [
      Math.cos(cam.pitch) * Math.sin(cam.yaw),
      Math.sin(cam.pitch),
      Math.cos(cam.pitch) * Math.cos(cam.yaw),
    ]
    const toSun = [-p[0], -p[1], -p[2]]
    const len = Math.hypot(toSun[0], toSun[1], toSun[2])
    const lit = (toCam[0]! * toSun[0]! + toCam[1]! * toSun[1]! + toCam[2]! * toSun[2]!) / len
    expect(lit).toBeGreaterThan(0.6)
  })

  test('the focus weight is 1 parked and 0 well clear of it', () => {
    const park = parkDist('jupiter', W, H, {})
    expect(mapFocusWeight(park, park)).toBe(1)
    expect(mapFocusWeight(park * 1.5, park)).toBe(1)
    expect(mapFocusWeight(park * 6, park)).toBe(0)
    const mid = mapFocusWeight(park * 3, park)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1)
  })
})

describe('map camera moves', () => {
  const overview = overviewCamera(W, H)

  test('flyCameraAt starts on `from` and ends on `to`', () => {
    const from = parkCameraDefault('saturno', 0, W, H, {}, 0)
    const to = mapBodyView('saturno', overview)
    const plan: FlyPlan = { from, to, dur: flyDuration(from, to), v0: 0.9 }
    near(flyCameraAt(plan, 0), from)
    near(flyCameraAt(plan, 1), to)
  })

  test('the pull-back starts exactly on the parked camera', () => {
    for (const id of ['jupiter', 'salto'] as const) {
      const parked = parkCameraDefault(id, 12.5, W, H, {}, 0.7)
      const home = mapBodyView(id, overview)
      const plan: FlyPlan = { from: parked, to: home, dur: flyDuration(parked, home), v0: 0 }
      near(flyCameraAt(plan, 0), parked)
      near(flyCameraAt(plan, 1), home)
    }
  })

  test('the move-in ends exactly on the parked camera, at rest', () => {
    const parked = parkCameraDefault('marte', 3, W, H, {}, 0)
    const plan: FlyPlan = { from: overview, to: parked, dur: flyDuration(overview, parked), v0: 0 }
    near(flyCameraAt(plan, 1), parked)
    const a = flyCameraAt(plan, 0.995).dist
    const b = flyCameraAt(plan, 1).dist
    expect(Math.abs(a - b) / b).toBeLessThan(0.002)
  })

  test('flyCameraAt turns yaw by the shortest arc', () => {
    const from: MapCamera = { yaw: 6.0, pitch: 0.3, dist: 10, target: [0, 0, 0] }
    const to: MapCamera = { yaw: 0.2, pitch: 0.3, dist: 50, target: [0, 0, 0] }
    const mid = flyCameraAt({ from, to, dur: 2, v0: 0 }, 0.5)
    expect(mid.yaw).toBeGreaterThan(6.0 - 1e-9)
  })

  test('flyCameraAt distance grows monotonically from a rest start', () => {
    const from = parkCameraDefault('saturno', 0, W, H, {}, 0)
    const to = mapBodyView('saturno', overview)
    const rest: FlyPlan = { from, to, dur: flyDuration(from, to), v0: 0 }
    let prev = flyCameraAt(rest, 0).dist
    for (let i = 1; i <= 100; i++) {
      const d = flyCameraAt(rest, i / 100).dist
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = d
    }
  })

  test('flyCameraAt stays monotonic with the scroll speed it starts at', () => {
    const from = parkCameraDefault('saturno', 0, W, H, {}, 0)
    const to = mapBodyView('saturno', overview)
    const plan: FlyPlan = { from, to, dur: flyDuration(from, to), v0: 0.9 }
    let prev = flyCameraAt(plan, 0).dist
    for (let i = 1; i <= 100; i++) {
      const d = flyCameraAt(plan, i / 100).dist
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = d
    }
  })

  test('mapBodyView targets the body on the ecliptic at the overview orientation', () => {
    const view = mapBodyView('jupiter', overview)
    const body = mapWorldOf('jupiter')
    expect(view.target).toEqual([body.pos[0], 0, body.pos[2]])
    expect(view.yaw).toBe(overview.yaw)
    expect(view.pitch).toBe(overview.pitch)
    expect(view.dist).toBeLessThan(overview.dist)
    const p = projectMapPoint(view, W, H, body.pos)
    expect(Math.abs(p.x - W / 2)).toBeLessThan(1)
    expect(Math.abs(p.y - H / 2)).toBeLessThan(1)
  })

  test('a body-to-body move is continuous across the bridge', () => {
    const a = parkCameraDefault('marte', 0, W, H, {}, 0)
    const b = parkCameraDefault('neptuno', 0, W, H, {}, 0)
    const bridge = mapBridgeCamera('marte', 'neptuno', overview)
    const leg1: FlyPlan = { from: a, to: bridge, dur: flyDuration(a, bridge), v0: 0 }
    const leg2: FlyPlan = { from: bridge, to: b, dur: flyDuration(bridge, b), v0: 0 }
    near(flyCameraAt(leg1, 1), flyCameraAt(leg2, 0))
    // Both bodies fit the bridge view, and the camera stops there (speed 0).
    const pa = projectMapPoint(bridge, W, H, mapWorldOf('marte').pos)
    const pb = projectMapPoint(bridge, W, H, mapWorldOf('neptuno').pos)
    for (const p of [pa, pb]) {
      expect(p.x).toBeGreaterThan(0)
      expect(p.x).toBeLessThan(W)
      expect(p.y).toBeGreaterThan(0)
      expect(p.y).toBeLessThan(H)
    }
    const end = flyCameraAt(leg1, 1).dist
    expect(Math.abs(flyCameraAt(leg1, 0.995).dist - end) / end).toBeLessThan(0.002)
  })
})

describe('tiles', () => {
  function tilesFor(id: BodyId, at?: MapCamera) {
    const cam = at ?? parkCameraDefault(id, 0, W, H, {}, 0)
    const pr = projectMap(cam, W, H)
    const st = {
      map: {
        data: new Float32Array(0),
        selected: 0,
        highlight: -1,
        moon: 0,
        w: W,
        h: H,
        bodies: pr.bodies,
        orbits: pr.orbits,
        cam: pr.cam,
        focus: { id, w: 1 },
      },
    } as unknown as RenderState
    return { cam, tiles: mapTiles(st, W, H) }
  }

  test("a tile's camera distance is the true distance in body radii", () => {
    const { cam, tiles } = tilesFor('jupiter')
    const jup = tiles.find((t) => t.id === 'jupiter')!
    expect(jup.dist).toBeCloseTo(cam.dist / mapWorldOf('jupiter').radius, 6)
    expect(jup.focus).toBe(1)
    expect(jup.opacity).toBe(1)
  })

  test("a far tile's camera distance is capped, with its silhouette still the screen radius", () => {
    const { tiles } = tilesFor('tierra')
    for (const t of tiles) expect(t.dist).toBeLessThanOrEqual(90)
    const far = tiles.find((t) => t.id === 'neptuno')
    if (far) expect(far.dist).toBe(90)
  })

  test("Jupiter's tile is padded past its moons' orbits (2.85 radii)", () => {
    const { cam, tiles } = tilesFor('jupiter', mapBodyView('jupiter', overviewCamera(W, H)))
    const jup = tiles.find((t) => t.id === 'jupiter')!
    const r = projectMap(cam, W, H).bodies.find((b) => b.id === 'jupiter')!.r
    // lens.z = pad * r / (vh / 2) (the radial fade's outer edge), in the tile's isotropic units.
    expect((jup.lensZ * (jup.vh / 2)) / r).toBeCloseTo(4, 6)
  })

  test('the focus tile covers the whole viewport once its padded square does, with no radial fade', () => {
    const { tiles } = tilesFor('sol')
    const sun = tiles.find((t) => t.id === 'sol')!
    expect([sun.x, sun.y, sun.vw, sun.vh]).toEqual([0, 0, W, H])
    expect(sun.lensZ).toBe(0)
    expect(sun.opacity).toBe(1)
  })
})

describe('deep-zoom entry', () => {
  const side = Math.min(W, H)

  test('fires once a body fills ENTER_FRAC of the short side', () => {
    const cam = framing(0.2, 0.4, 'marte', { x: 640, y: 400, r: side * (ENTER_FRAC + 0.05) })
    expect(mapZoomEnterBody(cam, W, H, null)).toBe('marte')
    // Zoom-to-cursor drifts the body from the cursor: it still counts while its centre is on canvas.
    expect(mapZoomEnterBody(cam, W, H, [100, 100])).toBe('marte')
  })

  test('does not fire below ENTER_FRAC', () => {
    const cam = framing(0.2, 0.4, 'marte', { x: 640, y: 400, r: side * (ENTER_FRAC - 0.05) })
    expect(mapZoomEnterBody(cam, W, H, null)).toBeNull()
  })

  test('ignores a big body whose centre is off the canvas', () => {
    const cam = framing(0.2, 0.4, 'marte', { x: -40, y: 400, r: side * 0.4 })
    expect(mapZoomEnterBody(cam, W, H, null)).toBeNull()
  })

  test('skips the body it is told is not drawn', () => {
    const cam = framing(0.2, 0.4, 'marte', { x: 640, y: 400, r: side * 0.3 })
    expect(mapZoomEnterBody(cam, W, H, null, 'marte')).toBeNull()
  })

  test('returns null in the overview', () => {
    expect(mapZoomEnterBody(overviewCamera(W, H), W, H, null)).toBeNull()
  })
})
