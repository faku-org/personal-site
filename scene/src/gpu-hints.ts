// Adapter hints for the automatic quality pick, read from the WebGPU adapter
// and the browser. Shared by the debug page and the site controller.
import type { AdapterHints } from './settings/apply'

interface AdapterLike {
  features?: { has(name: string): boolean }
  limits?: { maxTextureDimension2D?: number; maxStorageBufferBindingSize?: number }
}

export function readAdapter(adapter: AdapterLike | null | undefined) {
  const canTime = !!adapter?.features?.has('timestamp-query')
  const info =
    (adapter as unknown as { info?: Record<string, unknown> } | null | undefined)?.info ?? {}
  const hints: AdapterHints = {
    vendor: info.vendor as string | undefined,
    architecture: info.architecture as string | undefined,
    device: info.device as string | undefined,
    description: info.description as string | undefined,
    isFallback: (adapter as unknown as { isFallbackAdapter?: boolean } | null | undefined)
      ?.isFallbackAdapter,
    maxTextureDimension2D: adapter?.limits?.maxTextureDimension2D,
    maxStorageBufferBindingSize: adapter?.limits?.maxStorageBufferBindingSize,
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    deviceMemory: (navigator as unknown as { deviceMemory?: number }).deviceMemory,
    cores: navigator.hardwareConcurrency,
  }
  return { canTime, hints }
}
