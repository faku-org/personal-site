import type { Shaders } from './renderer'
import sun from './shaders/sun.wgsl'
import sunSim from './shaders/sunsim.wgsl'
import sunParticles from './shaders/sunparticles.wgsl'
import sunLoops from './shaders/sunloops.wgsl'
import pulsar from './shaders/pulsar.wgsl'
import pulsarLines from './shaders/pulsarlines.wgsl'
import earth from './shaders/earth.wgsl'
import planets from './shaders/planets.wgsl'
import ftlSim from './shaders/ftlsim.wgsl'
import ftlStars from './shaders/ftlstars.wgsl'
import ftlBg from './shaders/ftlbg.wgsl'
import map from './shaders/map.wgsl'
import orbits from './shaders/orbits.wgsl'
import ftlBlur from './shaders/ftlblur.wgsl'
import haze from './shaders/haze.wgsl'
import bloomDown from './shaders/bloomdown.wgsl'
import bloomUp from './shaders/bloomup.wgsl'
import blend from './shaders/blend.wgsl'
import composite from './shaders/composite.wgsl'
import fxaa from './shaders/fxaa.wgsl'

export const shaders: Shaders = {
  sun,
  sunSim,
  sunParticles,
  sunLoops,
  pulsar,
  pulsarLines,
  earth,
  planets,
  ftlSim,
  ftlStars,
  ftlBg,
  map,
  orbits,
  ftlBlur,
  haze,
  bloomDown,
  bloomUp,
  blend,
  composite,
  fxaa,
}
