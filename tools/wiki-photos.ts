// Generates the three responsive tiers of wiki planet photos from the 1920x1080
// source renders in scene/posters/. Usage: bun tools/wiki-photos.ts
import { mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from '../scene/node_modules/sharp'
import { SCENES } from '../scene/src/renderer-types'

const repo = join(import.meta.dir, '..')
const srcDir = join(repo, 'scene', 'posters')
const outDir = join(repo, 'public', 'wiki')

const LOW_WIDTH = 640
const MID_WIDTH = 1280
const HIGH_WIDTH = 1920

const TIERS = [
  { name: 'low', width: LOW_WIDTH, quality: 40 },
  { name: 'mid', width: MID_WIDTH, quality: 70 },
  { name: 'high', width: HIGH_WIDTH, quality: 84 },
] as const

mkdirSync(outDir, { recursive: true })

const totals: Record<string, number> = { low: 0, mid: 0, high: 0 }

for (const file of SCENES) {
  const input = Bun.file(join(srcDir, `${file}.webp`))
  if (!(await input.exists())) throw new Error(`missing source poster: ${file}.webp`)
  for (const tier of TIERS) {
    const out = join(outDir, `${file}-${tier.name}.webp`)
    await sharp(join(srcDir, `${file}.webp`))
      .resize({ width: tier.width, height: 360 * (tier.width / 640), fit: 'cover' })
      .webp({ quality: tier.quality, effort: 6 })
      .toFile(out)
    totals[tier.name]! += statSync(out).size
  }
}

for (const tier of TIERS) {
  console.log(`${tier.name}: ${(totals[tier.name]! / 1024).toFixed(1)} KB total`)
}
