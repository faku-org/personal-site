// Shared texture decoding: fetch + rasterize an image, then pack and mip all job variants.
// Runs both in the decode worker and on the main thread (fallback).
import { mipChain, packEarth, packGrey } from '../texpack'
import type { DecodeJob, DecodeResult } from './textures'

async function decodePixels(url: string) {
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

export async function decodeJob(job: DecodeJob): Promise<DecodeResult> {
  if (job.kind === 'rgba') {
    const im = await decodePixels(job.url)
    return {
      kind: 'rgba',
      width: im.w,
      height: im.h,
      rgba: im.data,
      mips: mipChain(im.data, im.w, im.h, 4),
    }
  }
  if (job.kind === 'grey') {
    const im = await decodePixels(job.url)
    const g = packGrey(im.data, im.w, im.h)
    return { kind: 'grey', ...g, mips: mipChain(g.r, g.width, g.height, 1) }
  }
  const [day, night, ocean] = await Promise.all([
    decodePixels(job.day),
    decodePixels(job.night),
    decodePixels(job.ocean),
  ])
  const e = packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h)
  return {
    kind: 'earth',
    day: { ...e.day, mips: mipChain(e.day.rgba, e.day.width, e.day.height, 4) },
    ocean: { ...e.ocean, mips: mipChain(e.ocean.r, e.ocean.width, e.ocean.height, 1) },
  }
}
