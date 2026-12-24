import { describe, expect, it } from 'vitest'

import { assertRenameRequest, assertSftpConnectRequest, assertSftpRemoveRequest } from '../sftp'
import { IpcValidationError } from '../ssh'

describe('assertSftpConnectRequest', () => {
  const base = { host: 'ornek-sunucu', port: 22, username: 'root', authType: 'password' as const }

  it('parolasız parola kimlik doğrulamasını kabul eder', () => {
    expect(assertSftpConnectRequest(base)).toMatchObject({ host: 'ornek-sunucu', password: undefined })
  })

  it('özel anahtar yolunu hâlâ zorunlu tutar', () => {
    expect(() => assertSftpConnectRequest({ ...base, authType: 'privateKey' })).toThrow(
      IpcValidationError,
    )
  })
})

describe('dosya işlemi istekleri', () => {
  const remove = { operationId: 'op', sessionId: 's' }

  it('yollardaki boşlukları korur', () => {
    expect(assertSftpRemoveRequest({ ...remove, paths: ['/tmp/ad '] }).paths).toEqual(['/tmp/ad '])
  })

  it('boş listeyi ve yol içeren adları reddeder', () => {
    expect(() => assertSftpRemoveRequest({ ...remove, paths: [] })).toThrow(IpcValidationError)
    expect(() => assertRenameRequest({ path: '/tmp/a', name: '../b' })).toThrow(IpcValidationError)
    expect(() => assertRenameRequest({ path: '/tmp/a', name: '..' })).toThrow(IpcValidationError)
  })
})
