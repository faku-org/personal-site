import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'
import type {
  BodyId,
  FallbackReason,
  SceneController,
  SceneEvent,
  TravelMode,
} from '@site/scene/api'
import type { L } from '../i18n/types'
import { attachSpaceAudio, uiTick } from './audio'
import { entryFor, setSunTab } from './entry'
import { loadScene, useScene, useSceneEvents } from './scene'
import { useSceneView, type SceneView } from './scene-view'
import { neighbour, resolveStop, stopById } from './stops'
import { s } from './strings'

const ARRIVED_KEY = 'space:arrived'
/** The introduction was seen (dismissed) once on this browser: it does not open by itself again. */
const INTRO_KEY = 'space:intro'
const NARROW = '(max-width: 760px)'

// The space page unmounts when the visitor reads the timeline, the blog or the wiki, but the scene
// (module singleton, paused meanwhile) keeps its camera. These two outlive the page so it can come
// back as it was: `entered` once the scene has had its first entry, `panelMemory` the panel's state.
let entered = false
let panelMemory = false

function stopFromHash(): ReturnType<typeof resolveStop> {
  if (typeof window === 'undefined') return null
  return resolveStop(window.location.hash.replace(/^#/, ''))
}

function bodyFromHash(): BodyId | null {
  return stopFromHash()?.body ?? null
}

function arrivedThisSession(): boolean {
  try {
    return sessionStorage.getItem(ARRIVED_KEY) === '1'
  } catch {
    return true
  }
}

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === '1'
  } catch {
    return false
  }
}

function markIntroSeen() {
  try {
    localStorage.setItem(INTRO_KEY, '1')
  } catch {
    // private mode: the introduction opens again next visit
  }
}

function markArrived(): boolean {
  if (arrivedThisSession()) return false
  try {
    sessionStorage.setItem(ARRIVED_KEY, '1')
  } catch {
    // private mode: the arrival plays on every load
  }
  return true
}

export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(NARROW).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(NARROW)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

export function useInitialPanelState() {
  const [panelOpen, setPanelOpen] = useState(() => {
    if (entered) return panelMemory
    // An old contact link (/#pulsar, /#contact): the Sun's panel opens on its Contact section.
    if (stopFromHash()?.contact) setSunTab('contact')
    return bodyFromHash() !== null
  })
  const [startHint, setStartHint] = useState(() => !entered && bodyFromHash() === null)
  return { panelOpen, setPanelOpen, startHint, setStartHint }
}

/**
 * Keep the panel's state for the next mount. A trip under way when the page is left ends at its stop
 * while nobody listens, so it counts as an open panel (the arrival would have opened it).
 */
export function useRememberPanel(panelOpen: boolean, view: SceneView) {
  const last = useRef({ panelOpen, tripFocus: false })
  useEffect(() => {
    last.current = { panelOpen, tripFocus: view.trip !== null && view.camera === 'focus' }
  }, [panelOpen, view.trip, view.camera])
  useEffect(
    () => () => {
      panelMemory = last.current.panelOpen || last.current.tripFocus
    },
    [],
  )
}

export function useLoadSceneOnMount() {
  useEffect(() => {
    void loadScene()
  }, [])
}

/** Sound: inside-the-ship layer + the current body's radio bed (settings-driven, first-gesture unlock). */
export function useAudioAttachment(scene: SceneController | null) {
  useEffect(() => {
    if (!scene) return
    return attachSpaceAudio(scene)
  }, [scene])
}

/**
 * First load: deep link -> that stop; otherwise the Sun in focus mode (the FTL exit into the Sun
 * once per session, as the arrival presentation). The welcome intro stays over the Sun.
 * Coming back from another page (#57): nothing is set, the scene is where the visitor left it (the
 * body they were parked on, or the map); a stop link that points elsewhere is one camera move.
 */
