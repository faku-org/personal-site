import { describe, expect, test } from 'bun:test'
import { background, orgs, projects, siteConfig } from '../config.ts'
import { statusLabels, ui } from '../i18n/strings.ts'
import { locales } from '../i18n/types.ts'
import { stopMeta } from './meta.ts'
import { roadmap } from './roadmap.ts'
import {
  localePath,
  neighbours,
  stopById,
  stopForProject,
  stopIndex,
  stopPath,
  stops,
  type StopId,
} from './stops.ts'

const ORDER: StopId[] = [
  'sol',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  'salto',
  'pulsar',
]

describe('stops', () => {
  test('the journey runs in the approved order', () => {
    expect(stops.map((s) => s.id)).toEqual(ORDER)
  })

  test('prev / next walk the order and stop at both ends', () => {
    expect(neighbours('sol').prev).toBeUndefined()
    expect(neighbours('pulsar').next).toBeUndefined()
    ORDER.forEach((id, i) => {
      const { prev, next } = neighbours(id)
      expect(prev?.id).toBe(ORDER[i - 1])
      expect(next?.id).toBe(ORDER[i + 1])
      expect(stopIndex(id)).toBe(i)
    })
  })

  test('routes: Spanish at the root, English under /en/, trailing slash, all unique', () => {
    expect(stopPath('sol', 'es')).toBe('/')
    expect(stopPath('sol', 'en')).toBe('/en/')
    expect(stopPath('tierra', 'es')).toBe('/sobre-mi/')
    expect(stopPath('tierra', 'en')).toBe('/en/about/')
    expect(localePath('es', 'blog', 'x')).toBe('/blog/x/')
    const all = locales.flatMap((l) => stops.map((s) => stopPath(s.id, l)))
    expect(new Set(all).size).toBe(all.length)
    for (const path of all) expect(path).toMatch(/^\/([a-z0-9-]+\/)*$/)
  })

  test('every project is mapped to exactly one stop, and every mapped id exists', () => {
    for (const p of projects) {
      const homes = stops.filter((s) => s.projects.includes(p.id))
      expect(
        homes.map((s) => s.id),
        p.id,
      ).toHaveLength(1)
      expect(stopForProject(p.id)?.id).toBe(homes[0].id)
    }
    const known = new Set(projects.map((p) => p.id))
    for (const s of stops) for (const id of s.projects) expect(known.has(id), id).toBe(true)
  })

  test('faku-org projects live on Tierra, JobIt and LearnIt first', () => {
    expect(stopById.tierra.projects.slice(0, 2)).toEqual(['jobit', 'learnit'])
    for (const p of projects.filter((x) => x.org === 'faku-org'))
      expect(stopForProject(p.id)?.id).toBe('tierra')
  })

  test('stop orgs exist', () => {
    const ids = new Set(orgs.map((o) => o.id))
    for (const s of stops) for (const o of s.orgs) expect(ids.has(o)).toBe(true)
  })

  test('every stop has a unique title and description per locale', () => {
    for (const l of locales) {
      const titles = stops.map((s) => stopMeta[s.id].title[l])
      const descriptions = stops.map((s) => stopMeta[s.id].description[l])
      expect(new Set(titles).size).toBe(stops.length)
      expect(new Set(descriptions).size).toBe(stops.length)
    }
  })
})

describe('roadmap', () => {
  const texts = roadmap.flatMap((r) => [
    ...locales.map((l) => r.summary[l]),
    ...r.items.flatMap((i) => locales.flatMap((l) => [i.title[l], i.detail[l]])),
  ])

  test('only real projects, each with at least one item', () => {
    for (const r of roadmap) {
      expect(
        projects.some((p) => p.id === r.project),
        r.project,
      ).toBe(true)
      expect(r.items.length).toBeGreaterThan(0)
    }
  })

  test('no dates and no numbers anywhere', () => {
    for (const t of texts) expect(t, t).not.toMatch(/\d/)
    const months =
      /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|june|july|august|september|october|november|december|Q[1-4])\b/i
    for (const t of texts) expect(t, t).not.toMatch(months)
  })

  test('items are only "being prepared" or "building"', () => {
    for (const r of roadmap)
      for (const i of r.items) expect(['preparing', 'building']).toContain(i.status)
  })
})

describe('locale completeness', () => {
  const isFilled = (v: unknown): boolean =>
    typeof v === 'string'
      ? v.trim().length > 0
      : Array.isArray(v)
        ? v.length > 0 && v.every(isFilled)
        : typeof v === 'function'

  function checkL(value: Record<string, unknown>, where: string) {
    for (const l of locales) expect(isFilled(value[l]), `${where}.${l}`).toBe(true)
  }

  test('ui strings and status labels', () => {
    for (const [k, v] of Object.entries(ui)) checkL(v as Record<string, unknown>, `ui.${k}`)
    for (const [k, v] of Object.entries(statusLabels)) checkL(v, `status.${k}`)
  })

  test('stops, config and roadmap', () => {
    for (const s of stops) {
      checkL(s.body, `${s.id}.body`)
      checkL(s.title, `${s.id}.title`)
    }
    checkL(siteConfig.tagline, 'tagline')
    checkL(background.heading, 'background.heading')
    checkL(background.paragraphs, 'background.paragraphs')
    expect(background.paragraphs.es.length).toBe(background.paragraphs.en.length)
    for (const o of orgs) checkL(o.purpose, `org.${o.id}`)
    for (const p of projects) {
      checkL(p.description, `${p.id}.description`)
      checkL(p.role, `${p.id}.role`)
      checkL(p.story, `${p.id}.story`)
      expect(p.story.es.length, `${p.id}.story`).toBe(p.story.en.length)
      for (const m of p.milestones) {
        checkL(m.title, `${p.id}.milestone`)
        checkL(m.detail, `${p.id}.milestone`)
      }
    }
    for (const r of roadmap) {
      checkL(r.summary, `${r.project}.summary`)
      for (const i of r.items) {
        checkL(i.title, `${r.project}.item`)
        checkL(i.detail, `${r.project}.item`)
      }
    }
  })

  test('copy has no exclamation marks and no emoji', () => {
    const all = JSON.stringify({ ui, stops, roadmap, stopMeta })
    expect(all).not.toMatch(/[!¡]/)
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u)
  })
})
