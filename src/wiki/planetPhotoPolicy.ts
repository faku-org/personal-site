// Whether this device/network should fetch the 1920x1080 wiki photo tier.
// Checked after the low and mid tiers are in place, so slow or data-saving clients stay light.

type NetworkInformation = {
  saveData?: boolean
  effectiveType?: string
}

export function canLoadHighPhoto(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  try {
    if (window.matchMedia?.('(prefers-reduced-data: reduce)').matches) return false
  } catch {
    // matchMedia unsupported: keep going
  }
  const conn = (navigator as Navigator & { connection?: NetworkInformation }).connection
  if (conn?.saveData) return false
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (typeof memory === 'number' && memory < 4) return false
  return true
}
