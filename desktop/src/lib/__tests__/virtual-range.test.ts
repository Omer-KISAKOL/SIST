import { describe, expect, it } from 'vitest'

import { getScrollTopForRow, getVirtualRange } from '../virtual-range'

describe('getVirtualRange', () => {
  it('görünür satırları iki yandan pay bırakarak kapsar', () => {
    expect(getVirtualRange(0, 480, 48, 5)).toEqual({ start: 0, end: 16 })
    expect(getVirtualRange(48 * 100 + 10, 480, 48, 5)).toEqual({ start: 95, end: 116 })
  })
})

describe('getScrollTopForRow', () => {
  it('yalnızca gerektiği kadar kaydırır', () => {
    expect(getScrollTopForRow(5, 0, 480, 48)).toBe(0)
    expect(getScrollTopForRow(10, 0, 480, 48)).toBe(48)
    expect(getScrollTopForRow(2, 480, 480, 48)).toBe(96)
  })
})
