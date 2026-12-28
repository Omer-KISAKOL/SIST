import { createPersistedStore } from './persisted-store'

export type TerminalSettings = {
  /** Boşsa yalnızca varsayılan yazı tipi listesi kullanılır. */
  fontFamily: string
  fontSize: number
  scrollback: number
  webgl: boolean
  /** Bağlı bir terminal veya SFTP sekmesi kapatılırken onay istenir. */
  confirmClose: boolean
}

export const MIN_FONT_SIZE = 8
export const MAX_FONT_SIZE = 32
export const SCROLLBACK_OPTIONS = [1_000, 5_000, 10_000, 50_000, 100_000]

export const DEFAULT_TERMINAL_SETTINGS: TerminalSettings = {
  fontFamily: '',
  fontSize: 13,
  scrollback: 5_000,
  webgl: true,
  confirmClose: true,
}

// Uygulamayla gelen yazı tipleri burada yer almaz; varsayılan her zaman sistemin yazı tipidir.
const DEFAULT_FONT_STACK =
  'ui-monospace, "Cascadia Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace'

export function clampFontSize(size: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)))
}

export function cleanFontName(fontFamily: string): string {
  return fontFamily.replace(/["\\]/g, '').trim()
}

export function buildFontFamily(fontFamily: string): string {
  const name = cleanFontName(fontFamily)
  return name ? `"${name}", ${DEFAULT_FONT_STACK}` : DEFAULT_FONT_STACK
}

export function parseTerminalSettings(stored: unknown): TerminalSettings {
  const value = (stored ?? {}) as Partial<Record<keyof TerminalSettings, unknown>>
  const defaults = DEFAULT_TERMINAL_SETTINGS

  return {
    fontFamily: typeof value.fontFamily === 'string' ? value.fontFamily : defaults.fontFamily,
    fontSize: Number.isFinite(value.fontSize)
      ? clampFontSize(value.fontSize as number)
      : defaults.fontSize,
    scrollback: SCROLLBACK_OPTIONS.includes(value.scrollback as number)
      ? (value.scrollback as number)
      : defaults.scrollback,
    webgl: typeof value.webgl === 'boolean' ? value.webgl : defaults.webgl,
    confirmClose:
      typeof value.confirmClose === 'boolean' ? value.confirmClose : defaults.confirmClose,
  }
}

export const terminalSettingsStore = createPersistedStore(
  'terminalssh-terminal-settings',
  parseTerminalSettings,
)

export function updateTerminalSettings(patch: Partial<TerminalSettings>): void {
  terminalSettingsStore.set({ ...terminalSettingsStore.get(), ...patch })
}

export function changeFontSize(delta: number): void {
  updateTerminalSettings({
    fontSize: clampFontSize(terminalSettingsStore.get().fontSize + delta),
  })
}
