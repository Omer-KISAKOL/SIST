import { useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/Button'
import { useLocale } from '@/hooks/useLocale'
import { isBundledFont, isFontInstalled, TERMINAL_FONTS } from '@/lib/terminal-fonts'
import {
  buildFontFamily,
  changeFontSize,
  cleanFontName,
  DEFAULT_TERMINAL_SETTINGS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  SCROLLBACK_OPTIONS,
  terminalSettingsStore,
  updateTerminalSettings,
} from '@/lib/terminal-settings'

const fieldClass =
  'h-9 rounded-lg border border-border bg-surface px-3 text-sm text-text outline-none focus:border-accent'

export function TerminalSettingsSection() {
  const { t, locale } = useLocale()
  const settings = useSyncExternalStore(terminalSettingsStore.subscribe, terminalSettingsStore.get)
  const customFont = isBundledFont(settings.fontFamily) ? '' : settings.fontFamily
  const customFontName = cleanFontName(customFont)
  const customFontMissing = customFontName !== '' && !isFontInstalled(customFontName)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span id="terminal-font-label" className="text-sm font-medium text-text">
          {t('terminalSettings.fontFamily')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="terminal-font-label"
          className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2"
        >
          {['', ...TERMINAL_FONTS.map((font) => font.name)].map((name) => (
            <label
              key={name}
              className="flex cursor-pointer flex-col gap-0.5 rounded-lg border border-border bg-surface px-3 py-2 transition hover:bg-surface-muted has-checked:border-accent has-checked:bg-surface-muted has-focus-visible:ring-2 has-focus-visible:ring-accent"
            >
              <input
                type="radio"
                name="terminal-font"
                className="sr-only"
                checked={settings.fontFamily === name}
                onChange={() => updateTerminalSettings({ fontFamily: name })}
              />
              <span className="truncate text-xs text-text-muted">
                {name || t('terminalSettings.fontFamilyDefault')}
              </span>
              <span
                aria-hidden="true"
                className="truncate text-base text-text"
                style={{ fontFamily: buildFontFamily(name) }}
              >
                ls -la 0O ğüş
              </span>
            </label>
          ))}
        </div>
        <label className="mt-1 flex flex-col gap-1.5">
          <span className="text-xs text-text-muted">{t('terminalSettings.fontFamilyCustom')}</span>
          <input
            type="text"
            className={`${fieldClass} max-w-sm`}
            value={customFont}
            spellCheck={false}
            aria-describedby={customFontMissing ? 'terminal-font-missing' : undefined}
            onChange={(event) => updateTerminalSettings({ fontFamily: event.target.value })}
          />
        </label>
        {customFontMissing ? (
          <span id="terminal-font-missing" role="status" className="text-xs text-status-error">
            {t('terminalSettings.fontFamilyMissing')}
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5" role="group" aria-label={t('terminalSettings.fontSize')}>
        <span className="text-sm font-medium text-text">{t('terminalSettings.fontSize')}</span>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label={t('shortcuts.fontDecrease')}
            disabled={settings.fontSize <= MIN_FONT_SIZE}
            onClick={() => changeFontSize(-1)}
          >
            −
          </Button>
          <span className="min-w-14 text-center text-sm text-text" aria-live="polite">
            {settings.fontSize} px
          </span>
          <Button
            variant="secondary"
            aria-label={t('shortcuts.fontIncrease')}
            disabled={settings.fontSize >= MAX_FONT_SIZE}
            onClick={() => changeFontSize(1)}
          >
            +
          </Button>
        </div>
        <pre
          className="mt-1 overflow-hidden rounded-lg border border-border bg-[var(--color-terminal-background)] px-3 py-2 text-text"
          style={{ fontFamily: buildFontFamily(settings.fontFamily), fontSize: settings.fontSize }}
        >
          {'root@sunucu:~# ls -la  0O 1lI ğüşiöç'}
        </pre>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text">{t('terminalSettings.scrollback')}</span>
        <select
          className={`${fieldClass} max-w-sm`}
          value={settings.scrollback}
          onChange={(event) => updateTerminalSettings({ scrollback: Number(event.target.value) })}
        >
          {SCROLLBACK_OPTIONS.map((lines) => (
            <option key={lines} value={lines}>
              {t('terminalSettings.scrollbackLines', { count: lines.toLocaleString(locale) })}
            </option>
          ))}
        </select>
        <span className="text-xs text-text-muted">{t('terminalSettings.scrollbackHelp')}</span>
      </label>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
          checked={settings.webgl}
          onChange={(event) => updateTerminalSettings({ webgl: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-text">{t('terminalSettings.webgl')}</span>
          <span className="text-xs text-text-muted">{t('terminalSettings.webglHelp')}</span>
        </span>
      </label>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
          checked={settings.confirmClose}
          onChange={(event) => updateTerminalSettings({ confirmClose: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-text">
            {t('terminalSettings.confirmClose')}
          </span>
          <span className="text-xs text-text-muted">{t('terminalSettings.confirmCloseHelp')}</span>
        </span>
      </label>

      <Button
        variant="ghost"
        className="self-start"
        onClick={() => terminalSettingsStore.set(DEFAULT_TERMINAL_SETTINGS)}
      >
        {t('terminalSettings.reset')}
      </Button>
    </div>
  )
}
