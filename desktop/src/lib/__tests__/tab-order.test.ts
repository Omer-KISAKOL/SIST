import { describe, expect, it } from 'vitest'

import { cycleItemId, moveItem, neighborId } from '../tab-order'

const tabs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
const ids = (items: { id: string }[]) => items.map((item) => item.id).join('')

describe('sekme sırası', () => {
  it('sekmeyi taşır ve sınırda durur', () => {
    expect(ids(moveItem(tabs, 'a', 2))).toBe('bca')
    expect(ids(moveItem(tabs, 'c', 0))).toBe('cab')
    expect(moveItem(tabs, 'c', 3)).toBe(tabs)
    expect(moveItem(tabs, 'yok', 0)).toBe(tabs)
  })

  it('sekmeler arasında döner', () => {
    expect(cycleItemId(tabs, 'c', 1)).toBe('a')
    expect(cycleItemId(tabs, 'a', -1)).toBe('c')
    expect(cycleItemId([], null, 1)).toBeNull()
  })

  it('kapanan sekmenin komşusunu seçer', () => {
    expect(neighborId(tabs, 'b')).toBe('c')
    expect(neighborId(tabs, 'c')).toBe('b')
    expect(neighborId([{ id: 'a' }], 'a')).toBeNull()
  })
})
