import { describe, expect, test } from 'bun:test'
import {
  mapEclipticHit,
  mapFocal,
  mapWorldOf,
  overviewCamera,
  projectMap,
  projectMapPoint,
  zoomMapCamera,
} from '../src/map'
import {
  ENTER_FRAC,
  FOCUS_HOLD,
  FOCUS_RELEASE,
  flyCameraAt,
  flyCloseOrientation,
  flyDuration,
  flyFocusWeight,
  mapBodyView,
  mapFramingCamera,
  mapZoomEnterBody,
  type FlyPlan,
} from '../src/map-fly'

describe('system map 3D world', () => {
  test('world radii and orbit distances use the compressed km scale', () => {
    expect(Math.abs(mapWorldOf('tierra').orbitDist - 28.6)).toBeLessThan(0.1)
    expect(Math.abs(mapWorldOf('neptuno').orbitDist - 89.1)).toBeLessThan(0.15)
    expect(Math.abs(mapWorldOf('sol').radius - 4.78)).toBeLessThan(0.02)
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

  test('turning yaw 90 degrees spreads bodies off the Sun-Pulsar line', () => {
    const base = overviewCamera(1280, 800)
    const cam = { ...base, yaw: Math.PI / 2 }
    const map = projectMap(cam, 1280, 800)
    const sun = map.bodies.find((b) => b.id === 'sol')!
    const pulsar = map.bodies.find((b) => b.id === 'pulsar')!
    const dx = pulsar.x - sun.x
    const dy = pulsar.y - sun.y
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

function discOf(cam: Parameters<typeof projectMapPoint>[0], id: Parameters<typeof mapWorldOf>[0]) {
  const body = mapWorldOf(id)
  const p = projectMapPoint(cam, W, H, body.pos)
  return { x: p.x, y: p.y, r: (body.radius * mapFocal(W, H)) / p.zv }
}

describe('map camera moves', () => {
  const overview = overviewCamera(W, H)
  const far = mapBodyView('saturno', overview)
  const o = flyCloseOrientation(far.yaw, far.pitch)
  const near = mapFramingCamera(o.yaw, o.pitch, 'saturno', { x: 640, y: 400, r: 180 }, W, H)
  const plan: FlyPlan = { from: near, to: far, dur: flyDuration(near, far), v0: 0.9 }

  test('flyCameraAt starts on `from` and ends on `to`', () => {
    const a = flyCameraAt(plan, 0)
    const b = flyCameraAt(plan, 1)
    expect(a.dist).toBeCloseTo(near.dist, 6)
    expect(a.yaw).toBeCloseTo(near.yaw, 9)
    expect(a.pitch).toBeCloseTo(near.pitch, 9)
    expect(a.target[0]).toBeCloseTo(near.target[0], 6)
    expect(a.target[2]).toBeCloseTo(near.target[2], 6)
    expect(b.dist).toBeCloseTo(far.dist, 9)
    expect(b.yaw).toBeCloseTo(far.yaw, 9)
    expect(b.pitch).toBeCloseTo(far.pitch, 9)
    expect(b.target[0]).toBeCloseTo(far.target[0], 6)
    expect(b.target[2]).toBeCloseTo(far.target[2], 6)
  })

  test('flyCameraAt distance grows monotonically from a rest start', () => {
    const rest: FlyPlan = { ...plan, v0: 0 }
    let prev = flyCameraAt(rest, 0).dist
    for (let i = 1; i <= 100; i++) {
      const d = flyCameraAt(rest, i / 100).dist
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = d
    }
  })

  test('flyCameraAt stays monotonic with the scroll speed it starts at', () => {
    let prev = flyCameraAt(plan, 0).dist
    for (let i = 1; i <= 100; i++) {
      const d = flyCameraAt(plan, i / 100).dist
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = d
    }
  })

  test('mapFramingCamera reproduces the requested disc within a pixel', () => {
    for (const id of ['saturno', 'jupiter', 'tierra', 'marte'] as const) {
      for (const want of [
        { x: 640, y: 400, r: 180 },
        { x: 606, y: 331, r: 99 },
        { x: 800, y: 500, r: 40 },
      ]) {
        const cam = mapFramingCamera(0.45, 0.32, id, want, W, H)
        const got = discOf(cam, id)
        expect(Math.abs(got.x - want.x)).toBeLessThan(1)
        expect(Math.abs(got.y - want.y)).toBeLessThan(1)
        expect(Math.abs(got.r - want.r)).toBeLessThan(1)
      }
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

  test('the close end of a move is held until the camera is clear of it', () => {
    expect(flyFocusWeight(1)).toBe(1)
    expect(flyFocusWeight(FOCUS_HOLD)).toBe(1)
    expect(flyFocusWeight(FOCUS_RELEASE)).toBe(0)
    expect(flyFocusWeight(10)).toBe(0)
    const mid = flyFocusWeight((FOCUS_HOLD + FOCUS_RELEASE) / 2)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1)
  })
})

describe('deep-zoom entry', () => {
  const side = Math.min(W, H)

  test('fires once a body fills ENTER_FRAC of the short side', () => {
    const cam = mapFramingCamera(
      0.2,
      0.4,
      'marte',
      { x: 640, y: 400, r: side * (ENTER_FRAC + 0.05) },
      W,
      H,
    )
    expect(mapZoomEnterBody(cam, W, H, null)).toBe('marte')
    // Zoom-to-cursor drifts the body from the cursor: it still counts while its centre is on canvas.
    expect(mapZoomEnterBody(cam, W, H, [100, 100])).toBe('marte')
  })

  test('does not fire below ENTER_FRAC', () => {
    const cam = mapFramingCamera(
      0.2,
      0.4,
      'marte',
      { x: 640, y: 400, r: side * (ENTER_FRAC - 0.05) },
      W,
      H,
    )
    expect(mapZoomEnterBody(cam, W, H, null)).toBeNull()
  })

  test('ignores a big body whose centre is off the canvas', () => {
    const cam = mapFramingCamera(0.2, 0.4, 'marte', { x: -40, y: 400, r: side * 0.4 }, W, H)
    expect(mapZoomEnterBody(cam, W, H, null)).toBeNull()
  })

  test('skips the body it is told is not drawn', () => {
    const cam = mapFramingCamera(0.2, 0.4, 'marte', { x: 640, y: 400, r: side * 0.3 }, W, H)
    expect(mapZoomEnterBody(cam, W, H, null, 'marte')).toBeNull()
  })

  test('returns null in the overview', () => {
    expect(mapZoomEnterBody(overviewCamera(W, H), W, H, null)).toBeNull()
  })
})
