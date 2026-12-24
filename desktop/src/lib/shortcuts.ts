import { createPersistedStore } from './persisted-store'

export const SHORTCUT_ACTIONS = [
  'newTab',
  'closeTab',
  'nextTab',
  'previousTab',
  'moveTabRight',
  'moveTabLeft',
  'find',
  'copy',
  'paste',
  'selectAll',
  'clear',
  'fontIncrease',
  'fontDecrease',
  'fontReset',
  'openSettings',
] as const

export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number]

/** `null`: eyleme atanmış kısayol yok. */
export type ShortcutBindings = Record<ShortcutAction, string | null>

export type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'getModifierState'
>

const DEFAULT_BINDINGS: ShortcutBindings = {
  newTab: 'Ctrl+Shift+T',
  closeTab: 'Ctrl+Shift+W',
  nextTab: 'Ctrl+Tab',
  previousTab: 'Ctrl+Shift+Tab',
  moveTabRight: 'Ctrl+Shift+PageDown',
  moveTabLeft: 'Ctrl+Shift+PageUp',
  find: 'Ctrl+Shift+F',
  copy: 'Ctrl+Shift+C',
  paste: 'Ctrl+Shift+V',
  selectAll: 'Ctrl+Shift+A',
  clear: 'Ctrl+Shift+K',
  fontIncrease: 'Ctrl+=',
  fontDecrease: 'Ctrl+-',
  fontReset: 'Ctrl+0',
  openSettings: 'Ctrl+,',
}

const MAC_BINDINGS: ShortcutBindings = {
  ...DEFAULT_BINDINGS,
  newTab: 'Meta+T',
  closeTab: 'Meta+W',
  find: 'Meta+F',
  copy: 'Meta+C',
  paste: 'Meta+V',
  selectAll: 'Meta+A',
  clear: 'Meta+K',
  fontIncrease: 'Meta+=',
  fontDecrease: 'Meta+-',
  fontReset: 'Meta+0',
  openSettings: 'Meta+,',
}

/** Terminalin kendi kullandığı, atanırsa komut durdurmayı veya yapıştırmayı bozacak tuşlar. */
const RESERVED_COMBOS = new Set(['Ctrl+C', 'Ctrl+V'])
const IGNORED_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'AltGraph',
  'Meta',
  'OS',
  'CapsLock',
  'Dead',
  'Process',
  'Unidentified',
])

export function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && navigator.platform.startsWith('Mac')
}

export function getDefaultBindings(mac: boolean): ShortcutBindings {
  return mac ? MAC_BINDINGS : DEFAULT_BINDINGS
}

function normalizeKey(event: ShortcutKeyEvent): { key: string; keepShift: boolean } {
  // macOS'te Option harfi özel karaktere çevirir (Option+C → ç); fiziksel tuşu esas al.
  if (event.altKey && /^Key[A-Z]$/.test(event.code)) {
    return { key: event.code.slice(3), keepShift: true }
  }

  if (event.key === ' ') {
    return { key: 'Space', keepShift: true }
  }

  if (event.key.length > 1) {
    return { key: event.key, keepShift: true }
  }

  if (/[\p{L}\d]/u.test(event.key)) {
    return { key: event.key.toUpperCase(), keepShift: true }
  }

  // Simgelerin Shift gerektirip gerektirmediği klavye düzenine bağlıdır; "+" ve "=" aynı sayılır.
  return { key: event.key === '+' ? '=' : event.key, keepShift: false }
}

/** Tuş olayını "Ctrl+Shift+T" biçimine çevirir; tek başına değiştirici tuşlarda `null` döner. */
export function eventToCombo(event: ShortcutKeyEvent): string | null {
  if (!event.key || IGNORED_KEYS.has(event.key) || event.getModifierState('AltGraph')) {
    return null
  }

  const { key, keepShift } = normalizeKey(event)

  return [
    event.ctrlKey ? 'Ctrl' : null,
    event.altKey ? 'Alt' : null,
    event.shiftKey && keepShift ? 'Shift' : null,
    event.metaKey ? 'Meta' : null,
    key,
  ]
    .filter((part) => part !== null)
    .join('+')
}

export type ComboProblem = 'needsModifier' | 'reserved'

export function getComboProblem(combo: string): ComboProblem | null {
  if (RESERVED_COMBOS.has(combo)) {
    return 'reserved'
  }

  return /(?:Ctrl|Alt|Meta)\+/.test(combo) ||
    /^(?:Shift\+)?F\d{1,2}$/.test(combo)
    ? null
    : 'needsModifier'
}

export function findActionForCombo(
  bindings: ShortcutBindings,
  combo: string,
): ShortcutAction | null {
  return SHORTCUT_ACTIONS.find((action) => bindings[action] === combo) ?? null
}

const KEY_LABELS: Record<string, string> = {
  '=': '+',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Escape: 'Esc',
}
const MAC_MODIFIERS: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' }

export function formatCombo(combo: string, mac: boolean): string {
  const parts = combo
    .split('+')
    .map((part) => (mac && MAC_MODIFIERS[part]) || KEY_LABELS[part] || part)
    .map((part) => (part === 'Meta' ? 'Super' : part))

  return parts.join(mac ? ' ' : '+')
}

export function parseBindings(stored: unknown, mac: boolean): ShortcutBindings {
  const overrides = (stored ?? {}) as Partial<Record<ShortcutAction, unknown>>
  const bindings = { ...getDefaultBindings(mac) }

  for (const action of SHORTCUT_ACTIONS) {
    const value = overrides[action]

    if (value === null || (typeof value === 'string' && getComboProblem(value) === null)) {
      bindings[action] = value
    }
  }

  return bindings
}

export const shortcutStore = createPersistedStore('terminalssh-shortcuts', (stored) =>
  parseBindings(stored, isMacPlatform()),
)
