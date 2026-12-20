// Texture decode worker: fetch, decode, channel-pack and mip-chain the scene's maps off the main
// thread. A 4K map is 32 MB of RGBA and the 8K sky 128 MB; decoding them with getImageData and
// building their mips in JS took the page's main thread for seconds after the first frame (the
// first-visit freeze). The results come back as transferred buffers, ready for writeTexture.

import type { DecodeJob, DecodeResult } from './textures'
import { decodeJob } from './texture-decode'

function buffers(r: DecodeResult): ArrayBuffer[] {
  const levels = r.kind === 'earth' ? [...r.day.mips, ...r.ocean.mips] : r.mips
  return [...new Set(levels.map((l) => l.data.buffer as ArrayBuffer))]
}

self.onmessage = async (e: MessageEvent<{ id: number; job: DecodeJob }>) => {
  const { id, job } = e.data
  try {
    const result = await decodeJob(job)
    ;(self as unknown as Worker).postMessage({ id, result }, buffers(result))
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error)?.message ?? String(err) })
  }
}
