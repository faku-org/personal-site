import type { L } from '../i18n/types.ts'
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME } from '../seo/site.ts'
import type { StopId } from './stops.ts'

/** Unique <title> and description per stop and locale. Descriptions open with a definition. */
export const stopMeta: Readonly<Record<StopId, { title: L; description: L }>> = {
  sol: { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
  tierra: {
    title: { es: `Sobre mí — ${SITE_NAME}`, en: `About — ${SITE_NAME}` },
    description: {
      es: 'Facundo Presa empezó a programar a los 14 en Uruguay. Su historia, sus valores y lo que construye por su cuenta: JobIt, LearnIt, MindVault, SearchIt y Cipher.',
      en: 'Facundo Presa started programming at 14 in Uruguay. His story, his values and what he builds on his own: JobIt, LearnIt, MindVault, SearchIt and Cipher.',
    },
  },
  luna: {
    title: { es: `Blog — ${SITE_NAME}`, en: `Blog — ${SITE_NAME}` },
    description: {
      es: 'El blog de Facundo Presa: textos sobre tecnología, diseño, arquitectura de software y cómo se construyen productos.',
      en: 'Thoughts on tech, design, and building things — writing by Facundo Presa on software architecture, engineering and shipping products.',
    },
  },
  marte: {
    title: { es: `WeFaber — ${SITE_NAME}`, en: `WeFaber — ${SITE_NAME}` },
    description: {
      es: 'WeFaber es el estudio de software e IA aplicada de Facundo Presa, desde Uruguay. Sus proyectos: el estudio, Libraria y Talentum.',
      en: 'WeFaber is Facundo Presa’s software and applied AI studio from Uruguay. Its projects: the studio itself, Libraria and Talentum.',
    },
  },
  jupiter: {
    title: { es: `OhMy — ${SITE_NAME}`, en: `OhMy — ${SITE_NAME}` },
    description: {
      es: 'OhMy es la suite de herramientas de Eternum: apps chicas que corren solo en el navegador, sin cuenta. Mail, documentos, grillas, formularios, gráficos, gantt y diagramas.',
      en: 'OhMy is Eternum’s tool suite: small apps that run only in the browser, with no account. Mail, docs, grids, forms, charts, gantt and diagrams.',
    },
  },
  saturno: {
    title: { es: `Eternum — ${SITE_NAME}`, en: `Eternum — ${SITE_NAME}` },
    description: {
      es: 'Eternum es el equipo de clase que hace software de productividad para estudiantes en Uruguay. Su producto es Lux, gestión de recursos informáticos para UTU.',
      en: 'Eternum is a class team building productivity software for students in Uruguay. Its product is Lux, IT resource management for UTU.',
    },
  },
  neptuno: {
    title: { es: `En pausa — ${SITE_NAME}`, en: `On hold — ${SITE_NAME}` },
    description: {
      es: 'Los proyectos en pausa de Facundo Presa: Ad Astra, el servidor de rol en FiveM donde empezó todo, y Novum, un mundo de Minecraft construido sobre geopolítica.',
      en: 'Facundo Presa’s projects on hold: Ad Astra, the FiveM roleplay server where it all began, and Novum, a Minecraft world built on geopolitics.',
    },
  },
  salto: {
    title: { es: `Roadmap — ${SITE_NAME}`, en: `Roadmap — ${SITE_NAME}` },
    description: {
      es: 'El roadmap de Facundo Presa: lo que se prepara en JobIt, LearnIt, MindVault, Novum, Ad Astra y Talentum, sin fechas que no se puedan cumplir.',
      en: 'Facundo Presa’s roadmap: what is being prepared for JobIt, LearnIt, MindVault, Novum, Ad Astra and Talentum, with no dates that cannot be kept.',
    },
  },
  pulsar: {
    title: { es: `Contacto — ${SITE_NAME}`, en: `Contact — ${SITE_NAME}` },
    description: {
      es: 'Cómo contactar a Facundo Presa: correo, redes, información para inversores y respuestas a las preguntas frecuentes.',
      en: 'How to reach Facundo Presa: email, social networks, information for investors and answers to common questions.',
    },
  },
}
