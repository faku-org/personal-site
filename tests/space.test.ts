import { describe, expect, test } from 'bun:test'
import { projects } from '../src/config'
import { entryFor } from '../src/space/entry'
import { createAutosaveStorage, type BackingStorage } from '../src/space/autosave'
import {
  neighbour,
  resolveStop,
  START_STOP,
  stopById,
  stops,
  travelStories,
} from '../src/space/stops'

describe('stops', () => {
  test('eight stops, one per body, in route order', () => {
    expect(stops.map((s) => s.id)).toEqual([
      'sol',
      'tierra',
      'luna',
      'marte',
      'jupiter',
      'saturno',
      'neptuno',
      'salto',
    ])
  })

  test('every project lives on exactly one stop', () => {
    const placed = stops.flatMap((s) => s.projects)
    expect(new Set(placed).size).toBe(placed.length)
    expect([...placed].sort()).toEqual(projects.map((p) => p.id).sort())
  })

  test('the start stop is Earth', () => {
    expect(START_STOP).toBe('tierra')
    expect(stopById.tierra.projects[0]).toBe('jobit')
  })

  test('the route wraps around', () => {
    expect(neighbour('salto', 1)).toBe('sol')
    expect(neighbour('sol', -1)).toBe('salto')
  })

  test('travel stories come in both languages, latest milestone per project', () => {
    const es = travelStories(stopById.tierra, 'es')
    const en = travelStories(stopById.tierra, 'en')
    expect(es.length).toBe(4)
    expect(en.length).toBe(4)
    expect(es[0]!.source.startsWith('JobIt')).toBe(true)
    expect(travelStories(stopById.salto, 'es')[0]!.source).toBe('')
  })
})

function memoryBacking(fail = { on: false }): BackingStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (fail.on) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' })
      data.set(k, v)
    },
    removeItem: (k) => void data.delete(k),
  }
}

function manualTimers() {
  let fn: (() => void) | null = null
  return {
    setTimer: (f: () => void) => {
      fn = f
      return 1
    },
    clearTimer: () => {
      fn = null
    },
    fire: () => {
      const f = fn
      fn = null
      f?.()
    },
  }
}

describe('autosave storage', () => {
  test('debounces writes and reports saving then saved', () => {
    const backing = memoryBacking()
    const timers = manualTimers()
    const store = createAutosaveStorage(backing, { ...timers, now: () => 42 })
    store.setItem('k', '1')
    store.setItem('k', '2')
    expect(store.status().kind).toBe('saving')
    expect(backing.data.has('k')).toBe(false)
    expect(store.getItem('k')).toBe('2')
    timers.fire()
    expect(backing.data.get('k')).toBe('2')
    expect(store.status()).toEqual({ kind: 'saved', at: 42 })
  })

  test('a failed write stays queued until a retry succeeds', () => {
    const fail = { on: true }
    const backing = memoryBacking(fail)
    const timers = manualTimers()
    const store = createAutosaveStorage(backing, timers)
    store.setItem('k', 'v')
    timers.fire()
    expect(store.status()).toEqual({ kind: 'error', message: 'QuotaExceededError' })
    expect(store.getItem('k')).toBe('v')
    fail.on = false
    store.flush()
    expect(backing.data.get('k')).toBe('v')
    expect(store.status().kind).toBe('saved')
  })

  test('without storage it keeps values in memory and says it could not save', () => {
    const timers = manualTimers()
    const store = createAutosaveStorage(null, timers)
    store.setItem('k', 'v')
    timers.fire()
    expect(store.status().kind).toBe('error')
    expect(store.getItem('k')).toBe('v')
  })
})

describe('removed Pulsar stop (#39)', () => {
  test('old links land on the Sun with the contact asked for', () => {
    expect(resolveStop('pulsar')).toEqual({ body: 'sol', contact: true })
    expect(resolveStop('contact')).toEqual({ body: 'sol', contact: true })
    expect(resolveStop('contacto')).toEqual({ body: 'sol', contact: true })
  })

  test('live stops resolve to themselves, unknown names to nothing', () => {
    expect(resolveStop('jupiter')).toEqual({ body: 'jupiter', contact: false })
    expect(resolveStop('sol')).toEqual({ body: 'sol', contact: false })
    expect(resolveStop('nope')).toBeNull()
    expect(resolveStop('')).toBeNull()
  })

  test('the Sun still has its Home stop and no stop is kind contact', () => {
    expect(stopById.sol.kind).toBe('home')
    expect(stops.some((st) => (st.kind as string) === 'contact')).toBe(false)
  })
})

describe('entry (coming back to the space page)', () => {
  const parked = { body: 'jupiter', camera: 'focus' } as const
  const map = { body: 'jupiter', camera: 'map' } as const

  test('first mount: a stop link goes there, no link starts at the Sun', () => {
    expect(entryFor({ hash: 'marte', entered: false, scene: parked })).toEqual({
      kind: 'deep',
      body: 'marte',
    })
    expect(entryFor({ hash: null, entered: false, scene: parked })).toEqual({ kind: 'start' })
  })

  test('back from another page keeps the body, parked or in the map (#57)', () => {
    expect(entryFor({ hash: null, entered: true, scene: parked })).toEqual({ kind: 'restore' })
    expect(entryFor({ hash: null, entered: true, scene: map })).toEqual({ kind: 'restore' })
    // The browser's Back button restores the hash the page had.
    expect(entryFor({ hash: 'jupiter', entered: true, scene: parked })).toEqual({ kind: 'restore' })
  })

  test('back through a link to another stop is one move there', () => {
    expect(entryFor({ hash: 'marte', entered: true, scene: parked })).toEqual({
      kind: 'travel',
      body: 'marte',
    })
    expect(entryFor({ hash: 'jupiter', entered: true, scene: map })).toEqual({
      kind: 'travel',
      body: 'jupiter',
    })
  })
})
