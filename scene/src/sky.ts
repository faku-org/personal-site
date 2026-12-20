// Lazy sky-map loader shared by the debug page and the site controller:
// NASA Deep Star Maps 2020, 4K at Media and 8K at Alta/Ultra. Loaded after the
// first frame; until a map is bound the procedural starfield shows.
import type { SkyImage } from './renderer'
import type { SkyMapTier } from './settings/schema'

type SkyKey = '4k' | '8k'

interface SkyOptions {
  tier: () => SkyMapTier
  enabled: () => boolean
  apply: (im: SkyImage | null) => void
  reduced: () => boolean
  renderStill: () => void
  decode: (url: string) => Promise<SkyImage | null>
  urls: Record<SkyKey, string>
  onFirstFrame?: () => void
  logLabel: string
}

interface SkyState {
  images: Map<SkyKey, SkyImage>
  loads: Map<SkyKey, Promise<void>>
  bound: SkyMapTier
  unlocked: boolean
}

function bindTier(s: SkyState, opts: SkyOptions, tier: SkyMapTier, img: SkyImage | null) {
  opts.apply(img)
  s.bound = tier
  if (opts.reduced()) opts.renderStill()
}

function finishLoad(s: SkyState, opts: SkyOptions, want: SkyKey, img: SkyImage | null) {
  s.loads.delete(want)
  if (!img) return
  s.images.set(want, img)
  if (opts.tier() === want && opts.enabled()) bindTier(s, opts, want, img)
}

function failLoad(s: SkyState, opts: SkyOptions, want: SkyKey, e: unknown) {
  s.loads.delete(want)
  console.error(`${opts.logLabel} ${want}`, e)
}

function startLoad(s: SkyState, opts: SkyOptions, want: SkyKey) {
  const p = opts
    .decode(opts.urls[want])
    .then((img) => finishLoad(s, opts, want, img))
    .catch((e) => failLoad(s, opts, want, e))
  s.loads.set(want, p)
}

function syncSky(s: SkyState, opts: SkyOptions) {
  if (!s.unlocked || !opts.enabled()) return
  const want = opts.tier()
  if (want === s.bound) return
  if (want === 'none') {
    bindTier(s, opts, 'none', null)
    return
  }
  const cached = s.images.get(want)
  if (cached) {
    bindTier(s, opts, want, cached)
    return
  }
  if (!s.loads.has(want)) startLoad(s, opts, want)
}

function unlockSky(s: SkyState, opts: SkyOptions) {
  if (s.unlocked) return
  s.unlocked = true
  opts.onFirstFrame?.()
  syncSky(s, opts)
}

export function createSky(opts: SkyOptions) {
  const state: SkyState = {
    images: new Map(),
    loads: new Map(),
    bound: 'none',
    unlocked: false,
  }
  return {
    sync: () => syncSky(state, opts),
    afterFrame: () => unlockSky(state, opts),
  }
}
