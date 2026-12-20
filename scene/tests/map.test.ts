import { describe, expect, test } from 'bun:test'
import {
  mapEclipticHit,
  mapWorldOf,
  overviewCamera,
  projectMap,
  projectMapPoint,
  zoomMapCamera,
} from '../src/map'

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
