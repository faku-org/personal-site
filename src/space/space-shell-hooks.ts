import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'
import type { BodyId, FallbackReason, SceneController, SceneEvent } from '@site/scene/api'
import type { L } from '../i18n/types'
import { attachSpaceAudio, uiTick } from './audio'
import { loadScene, useScene, useSceneEvents } from './scene'
import { useSceneView, type SceneView } from './scene-view'
import { isStopId, neighbour, stopById } from './stops'
import { s } from './strings'

const ARRIVED_KEY = 'space:arrived'
/** The introduction was seen (dismissed) once on this browser: it does not open by itself again. */
const INTRO_KEY = 'space:intro'
// The boot cover waits this long for the map's planet maps after the first frame, then lifts anyway.
const TEXTURE_WAIT_MS = 1800
const NARROW = '(max-width: 760px)'

function bodyFromHash(): BodyId | null {
  if (typeof window === 'undefined') return null
  const h = window.location.hash.replace(/^#/, '')
  return isStopId(h) ? h : null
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
  const [panelOpen, setPanelOpen] = useState(() => bodyFromHash() !== null)
  const [startHint, setStartHint] = useState(() => bodyFromHash() === null)
  return { panelOpen, setPanelOpen, startHint, setStartHint }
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

/** First load: deep link -> that stop; otherwise the FTL exit into the map (once per session). */
export function useInitialRoute(scene: SceneController | null) {
  const booted = useRef(false)
  useEffect(() => {
    if (!scene || booted.current) return
    booted.current = true
    const deep = bodyFromHash()
    if (deep) {
      scene.setCameraMode('focus')
      applySceneBody(scene, deep)
      return
    }
    scene.setCameraMode('map')
    // First visit: the arrival waits for "Enter the system" (the introduction is in front of it).
    if (!introSeen()) return
    if (markArrived()) void scene.arrive('sol')
  }, [scene])
}

function useTexturesWaited(view: SceneView): boolean {
  const [texturesWaited, setTexturesWaited] = useState(false)
  // Planet maps get a short grace after the first frame; a slow network does not hold the cover.
  useEffect(() => {
    if (!view.painted || view.textures) return
    const id = window.setTimeout(() => setTexturesWaited(true), TEXTURE_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [view.painted, view.textures])
  return texturesWaited
}

function useMapShown(view: SceneView, texturesWaited: boolean): boolean {
  return view.painted && (view.textures || texturesWaited || view.camera !== 'map' || !!view.trip)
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
  // The introduction on a first visit to the map (a shared deep link goes straight to its stop);
  // otherwise the boot cover until the scene's first frame is on screen (null once it is).
  const [intro, setIntro] = useState<'welcome' | 'boot' | null>(() =>
    bodyFromHash() === null && !introSeen() ? 'welcome' : 'boot',
  )
  const enter = useCallback(() => {
    markIntroSeen()
    setIntro('boot')
    if (scene && !bodyFromHash() && markArrived()) void scene.arrive('sol')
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
  const texturesWaited = useTexturesWaited(view)
  const mapShown = useMapShown(view, texturesWaited)
  return useIntroState(scene, { mapShown, still })
}

export function useTravelActions(
  scene: SceneController | null,
  setPanelOpen: Dispatch<SetStateAction<boolean>>,
  setStartHint: Dispatch<SetStateAction<boolean>>,
) {
  const travel = useCallback(
    (to: BodyId) => {
      if (!scene) return
      setStartHint(false)
      setPanelOpen(false)
      void scene.travelTo(to)
    },
    [scene, setPanelOpen, setStartHint],
  )
  const showMap = useCallback(() => {
    setPanelOpen(false)
    scene?.setCameraMode('map')
  }, [scene, setPanelOpen])
  return { travel, showMap }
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
  const { travel, showMap } = useTravelActions(scene, setPanelOpen, setStartHint)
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
