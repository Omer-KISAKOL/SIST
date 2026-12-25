import { readFile } from 'node:fs/promises'

import type { ConnectConfig } from 'ssh2'

import type { ResolvedConnectRequest } from './connect-resolver'
import { formatHostFingerprint } from './fingerprint'
import { hostVerificationService } from './host-verification-service'
import { knownHostsStore } from './known-hosts-store'
import { logger } from './logger'
import { createPasswordlessAuthHandler } from './ssh-passwordless-auth'

export const CONNECTION_TIMEOUT_MS = 15_000
/** Boşta kalan oturumu NAT ve güvenlik duvarı zaman aşımlarına karşı açık tutar. */
export const KEEPALIVE_INTERVAL_MS = 30_000
/** Bu kadar yanıtsız yoklamadan sonra bağlantı kopmuş sayılır. */
export const KEEPALIVE_MAX_MISSED = 3

export async function buildSshConnectConfig(
  request: ResolvedConnectRequest,
  sessionId: string,
  webContentsId: number,
): Promise<ConnectConfig> {
  const baseConfig: ConnectConfig = {
    host: request.host,
    port: request.port,
    username: request.username,
    readyTimeout: CONNECTION_TIMEOUT_MS,
    keepaliveInterval: KEEPALIVE_INTERVAL_MS,
    keepaliveCountMax: KEEPALIVE_MAX_MISSED,
    hostVerifier: (hostKey: Buffer, verify: (approved: boolean) => void) => {
      void verifyHostKey(hostKey, request, sessionId, webContentsId, verify)
    },
  }

  if (request.authType === 'password') {
    if (!request.password) {
      // Parolasız bağlantı: none -> SSH ajanı -> şifresiz varsayılan anahtarlar.
      return {
        ...baseConfig,
        authHandler: createPasswordlessAuthHandler(request.username),
      }
    }

    return {
      ...baseConfig,
      password: request.password,
    }
  }

  if (request.privateKeyContent) {
    return {
      ...baseConfig,
      privateKey: request.privateKeyContent,
      passphrase: request.passphrase,
    }
  }

  if (!request.privateKeyPath) {
    throw new Error('Özel anahtar dosyası seçilmeli.')
  }

  try {
    const privateKey = await readFile(request.privateKeyPath)

    return {
      ...baseConfig,
      privateKey,
      passphrase: request.passphrase,
    }
  } catch (error) {
    logger.error('Özel anahtar okunamadı', {
      sessionId,
      code:
        error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined,
    })
    throw new Error('Özel anahtar okunamadı.')
  }
}

async function verifyHostKey(
  hostKey: Buffer,
  request: ResolvedConnectRequest,
  sessionId: string,
  webContentsId: number,
  verify: (approved: boolean) => void,
): Promise<void> {
  const fingerprint = formatHostFingerprint(hostKey)
  const knownHost = knownHostsStore.get(request.host, request.port)

  if (knownHost) {
    if (knownHost.fingerprint === fingerprint) {
      verify(true)
      return
    }

    const approved = await hostVerificationService.verifyHostKey({
      webContentsId,
      sessionId,
      host: request.host,
      port: request.port,
      fingerprint,
      kind: 'mismatch',
      expectedFingerprint: knownHost.fingerprint,
    })

    verify(approved)
    return
  }

  const approved = await hostVerificationService.verifyHostKey({
    webContentsId,
    sessionId,
    host: request.host,
    port: request.port,
    fingerprint,
    kind: 'unknown',
  })

  if (approved) {
    knownHostsStore.save(request.host, request.port, fingerprint)
  }

  verify(approved)
}
