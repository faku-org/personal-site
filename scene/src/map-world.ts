// System map world: bodies, real scales and their circular ecliptic orbits (Y up) around the Sun,
// shared by the adapter (hit-testing, DOM labels, halo) and the renderer (map.wgsl, orbits.wgsl).
//
// The order here is the route's body order; indexes match the arrays passed to the shaders.
import { BODY_IDS, type BodyId } from './api/contract'
import type { MapWorldBody } from './map-types'

// The route's body order is the contract's body list.
export const MAP_BODIES: readonly BodyId[] = BODY_IDS

/** Floats per body in the shader buffer: (x, y, r, index) and (orbit, rx, ry, 0; the Sun: pan). */
export const MAP_STRIDE = 8

// Sizes and distances are compressed with separate exponents (Faku #56: "una escala mucho mas real
// de distancias y tamaños"). Sizes keep the planets readable discs (the Sun 7x Earth, not 109x);
// distances are far less compressed (sqrt), so the focused body owns the frame and Mars is a dot
// from Earth. A moon's size is its real ratio to its parent; its orbit follows the distance law.
export const MAP_SIZE_EXP = 0.42
export const MAP_DIST_EXP = 0.5
const EARTH_KM = 6371
const toR = (km: number) => (km / EARTH_KM) ** MAP_SIZE_EXP
const toD = (km: number) => (km / EARTH_KM) ** MAP_DIST_EXP
const DEG = Math.PI / 180

export const MAP_FOV_Y = 38 * DEG
export const MAP_PITCH_MIN = 6 * DEG
export const MAP_PITCH_MAX = 88 * DEG
export const MAP_DIST_MIN = 1.2
export const MAP_DIST_MAX_FACTOR = 2.2

const SALTO_KM = 7.375e9

interface WorldSpec {
  id: BodyId
  radius: number
  orbit: 0 | 1 | 2
  center?: 'tierra'
  orbitKm?: number
  phaseDeg?: number
}

// Real radii (km, by MAP_SIZE_EXP) and orbit distances (km, by MAP_DIST_EXP). Luna's size is its real
// ratio to Earth. Salto is a symbol.
const WORLD_SPECS: readonly WorldSpec[] = [
  { id: 'sol', radius: toR(696000), orbit: 0 },
  { id: 'tierra', radius: toR(6371), orbit: 1, orbitKm: 149.6e6, phaseDeg: 215 },
  {
    id: 'luna',
    radius: toR(6371) * (1737 / 6371),
    orbit: 2,
    center: 'tierra',
    orbitKm: 384400,
    phaseDeg: 250,
  },
  { id: 'marte', radius: toR(3390), orbit: 1, orbitKm: 228.0e6, phaseDeg: 250 },
  { id: 'jupiter', radius: toR(69911), orbit: 1, orbitKm: 778.5e6, phaseDeg: 200 },
  { id: 'saturno', radius: toR(58232), orbit: 1, orbitKm: 1.4267e9, phaseDeg: 232 },
  { id: 'neptuno', radius: toR(24622), orbit: 1, orbitKm: 4.4951e9, phaseDeg: 196 },
  // Salto: a probe at the Kuiper belt's outer edge (~49 AU), past Neptune.
  { id: 'salto', radius: 0.8, orbit: 1, orbitKm: SALTO_KM, phaseDeg: 218 },
]

function buildWorld(): MapWorldBody[] {
  const out: MapWorldBody[] = []
  const byId = new Map<BodyId, MapWorldBody>()
  for (const s of WORLD_SPECS) {
    let center: [number, number, number] = [0, 0, 0]
    let orbitDist = 0
    let phase = 0
    let pos: [number, number, number] = [0, 0, 0]
    if (s.orbitKm !== undefined && s.phaseDeg !== undefined) {
      orbitDist = toD(s.orbitKm)
      phase = s.phaseDeg * DEG
      if (s.center === 'tierra') {
        const earth = byId.get('tierra')!
        center = [earth.pos[0], earth.pos[1], earth.pos[2]]
      }
      pos = [
        center[0] + orbitDist * Math.cos(phase),
        center[1],
        center[2] + orbitDist * Math.sin(phase),
      ]
    }
    const body: MapWorldBody = {
      id: s.id,
      radius: s.radius,
      orbit: s.orbit,
      center,
      orbitDist,
      phase,
      pos,
    }
    out.push(body)
    byId.set(body.id, body)
  }
  return out
}

export const MAP_WORLD: readonly MapWorldBody[] = buildWorld()
const WORLD_BY_ID = new Map<BodyId, MapWorldBody>(MAP_WORLD.map((b) => [b.id, b]))
export function mapWorldOf(id: BodyId): MapWorldBody {
  return WORLD_BY_ID.get(id)!
}
