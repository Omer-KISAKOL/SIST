import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

import {
  eventToCombo,
  findActionForCombo,
  formatCombo,
  isMacPlatform,
  shortcutStore,
  type ShortcutAction,
} from '@/lib/shortcuts'

export function useShortcutBindings() {
  return useSyncExternalStore(shortcutStore.subscribe, shortcutStore.get)
}

/** Eylemin atanmış kısayolunu gösterilecek biçimde döner; atanmamışsa `null`. */
export function useShortcutLabel(): (action: ShortcutAction) => string | null {
  const bindings = useShortcutBindings()

  return useCallback(
    (action) => {
      const combo = bindings[action]
      return combo ? formatCombo(combo, isMacPlatform()) : null
    },
    [bindings],
  )
}

/**
 * Kısayolları terminalden önce yakalar. `onAction` eylemi uygulamadıysa `false` döner;
 * tuş o zaman terminale veya odaktaki alana olağan şekilde gider.
 */
export function useShortcuts(
  onAction: (action: ShortcutAction, event: KeyboardEvent) => boolean,
): void {
  const onActionRef = useRef(onAction)

  useEffect(() => {
    onActionRef.current = onAction
  }, [onAction])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const combo = eventToCombo(event)
      const action = combo ? findActionForCombo(shortcutStore.get(), combo) : null

      if (!action || document.querySelector('[aria-modal="true"]')) {
        return
      }

      if (onActionRef.current(action, event)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [])
}
