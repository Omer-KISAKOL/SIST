export type PersistedStore<T> = {
  get: () => T
  set: (next: T) => void
  subscribe: (listener: () => void) => () => void
}

/** localStorage'da saklanan ve değişince abonelerini uyaran ayar deposu. */
export function createPersistedStore<T>(
  storageKey: string,
  parse: (stored: unknown) => T,
): PersistedStore<T> {
  const listeners = new Set<() => void>()
  let current: T | null = null

  const load = (): T => {
    try {
      return parse(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
    } catch {
      return parse(null)
    }
  }

  return {
    get: () => (current ??= load()),
    set: (next) => {
      current = next

      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        // Kaydedilemese de ayar bu oturumda geçerli kalır.
      }

      for (const listener of listeners) {
        listener()
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
