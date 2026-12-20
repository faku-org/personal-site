import type { L } from '../i18n/types'

/** Chrome of the space shell. Content lives in `src/config.ts` and `stops.ts`. */
export const s = {
  skipToContent: { es: 'Saltar al contenido', en: 'Skip to content' },
  home: { es: 'Facundo Presa, inicio', en: 'Facundo Presa, home' },
  siteNav: { es: 'Sitio', en: 'Site' },

  routeLabel: { es: 'Ruta', en: 'Route' },
  routeNav: { es: 'Ruta por el sistema', en: 'Route through the system' },
  startHere: { es: 'Empezá acá', en: 'Start here' },
  youAreHere: { es: 'Estás acá', en: 'You are here' },
  travelTo: { es: (b: string) => `Viajar a ${b}`, en: (b: string) => `Travel to ${b}` },
  prevStop: { es: 'Parada anterior', en: 'Previous stop' },
  nextStop: { es: 'Parada siguiente', en: 'Next stop' },
  map: { es: 'Mapa', en: 'Map' },
  mapHint: {
    es: 'Elegí un planeta en la ruta.',
    en: 'Pick a planet on the route.',
  },

  timeline: { es: 'Línea de tiempo', en: 'Timeline' },
  blog: { es: 'Blog', en: 'Blog' },
  wiki: { es: 'Wiki', en: 'Wiki' },
  lightVersion: { es: 'Abrir la versión ligera (texto)', en: 'Open the light version (text)' },
  settings: { es: 'Ajustes', en: 'Settings' },
  languageToggle: { es: 'Switch to English', en: 'Cambiar a español' },

  panelClose: { es: 'Cerrar panel', en: 'Close panel' },
  panelBack: { es: 'Volver a los proyectos', en: 'Back to projects' },
  projectsCount: {
    es: (n: number) => `${n} proyecto${n === 1 ? '' : 's'}`,
    en: (n: number) => `${n} project${n === 1 ? '' : 's'}`,
  },
  moons: { es: 'Lunas', en: 'Moons' },
  visit: { es: (n: string) => `Ir a ${n}`, en: (n: string) => `Visit ${n}` },
  readStory: { es: 'Ver la historia', en: 'Read the story' },
  stack: { es: 'Stack', en: 'Stack' },
  role: { es: 'Rol', en: 'Role' },
  livesIn: { es: 'Organización', en: 'Organization' },
  paused: { es: 'En pausa', en: 'On hold' },
  openBlog: { es: 'Abrir el blog', en: 'Open the blog' },
  blogLead: {
    es: 'Notas del blog.',
    en: 'Blog notes.',
  },
  openTimeline: { es: 'Ver la línea de tiempo', en: 'See the timeline' },
  roadmapSoon: {
    es: 'El roadmap público todavía no está publicado.',
    en: 'The public roadmap is not published yet.',
  },
  homeLead: {
    es: 'Cada planeta es una parte de lo que hago.',
    en: 'Each planet is part of what I do.',
  },
  goToStart: { es: 'Ir a la Tierra', en: 'Go to Earth' },
  // The Sun's panel: Home and Contact side by side (Contact used to be the Pulsar's stop, #39).
  sunSections: { es: 'Secciones del Sol', en: 'Sun sections' },
  tabHome: { es: 'Inicio', en: 'Home' },
  tabContact: { es: 'Contacto', en: 'Contact' },
  contactLead: {
    es: 'Para hablar conmigo alcanza un mail.',
    en: 'To reach me, one email is enough.',
  },

  // Introduction (first visit, re-opened from the route) and the boot cover.
  introLabel: { es: 'Introducción', en: 'Introduction' },
  introOpen: { es: 'Cómo funciona este sitio', en: 'How this site works' },
  introKicker: { es: 'Portafolio de Facundo Presa', en: 'Facundo Presa’s portfolio' },
  introTitle: {
    es: 'Un portafolio con forma de sistema solar',
    en: 'A portfolio shaped like a solar system',
  },
  introLead: {
    es: 'Soy desarrollador y diseñador de software en Uruguay. Cada planeta es una parte de lo que hago: organizaciones, proyectos, el blog, el roadmap y el contacto.',
    en: 'I am a software developer and designer in Uruguay. Each planet is part of what I do: organizations, projects, the blog, the roadmap and contact.',
  },
  introStepsLabel: { es: 'Cómo moverte', en: 'How to move around' },
  introStepPick: {
    es: 'Elegí una parada en la ruta o tocá un planeta en el mapa para viajar ahí.',
    en: 'Pick a stop on the route or click a planet on the map to travel there.',
  },
  introStepZoom: {
    es: 'En un planeta, arrastrá para girar y usá la rueda para acercarte. Si te alejás mucho, volvés al mapa.',
    en: 'On a planet, drag to turn and use the wheel to zoom. Zoom far out and you are back on the map.',
  },
  introStepZoomTouch: {
    es: 'Arrastrá el mapa para recorrerlo. En un planeta, pellizcá para acercarte; si te alejás mucho, volvés al mapa.',
    en: 'Drag the map to explore it. On a planet, pinch to zoom; pinch far out and you are back on the map.',
  },
  introStepKeys: {
    es: 'Con el teclado, ← → recorren la ruta y Esc cierra. Todo está también en texto en la Wiki.',
    en: 'On a keyboard, ← → walk the route and Esc closes. Everything is also in text in the Wiki.',
  },
  introEnter: { es: 'Entrar al sistema', en: 'Enter the system' },
  introWiki: { es: 'Leer la versión en texto', en: 'Read the text version' },
  introPreparing: { es: 'Preparando la escena…', en: 'Preparing the scene…' },
  introReady: { es: 'La escena está lista.', en: 'The scene is ready.' },
  introStill: {
    es: 'Sin escena 3D en este equipo: vas a ver imágenes fijas.',
    en: 'No 3D scene on this device: you will see still images.',
  },
  booting: { es: 'Entrando al sistema…', en: 'Entering the system…' },

  traveling: { es: (b: string) => `Viajando a ${b}`, en: (b: string) => `Travelling to ${b}` },
  arriving: { es: 'Entrando al sistema', en: 'Entering the system' },
  skipTrip: { es: 'Llegar ahora', en: 'Arrive now' },

  sceneOff: {
    es: 'Escena 3D apagada: se ve una imagen fija.',
    en: '3D scene off: showing a still image.',
  },
  noWebgpu: {
    es: 'Este navegador no tiene WebGPU: se ve una imagen fija.',
    en: 'This browser has no WebGPU: showing a still image.',
  },
  sceneError: {
    es: 'No se pudo iniciar la escena 3D: se ve una imagen fija.',
    en: 'The 3D scene could not start: showing a still image.',
  },

  // Settings
  settingsTitle: { es: 'Ajustes de la escena', en: 'Scene settings' },
  settingsClose: { es: 'Cerrar ajustes', en: 'Close settings' },
  settingsSections: { es: 'Secciones', en: 'Sections' },
  sectionQuality: { es: 'Calidad', en: 'Quality' },
  sectionEffects: { es: 'Efectos', en: 'Effects' },
  sectionMotion: { es: 'Movimiento', en: 'Motion' },
  sectionSound: { es: 'Sonido', en: 'Sound' },
  privacy: {
    es: 'Los ajustes se guardan solos, solo en este dispositivo.',
    en: 'Settings save themselves, only on this device.',
  },
  resetAll: { es: 'Restablecer todo', en: 'Reset everything' },
  resetConfirm: {
    es: '¿Volver todos los ajustes a sus valores de fábrica?',
    en: 'Return every setting to its default?',
  },
  saving: { es: 'Guardando…', en: 'Saving…' },
  saved: { es: 'Guardado', en: 'Saved' },
  saveError: {
    es: 'No se pudo guardar en este dispositivo.',
    en: 'Could not save on this device.',
  },
  retry: { es: 'Reintentar', en: 'Retry' },
  cancel: { es: 'Cancelar', en: 'Cancel' },

  qualityLabel: { es: 'Calidad de imagen', en: 'Image quality' },
  qualityHelp: {
    es: 'Automática elige según tu placa de video y baja sola si la escena se traba.',
    en: 'Automatic picks from your graphics card and steps down on its own if the scene stutters.',
  },
  qualityAuto: { es: 'Automática', en: 'Automatic' },
  qualityInUse: {
    es: (t: string, auto: boolean) => `En uso: ${t}${auto ? ' (automática)' : ''}`,
    en: (t: string, auto: boolean) => `In use: ${t}${auto ? ' (automatic)' : ''}`,
  },
  scene3d: { es: 'Escena 3D', en: '3D scene' },
  scene3dHelp: {
    es: 'Apagada, el sitio muestra imágenes fijas y no usa la placa de video.',
    en: 'Off, the site shows still images and does not use the graphics card.',
  },

  glow: { es: 'Resplandor', en: 'Glow' },
  glowHelp: {
    es: 'Luz alrededor del Sol y las estrellas.',
    en: 'Light around the Sun and the stars.',
  },
  lensing: { es: 'Distorsión', en: 'Distortion' },
  lensingHelp: {
    es: 'La luz que se curva en el borde de las atmósferas.',
    en: 'Light bending at the edge of atmospheres.',
  },
  particles: { es: 'Partículas', en: 'Particles' },
  particlesHelp: {
    es: 'Plasma del Sol y estrellas del viaje. Apagadas, la escena pesa menos.',
    en: 'Solar plasma and travel stars. Off, the scene is lighter.',
  },
  followQuality: { es: 'Según la calidad', en: 'Follows quality' },
  useQualityValue: { es: 'Volver al valor de la calidad', en: 'Back to the quality value' },
  on: { es: 'Prendido', en: 'On' },
  off: { es: 'Apagado', en: 'Off' },

  motionLabel: { es: 'Movimiento', en: 'Motion' },
  motionHelp: {
    es: 'Reducido muestra cuadros fijos y cambia de planeta con un fundido.',
    en: 'Reduced shows still frames and changes planet with a fade.',
  },
  motionSystem: { es: 'Como el sistema', en: 'Like the system' },
  motionFull: { es: 'Completo', en: 'Full' },
  motionReduced: { es: 'Reducido', en: 'Reduced' },
  motionSystemNow: {
    es: (reduced: boolean) => `Tu sistema pide movimiento ${reduced ? 'reducido' : 'completo'}.`,
    en: (reduced: boolean) => `Your system asks for ${reduced ? 'reduced' : 'full'} motion.`,
  },
  skipTravel: { es: 'Saltar los viajes', en: 'Skip the trips' },
  skipTravelHelp: {
    es: 'Sin salto a la velocidad de la luz: se pasa de un planeta a otro con un fundido.',
    en: 'No faster-than-light jump: planets change with a fade.',
  },

  soundEnabled: { es: 'Sonido', en: 'Sound' },
  soundHelp: {
    es: 'Sonido dentro de la nave y la radio de cada planeta.',
    en: "Sound inside the ship and each planet's radio.",
  },
  soundCredits: {
    es: 'Grabaciones de NASA y la Universidad de Iowa (CC BY 4.0); el resto es sintetizado.',
    en: 'Recordings by NASA and the University of Iowa (CC BY 4.0); the rest is synthesized.',
  },
  soundCreditsLink: { es: 'Ver créditos de audio', en: 'Audio credits' },
  volume: { es: 'Volumen', en: 'Volume' },
} satisfies Record<string, L<unknown>>

/** Boot cover stages (SpaceIntro): localized message per loader step, plus the slow-device hint. */
export const sd = {
  engine: { es: 'Preparando el motor gráfico…', en: 'Starting the graphics engine…' },
  shaders: { es: 'Compilando la escena…', en: 'Compiling the scene…' },
  firstFrame: { es: 'Encendiendo el Sol…', en: 'Lighting up the Sun…' },
  system: { es: 'Cargando el sistema…', en: 'Loading the system…' },
  slow: {
    es: 'La primera vez puede tardar unos segundos en dispositivos lentos.',
    en: 'The first time can take a few seconds on slow devices.',
  },
} satisfies Record<string, L>

export const tierLabels = {
  baja: { es: 'Baja', en: 'Low' },
  media: { es: 'Media', en: 'Medium' },
  alta: { es: 'Alta', en: 'High' },
  ultra: { es: 'Ultra', en: 'Ultra' },
} as const
