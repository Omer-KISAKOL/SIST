import { SFTP_ERROR_MESSAGES, findSftpErrorCode, type SftpErrorCode } from '@shared/errors/sftp-messages'

/** İletisi doğrudan kullanıcıya gösterilebilen dosya işlemi hatası. */
export class FileOperationError extends Error {
  readonly code: SftpErrorCode

  constructor(code: SftpErrorCode) {
    super(SFTP_ERROR_MESSAGES[code])
    this.code = code
    this.name = 'FileOperationError'
  }
}

const ERROR_CODES: Record<string | number, SftpErrorCode> = {
  // SFTP durum kodları (draft-ietf-secsh-filexfer-02, bölüm 7)
  2: 'notFound',
  3: 'permissionDenied',
  6: 'connectionLost',
  7: 'connectionLost',
  8: 'unsupported',
  // Yerel dosya sistemi
  ENOENT: 'notFound',
  EACCES: 'permissionDenied',
  EPERM: 'permissionDenied',
  EROFS: 'permissionDenied',
  EEXIST: 'alreadyExists',
  ENOTEMPTY: 'alreadyExists',
  ENOSPC: 'noSpace',
  EDQUOT: 'noSpace',
}

export function toFileOperationError(error: unknown): FileOperationError {
  if (error instanceof FileOperationError) {
    return error
  }

  const { code, message } = (error ?? {}) as { code?: string | number; message?: string }
  const known = message ? findSftpErrorCode(message) : null

  return new FileOperationError(known ?? (code === undefined ? undefined : ERROR_CODES[code]) ?? 'rejected')
}

export function isNotFound(error: unknown): boolean {
  return toFileOperationError(error).code === 'notFound'
}
