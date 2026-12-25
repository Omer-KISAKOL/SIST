import '@xterm/xterm/css/xterm.css'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useCommandQueue, type CommandQueueInputOptions } from '@/hooks/useCommandQueue'
import { useTerminal } from '@/hooks/useTerminal'

import { useLocale } from '@/hooks/useLocale'
import { useShortcutLabel } from '@/hooks/useShortcuts'
import { isMacPlatform } from '@/lib/shortcuts'

import { CommandQueueEditor } from './CommandQueueEditor'
import { TerminalContextMenu } from './TerminalContextMenu'
import { TerminalSearchBar } from './TerminalSearchBar'

export type TerminalApi = {
  write: (data: string, onDone?: () => void) => void
  writeln: (message: string) => void
  clear: () => void
  focus: () => void
  hasSelection: () => boolean
  copySelection: () => Promise<void>
  pasteFromClipboard: () => Promise<void>
  selectAll: () => void
  openSearch: () => void
  submit: (data: string, options?: CommandQueueInputOptions) => void
}

type TerminalViewProps = {
  isActive?: boolean
  onReady: (api: TerminalApi | null) => void
  onInput: (data: string) => void
  onResize: (cols: number, rows: number) => void
}

type ContextMenuState = {
  x: number
  y: number
  canCopy: boolean
}

export function TerminalView({ isActive = true, onReady, onInput, onResize }: TerminalViewProps) {
  const { t } = useLocale()
  const fullScreenRef = useRef<() => boolean>(() => false)
  const {
    snapshot,
    handleInput,
    observeOutput,
    begin,
    cancel,
    setWriteLocal,
    getEditorText,
    applyEditorText,
  } = useCommandQueue(onInput, () => fullScreenRef.current())
  const linkHint = useCallback(
    (url: string) => t('terminal.openLinkHint', { url, key: isMacPlatform() ? '⌘' : 'Ctrl' }),
    [t],
  )
  const terminal = useTerminal({
    onInput: handleInput,
    onResize,
    layoutActive: isActive,
    linkHint,
  })
  fullScreenRef.current = terminal.isFullScreen
  const {
    clear,
    clearSearch,
    containerRef,
    copySelection,
    focus,
    hasSelection,
    pasteFromClipboard,
    search,
    searchResults,
    selectAll,
    write,
    writeln,
  } = terminal
  const shortcutLabel = useShortcutLabel()
  /** 0: arama kutusu kapalı. */
  const [searchRequest, setSearchRequest] = useState(0)
  const apiRef = useRef<TerminalApi | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)

  useEffect(() => {
    setWriteLocal(write)
  }, [setWriteLocal, write])

  const openSearch = useCallback(() => {
    setSearchRequest((current) => current + 1)
  }, [])

  useEffect(() => {
    const api: TerminalApi = {
      write: (data, onDone) => {
        observeOutput(data)
        write(data, onDone)
      },
      writeln,
      clear,
      focus,
      hasSelection,
      copySelection,
      pasteFromClipboard,
      selectAll,
      openSearch,
      submit: handleInput,
    }

    apiRef.current = api
    onReady(api)

    return () => {
      apiRef.current = null
      onReady(null)
    }
  }, [
    clear,
    copySelection,
    focus,
    handleInput,
    hasSelection,
    observeOutput,
    onReady,
    openSearch,
    pasteFromClipboard,
    selectAll,
    write,
    writeln,
  ])

  const handleContextMenu = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault()
      setContextMenu({ x: event.clientX, y: event.clientY, canCopy: hasSelection() })
    },
    [hasSelection],
  )

  const closeContextMenu = useCallback(() => {
    setContextMenu(null)
    focus()
  }, [focus])

  return (
    <div className="terminal-host relative min-h-0 flex-1 overflow-hidden">
      <div className="terminal-inset h-full min-h-0 w-full px-4 pt-3 pb-7 sm:px-5 sm:pb-8 md:px-6 md:pb-9">
        <div
          ref={containerRef}
          className="terminal-surface h-full min-h-0 w-full"
          onContextMenu={handleContextMenu}
          role="application"
          aria-label={t('terminal.ariaLabel')}
        />
      </div>

      {searchRequest > 0 ? (
        <TerminalSearchBar
          focusRequest={searchRequest}
          results={searchResults}
          onSearch={search}
          onClose={() => {
            setSearchRequest(0)
            clearSearch()
            focus()
          }}
        />
      ) : null}

      <CommandQueueEditor
        snapshot={snapshot}
        getEditorText={getEditorText}
        onApplyEditorText={applyEditorText}
        onBegin={() => {
          begin()
          focus()
        }}
        onCancel={() => {
          cancel()
          focus()
        }}
      />

      {contextMenu ? (
        <TerminalContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={[
            {
              id: 'copy',
              label: t('terminal.copy'),
              shortcut: shortcutLabel('copy'),
              disabled: !contextMenu.canCopy,
              onSelect: () => void copySelection(),
            },
            {
              id: 'paste',
              label: t('terminal.paste'),
              shortcut: shortcutLabel('paste'),
              onSelect: () => void pasteFromClipboard(),
            },
            {
              id: 'selectAll',
              label: t('shortcuts.selectAll'),
              shortcut: shortcutLabel('selectAll'),
              onSelect: selectAll,
            },
            {
              id: 'find',
              label: t('shortcuts.find'),
              shortcut: shortcutLabel('find'),
              onSelect: openSearch,
            },
            {
              id: 'clear',
              label: t('terminal.clear'),
              shortcut: shortcutLabel('clear'),
              onSelect: clear,
            },
          ]}
          onClose={closeContextMenu}
        />
      ) : null}
    </div>
  )
}
