import { MAX_PORT, MIN_PORT } from '@shared/constants/validation'
import type {
  SftpConnectRequest,
  SftpListDirRequest,
  SftpRemoveRequest,
  SftpTransferRequest,
} from '@shared/contracts/sftp'
import { SFTP_ERROR_MESSAGES } from '@shared/errors/sftp-messages'

import { findEntryNameProblem } from '@shared/validation/entry-name'
import { IpcValidationError } from '@shared/validation/ssh'

function assertObject(input: unknown, label: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new IpcValidationError(`Geçersiz ${label}.`)
  }

  return input as Record<string, unknown>
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new IpcValidationError(`${label} boş olamaz.`)
  }

  return value.trim()
}

function assertPort(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new IpcValidationError('Port geçerli bir sayı olmalı.')
  }

  if (value < MIN_PORT || value > MAX_PORT) {
    throw new IpcValidationError(`Port ${MIN_PORT}–${MAX_PORT} arasında olmalı.`)
  }

  return value
}

function assertAuthType(value: unknown): 'password' | 'privateKey' {
  if (value !== 'password' && value !== 'privateKey') {
    throw new IpcValidationError('Geçersiz kimlik doğrulama yöntemi.')
  }

  return value
}

function assertOptionalString(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined
  }

  if (typeof value !== 'string') {
    throw new IpcValidationError('Geçersiz metin alanı.')
  }

  return value
}

/** Baştaki/sondaki boşluk dosya adının parçası olabilir; yollar bu yüzden kırpılmaz. */
function assertPath(value: unknown, label: string): string {
  assertNonEmptyString(value, label)
  return value as string
}

function assertPathList(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new IpcValidationError(`${label} boş olamaz.`)
  }

  return value.map((item) => assertPath(item, label))
}

function assertEntryName(value: unknown): string {
  if (typeof value !== 'string' || findEntryNameProblem(value)) {
    throw new IpcValidationError(SFTP_ERROR_MESSAGES.invalidName)
  }

  return value
}

function assertPermissionBits(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 0o7777) {
    throw new IpcValidationError('Geçersiz izin değeri.')
  }

  return value
}

function assertSessionId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new IpcValidationError('Geçersiz oturum kimliği.')
  }

  return value.trim()
}

export function assertSftpConnectRequest(input: unknown): SftpConnectRequest {
  const value = assertObject(input, 'SFTP bağlantı isteği')
  const host = assertNonEmptyString(value.host, 'Sunucu adresi')
  const port = assertPort(value.port)
  const username = assertNonEmptyString(value.username, 'Kullanıcı adı')
  const authType = assertAuthType(value.authType)
  const profileId = assertOptionalString(value.profileId)
  const password = assertOptionalString(value.password)
  const privateKeyPath = assertOptionalString(value.privateKeyPath)
  const passphrase = assertOptionalString(value.passphrase)

  if (authType === 'privateKey' && !profileId && !privateKeyPath) {
    throw new IpcValidationError('Özel anahtar dosyası seçilmeli.')
  }

  return {
    profileId,
    host,
    port,
    username,
    authType,
    password,
    privateKeyPath,
    passphrase,
  }
}

export function assertSftpSessionPayload(input: unknown): { sessionId: string } {
  const value = assertObject(input, 'SFTP oturum isteği')
  return { sessionId: assertSessionId(value.sessionId) }
}

export function assertSftpListDirRequest(input: unknown): SftpListDirRequest {
  const value = assertObject(input, 'SFTP dizin isteği')
  return {
    sessionId: assertSessionId(value.sessionId),
    path: assertPath(value.path, 'Dizin yolu'),
  }
}

export function assertSftpTransferRequest(input: unknown): SftpTransferRequest {
  const value = assertObject(input, 'SFTP transfer isteği')
  const { direction, conflictPolicy } = value

  if (direction !== 'upload' && direction !== 'download') {
    throw new IpcValidationError('Geçersiz aktarım yönü.')
  }

  if (conflictPolicy !== 'ask' && conflictPolicy !== 'overwrite' && conflictPolicy !== 'skip') {
    throw new IpcValidationError('Geçersiz çakışma seçeneği.')
  }

  return {
    operationId: assertNonEmptyString(value.operationId, 'İşlem kimliği'),
    sessionId: assertSessionId(value.sessionId),
    direction,
    sources: assertPathList(value.sources, 'Dosya yolu'),
    targetDirectory: assertPath(value.targetDirectory, 'Hedef dizin'),
    conflictPolicy,
  }
}

export function assertSftpRemoveRequest(input: unknown): SftpRemoveRequest {
  const value = assertObject(input, 'SFTP silme isteği')
  return {
    operationId: assertNonEmptyString(value.operationId, 'İşlem kimliği'),
    sessionId: assertSessionId(value.sessionId),
    paths: assertPathList(value.paths, 'Dosya yolu'),
  }
}

export function assertOperationPayload(input: unknown): { operationId: string } {
  const value = assertObject(input, 'işlem isteği')
  return { operationId: assertNonEmptyString(value.operationId, 'İşlem kimliği') }
}

export function assertCreateDirectoryRequest(input: unknown): { parent: string; name: string } {
  const value = assertObject(input, 'klasör isteği')
  return { parent: assertPath(value.parent, 'Dizin yolu'), name: assertEntryName(value.name) }
}

export function assertRenameRequest(input: unknown): { path: string; name: string } {
  const value = assertObject(input, 'yeniden adlandırma isteği')
  return { path: assertPath(value.path, 'Dosya yolu'), name: assertEntryName(value.name) }
}

export function assertChangeModeRequest(input: unknown): { path: string; mode: number } {
  const value = assertObject(input, 'izin isteği')
  return { path: assertPath(value.path, 'Dosya yolu'), mode: assertPermissionBits(value.mode) }
}

export function assertLocalTrashRequest(input: unknown): { path: string } {
  const value = assertObject(input, 'silme isteği')
  return { path: assertPath(value.path, 'Dosya yolu') }
}

/** Yerel isteğin aynısını oturum kimliğiyle birlikte doğrular. */
export function withSftpSession<T>(
  validate: (input: unknown) => T,
): (input: unknown) => T & { sessionId: string } {
  return (input) => ({ ...assertSftpSessionPayload(input), ...validate(input) })
}

export function assertLocalListDirRequest(input: unknown): { path: string } {
  const value = assertObject(input, 'yerel dizin isteği')
  return { path: assertPath(value.path, 'Dizin yolu') }
}
