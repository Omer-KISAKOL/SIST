import { describe, expect, it } from 'vitest'

import {
  eventToCombo,
  findActionForCombo,
  formatCombo,
  getComboProblem,
  getDefaultBindings,
  parseBindings,
  SHORTCUT_ACTIONS,
  type ShortcutKeyEvent,
} from '../shortcuts'

function press(key: string, modifiers = '', code = ''): ShortcutKeyEvent {
  return {
    key,
    code,
    ctrlKey: modifiers.includes('c'),
    altKey: modifiers.includes('a'),
    shiftKey: modifiers.includes('s'),
    metaKey: modifiers.includes('m'),
    getModifierState: (name) => name === 'AltGraph' && modifiers.includes('g'),
  }
}

describe('eventToCombo', () => {
  it('harfleri ve özel tuşları tek biçime getirir', () => {
    expect(eventToCombo(press('T', 'cs'))).toBe('Ctrl+Shift+T')
    expect(eventToCombo(press('t', 'cs'))).toBe('Ctrl+Shift+T')
    expect(eventToCombo(press('Tab', 'c'))).toBe('Ctrl+Tab')
    expect(eventToCombo(press('v', 'm'))).toBe('Meta+V')
  })

  it('büyütme tuşunu Türkçe ve İngilizce düzende aynı tanır', () => {
    expect(eventToCombo(press('=', 'c'))).toBe('Ctrl+=')
    expect(eventToCombo(press('+', 'cs'))).toBe('Ctrl+=')
    expect(eventToCombo(press('=', 'cs'))).toBe('Ctrl+=')
    expect(eventToCombo(press('+', 'c'))).toBe('Ctrl+=')
  })

  it('AltGr ile yazılan karakterleri ve yalın değiştiricileri kısayol saymaz', () => {
    expect(eventToCombo(press('@', 'cag', 'KeyQ'))).toBeNull()
    expect(eventToCombo(press('Control', 'c'))).toBeNull()
  })

  it('macOS Option harfini fiziksel tuşa çevirir', () => {
    expect(eventToCombo(press('ç', 'a', 'KeyC'))).toBe('Alt+C')
  })
})

describe('kısayol atama', () => {
  it('yazmayı veya komut durdurmayı bozacak tuşları reddeder', () => {
    expect(getComboProblem('A')).toBe('needsModifier')
    expect(getComboProblem('Shift+A')).toBe('needsModifier')
    expect(getComboProblem('Ctrl+C')).toBe('reserved')
    expect(getComboProblem('Ctrl+Shift+C')).toBeNull()
    expect(getComboProblem('F5')).toBeNull()
    expect(getComboProblem('Shift+Meta+D')).toBeNull()
  })

  it.each([true, false])('varsayılanlar geçerli ve çakışmasızdır (mac: %s)', (mac) => {
    const bindings = getDefaultBindings(mac)

    for (const action of SHORTCUT_ACTIONS) {
      const combo = bindings[action] as string
      expect(getComboProblem(combo)).toBeNull()
      expect(findActionForCombo(bindings, combo)).toBe(action)
    }
  })

  it('kayıtlı atamaları okur, bozuk değerleri varsayılana döndürür', () => {
    const bindings = parseBindings({ newTab: 'Alt+N', find: null, copy: 42, paste: 'X' }, false)

    expect(bindings.newTab).toBe('Alt+N')
    expect(bindings.find).toBeNull()
    expect(bindings.copy).toBe('Ctrl+Shift+C')
    expect(bindings.paste).toBe('Ctrl+Shift+V')
  })

  it('kısayolu platforma göre gösterir', () => {
    expect(formatCombo('Ctrl+=', false)).toBe('Ctrl++')
    expect(formatCombo('Meta+K', true)).toBe('⌘ K')
  })
})