export function useInitialRoute(scene: SceneController | null) {
  const booted = useRef(false)
  useEffect(() => {
    if (!scene || booted.current) return
    booted.current = true
    const entry = entryFor({
      hash: bodyFromHash(),
      entered,
      scene: { body: scene.body, camera: scene.cameraMode },
    })
    entered = true
    if (entry.kind === 'restore') return
    if (entry.kind === 'travel') {
      void scene.travelTo(entry.body)
      return
    }
    if (entry.kind === 'deep') {
      scene.setCameraMode('focus')
      applySceneBody(scene, entry.body)
      return
    }
    scene.setCameraMode('focus')
    applySceneBody(scene, 'sol')
    // First visit: the arrival waits for "Enter the system" (the introduction is in front of it).
    if (!introSeen()) return
    if (markArrived()) void scene.arrive('sol')
  }, [scene])
}

// The cover lifts as soon as the first frame is painted: the Sun needs no textures, and the system
// map loads its maps on demand if the visitor opens it later.
function useMapShown(view: SceneView): boolean {
  return view.painted
}

interface IntroActions {
  mapShown: boolean
  showIntro: 'welcome' | 'boot' | null
  enter: () => void
  openIntro: () => void
}

function useIntroState(
  scene: SceneController | null,
  { mapShown, still }: { mapShown: boolean; still: boolean },
): IntroActions {
  // The introduction on a first visit (a shared deep link goes straight to its stop); otherwise the
  // boot cover until the scene's first frame is on screen (null once it is).
  const [intro, setIntro] = useState<'welcome' | 'boot' | null>(() =>
    !entered && bodyFromHash() === null && !introSeen() ? 'welcome' : 'boot',
  )
  const enter = useCallback(() => {
    markIntroSeen()
    setIntro('boot')
    if (scene && !bodyFromHash() && markArrived()) {
      scene.setCameraMode('focus')
      applySceneBody(scene, 'sol')
      void scene.arrive('sol')
    }
  }, [scene])
  const openIntro = useCallback(() => setIntro('welcome'), [])
  // The boot cover lifts once the scene is on screen, or the still images stand in for it.
  const showIntro = intro === 'boot' && (mapShown || still) ? null : intro
  return { mapShown, showIntro, enter, openIntro }
}

export function useIntroFlow(
  scene: SceneController | null,
  view: SceneView,
  still: boolean,
): IntroActions {
  const mapShown = useMapShown(view)
  return useIntroState(scene, { mapShown, still })
}

export function useTravelActions(
  scene: SceneController | null,
  setPanelOpen: Dispatch<SetStateAction<boolean>>,
  setStartHint: Dispatch<SetStateAction<boolean>>,
) {
  const go = useCallback(
    (to: BodyId, mode?: TravelMode) => {
      if (!scene) return
      setStartHint(false)
      setPanelOpen(false)
      void scene.travelTo(to, mode ? { mode } : undefined)
    },
    [scene, setPanelOpen, setStartHint],
  )
  const travel = useCallback((to: BodyId) => go(to), [go])
  // The navigation menu is the one place the warp bubble plays: every other way of moving (a map
  // click, arrows, the panel) is a camera move or a crossfade.
  const menuTravel = useCallback((to: BodyId) => go(to, 'ftl'), [go])
  const showMap = useCallback(() => {
    setPanelOpen(false)
    scene?.setCameraMode('map')
  }, [scene, setPanelOpen])
  return { travel, menuTravel, showMap }
}

/** The stop lives in the URL hash, so a stop can be shared and Back leaves the site normally. */
export function useHashSync(scene: SceneController | null, view: SceneView) {
  useEffect(() => {
    if (!scene) return
    const url = new URL(window.location.href)
    url.hash = view.camera === 'map' && !view.trip ? '' : view.body
    if (url.href !== window.location.href) window.history.replaceState(null, '', url)
  }, [scene, view.body, view.camera, view.trip])
}

