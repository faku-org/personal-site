import type { Era } from './types'

// ─── Eras ───
// `id` drives the CSS hook `.era--<id>`; adding one needs a rule in Timeline.css.

export const eras: readonly Era[] = [
  {
    id: 'roots',
    label: { en: 'Roots', es: 'Raíces' },
    range: '2021 — 2024',
    blurb: {
      en: 'Servers and communities with real players. Ad Astra was the only project in this era.',
      es: 'Servidores y comunidades con jugadores reales. Ad Astra fue el único proyecto de esta etapa.',
    },
  },
  {
    id: 'studio',
    label: { en: 'The Studio', es: 'El Estudio' },
    range: '2025',
    blurb: {
      en: 'The studio starts in 2025, and the work moves from running servers to building its own products.',
      es: 'El estudio arranca en 2025 y el trabajo pasa de gestionar servidores a construir productos propios.',
    },
  },
  {
    id: 'velocity',
    label: { en: 'Velocity', es: 'Velocidad' },
    range: '2026',
    blurb: {
      en: 'Eleven projects start in 2026, with JobIt live.',
      es: 'Once proyectos arrancan en 2026, con JobIt en producción.',
    },
  },
]
