import type { BodyId } from '@site/scene/api'
import type { L } from '../i18n/types'
import { w } from './wikiStrings'

/** Poster file basename used for the horizon planet and article photo (public/wiki/<file>-<tier>.webp). */
export const WIKI_POSTER: Record<BodyId, string> = {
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

export type WikiPhotoTier = 'low' | 'mid' | 'high'

/** Responsive photo tiers: 640x360 (low), 1280x720 (mid), 1920x1080 (high). */
export function wikiPosterUrl(id: BodyId, tier: WikiPhotoTier): string {
  return `/wiki/${WIKI_POSTER[id]}-${tier}.webp`
}

export interface PlanetFact {
  label: L
  value: L
}

/** Short, stable facts per stop: well-known astronomy values plus the site's own roles. */
export const PLANET_FACTS: Record<BodyId, readonly PlanetFact[]> = {
  sol: [
    {
      label: w.factType,
      value: { es: 'Estrella enana amarilla (G2V)', en: 'Yellow dwarf star (G2V)' },
    },
    { label: w.factDiameter, value: { es: '1.392.700 km', en: '1,392,700 km' } },
    { label: w.factDay, value: { es: '~25 días en el ecuador', en: '~25 days at the equator' } },
    { label: w.factMoons, value: { es: '8 planetas', en: '8 planets' } },
  ],
  tierra: [
    { label: w.factType, value: { es: 'Planeta rocoso', en: 'Rocky planet' } },
    {
      label: w.factDistance,
      value: { es: '1 UA · 149,6 M km del Sol', en: '1 AU · 149.6 M km from the Sun' },
    },
    { label: w.factDiameter, value: { es: '12.742 km', en: '12,742 km' } },
    { label: w.factDay, value: { es: '23 h 56 min', en: '23 h 56 min' } },
    { label: w.factMoons, value: { es: '1 (la Luna)', en: '1 (the Moon)' } },
  ],
  luna: [
    { label: w.factType, value: { es: 'Satélite natural', en: 'Natural satellite' } },
    {
      label: w.factDistance,
      value: { es: '384.400 km de la Tierra', en: '384,400 km from Earth' },
    },
    { label: w.factDiameter, value: { es: '3.474 km', en: '3,474 km' } },
    { label: w.factDay, value: { es: '27,3 días', en: '27.3 days' } },
  ],
  marte: [
    { label: w.factType, value: { es: 'Planeta rocoso', en: 'Rocky planet' } },
    {
      label: w.factDistance,
      value: { es: '1,52 UA · 227,9 M km del Sol', en: '1.52 AU · 227.9 M km from the Sun' },
    },
    { label: w.factDiameter, value: { es: '6.779 km', en: '6,779 km' } },
    { label: w.factDay, value: { es: '24 h 37 min', en: '24 h 37 min' } },
    { label: w.factMoons, value: { es: '2 (Fobos y Deimos)', en: '2 (Phobos and Deimos)' } },
  ],
  jupiter: [
    { label: w.factType, value: { es: 'Gigante gaseoso', en: 'Gas giant' } },
    {
      label: w.factDistance,
      value: { es: '5,20 UA · 778,5 M km del Sol', en: '5.20 AU · 778.5 M km from the Sun' },
    },
    { label: w.factDiameter, value: { es: '139.820 km', en: '139,820 km' } },
    { label: w.factDay, value: { es: '9 h 56 min', en: '9 h 56 min' } },
    {
      label: w.factMoons,
      value: {
        es: 'Más de 90; las cuatro galileanas son Ío, Europa, Ganímedes y Calisto',
        en: 'Over 90; the four Galilean moons are Io, Europa, Ganymede and Callisto',
      },
    },
  ],
  saturno: [
    { label: w.factType, value: { es: 'Gigante gaseoso', en: 'Gas giant' } },
    {
      label: w.factDistance,
      value: { es: '9,58 UA · 1.434 M km del Sol', en: '9.58 AU · 1,434 M km from the Sun' },
    },
    { label: w.factDiameter, value: { es: '116.460 km', en: '116,460 km' } },
    { label: w.factDay, value: { es: '10 h 34 min', en: '10 h 34 min' } },
    { label: w.factMoons, value: { es: 'Más de 100', en: 'Over 100' } },
  ],
  neptuno: [
    { label: w.factType, value: { es: 'Gigante helado', en: 'Ice giant' } },
    {
      label: w.factDistance,
      value: { es: '30,1 UA · 4.495 M km del Sol', en: '30.1 AU · 4,495 M km from the Sun' },
    },
    { label: w.factDiameter, value: { es: '49.244 km', en: '49,244 km' } },
    { label: w.factDay, value: { es: '16 h 6 min', en: '16 h 6 min' } },
    {
      label: w.factMoons,
      value: { es: '16 conocidas; la mayor es Tritón', en: '16 known; the largest is Triton' },
    },
  ],
  salto: [
    { label: w.factType, value: { es: 'Espacio profundo', en: 'Deep space' } },
    { label: w.factDistance, value: { es: 'Más allá de Neptuno', en: 'Beyond Neptune' } },
    { label: w.factDay, value: { es: '—', en: '—' } },
  ],
  pulsar: [
    { label: w.factType, value: { es: 'Estrella de neutrones', en: 'Neutron star' } },
    { label: w.factDiameter, value: { es: '~20 km', en: '~20 km' } },
    { label: w.factDay, value: { es: '1,25 s (rotación)', en: '1.25 s (rotation)' } },
  ],
}
