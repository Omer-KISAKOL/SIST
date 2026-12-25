export const SFTP_ERROR_MESSAGES = {
  notFound: 'Dosya veya klasör bulunamadı.',
  permissionDenied: 'İzin reddedildi.',
  alreadyExists: 'Aynı adlı bir öğe zaten var.',
  unsupported: 'Bu işlem sunucu tarafından desteklenmiyor.',
  connectionLost: 'Sunucu bağlantısı koptu.',
  noSpace: 'Diskte yeterli yer yok.',
  typeMismatch: 'Hedefte aynı adlı ama farklı türde bir öğe var.',
  invalidName: 'Ad geçersiz.',
  trashFailed: 'Öğe çöp kutusuna taşınamadı.',
  rejected: 'İşlem tamamlanamadı.',
} as const

export type SftpErrorCode = keyof typeof SFTP_ERROR_MESSAGES

export function findSftpErrorCode(message: string): SftpErrorCode | null {
  const codes = Object.keys(SFTP_ERROR_MESSAGES) as SftpErrorCode[]

  return codes.find((code) => SFTP_ERROR_MESSAGES[code] === message) ?? null
}
