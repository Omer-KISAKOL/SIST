import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'

import type { FileEntry } from '@shared/contracts/sftp'

import { Button } from '@/components/ui/Button'
import type { FilePaneState } from '@/hooks/useFilePane'
import { useLocale } from '@/hooks/useLocale'
import { usePathNavigationHistory } from '@/hooks/usePathNavigationHistory'
import { useVirtualRows } from '@/hooks/useVirtualRows'
import {
  NO_MODIFIERS,
  TRANSFER_DRAG_MIME,
  decodeTransferDragPayload,
  encodeTransferDragPayload,
  isNavigableEntry,
  isTransferableEntry,
  type FilePaneSide,
  type TransferDragPayload,
} from '@/lib/file-selection'
import {
  DEFAULT_FILE_SORT,
  filterAndSortEntries,
  toggleFileSort,
  type FileSortKey,
  type FileSortState,
} from '@/lib/file-sort'
import { getParentPath } from '@/lib/paths'

import { FILE_ROW_HEIGHT, FileRow } from './FileRow'
import { PathBreadcrumbs } from './PathBreadcrumbs'

const HEADER_HEIGHT = 32

type FilePaneProps = {
  side: FilePaneSide
  title: string
  path: string
  pane: FilePaneState
  /** Listeleme dışındaki, bağlantıya ait hata. */
  connectionError?: string | null
  actionLabel: string
  actionDisabled: boolean
  onAction: () => void
  onNavigate: (path: string) => void
  onContextMenu: (position: { x: number; y: number }, entries: FileEntry[]) => void
  onRename: (entry: FileEntry) => void
  onDelete: (entries: FileEntry[]) => void
  onNewFolder: () => void
  onDropTransfer: (payload: TransferDragPayload) => void
  /** Verilirse masaüstünden dosya bırakılabilir. */
  onDropFiles?: (files: File[]) => void
  listDirectoryEntries: (directoryPath: string) => Promise<FileEntry[]>
}

function HeaderIconButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button variant="ghost" className="px-1.5 py-1" aria-label={label} title={label} onClick={onClick}>
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </Button>
  )
}

