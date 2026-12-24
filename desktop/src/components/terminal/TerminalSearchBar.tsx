import { useEffect, useRef, useState } from 'react'

import { useLocale } from '@/hooks/useLocale'
import type { TerminalSearchResults } from '@/hooks/useTerminal'

type TerminalSearchBarProps = {
  /** Her arama isteğinde artar; kutu açıkken de odağı geri getirir. */
  focusRequest: number
  results: TerminalSearchResults
  onSearch: (term: string, direction: 'next' | 'previous', incremental?: boolean) => void
  onClose: () => void
}

const buttonClass =
  'flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition enabled:hover:bg-surface-muted enabled:hover:text-text focus-visible:bg-surface-muted focus-visible:outline-none disabled:opacity-40'

export function TerminalSearchBar({
  focusRequest,
  results,
  onSearch,
  onClose,
}: TerminalSearchBarProps) {
  const { t } = useLocale()
  const inputRef = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState('')
  const hasResults = results.count > 0

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [focusRequest])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Enter' && event.target === inputRef.current) {
      event.preventDefault()
      onSearch(term, event.shiftKey ? 'previous' : 'next')
    }
  }

  const status = !term
    ? ''
    : !hasResults
      ? t('terminal.searchNoResults')
      : results.index < 0
        ? String(results.count)
        : `${results.index + 1}/${results.count}`

  return (
    <div
      role="search"
      className="absolute right-4 top-3 z-20 flex items-center gap-1 rounded-lg border border-border bg-surface-raised p-1.5 shadow-xl"
      onKeyDown={handleKeyDown}
    >
      <input
        ref={inputRef}
        type="text"
        value={term}
        spellCheck={false}
        placeholder={t('terminal.searchPlaceholder')}
        aria-label={t('terminal.searchPlaceholder')}
        className="h-7 w-52 rounded-md border border-border bg-surface px-2 text-sm text-text outline-none placeholder:text-text-muted focus:border-accent"
        onChange={(event) => {
          setTerm(event.target.value)
          onSearch(event.target.value, 'next', true)
        }}
      />
      <span className="min-w-16 px-1 text-center text-xs text-text-muted" aria-live="polite">
        {status}
      </span>
      <button
        type="button"
        className={buttonClass}
        disabled={!hasResults}
        aria-label={t('terminal.searchPrevious')}
        title={t('terminal.searchPrevious')}
        onClick={() => onSearch(term, 'previous')}
      >
        ↑
      </button>
      <button
        type="button"
        className={buttonClass}
        disabled={!hasResults}
        aria-label={t('terminal.searchNext')}
        title={t('terminal.searchNext')}
        onClick={() => onSearch(term, 'next')}
      >
        ↓
      </button>
      <button
        type="button"
        className={buttonClass}
        aria-label={t('common.close')}
        title={t('common.close')}
        onClick={onClose}
      >
        ×
      </button>
    </div>
  )
}
