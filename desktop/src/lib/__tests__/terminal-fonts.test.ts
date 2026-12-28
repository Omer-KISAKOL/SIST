import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { fontFileUrl, TERMINAL_FONTS } from '../terminal-fonts'
import { buildFontFamily } from '../terminal-settings'

const publicDir = path.resolve(import.meta.dirname, '../../../public')

describe('TERMINAL_FONTS', () => {
  it.each(TERMINAL_FONTS)('ships the files of $name', ({ name, bold }) => {
    expect(existsSync(path.join(publicDir, fontFileUrl(name, 'Regular')))).toBe(true)
    expect(existsSync(path.join(publicDir, fontFileUrl(name, 'Bold')))).toBe(bold)
  })

  it('keeps bundled fonts out of the system default', () => {
    for (const { name } of TERMINAL_FONTS) {
      expect(buildFontFamily('')).not.toContain(name)
    }
  })
})
