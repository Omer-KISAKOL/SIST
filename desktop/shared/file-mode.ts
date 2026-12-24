import type { FileEntryKind } from '@shared/contracts/sftp'

/** POSIX `S_IFMT`: tür alanı tek tek bitler değil, bütün olarak karşılaştırılmalıdır. */
const TYPE_MASK = 0o170000

const PERMISSION_TRIPLETS = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx']

const TYPE_PREFIXES: Record<number, string> = {
  0o040000: 'd',
  0o120000: 'l',
  0o010000: 'p',
  0o140000: 's',
  0o020000: 'c',
  0o060000: 'b',
}

export function kindFromMode(mode: number): FileEntryKind {
  switch (mode & TYPE_MASK) {
    case 0o040000:
      return 'directory'
    case 0o120000:
      return 'symlink'
    // Bazı sunucular tür bilgisini göndermez; bu durumda normal dosya varsayılır.
    case 0:
    case 0o100000:
      return 'file'
    default:
      return 'other'
  }
}

export function formatPermissions(mode: number): string {
  const prefix = TYPE_PREFIXES[mode & TYPE_MASK] ?? '-'
  const triplets = [6, 3, 0].map((shift) => PERMISSION_TRIPLETS[(mode >> shift) & 7])

  return `${prefix}${triplets.join('')}`
}

/** `755` gibi üç basamaklı sekizlik değeri okur; geçersizse null döner. */
export function parseOctalPermissions(value: string): number | null {
  return /^[0-7]{3}$/.test(value) ? Number.parseInt(value, 8) : null
}

export function toOctalPermissions(mode: number): string {
  return (mode & 0o777).toString(8).padStart(3, '0')
}
