import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useLocale } from '@/hooks/useLocale'

export type TerminalContextMenuItem = {
  id: string
  label: string
  shortcut: string | null
  disabled?: boolean
  onSelect: () => void
}

type TerminalContextMenuProps = {
  x: number
  y: number
  items: TerminalContextMenuItem[]
  onClose: () => void
}

const VIEWPORT_MARGIN = 8

export function TerminalContextMenu({ x, y, items, onClose }: TerminalContextMenuProps) {
  const { t } = useLocale()
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose()
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  // Menü pencerenin sağından veya altından taşmasın.
  useLayoutEffect(() => {
    const menu = menuRef.current

    if (!menu) {
      return
    }

    const maxLeft = window.innerWidth - menu.offsetWidth - VIEWPORT_MARGIN
    const maxTop = window.innerHeight - menu.offsetHeight - VIEWPORT_MARGIN

    setPosition({
      left: Math.max(VIEWPORT_MARGIN, Math.min(x, maxLeft)),
      top: Math.max(VIEWPORT_MARGIN, Math.min(y, maxTop)),
    })
    menu.focus()
  }, [x, y])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation()

    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      onClose()
      return
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return
    }

    event.preventDefault()
    const buttons = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? []),
    ]
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : current + step
    buttons[(next + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={t('terminal.contextMenu')}
      className="fixed z-50 min-w-56 rounded-lg border border-border bg-surface-raised py-1 shadow-xl focus:outline-none"
      style={position}
      onKeyDown={handleKeyDown}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          className="flex w-full items-center justify-between gap-6 px-4 py-2 text-left text-sm text-text transition enabled:hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none disabled:opacity-40"
          onClick={() => {
            onClose()
            item.onSelect()
          }}
        >
          <span>{item.label}</span>
          {item.shortcut ? (
            <span className="text-xs text-text-muted">{item.shortcut}</span>
          ) : null}
        </button>
      ))}
    </div>
  )
}
