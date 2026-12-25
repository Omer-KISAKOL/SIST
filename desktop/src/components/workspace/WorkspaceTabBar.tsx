import { useEffect, useRef, useState } from 'react'

import type { WorkspaceTab } from '@shared/contracts/workspace'

import { useLocale } from '@/hooks/useLocale'
import { STATUS_COLORS } from '@/components/ui/StatusBadge'
import { getTabTitle } from '@/lib/workspace'

type WorkspaceTabBarProps = {
  tabs: WorkspaceTab[]
  activeTabId: string | null
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onMoveTab: (tabId: string, toIndex: number) => void
  /** Boş ad, sekmenin kendi adına döner. */
  onRenameTab: (tabId: string, title: string) => void
}

const tabActiveClass =
  'z-10 -mb-px min-h-10 rounded-t-xl border-2 border-accent/70 border-b-surface-muted border-t-4 border-t-accent bg-surface-muted px-4 py-2.5 text-text shadow-[0_-6px_16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]'

const tabInactiveClass =
  'rounded-t-lg border border-accent/35 border-b-transparent bg-accent/10 px-3 py-2 text-text-muted shadow-[inset_3px_0_0_var(--color-accent)] hover:border-accent/55 hover:bg-accent/15 hover:text-text'

export function WorkspaceTabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onMoveTab,
  onRenameTab,
}: WorkspaceTabBarProps) {
  const { t } = useLocale()
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const activeTabRef = useRef<HTMLDivElement>(null)

  // Klavyeyle geçilen sekme kaydırılmış çubukta görünür kalsın.
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeTabId])

  return (
    <div className="flex items-center gap-1 border-b-2 border-border bg-surface-raised px-2 pb-0 pt-2">
      <div
        className="tablist-scroll flex min-w-0 flex-1 items-end gap-1.5 overflow-x-auto"
        role="tablist"
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId
          const isSftp = tab.type === 'sftp'
          const isRenaming = tab.id === renamingId
          const title = getTabTitle(tab)
          const tabSurfaceClass = isActive ? tabActiveClass : tabInactiveClass
          const badgeLabel = isSftp ? t('workspace.sftpBadge') : t('workspace.sshBadge')

          return (
            <div
              key={tab.id}
              ref={isActive ? activeTabRef : undefined}
              role="tab"
              aria-selected={isActive}
              draggable={!isRenaming}
              className={`group relative flex max-w-60 items-center gap-2 text-sm transition ${tabSurfaceClass} ${
                tab.id === draggedId ? 'opacity-50' : ''
              }`}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', title)
                setDraggedId(tab.id)
              }}
              onDragOver={(event) => {
                if (!draggedId) {
                  return
                }

                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'

                if (draggedId === tab.id) {
                  return
                }

                // Komşunun ortası geçilince taşı; farklı genişlikteki sekmeler titremesin.
                const rect = event.currentTarget.getBoundingClientRect()
                const pastMiddle = event.clientX > rect.left + rect.width / 2
                const from = tabs.findIndex((item) => item.id === draggedId)

                if (from < index === pastMiddle) {
                  onMoveTab(draggedId, index)
                }
              }}
              onDrop={(event) => event.preventDefault()}
              onDragEnd={() => setDraggedId(null)}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  // Orta tuşun otomatik kaydırma kipini açmasını engelle.
                  event.preventDefault()
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  onCloseTab(tab.id)
                }
              }}
            >
              {isRenaming ? (
                <TabTitleInput
                  initialTitle={title}
                  label={t('workspace.renameTab', { label: title })}
                  onSubmit={(value) => {
                    onRenameTab(tab.id, value)
                    setRenamingId(null)
                  }}
                  onCancel={() => setRenamingId(null)}
                />
              ) : (
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  title={`${title}\n${t('workspace.renameHint')}`}
                  onClick={() => onSelectTab(tab.id)}
                  onDoubleClick={() => setRenamingId(tab.id)}
                >
                  <span
                    className={`inline-block h-2 w-2 shrink-0 rounded-full ${STATUS_COLORS[tab.status]}`}
                    aria-hidden="true"
                  />
                  <span className={`truncate ${isActive ? 'font-medium text-text' : ''}`}>
                    {title}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isActive
                        ? 'bg-accent text-accent-foreground shadow-sm'
                        : 'border border-accent/50 bg-accent/25 text-text'
                    }`}
                  >
                    {badgeLabel}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={`rounded border border-transparent px-1 text-xs transition hover:border-border hover:bg-surface hover:text-text ${
                  isActive ? 'text-text opacity-100' : 'text-text-muted opacity-0 group-hover:opacity-100'
                }`}
                aria-label={t('workspace.closeTab', { label: title })}
                onClick={() => onCloseTab(tab.id)}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

type TabTitleInputProps = {
  initialTitle: string
  label: string
  onSubmit: (title: string) => void
  onCancel: () => void
}

function TabTitleInput({ initialTitle, label, onSubmit, onCancel }: TabTitleInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const finishedRef = useRef(false)

  useEffect(() => {
    inputRef.current?.select()
  }, [])

  // Enter ve Escape alanı kaldırırken oluşan blur ikinci kez kaydetmesin.
  const finish = (action: () => void) => {
    if (!finishedRef.current) {
      finishedRef.current = true
      action()
    }
  }

  return (
    <input
      ref={inputRef}
      autoFocus
      type="text"
      defaultValue={initialTitle}
      maxLength={60}
      spellCheck={false}
      aria-label={label}
      className="w-40 min-w-0 rounded border border-accent bg-surface px-1.5 py-0.5 text-sm text-text outline-none"
      onBlur={(event) => {
        const value = event.target.value
        finish(() => onSubmit(value))
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          const value = event.currentTarget.value
          finish(() => onSubmit(value))
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(onCancel)
        }
      }}
    />
  )
}
