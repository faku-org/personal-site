import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import type { BodyId } from '@site/scene/api'
import { canLoadHighPhoto } from './planetPhotoPolicy'
import { wikiPosterUrl, type WikiPhotoTier } from './wikiContent'

/** Preload one tier into the HTTP cache and resolve once it can be painted without a flash. */
function preloadPhoto(url: string, cancelled: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      img.onload = null
      img.onerror = null
      resolve(ok && !cancelled())
    }
    const decoded = () => {
      if (cancelled()) return finish(false)
      if (typeof img.decode === 'function') {
        void img.decode().then(
          () => finish(true),
          () => finish(true),
        )
      } else {
        finish(true)
      }
    }
    img.onload = decoded
    img.onerror = () => finish(false)
    img.decoding = 'async'
    img.src = url
    if (img.complete && img.naturalWidth > 0) decoded()
  })
}

type Shown = { id: BodyId; tier: WikiPhotoTier }
type SetShown = (next: Shown | ((prev: Shown) => Shown)) => void

/** Load mid then high (when allowed) for `id`, ignoring results older than `isStale`. */
async function upgradePhoto(
  id: BodyId,
  mid: string,
  high: string,
  isStale: () => boolean,
  setShown: SetShown,
): Promise<void> {
  const okMid = await preloadPhoto(mid, isStale)
  if (!okMid || isStale()) return
  setShown({ id, tier: 'mid' })
  if (!canLoadHighPhoto()) return
  const okHigh = await preloadPhoto(high, isStale)
  if (!okHigh || isStale()) return
  setShown((prev) => (prev.id === id && prev.tier === 'mid' ? { id, tier: 'high' } : prev))
}

function whenDecoded(el: HTMLImageElement, run: () => void) {
  if (typeof el.decode === 'function') void el.decode().then(run, run)
  else run()
}

interface WikiPlanetImageProps {
  id: BodyId
  className?: string
  alt: string
  width: number
  height: number
  loading?: ImgHTMLAttributes<HTMLImageElement>['loading']
  fetchPriority?: ImgHTMLAttributes<HTMLImageElement>['fetchPriority']
  decoding?: ImgHTMLAttributes<HTMLImageElement>['decoding']
}

/**
 * Progressive planet photo: renders the tiny low tier first, swaps to mid once decoded,
 * then to high only on capable devices/networks. The current tier stays painted until the
 * next one is decoded (no blank frame). Stale loads from a previous body are ignored.
 */
export function WikiPlanetImage({
  id,
  className,
  alt,
  width,
  height,
  loading = 'eager',
  fetchPriority,
  decoding = 'async',
}: WikiPlanetImageProps) {
  const mid = wikiPosterUrl(id, 'mid')
  const high = wikiPosterUrl(id, 'high')

  const [shown, setShown] = useState<Shown>({ id, tier: 'low' })
  const genRef = useRef(0)

  // An id change renders low on the same frame via the keyed state; any in-flight chain is
  // invalidated here (also on unmount).
  useEffect(() => {
    const generation = genRef
    return () => {
      generation.current++
    }
  }, [id])

  const current = shown.id === id ? shown : { id, tier: 'low' as const }
  const src = wikiPosterUrl(id, current.tier)

  const onLoad = (el: HTMLImageElement) => {
    // Only the low tier kicks off the chain; swap loads of mid/high are ignored.
    if (shown.id === id && shown.tier !== 'low') return
    const gen = ++genRef.current
    whenDecoded(el, () => {
      if (gen !== genRef.current) return
      void upgradePhoto(id, mid, high, () => gen !== genRef.current, setShown)
    })
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding={decoding}
      onLoad={(e) => onLoad(e.currentTarget)}
    />
  )
}
