import { beforeEach, expect, it, vi } from 'vitest'

const manager = vi.hoisted(() => ({
  get: vi.fn(),
  resolvePrivateKeyPath: vi.fn(),
  resolvePrivateKeyContent: vi.fn(),
  resolvePassphrase: vi.fn(),
}))

vi.mock('../profile-manager', () => ({ profileManager: manager }))

import { resolveConnectRequest } from '../connect-resolver'

const request = {
  profileId: 'p1',
  host: 'h',
  port: 22,
  username: 'u',
  authType: 'privateKey' as const,
  cols: 80,
  rows: 24,
}

beforeEach(() => {
  vi.resetAllMocks()
  manager.get.mockReturnValue({ id: 'p1', host: 'h', port: 22, username: 'u', authType: 'privateKey' })
})

it('buluttaki anahtarı dosya yolu oluşturmadan bellekte taşır', async () => {
  manager.resolvePrivateKeyContent.mockReturnValue('ANAHTAR')
  const resolved = await resolveConnectRequest(request)
  expect(resolved.privateKeyContent).toBe('ANAHTAR')
  expect(resolved.privateKeyPath).toBeUndefined()
})

it('seçilen dosya yolu buluttaki anahtardan önce gelir', async () => {
  manager.resolvePrivateKeyContent.mockReturnValue('ANAHTAR')
  const resolved = await resolveConnectRequest({ ...request, privateKeyPath: '/k' })
  expect(resolved.privateKeyPath).toBe('/k')
  expect(resolved.privateKeyContent).toBeUndefined()
})

it('anahtar yoksa hata verir', async () => {
  await expect(resolveConnectRequest(request)).rejects.toThrow('Özel anahtar')
})
