import { useEffect, useRef } from 'react'
import { useLocale } from '../i18n/useLocale'
import { loadScene, useScene } from './scene'
import { useSceneView } from './scene-view'
import { stopById } from './stops'

/**
 * The persistent full-screen canvas. Mounted once at the app root so the WebGPU device and its
 * textures survive route changes; it only renders while `active` (the space routes).
 * Without WebGPU, or with the 3D scene off, it shows the baked poster of the current body.
 */
export default function SceneStage({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scene = useScene()
  const view = useSceneView()
  const { t } = useLocale()

  useEffect(() => {
    if (!active) return
    void loadScene()
  }, [active])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!scene || !canvas) return
    void scene.init(canvas)
  }, [scene])

  useEffect(() => {
    if (!scene) return
    if (active) scene.resume()
    else scene.pause()
  }, [scene, active])

  // Pointer picking on the canvas: the route legend is the keyboard way to travel.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onClick = (e: MouseEvent) => scene?.pick(e.clientX, e.clientY)
    canvas.addEventListener('click', onClick)
    return () => canvas.removeEventListener('click', onClick)
  }, [scene])

  const poster = scene && view.fallback ? scene.posterUrl(view.body) : ''

  return (
    <div className="scene-stage" hidden={!active} aria-hidden={!poster}>
      <canvas ref={canvasRef} className="scene-stage__canvas" />
      {poster && (
        <img
          key={poster}
          className="scene-stage__poster"
          src={poster}
          alt={t(stopById[view.body].body)}
          decoding="async"
        />
      )}
    </div>
  )
}
