import { useEffect, useSyncExternalStore } from 'react'
import type { SceneController, SceneEvent } from '@site/scene/api'
import { browserStorage, createAutosaveStorage } from './autosave'
import { trackView } from './scene-view'

// One scene per page, kept across route changes (WebGPU device, textures and the settings store
// survive navigating to the blog and back). The scene module is a separate chunk: the page's first
// paint and its prerendered HTML never wait for it.

export const autosave = createAutosaveStorage(
  typeof window === 'undefined' ? null : browserStorage(),
)

let controller: SceneController | null = null
let loading: Promise<SceneController> | null = null
const waiting = new Set<() => void>()

export function loadScene(): Promise<SceneController> {
  loading ??= import('@site/scene/api').then((m) => {
    controller = m.createSceneController({ storage: autosave })
    trackView(controller)
    // Test hook for the screenshot scripts (dev server only).
    if (import.meta.env.DEV) Object.assign(window, { __scene: controller })
    for (const listener of [...waiting]) listener()
    return controller
  })
  return loading
}

export const getScene = () => controller

/** The controller once its chunk is loaded (null before). */
export function useScene(): SceneController | null {
  return useSyncExternalStore(
    (cb) => {
      waiting.add(cb)
      return () => void waiting.delete(cb)
    },
    () => controller,
    () => null,
  )
}

export function useSceneEvents(listener: (e: SceneEvent) => void) {
  const scene = useScene()
  useEffect(() => {
    if (!scene) return undefined
    const off = scene.on(listener)
    return () => off()
  }, [scene, listener])
}
