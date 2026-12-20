// Texture payloads, planet texture slots and GPU limits of the scene.
import type { MipLevel } from './texpack'

// `mips`: a precomputed mip chain (level 0 = the image), e.g. from the decode worker; without it the
// chain is built on the CPU at upload.
export interface SkyImage {
  width: number
  height: number
  rgba: Uint8Array
  mips?: MipLevel[]
}

export interface EarthImages {
  day: { width: number; height: number; rgba: Uint8Array; mips?: MipLevel[] } // day RGB + night lights in A
  ocean: { width: number; height: number; r: Uint8Array; mips?: MipLevel[] }
}

// Planet map slots (binding names in planets.wgsl). Colour maps are sRGB.
export type PlanetTexKey =
  | 'lunaTex'
  | 'lunaHeight'
  | 'marsTex'
  | 'marsHeight'
  | 'jupiterTex'
  | 'saturnTex'
  | 'ringTex'
  | 'neptuneTex'
  | 'ioTex'
  | 'europaTex'
  | 'ganymedeTex'
  | 'callistoTex'

export type PlanetImages = Partial<
  Record<PlanetTexKey, { width: number; height: number; rgba: Uint8Array; mips?: MipLevel[] }>
>

// Texture slots map.wgsl binds (subset of PLANET_TEX keys).
export const MAP_TEX_KEYS = new Set<PlanetTexKey>([
  'lunaTex',
  'marsTex',
  'jupiterTex',
  'saturnTex',
  'ringTex',
  'neptuneTex',
])

export const PLANET_FILES: Record<PlanetTexKey, string> = {
  lunaTex: 'luna_albedo.jpg',
  lunaHeight: 'luna_height.png',
  marsTex: 'marte_albedo.jpg',
  marsHeight: 'marte_height.png',
  jupiterTex: 'jupiter_albedo.jpg',
  saturnTex: 'saturno_albedo.jpg',
  ringTex: 'saturno_rings.png',
  neptuneTex: 'neptuno_albedo.jpg',
  ioTex: 'io_albedo.jpg',
  europaTex: 'europa_albedo.jpg',
  ganymedeTex: 'ganymedes_albedo.jpg',
  callistoTex: 'callisto_albedo.jpg',
}

// Planet maps: colour = sRGB, height/clouds = linear.
export const PLANET_TEX_SRGB: Record<PlanetTexKey, boolean> = {
  lunaTex: true,
  lunaHeight: false,
  marsTex: true,
  marsHeight: false,
  jupiterTex: true,
  saturnTex: true,
  ringTex: true,
  neptuneTex: true,
  ioTex: true,
  europaTex: true,
  ganymedeTex: true,
  callistoTex: true,
}

export const REQUIRED_LIMITS = { maxStorageBuffersInVertexStage: 1 } as const