function onSceneEvent(
  e: SceneEvent,
  scene: SceneController | null,
  travel: (to: BodyId) => void,
  setPanelOpen: Dispatch<SetStateAction<boolean>>,
) {
  // Arrival at a stop opens its panel; a pick on the framed body does too.
  if (e.type === 'travel-end' && scene?.cameraMode !== 'map') setPanelOpen(true)
  // The scene left the body for the map by itself (zoomed far out): the panel goes with it.
  if (e.type === 'camera' && e.mode === 'map') setPanelOpen(false)
  if (e.type === 'pick' && e.body) {
    if (scene?.cameraMode === 'map') travel(e.body)
    else setPanelOpen(true)
  }
}

export function useSceneEventsBridge(
  scene: SceneController | null,
  travel: (to: BodyId) => void,
  setPanelOpen: Dispatch<SetStateAction<boolean>>,
) {
  useSceneEvents(
    useCallback((e) => onSceneEvent(e, scene, travel, setPanelOpen), [scene, travel, setPanelOpen]),
  )
}

function applyInset(
  scene: SceneController,
  root: HTMLDivElement,
  panel: HTMLElement,
  narrow: boolean,
) {
  root.style.setProperty('--panel-b', `${Math.round(panel.getBoundingClientRect().bottom)}px`)
  root.style.setProperty('--panel-h', `${panel.offsetHeight}px`)
  if (narrow) {
    scene.setViewInset({ bottom: panel.offsetHeight })
    root.style.setProperty('--clip-r', '0px')
    root.style.setProperty('--fade-r', '0px')
    root.style.setProperty('--clip-b', `${panel.offsetHeight}px`)
    root.style.setProperty('--fade-b', '48px')
    return
  }
  const route = document.getElementById('space-route')
  const left = route ? Math.round(route.getBoundingClientRect().right) + 16 : 0
  scene.setViewInset({ left, right: panel.offsetWidth + 16 })
  root.style.setProperty('--clip-r', `${panel.offsetWidth + 16}px`)
  root.style.setProperty('--fade-r', '56px')
  root.style.setProperty('--clip-b', '0px')
  root.style.setProperty('--fade-b', '0px')
}

/**
 * The panel (and the route column beside it on desktop) takes part of the canvas; the scene keeps the
 * body centred in what is left. The halo fades out where that free area ends.
 */
export function useViewInset(
  scene: SceneController | null,
  rootRef: RefObject<HTMLDivElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  { panelOpen, narrow, trip }: { panelOpen: boolean; narrow: boolean; trip: boolean },
) {
  useEffect(() => {
    const root = rootRef.current
    if (!scene || !root) return
    const panel = panelRef.current
    if (!panelOpen || trip || !panel) {
      releaseViewInset(scene)
      return
    }
    const apply = () => applyInset(scene, root, panel, narrow)
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(panel)
    return () => ro.disconnect()
  }, [scene, rootRef, panelRef, panelOpen, narrow, trip])
}

function applySceneBody(scene: SceneController, body: BodyId) {
  scene.setBody(body)
}

function releaseViewInset(scene: SceneController) {
  scene.setViewInset({})
}

function markSceneHighlight(scene: SceneController | null, highlight: BodyId | null) {
  scene?.setHighlight(highlight)
}

