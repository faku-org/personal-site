// First-frame gate shared by the debug page and the site controller.
// The NASA sky-map loader is disabled: the procedural galaxy shader draws the sky. `sync` stays a
// no-op so callers keep the same API; `afterFrame` unlocks once and fires `onFirstFrame`.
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

export function createSky(opts: SkyOptions) {
  let unlocked = false
  return {
    sync: () => {},
    afterFrame: () => {
      if (unlocked) return
      unlocked = true
      opts.onFirstFrame?.()
    },
  }
}
