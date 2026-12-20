import type { BodyId, CameraMode } from '@site/scene/api'

// How the space page starts when it mounts. The scene outlives the page (one controller per tab), so
// coming back from the timeline, the blog or the wiki finds it exactly where the visitor left it: that
// is restored, never re-entered. Only the first mount of the tab runs the normal entry.

export type Entry =
  /** First mount of the tab, on a stop link: go straight to that stop. */
  | { kind: 'deep'; body: BodyId }
  /** First mount of the tab, no link: the Sun, with the arrival once per session. */
  | { kind: 'start' }
  /** Back on the page: keep the camera, the body and the panel as they were. */
  | { kind: 'restore' }
  /** Back on the page through a link to another stop (an old history entry): one camera move there. */
  | { kind: 'travel'; body: BodyId }

export interface EntryInput {
  /** The stop in the URL hash, if any. */
  hash: BodyId | null
  /** The scene was already entered on this tab. */
  entered: boolean
  /** Where the scene is now. */
  scene: { body: BodyId; camera: CameraMode }
}

export function entryFor({ hash, entered, scene }: EntryInput): Entry {
  if (!entered) return hash ? { kind: 'deep', body: hash } : { kind: 'start' }
  // The map has no hash (the URL is just "/"): a hash means a stop was asked for.
  if (hash && (scene.camera === 'map' || hash !== scene.body)) return { kind: 'travel', body: hash }
  return { kind: 'restore' }
}

/** The Sun's panel has two sections. The visitor's pick outlives the page, like the rest of the panel. */
export type SunTab = 'home' | 'contact'
let sunTab: SunTab = 'home'
export const getSunTab = (): SunTab => sunTab
export const setSunTab = (tab: SunTab) => {
  sunTab = tab
}
