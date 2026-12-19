// Texture decode worker: fetch, decode, channel-pack and mip-chain the scene's maps off the main
// thread. A 4K map is 32 MB of RGBA and the 8K sky 128 MB; decoding them with getImageData and
// building their mips in JS took the page's main thread for seconds after the first frame (the
// first-visit freeze). The results come back as transferred buffers, ready for writeTexture.

import { mipChain, packEarth, packGrey } from '../texpack'
import type { DecodeJob, DecodeResult } from './textures'

async function rgba(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`texture ${url}: HTTP ${res.status}`)
  const blob = await res.blob()
  const bmp = await createImageBitmap(blob, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2d context unavailable')
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  const data = ctx.getImageData(0, 0, c.width, c.height).data
  return { w: c.width, h: c.height, data: new Uint8Array(data.buffer) }
}

async function run(job: DecodeJob): Promise<DecodeResult> {
  if (job.kind === 'rgba') {
    const im = await rgba(job.url)
    return {
      kind: 'rgba',
      width: im.w,
      height: im.h,
      rgba: im.data,
      mips: mipChain(im.data, im.w, im.h, 4),
    }
  }
  if (job.kind === 'grey') {
    const im = await rgba(job.url)
    const g = packGrey(im.data, im.w, im.h)
    return { kind: 'grey', ...g, mips: mipChain(g.r, g.width, g.height, 1) }
  }
  const [day, night, ocean] = await Promise.all([rgba(job.day), rgba(job.night), rgba(job.ocean)])
  const e = packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h)
  return {
    kind: 'earth',
    day: { ...e.day, mips: mipChain(e.day.rgba, e.day.width, e.day.height, 4) },
    ocean: { ...e.ocean, mips: mipChain(e.ocean.r, e.ocean.width, e.ocean.height, 1) },
  }
}

function buffers(r: DecodeResult): ArrayBuffer[] {
  const levels = r.kind === 'earth' ? [...r.day.mips, ...r.ocean.mips] : r.mips
  return [...new Set(levels.map((l) => l.data.buffer as ArrayBuffer))]
}

self.onmessage = async (e: MessageEvent<{ id: number; job: DecodeJob }>) => {
  const { id, job } = e.data
  try {
    const result = await run(job)
    ;(self as unknown as Worker).postMessage({ id, result }, buffers(result))
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error)?.message ?? String(err) })
  }
}