export function FilePane({
  side,
  title,
  path,
  pane,
  connectionError,
  actionLabel,
  actionDisabled,
  onAction,
  onNavigate,
  onContextMenu,
  onRename,
  onDelete,
  onNewFolder,
  onDropTransfer,
  onDropFiles,
  listDirectoryEntries,
}: FilePaneProps) {
  const { locale, t } = useLocale()
  const listId = useId()
  const pathHistory = usePathNavigationHistory(path)
  const [dragDepth, setDragDepth] = useState(0)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<FileSortState>(DEFAULT_FILE_SORT)
  const { entries, loading, selection, select, selectAll, clearSelection } = pane
  const error = pane.error ?? connectionError
  const isDropTarget = dragDepth > 0

  const visibleEntries = useMemo(
    () => filterAndSortEntries(entries, query, sort),
    [entries, query, sort],
  )
  const rowCount = loading ? 0 : visibleEntries.length
  const { containerRef, start, end, scrollToRow } = useVirtualRows({
    count: rowCount,
    rowHeight: FILE_ROW_HEIGHT,
    headerHeight: HEADER_HEIGHT,
  })
  const cursorIndex = useMemo(
    () => visibleEntries.findIndex((entry) => entry.path === selection.cursorPath),
    [selection.cursorPath, visibleEntries],
  )
  const selectedEntries = useMemo(
    () => visibleEntries.filter((entry) => selection.paths.has(entry.path)),
    [selection.paths, visibleEntries],
  )

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0
    }
  }, [containerRef, path])

  useEffect(() => {
    if (cursorIndex >= 0) {
      scrollToRow(cursorIndex)
    }
  }, [cursorIndex, scrollToRow])

  const openEntry = (entry: FileEntry | undefined) => {
    if (entry && isNavigableEntry(entry)) {
      onNavigate(entry.path)
    }
  }

  const goUp = () => {
    const parent = getParentPath(path)

    if (parent !== path) {
      onNavigate(parent)
    }
  }

  const changeQuery = (nextQuery: string) => {
    setQuery(nextQuery)
    // Filtreyle gizlenen seçili dosyalar fark edilmeden silinmesin ya da aktarılmasın.
    clearSelection()
  }

  const getEventEntry = (event: React.SyntheticEvent): FileEntry | undefined => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row-index]')

    return row ? visibleEntries[Number(row.dataset.rowIndex)] : undefined
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const hasCommand = event.ctrlKey || event.metaKey

    if (hasCommand && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      selectAll(visibleEntries)
      return
    }

    if (hasCommand || event.altKey) {
      return
    }

    const pageSize = Math.max(
      1,
      Math.floor(((containerRef.current?.clientHeight ?? 0) - HEADER_HEIGHT) / FILE_ROW_HEIGHT),
    )
    const lastIndex = visibleEntries.length - 1
    const moves: Record<string, number> = {
      ArrowDown: cursorIndex + 1,
      ArrowUp: cursorIndex < 0 ? lastIndex : cursorIndex - 1,
      PageDown: cursorIndex + pageSize,
      PageUp: cursorIndex - pageSize,
      Home: 0,
      End: lastIndex,
    }
    const move = moves[event.key]

    if (move !== undefined) {
      event.preventDefault()
      const entry = visibleEntries[Math.max(0, Math.min(lastIndex, move))]

      if (entry && !loading) {
        select(entry, { ...NO_MODIFIERS, shiftKey: event.shiftKey }, visibleEntries)
      }

      return
    }

    const actions: Record<string, () => void> = {
      Enter: () => openEntry(visibleEntries[cursorIndex]),
      Backspace: goUp,
      Escape: clearSelection,
      F5: () => void pane.reload(),
      F2: () => {
        if (selectedEntries.length === 1 && selectedEntries[0]) {
          onRename(selectedEntries[0])
        }
      },
      Delete: () => {
        if (selectedEntries.length > 0) {
          onDelete(selectedEntries)
        }
      },
    }
    const action = actions[event.key]

    if (action) {
      event.preventDefault()
      action()
    }
  }

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault()
    const entry = getEventEntry(event)

    if (entry && !selection.paths.has(entry.path)) {
      select(entry, NO_MODIFIERS, visibleEntries)
      onContextMenu({ x: event.clientX, y: event.clientY }, [entry])
      return
    }

    // Klavyenin menü tuşu satırı değil listeyi hedefler; bu durumda seçim kullanılır.
    const isKeyboardEvent = event.button !== 2 && !event.ctrlKey
    onContextMenu(
      { x: event.clientX, y: event.clientY },
      entry || isKeyboardEvent ? selectedEntries : [],
    )
  }

  const handleDragStart = (event: React.DragEvent) => {
    const entry = getEventEntry(event)

    if (!entry) {
      return
    }

    const dragged = selection.paths.has(entry.path) ? selectedEntries : [entry]
    const payload: TransferDragPayload = {
      sourcePane: side,
      paths: dragged.filter(isTransferableEntry).map((item) => item.path),
    }

    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData(TRANSFER_DRAG_MIME, encodeTransferDragPayload(payload))
  }

  const acceptsDrag = (event: React.DragEvent) =>
    event.dataTransfer.types.includes(TRANSFER_DRAG_MIME) ||
    (onDropFiles !== undefined && event.dataTransfer.types.includes('Files'))

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault()
    setDragDepth(0)

    const raw = event.dataTransfer.getData(TRANSFER_DRAG_MIME)
    const payload = raw ? decodeTransferDragPayload(raw) : null

    if (payload) {
      onDropTransfer(payload)
    } else if (event.dataTransfer.files.length > 0) {
      onDropFiles?.([...event.dataTransfer.files])
    }
  }

  const renderSortHeader = (key: FileSortKey, label: string) => {
    const active = sort.key === key

    return (
      <th
        className="truncate px-3 py-0 font-medium"
        aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        <button
          type="button"
          className="flex items-center gap-1 transition hover:text-text"
          title={t('filePane.sortBy', { column: label })}
          onClick={() => setSort((current) => toggleFileSort(current, key))}
        >
          {label}
          <span aria-hidden="true" className={active ? 'text-accent' : 'opacity-30'}>
            {active ? (sort.direction === 'asc' ? '▲' : '▼') : '↕'}
          </span>
        </button>
      </th>
    )
  }

  const placeholder = loading
    ? t('common.loading')
    : entries.length === 0
      ? t('filePane.emptyDir')
      : t('filePane.noResults')

  return (
    <section
      className={`flex min-h-0 min-w-0 flex-1 flex-col border bg-surface-muted transition ${
        isDropTarget ? 'border-accent ring-2 ring-accent/40' : 'border-border'
      }`}
      onDragEnter={(event) => {
        if (acceptsDrag(event)) {
          event.preventDefault()
          setDragDepth((current) => current + 1)
        }
      }}
      onDragLeave={(event) => {
        if (acceptsDrag(event)) {
          setDragDepth((current) => Math.max(0, current - 1))
        }
      }}
      onDragOver={(event) => {
        if (acceptsDrag(event)) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={handleDrop}
    >
      <header className="flex flex-col gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="shrink-0 text-sm font-medium text-text">{title}</h3>
          <div className="flex shrink-0 items-center gap-2">
            <HeaderIconButton label={t('sftp.refresh')} onClick={() => void pane.reload()}>
              <path d="M20 11a8 8 0 1 0-2.3 5.7" />
              <path d="M20 5v6h-6" />
            </HeaderIconButton>
            <HeaderIconButton label={t('sftp.newFolder')} onClick={onNewFolder}>
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
              <path d="M12 10.5v5M9.5 13h5" />
            </HeaderIconButton>
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={goUp}>
              {t('filePane.parentDir')}
            </Button>
            <Button
              variant="primary"
              className="px-2 py-1 text-xs"
              disabled={actionDisabled}
              onClick={onAction}
            >
              {actionLabel}
            </Button>
          </div>
        </div>
        <PathBreadcrumbs
          side={side}
          path={path}
          listDirectoryEntries={listDirectoryEntries}
          onNavigate={onNavigate}
          canGoBack={pathHistory.canGoBack}
          canGoForward={pathHistory.canGoForward}
          onGoBack={() => {
            const target = pathHistory.goBack()

            if (target) {
              onNavigate(target)
            }
          }}
          onGoForward={() => {
            const target = pathHistory.goForward()

            if (target) {
              onNavigate(target)
            }
          }}
        />
      </header>

      {error ? (
        <p className="border-b border-status-error/30 bg-status-error/10 px-3 py-2 text-sm text-status-error">
          {error}
        </p>
      ) : null}

      {isDropTarget ? (
        <p className="border-b border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">
          {side === 'local' ? t('sftp.dropDownload') : t('sftp.dropUpload')}
        </p>
      ) : null}

      <div className="border-b border-border px-3 py-2">
        <input
          type="search"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          placeholder={t('filePane.searchPlaceholder')}
          aria-label={t('filePane.searchPlaceholder')}
          className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
        />
      </div>

      <div
        ref={containerRef}
        tabIndex={0}
        role="grid"
        aria-label={title}
        aria-multiselectable="true"
        aria-rowcount={rowCount + 1}
        aria-activedescendant={
          cursorIndex >= start && cursorIndex < end ? `${listId}-${cursorIndex}` : undefined
        }
        className="group/list min-h-0 flex-1 overflow-x-hidden overflow-y-auto focus:outline-none focus-visible:ring-1 focus-visible:ring-accent/50 focus-visible:ring-inset"
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
      >
        <table role="presentation" className="w-full table-fixed text-left text-sm">
          <colgroup>
            <col className="w-[42%]" />
            <col className="w-[24%]" />
            <col className="w-[14%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead className="sticky top-0 z-1 bg-surface-raised text-xs text-text-muted">
            <tr className="h-8">
              {renderSortHeader('name', t('filePane.name'))}
              {renderSortHeader('modified', t('filePane.modified'))}
              {renderSortHeader('size', t('filePane.size'))}
              {renderSortHeader('type', t('filePane.type'))}
            </tr>
          </thead>
          <tbody
            onClick={(event) => {
              const entry = getEventEntry(event)

              if (entry) {
                containerRef.current?.focus({ preventScroll: true })
                select(entry, event, visibleEntries)
              }
            }}
            onDoubleClick={(event) => openEntry(getEventEntry(event))}
            onDragStart={handleDragStart}
          >
            {rowCount === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-text-muted">
                  {placeholder}
                </td>
              </tr>
            ) : (
              <>
                <tr aria-hidden="true" style={{ height: start * FILE_ROW_HEIGHT }} />
                {visibleEntries.slice(start, end).map((entry, offset) => (
                  <FileRow
                    key={entry.path}
                    id={`${listId}-${start + offset}`}
                    entry={entry}
                    index={start + offset}
                    selected={selection.paths.has(entry.path)}
                    focused={start + offset === cursorIndex}
                    locale={locale}
                  />
                ))}
                <tr aria-hidden="true" style={{ height: (rowCount - end) * FILE_ROW_HEIGHT }} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
