// Texture and poster URLs, resolved by the host's bundler. Same files as main.ts (the debug page).

import type { PlanetTexKey } from '../renderer'
import type { BodyId } from './contract'
import dayUrl from '../../assets/earth/day.jpg?url'
import nightUrl from '../../assets/earth/night.jpg?url'
import oceanUrl from '../../assets/earth/ocean.png?url'
import cloudsUrl from '../../assets/planets/tierra_clouds.jpg?url'
import lunaUrl from '../../assets/planets/luna_albedo.jpg?url'
import lunaHeightUrl from '../../assets/planets/luna_height.png?url'
import marsUrl from '../../assets/planets/marte_albedo.jpg?url'
import marsHeightUrl from '../../assets/planets/marte_height.png?url'
import jupiterUrl from '../../assets/planets/jupiter_albedo.jpg?url'
import saturnUrl from '../../assets/planets/saturno_albedo.jpg?url'
import ringsUrl from '../../assets/planets/saturno_rings.png?url'
import neptuneUrl from '../../assets/planets/neptuno_albedo.jpg?url'
import ioUrl from '../../assets/planets/io_albedo.jpg?url'
import europaUrl from '../../assets/planets/europa_albedo.jpg?url'
import ganymedeUrl from '../../assets/planets/ganymedes_albedo.jpg?url'
import callistoUrl from '../../assets/planets/calisto_albedo.jpg?url'
import sky4kUrl from '../../assets/sky/starmap_4k.webp?url'
import sky8kUrl from '../../assets/sky/starmap_8k.webp?url'

export const EARTH_URLS = { day: dayUrl, night: nightUrl, ocean: oceanUrl, clouds: cloudsUrl }

export const SKY_URLS = { '4k': sky4kUrl, '8k': sky8kUrl } as const

export const PLANET_URLS: Record<PlanetTexKey, string> = {
  lunaTex: lunaUrl,
  lunaHeight: lunaHeightUrl,
  marsTex: marsUrl,
  marsHeight: marsHeightUrl,
  jupiterTex: jupiterUrl,
  saturnTex: saturnUrl,
  ringTex: ringsUrl,
  neptuneTex: neptuneUrl,
  ioTex: ioUrl,
  europaTex: europaUrl,
  ganymedeTex: ganymedeUrl,
  callistoTex: callistoUrl,
}

const POSTERS = import.meta.glob('../../posters/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const POSTER_FILE: Record<BodyId, string> = {
  sol: 'sol',
  tierra: 'tierra',
  luna: 'luna',
  marte: 'marte',
  jupiter: 'jupiter',
  saturno: 'saturno',
  neptuno: 'neptuno',
  salto: 'ftl',
  pulsar: 'pulsar',
}

export const posterUrl = (body: BodyId): string =>
  POSTERS[`../../posters/${POSTER_FILE[body]}.webp`] ?? ''
