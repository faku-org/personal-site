import { useCallback, useSyncExternalStore } from 'react'
import type { Resolved, Settings } from '@site/scene/api'
import type { SaveStatus } from './autosave'
import { autosave, useScene } from './scene'

const EMPTY_SUB = () => () => {}

export function useSettings(): Settings | null {
  const scene = useScene()
  const subscribe = useCallback(
    (cb: () => void) => (scene ? scene.settings.subscribe(cb) : EMPTY_SUB()),
    [scene],
  )
  return useSyncExternalStore(
    subscribe,
    () => scene?.settings.get() ?? null,
    () => null,
  )
}

export function useResolved(): Resolved | null {
  const scene = useScene()
  const subscribe = useCallback(
    (cb: () => void) =>
      scene
        ? scene.on((e) => {
            if (e.type === 'resolved') cb()
          })
        : EMPTY_SUB(),
    [scene],
  )
  return useSyncExternalStore(
    subscribe,
    () => scene?.resolved() ?? null,
    () => null,
  )
}

const subscribeSave = (cb: () => void) => autosave.subscribe(cb)
const saveStatus = () => autosave.status()

export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(subscribeSave, saveStatus, saveStatus)
}
