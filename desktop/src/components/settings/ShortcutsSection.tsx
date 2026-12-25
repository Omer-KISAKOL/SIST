import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { useLocale } from '@/hooks/useLocale'
import { useShortcutBindings } from '@/hooks/useShortcuts'
import {
  eventToCombo,
  findActionForCombo,
  formatCombo,
  getComboProblem,
  getDefaultBindings,
  isMacPlatform,
  SHORTCUT_ACTIONS,
  shortcutStore,
  type ShortcutAction,
} from '@/lib/shortcuts'

export function ShortcutsSection() {
  const { t } = useLocale()
  const bindings = useShortcutBindings()
  const [recording, setRecording] = useState<ShortcutAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mac = isMacPlatform()
  const defaults = getDefaultBindings(mac)

  const assign = (action: ShortcutAction, combo: string | null) => {
    shortcutStore.set({ ...bindings, [action]: combo })
    setRecording(null)
    setError(null)
  }

  const handleRecordKey = (action: ShortcutAction, event: React.KeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      setRecording(null)
      setError(null)
      return
    }

    const combo = eventToCombo(event.nativeEvent)

    if (!combo) {
      return
    }

    const problem = getComboProblem(combo)

    if (problem) {
      setError(t(`shortcuts.${problem}`, { combo: formatCombo(combo, mac) }))
      return
    }

    const owner = findActionForCombo(bindings, combo)

    if (owner && owner !== action) {
      setError(
        t('shortcuts.conflict', {
          combo: formatCombo(combo, mac),
          action: t(`shortcuts.${owner}`),
        }),
      )
      return
    }

    assign(action, combo)
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {SHORTCUT_ACTIONS.map((action) => {
          const combo = bindings[action]
          const isRecording = recording === action
          const label = t(`shortcuts.${action}`)

          return (
            <li key={action} className="px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm text-text">{label}</span>
                {combo !== defaults[action] ? (
                  <button
                    type="button"
                    className="text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
                    aria-label={`${label}: ${t('shortcuts.useDefault')}`}
                    onClick={() => {
                      const owner = findActionForCombo(bindings, defaults[action] ?? '')

                      if (owner) {
                        setRecording(action)
                        setError(
                          t('shortcuts.conflict', {
                            combo: formatCombo(defaults[action] ?? '', mac),
                            action: t(`shortcuts.${owner}`),
                          }),
                        )
                        return
                      }

                      assign(action, defaults[action])
                    }}
                  >
                    {t('shortcuts.useDefault')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`min-w-40 rounded-md border px-3 py-1.5 text-center text-sm transition focus:outline-none ${
                    isRecording
                      ? 'border-accent bg-accent/15 text-text'
                      : 'border-border bg-surface text-text hover:border-text-muted/50 focus-visible:border-accent'
                  }`}
                  aria-label={`${label}: ${combo ? formatCombo(combo, mac) : t('shortcuts.unassigned')}`}
                  onClick={() => {
                    setRecording(action)
                    setError(null)
                  }}
                  onBlur={() => {
                    if (isRecording) {
                      setRecording(null)
                      setError(null)
                    }
                  }}
                  onKeyDown={
                    isRecording ? (event) => handleRecordKey(action, event) : undefined
                  }
                >
                  {isRecording
                    ? t('shortcuts.pressKeys')
                    : combo
                      ? formatCombo(combo, mac)
                      : t('shortcuts.unassigned')}
                </button>
                <button
                  type="button"
                  className="h-7 w-7 rounded-md text-text-muted transition enabled:hover:bg-surface-muted enabled:hover:text-text disabled:opacity-30"
                  disabled={!combo}
                  aria-label={`${label}: ${t('shortcuts.remove')}`}
                  title={t('shortcuts.remove')}
                  onClick={() => assign(action, null)}
                >
                  ×
                </button>
              </div>
              {isRecording && error ? (
                <p className="mt-1.5 text-right text-xs text-status-error" role="alert">
                  {error}
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-text-muted">{t('shortcuts.fixedKeys')}</p>
      <Button
        variant="ghost"
        className="self-start"
        onClick={() => {
          shortcutStore.set(defaults)
          setError(null)
        }}
      >
        {t('shortcuts.resetAll')}
      </Button>
    </div>
  )
}
