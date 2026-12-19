// Wiring between the React shell (settings store, scene events, first user gesture,
// visibilitychange) and the AudioEngine. The AudioContext is only ever created from
// AudioEngine.unlock(), which runs on the first pointer/key/touch gesture.
import type { SceneController } from '@site/scene/api'
import type { TickVariant } from './cues'
import { AudioEngine } from './engine'

let current: AudioEngine | null = null

/** Attach the audio engine to a loaded scene controller. Returns a cleanup function. */
export function attachSpaceAudio(scene: SceneController): () => void {
  current?.dispose()
  const engine = new AudioEngine(scene)
  current = engine

  engine.applySettings(scene.settings.get().sound)
  const offSettings = scene.settings.subscribe((settings) => engine.applySettings(settings.sound))
  const offEvents = scene.on((event) => engine.handleEvent(event))

  const onGesture = () => engine.unlock()
  const onVisibility = () => engine.setHidden(document.visibilityState === 'hidden')

  window.addEventListener('pointerdown', onGesture, { capture: true, passive: true })
  window.addEventListener('keydown', onGesture, { capture: true })
  window.addEventListener('touchstart', onGesture, { capture: true, passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  if (document.visibilityState === 'hidden') engine.setHidden(true)

  return () => {
    offSettings()
    offEvents()
    window.removeEventListener('pointerdown', onGesture, true)
    window.removeEventListener('keydown', onGesture, true)
    window.removeEventListener('touchstart', onGesture, true)
    document.removeEventListener('visibilitychange', onVisibility)
    if (current === engine) current = null
    engine.dispose()
  }
}

/** Short UI tick for panel open/close (route ticks come from the scene event mapping). */
export function uiTick(variant: TickVariant): void {
  current?.uiTick(variant)
}

export { AudioEngine } from './engine'
export * from './cues'
export * from './crossfade'
export * from './gate'