function isTypingTarget(target: EventTarget | null): boolean {
  const tag = (target as HTMLElement | null)?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

interface KeyContext {
  blocked: boolean
  trip: boolean
  approach: boolean
  panelOpen: boolean
  body: BodyId
  skipTravel: () => void
  closePanel: () => void
  travel: (to: BodyId) => void
}

function handleEscape(ctx: KeyContext) {
  if (ctx.trip || ctx.approach) ctx.skipTravel()
  else if (ctx.panelOpen) ctx.closePanel()
}

function handleSpaceKey(e: KeyboardEvent, ctx: KeyContext) {
  if (ctx.blocked || e.defaultPrevented || isTypingTarget(e.target)) return
  if (e.key === 'Escape') {
    handleEscape(ctx)
    return
  }
  const forward = e.key === 'ArrowRight'
  const backward = e.key === 'ArrowLeft'
  if (!forward && !backward) return
  if (ctx.trip || ctx.approach) return
  ctx.travel(neighbour(ctx.body, forward ? 1 : -1))
}

/** Keyboard: arrows walk the route, Esc closes the topmost layer (the dialog handles its own). */
export function useSpaceKeys(ctx: KeyContext) {
  const { blocked, trip, approach, panelOpen, body, skipTravel, closePanel, travel } = ctx
  useEffect(() => {
    const onKey = (e: KeyboardEvent) =>
      handleSpaceKey(e, {
        blocked,
        trip,
        approach,
        panelOpen,
        body,
        skipTravel,
        closePanel,
        travel,
      })
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [blocked, trip, approach, panelOpen, body, skipTravel, closePanel, travel])
}

/** UI tick when a stop panel opens or closes (not on first mount). */
export function usePanelTick(showPanel: boolean) {
  const lastPanel = useRef<boolean | null>(null)
  useEffect(() => {
    if (lastPanel.current !== null && lastPanel.current !== showPanel) uiTick('panel')
    lastPanel.current = showPanel
  }, [showPanel])
}

export function useSceneHighlight(scene: SceneController | null, highlight: BodyId | null) {
  useEffect(() => {
    markSceneHighlight(scene, highlight)
  }, [scene, highlight])
}

function fallbackString(reason: FallbackReason | null): L | null {
  if (reason === 'no-webgpu') return s.noWebgpu
  if (reason === 'error') return s.sceneError
  if (reason === 'disabled') return s.sceneOff
  return null
}

/** State and handlers behind the map shell. */
export function useSpaceShell() {
  const scene = useScene()
  const view = useSceneView()
  const narrow = useNarrow()
  const { panelOpen, setPanelOpen, startHint, setStartHint } = useInitialPanelState()
  useRememberPanel(panelOpen, view)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Map highlight: the body under the pointer on the canvas, else the route stop hovered / focused.
  const [hoverMap, setHoverMap] = useState<BodyId | null>(null)
  const [hoverRoute, setHoverRoute] = useState<BodyId | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useLoadSceneOnMount()
  useAudioAttachment(scene)
  useInitialRoute(scene)
  const still = view.fallback !== null
  const { mapShown, showIntro, enter, openIntro } = useIntroFlow(scene, view, still)
  const { travel, menuTravel, showMap } = useTravelActions(scene, setPanelOpen, setStartHint)
  useHashSync(scene, view)
  useSceneEventsBridge(scene, travel, setPanelOpen)
  const trip = view.trip !== null
  useViewInset(scene, rootRef, panelRef, { panelOpen, narrow, trip })

  const closePanel = useCallback(() => setPanelOpen(false), [setPanelOpen])
  const skipTravel = useCallback(() => scene?.skipTravel(), [scene])
  useSpaceKeys({
    blocked: settingsOpen || showIntro !== null,
    trip,
    approach: view.approach,
    panelOpen,
    body: view.body,
    skipTravel,
    closePanel,
    travel,
  })

  const stop = stopById[view.body]
  const showPanel = panelOpen && !trip
  usePanelTick(showPanel)
  const fallbackText = fallbackString(view.fallback)
  const mapLive = view.camera === 'map' && view.live && !trip && !fallbackText
  const highlight = mapLive ? (hoverMap ?? hoverRoute) : null
  useSceneHighlight(scene, highlight)

  return {
    view,
    narrow,
    panelRef,
    rootRef,
    panelOpen,
    settingsOpen,
    setSettingsOpen,
    startHint,
    hoverMap,
    setHoverMap,
    setHoverRoute,
    still,
    mapShown,
    showIntro,
    enter,
    openIntro,
    travel,
    menuTravel,
    showMap,
    closePanel,
    skipTravel,
    stop,
    showPanel,
    fallbackText,
    mapLive,
    highlight,
  }
}
