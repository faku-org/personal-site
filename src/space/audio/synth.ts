// Web Audio synthesis for the ship layer and the radio bed graph.
// Everything takes a BaseAudioContext, so the same code runs live (AudioContext) and
// offline (OfflineAudioContext) for the render script.

export * from './synth-master'
export * from './synth-noise'
export * from './synth-ship'
export * from './synth-radio'
