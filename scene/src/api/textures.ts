// Main-thread side of the texture decode worker (textures.worker.ts). One worker, jobs answered in
// any order by id. Without module workers / OffscreenCanvas in workers it decodes on the main
// thread instead (same results, the old path).

import type { MipLevel } from '../texpack'
import { decodeJob } from './texture-decode'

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

/** Decode (and pack + mip) a texture off the main thread when possible. */
export function decodeTexture(job: DecodeJob): Promise<DecodeResult> {
  const w = getWorker()
  if (!w) return decodeJob(job)
  const id = nextId++
  return new Promise<DecodeResult>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    w.postMessage({ id, job: absJob(job) })
  }).catch(() => decodeJob(job))
}

export function disposeTextureWorker() {
  worker?.terminate()
  worker = undefined
  pending.clear()
}
