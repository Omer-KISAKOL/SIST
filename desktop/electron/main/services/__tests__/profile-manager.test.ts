import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ServerProfile } from '@shared/contracts/profile'

const state = vi.hoisted(() => ({
  cloud: false,
  profiles: [] as ServerProfile[],
}))

vi.mock('electron-store', () => ({
  default: class {
    private readonly data: Record<string, unknown>

    constructor(options: { defaults: Record<string, unknown> }) {
      this.data = { ...options.defaults }
    }

    get(key: string): unknown {
      return this.data[key]
    }

    set(key: string, value: unknown): void {
      this.data[key] = value
    }
  },
}))

vi.mock('../auth-store', () => ({
  authStore: { isAuthenticated: () => state.cloud },
}))

vi.mock('../secret-store', () => ({ decryptSecret: vi.fn() }))

vi.mock('../profile-store', () => ({
  profileStore: {
    list: () => state.profiles,
    get: (id: string) => state.profiles.find((profile) => profile.id === id) ?? null,
    remove: (id: string) => {
      state.profiles = state.profiles.filter((profile) => profile.id !== id)
    },
  },
}))

const removeProfile = vi.hoisted(() => vi.fn())

vi.mock('../cloud-profile-service', () => ({
  cloudProfileService: {
    listProfiles: async () => state.profiles,
    removeProfile,
  },
}))

import { knownHostsStore } from '../known-hosts-store'
import { ProfileManager } from '../profile-manager'

function profile(id: string, host: string, port = 22): ServerProfile {
  return {
    id,
    name: id,
    host,
    port,
    username: 'root',
    authType: 'password',
    savePassword: false,
    savePassphrase: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

describe.each([
  ['yerel', false],
  ['bulut', true],
])('ProfileManager.remove (%s)', (_name, cloud) => {
  let manager: ProfileManager

  beforeEach(() => {
    state.cloud = cloud
    removeProfile.mockReset().mockResolvedValue(undefined)
    knownHostsStore.save('ornek-sunucu', 22, 'SHA256:old')
    knownHostsStore.save('ornek-sunucu', 2222, 'SHA256:other-port')
    manager = new ProfileManager()
  })

  it('silinen sunucunun parmak izini de siler', async () => {
    state.profiles = [profile('a', 'Ornek-Sunucu'), profile('b', 'ornek-sunucu', 2222)]
    await manager.list()

    await manager.remove('a')

    expect(knownHostsStore.get('ornek-sunucu', 22)).toBeNull()
    expect(knownHostsStore.get('ornek-sunucu', 2222)?.fingerprint).toBe('SHA256:other-port')
  })

  it('aynı adresi kullanan başka kayıt varken parmak izini korur', async () => {
    state.profiles = [profile('a', 'ornek-sunucu'), profile('b', 'ORNEK-SUNUCU')]
    await manager.list()

    await manager.remove('a')
    expect(knownHostsStore.get('ornek-sunucu', 22)?.fingerprint).toBe('SHA256:old')

    await manager.remove('b')
    expect(knownHostsStore.get('ornek-sunucu', 22)).toBeNull()
  })
})

describe('ProfileManager.remove hatası', () => {
  it('bulut silme başarısızsa parmak izini korur', async () => {
    state.cloud = true
    state.profiles = [profile('a', 'ornek-sunucu')]
    knownHostsStore.save('ornek-sunucu', 22, 'SHA256:old')
    removeProfile.mockReset().mockRejectedValue(new Error('ağ hatası'))
    const manager = new ProfileManager()
    await manager.list()

    await expect(manager.remove('a')).rejects.toThrow('ağ hatası')

    expect(knownHostsStore.get('ornek-sunucu', 22)?.fingerprint).toBe('SHA256:old')
  })
})
