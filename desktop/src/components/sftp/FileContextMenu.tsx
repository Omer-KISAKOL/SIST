import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { FileEntry } from '@shared/contracts/sftp'

import { useLocale } from '@/hooks/useLocale'
import { isNavigableEntry, isTransferableEntry, type FilePaneSide } from '@/lib/file-selection'

export type FileContextMenuAction =
  | 'open'
  | 'transfer'
  | 'rename'
  | 'permissions'
  | 'copyPath'
  | 'delete'
  | 'newFolder'
  | 'refresh'

type FileContextMenuProps = {
  x: number
  y: number
  side: FilePaneSide
  /** Boşsa menü dizinin kendisi için açılmıştır. */
  entries: FileEntry[]
  canTransfer: boolean
  canDelete: boolean
  supportsPermissions: boolean
  onAction: (action: FileContextMenuAction) => void
  onClose: () => void
}

type MenuItem = {
  action: FileContextMenuAction
  label: string
  shortcut?: string
  disabled?: boolean
  danger?: boolean
}

const VIEWPORT_MARGIN = 8

export function FileContextMenu({
  x,
  y,
  side,
  entries,
  canTransfer,
  canDelete,
  supportsPermissions,
  onAction,
  onClose,
}: FileContextMenuProps) {
  const { t } = useLocale()
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const bounds = menuRef.current?.getBoundingClientRect()

    if (bounds) {
      setPosition({
        left: Math.max(
          VIEWPORT_MARGIN,
          Math.min(x, window.innerWidth - bounds.width - VIEWPORT_MARGIN),
        ),
        top: Math.max(
          VIEWPORT_MARGIN,
          Math.min(y, window.innerHeight - bounds.height - VIEWPORT_MARGIN),
        ),
      })
    }
  }, [x, y])

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return
      }

      onClose()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', onClose, true)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  const single = entries.length === 1 ? entries[0] : undefined
  const transferableCount = entries.filter(isTransferableEntry).length
  const entryItems: MenuItem[] = []

  if (single && isNavigableEntry(single)) {
    entryItems.push({ action: 'open', label: t('sftp.open'), shortcut: 'Enter' })
  }

  if (transferableCount > 0) {
    const [one, many] =
      side === 'local'
        ? [t('sftp.upload'), t('sftp.uploadCount', { count: transferableCount })]
        : [t('sftp.download'), t('sftp.downloadCount', { count: transferableCount })]
    entryItems.push({
      action: 'transfer',
      label: transferableCount > 1 ? many : one,
      disabled: !canTransfer,
    })
  }

  if (single) {
    entryItems.push({ action: 'rename', label: t('sftp.rename'), shortcut: 'F2' })
  }

  if (supportsPermissions && entries.some((entry) => entry.kind !== 'symlink')) {
    entryItems.push({ action: 'permissions', label: t('sftp.permissionsTitle') })
  }

  if (entries.length > 0) {
    entryItems.push({
      action: 'delete',
      label: t(side === 'local' ? 'sftp.moveToTrash' : 'sftp.delete'),
      shortcut: 'Del',
      disabled: !canDelete,
      danger: true,
    })
  }

  const directoryItems: MenuItem[] = [
    { action: 'copyPath', label: t('sftp.copyPath') },
    { action: 'newFolder', label: t('sftp.newFolder') },
    { action: 'refresh', label: t('sftp.refresh'), shortcut: 'F5' },
  ]

  const renderItem = ({ action, label, shortcut, disabled, danger }: MenuItem) => (
    <button
      key={action}
      type="button"
      role="menuitem"
      disabled={disabled}
      className={`flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left text-sm hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? 'text-status-error' : 'text-text'
      }`}
      onClick={() => onAction(action)}
    >
      {label}
      {shortcut ? <span className="text-xs text-text-muted">{shortcut}</span> : null}
    </button>
  )

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('sftp.fileMenu')}
      className="fixed z-50 min-w-52 rounded-lg border border-border bg-surface-raised py-1 shadow-xl"
      style={position}
    >
      {entryItems.map(renderItem)}
      {entryItems.length > 0 ? <div role="separator" className="my-1 border-t border-border" /> : null}
      {directoryItems.map(renderItem)}
    </div>
  )
}
