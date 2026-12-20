import { describe, expect, test } from 'bun:test'
import { projects } from '../src/config'
import { createAutosaveStorage, type BackingStorage } from '../src/space/autosave'
import { neighbour, START_STOP, stopById, stops, travelStories } from '../src/space/stops'

describe('stops', () => {
  test('nine stops, one per body, in route order', () => {
    expect(stops.map((s) => s.id)).toEqual([
      'sol',
      'tierra',
      'luna',
      'marte',
      'jupiter',
      'saturno',
      'neptuno',
      'salto',
      'pulsar',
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
    expect(neighbour('pulsar', 1)).toBe('sol')
    expect(neighbour('sol', -1)).toBe('pulsar')
  })

  test('travel stories come in both languages, latest milestone per project', () => {
    const es = travelStories(stopById.tierra, 'es')
    const en = travelStories(stopById.tierra, 'en')
    expect(es.length).toBe(4)
    expect(en.length).toBe(4)
    expect(es[0]!.source.startsWith('JobIt')).toBe(true)
    expect(travelStories(stopById.pulsar, 'es')[0]!.source).toBe('')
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
