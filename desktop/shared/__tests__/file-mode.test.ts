import { describe, expect, it } from 'vitest'

import {
  formatPermissions,
  kindFromMode,
  parseOctalPermissions,
  toOctalPermissions,
} from '../file-mode'

describe('kindFromMode', () => {
  it.each([
    [0o100644, 'file'],
    [0o040755, 'directory'],
    [0o120777, 'symlink'],
    [0o140755, 'other'],
    [0o060660, 'other'],
    [0o020666, 'other'],
    [0o010644, 'other'],
    [0, 'file'],
  ])('%o → %s', (mode, kind) => {
    expect(kindFromMode(mode)).toBe(kind)
  })
})

describe('izin biçimlendirme', () => {
  it('tür önekini ve izinleri yazar', () => {
    expect(formatPermissions(0o100644)).toBe('-rw-r--r--')
    expect(formatPermissions(0o040755)).toBe('drwxr-xr-x')
    expect(formatPermissions(0o120777)).toBe('lrwxrwxrwx')
  })

  it('sekizlik değeri okur ve yazar', () => {
    expect(parseOctalPermissions('755')).toBe(0o755)
    expect(parseOctalPermissions('75')).toBeNull()
    expect(parseOctalPermissions('789')).toBeNull()
    expect(toOctalPermissions(0o104007)).toBe('007')
  })
})
