import { afterEach, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ value: {} as Record<string, unknown>, writes: 0 }))

vi.mock('electron-store', () => ({
  default: class {
    constructor(options: { defaults: Record<string, unknown> }) {
      data.value = { ...options.defaults }
    }
    get(key: string) {
      return data.value[key]
    }
    set(key: string, value: unknown) {
      data.writes += 1
      data.value[key] = structuredClone(value)
    }
  },
}))

import { OperationalTimelineStore, TIMELINE_WRITE_DELAY_MS } from '../operational-timeline-store'

afterEach(() => {
  vi.useRealTimers()
})

it('eski komut kayıtlarını bir kez siler, diğer olayları korur', () => {
  const store = new OperationalTimelineStore()
  const base = { serverKey: 'k', host: 'h' }
  store.append({ ...base, type: 'connect', summary: 'bağlandı' })
  store.append({ ...base, type: 'command', summary: 'gizli123' })

  store.purgeLegacyCommands()
  expect(store.list('k').map((event) => event.type)).toEqual(['connect'])

  store.append({ ...base, type: 'command', summary: 'ls' })
  store.purgeLegacyCommands()
  expect(store.list('k')).toHaveLength(2)
})

it('art arda gelen olayları diske tek seferde yazar', () => {
  vi.useFakeTimers()
  const store = new OperationalTimelineStore()
  data.writes = 0

  for (let index = 0; index < 50; index += 1) {
    store.append({ serverKey: 'k', host: 'h', type: 'command', summary: `ls ${index}` })
  }

  expect(data.writes).toBe(0)
  expect(store.list('k')).toHaveLength(50)

  vi.advanceTimersByTime(TIMELINE_WRITE_DELAY_MS)
  expect(data.writes).toBe(1)
  expect(data.value.events).toHaveLength(50)
})

it('uygulama kapanırken bekleyen olayları yazar', () => {
  vi.useFakeTimers()
  const store = new OperationalTimelineStore()
  data.writes = 0
  store.append({ serverKey: 'k', host: 'h', type: 'disconnect', summary: 'kapandı' })

  store.flush()
  store.flush()

  expect(data.writes).toBe(1)
  expect(data.value.events).toHaveLength(1)
})
