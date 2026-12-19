// Main-thread side of the texture decode worker (textures.worker.ts). One worker, jobs answered in
// any order by id. Without module workers / OffscreenCanvas in workers it decodes on the main
// thread instead (same results, the old path).

import { mipChain, packEarth, packGrey, type MipLevel } from '../texpack'

export type DecodeJob =
  | { kind: 'rgba'; url: string }
  | { kind: 'grey'; url: string }
  | { kind: 'earth'; day: string; night: string; ocean: string }

interface Rgba {
  width: number
  height: number
  rgba: Uint8Array
  mips: MipLevel[]
}
interface Grey {
  width: number
  height: number
  r: Uint8Array
  mips: MipLevel[]
}
export type DecodeResult =
  | ({ kind: 'rgba' } & Rgba)
  | ({ kind: 'grey' } & Grey)
  | { kind: 'earth'; day: Rgba; ocean: Grey }

type Pending = { resolve: (r: DecodeResult) => void; reject: (e: Error) => void }

let worker: Worker | null | undefined
let nextId = 1
const pending = new Map<number, Pending>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') throw new Error()
    const w = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ id: number; result?: DecodeResult; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.result) p.resolve(e.data.result)
      else p.reject(new Error(e.data.error ?? 'decode failed'))
    }
    w.onerror = (e) => {
      // A worker that cannot start (blocked, unsupported): every job falls back to the main thread.
      e.preventDefault()
      worker = null
      w.terminate()
      const jobs = [...pending.values()]
      pending.clear()
      for (const p of jobs) p.reject(new Error('worker unavailable'))
    }
    worker = w
  } catch {
    worker = null
  }
  return worker
}

const abs = (url: string) => new URL(url, location.href).href

function absJob(job: DecodeJob): DecodeJob {
  if (job.kind === 'earth') {
    return { kind: 'earth', day: abs(job.day), night: abs(job.night), ocean: abs(job.ocean) }
  }
  return { kind: job.kind, url: abs(job.url) }
}

async function rgbaMain(url: string) {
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
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data
  return { w: bmp.width, h: bmp.height, data: new Uint8Array(data.buffer) }
}

async function decodeMain(job: DecodeJob): Promise<DecodeResult> {
  if (job.kind === 'rgba') {
    const im = await rgbaMain(job.url)
    return {
      kind: 'rgba',
      width: im.w,
      height: im.h,
      rgba: im.data,
      mips: mipChain(im.data, im.w, im.h, 4),
    }
  }
  if (job.kind === 'grey') {
    const im = await rgbaMain(job.url)
    const g = packGrey(im.data, im.w, im.h)
    return { kind: 'grey', ...g, mips: mipChain(g.r, g.width, g.height, 1) }
  }
  const [day, night, ocean] = await Promise.all([
    rgbaMain(job.day),
    rgbaMain(job.night),
    rgbaMain(job.ocean),
  ])
  const e = packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h)
  return {
    kind: 'earth',
    day: { ...e.day, mips: mipChain(e.day.rgba, e.day.width, e.day.height, 4) },
    ocean: { ...e.ocean, mips: mipChain(e.ocean.r, e.ocean.width, e.ocean.height, 1) },
  }
}

/** Decode (and pack + mip) a texture off the main thread when possible. */
export function decodeTexture(job: DecodeJob): Promise<DecodeResult> {
  const w = getWorker()
  if (!w) return decodeMain(job)
  const id = nextId++
  return new Promise<DecodeResult>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    w.postMessage({ id, job: absJob(job) })
  }).catch(() => decodeMain(job))
}

export function disposeTextureWorker() {
  worker?.terminate()
  worker = undefined
  pending.clear()
}
