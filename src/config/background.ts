import type { L } from '../i18n/types'
import { projects } from './projects'

// ─── Background / Story ───

export const background = {
  heading: {
    en: 'How I got here',
    es: 'Cómo llegué acá',
  } satisfies L,
  paragraphs: {
    en: [
      'I started programming at 14 because the roleplay servers I played did not have what I wanted. Building Ad Astra meant learning from scratch what a variable was, how it works and how a script runs, on my own.',
      'That is still the pattern: find what is missing, learn the tools and build it for whoever will use it. Today I focus on tools for young people.',
    ],
    es: [
      'Empecé a programar a los 14 porque los servidores de rol que jugaba no tenían lo que buscaba. Hacer Ad Astra significó aprender de cero qué era una variable, cómo funciona y cómo se ejecuta un script, por mi cuenta.',
      'Ese es el patrón que sigo: detectar lo que falta, aprender las herramientas y construirlo para quien lo va a usar. Hoy me enfoco en herramientas para gente joven.',
    ],
  } satisfies L<readonly string[]>,
  stats: [
    { value: '14', label: { en: 'Started coding at', es: 'Edad al empezar' } satisfies L },
    {
      value: String(projects.filter((p) => p.status === 'live' || p.status === 'building').length),
      label: { en: 'Active projects', es: 'Proyectos activos' } satisfies L,
    },
    { value: 'Uruguay', label: { en: 'Based in', es: 'Ubicación' } satisfies L },
  ],
} as const
