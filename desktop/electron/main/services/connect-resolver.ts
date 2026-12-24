import type { ConnectRequest } from '@shared/contracts/ssh'

import { profileManager } from './profile-manager'

/** Yalnızca ana süreçte kullanılır; anahtar içeriği arayüze ya da diske yazılmaz. */
export interface ResolvedConnectRequest extends ConnectRequest {
  privateKeyContent?: string
}

export async function resolveConnectRequest(
  request: ConnectRequest,
): Promise<ResolvedConnectRequest> {
  if (!request.profileId) {
    return request
  }

  const profile = profileManager.get(request.profileId)

  if (!profile) {
    throw new Error('Profil bulunamadı.')
  }

  const resolved: ResolvedConnectRequest = {
    ...request,
    profileId: profile.id,
    host: profile.host,
    port: profile.port,
    username: profile.username,
    authType: profile.authType,
  }

  if (profile.authType === 'password') {
    resolved.password = profileManager.resolvePassword(profile, request.password) || undefined
    resolved.privateKeyPath = undefined
    resolved.passphrase = undefined
    return resolved
  }

  resolved.privateKeyPath =
    request.privateKeyPath ?? profileManager.resolvePrivateKeyPath(profile)

  if (!resolved.privateKeyPath) {
    resolved.privateKeyContent = profileManager.resolvePrivateKeyContent(profile)
  }

  if (!resolved.privateKeyPath && !resolved.privateKeyContent) {
    throw new Error('Özel anahtar dosyası seçilmeli.')
  }

  resolved.passphrase = profileManager.resolvePassphrase(profile, request.passphrase)
  resolved.password = undefined

  return resolved
}
