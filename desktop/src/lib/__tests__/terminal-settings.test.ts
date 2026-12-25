import { describe, expect, it } from 'vitest'

import { DEFAULT_TERMINAL_SETTINGS, parseTerminalSettings } from '../terminal-settings'

describe('parseTerminalSettings', () => {
  it('asks before closing connected tabs when older settings lack the option', () => {
    const { confirmClose: _omitted, ...older } = DEFAULT_TERMINAL_SETTINGS

    expect(parseTerminalSettings({ ...older, fontSize: 16 })).toEqual({
      ...DEFAULT_TERMINAL_SETTINGS,
      fontSize: 16,
    })
  })

  it('keeps the confirmation turned off once the user disables it', () => {
    expect(parseTerminalSettings({ confirmClose: false }).confirmClose).toBe(false)
  })
})
