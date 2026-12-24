import { expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))

vi.mock('electron-store', () => ({
  default: class {
    constructor(options: { defaults: Record<string, unknown> }) {
      data.value = { ...options.defaults }
    }
    get(key: string) {
      return data.value[key]
    }
    set(key: string, value: unknown) {
      data.value[key] = value
    }
  },
}))

import { OperationalTimelineStore } from '../operational-timeline-store'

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
