import { useCallback, useEffect, useMemo, useState } from 'react'

import type { PublicServerProfile } from '@shared/contracts/profile'
import type { FileEntry, TransferDirection } from '@shared/contracts/sftp'
import type { ConnectionFormValues } from '@shared/contracts/ssh'
import type { SftpWorkspaceTab } from '@shared/contracts/workspace'

import { useFileOperations } from '@/hooks/useFileOperations'
import { useFilePane } from '@/hooks/useFilePane'
import { useLocale } from '@/hooks/useLocale'
import { publicProfileToFormValues, validateConnectionForm } from '@/lib/connection-form'
import {
  getTransferableEntries,
  isTransferableEntry,
  type FilePaneSide,
  type TransferDragPayload,
} from '@/lib/file-selection'
import { isWindowsStylePath } from '@/lib/path-breadcrumbs'

import { ConflictDialog } from './ConflictDialog'
import { DeleteDialog } from './DeleteDialog'
import { FileContextMenu, type FileContextMenuAction } from './FileContextMenu'
import { FilePane } from './FilePane'
import { NameDialog } from './NameDialog'
import { OperationBar } from './OperationBar'
import { PermissionsDialog } from './PermissionsDialog'
import { SftpHostPicker } from './SftpHostPicker'

type SftpTabPanelProps = {
  tab: SftpWorkspaceTab
  isActive: boolean
  profiles: PublicServerProfile[]
  profilesLoading: boolean
  connectDisabled: boolean
  onConnect: (values: ConnectionFormValues) => Promise<void>
  onLocalPathChange: (path: string) => void
  onRemotePathChange: (path: string) => void
}

type ContextMenuState = {
  side: FilePaneSide
  x: number
  y: number
  entries: FileEntry[]
}

type DialogState =
  | { type: 'newFolder'; side: FilePaneSide }
  | { type: 'rename'; side: FilePaneSide; entry: FileEntry }
  | { type: 'permissions'; side: FilePaneSide; entries: FileEntry[] }
  | { type: 'delete'; side: FilePaneSide; entries: FileEntry[] }

const SPECIAL_PERMISSION_BITS = 0o7000

function listLocalDirectory(path: string): Promise<FileEntry[]> {
  return window.desktopApi.files.listLocalDir(path)
}

/** Panelin dışına bırakılan dosya, pencereyi o dosyaya yönlendirmesin. */
function usePreventFileNavigation(): void {
  useEffect(() => {
    const preventNavigation = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files') && !event.defaultPrevented) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'none'
      }
    }

    window.addEventListener('dragover', preventNavigation)
    window.addEventListener('drop', preventNavigation)

    return () => {
      window.removeEventListener('dragover', preventNavigation)
      window.removeEventListener('drop', preventNavigation)
    }
  }, [])
}

export function SftpTabPanel({
  tab,
  isActive,
  profiles,
  profilesLoading,
  connectDisabled,
  onConnect,
  onLocalPathChange,
  onRemotePathChange,
}: SftpTabPanelProps) {
  const { t, messages } = useLocale()
  const [pickerError, setPickerError] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const sessionId = tab.status === 'connected' ? tab.sessionId : null
  const operations = useFileOperations(sessionId)
  const { describeError } = operations

  const listRemoteDirectory = useCallback(
    (path: string) => window.desktopApi.sftp.listDir(sessionId ?? '', path),
    [sessionId],
  )
  const localPane = useFilePane({
    path: tab.localPath,
    source: 'local',
    list: listLocalDirectory,
    describeError,
  })
  const remotePane = useFilePane({
    path: tab.remotePath,
    source: sessionId,
    list: listRemoteDirectory,
    describeError,
  })

  usePreventFileNavigation()

  const selectedLocal = useMemo(
    () => getTransferableEntries(localPane.entries, localPane.selection.paths),
    [localPane.entries, localPane.selection.paths],
  )
  const selectedRemote = useMemo(
    () => getTransferableEntries(remotePane.entries, remotePane.selection.paths),
    [remotePane.entries, remotePane.selection.paths],
  )

  const getPane = (side: FilePaneSide) => (side === 'local' ? localPane : remotePane)
  const getPath = (side: FilePaneSide) => (side === 'local' ? tab.localPath : tab.remotePath)
  const navigate = (side: FilePaneSide, path: string) =>
    side === 'local' ? onLocalPathChange(path) : onRemotePathChange(path)
  const usesWindowsPaths = (side: FilePaneSide) =>
    side === 'local' && isWindowsStylePath(tab.localPath)

  const transfer = async (direction: TransferDirection, sources: string[]) => {
    const targetSide = direction === 'upload' ? 'remote' : 'local'
    await operations.transfer(direction, sources, getPath(targetSide))
    await getPane(targetSide).reload()
  }

  const transferFrom = (side: FilePaneSide, sources: string[]) =>
    void transfer(side === 'local' ? 'upload' : 'download', sources)

  const deleteEntries = async (side: FilePaneSide, entries: FileEntry[]) => {
    const paths = entries.map((entry) => entry.path)
    setDialog(null)
    await (side === 'local' ? operations.trashLocal(paths) : operations.removeRemote(paths))
    await getPane(side).reload()
  }

  /** Hata iletisini döndürür; başarılıysa listeyi yenileyip null döner. */
  const applyChange = async (
    side: FilePaneSide,
    change: () => Promise<unknown>,
    selectName?: string,
  ): Promise<string | null> => {
    try {
      await change()
    } catch (error) {
      return describeError(error)
    }

    await getPane(side).reload(selectName)
    return null
  }

  const createFolder = (side: FilePaneSide, name: string) =>
    applyChange(
      side,
      () =>
        side === 'local'
          ? window.desktopApi.files.createLocalDirectory(tab.localPath, name)
          : window.desktopApi.sftp.createDirectory(sessionId ?? '', tab.remotePath, name),
      name,
    )

  const renameEntry = (side: FilePaneSide, entry: FileEntry, name: string) =>
    applyChange(
      side,
      () =>
        side === 'local'
          ? window.desktopApi.files.renameLocal(entry.path, name)
          : window.desktopApi.sftp.rename(sessionId ?? '', entry.path, name),
      name,
    )

  const changePermissions = (side: FilePaneSide, entries: FileEntry[], permissions: number) =>
    applyChange(side, async () => {
      for (const entry of entries) {
        const mode = ((entry.mode ?? 0) & SPECIAL_PERMISSION_BITS) | permissions

        await (side === 'local'
          ? window.desktopApi.files.changeLocalMode(entry.path, mode)
          : window.desktopApi.sftp.changeMode(sessionId ?? '', entry.path, mode))
      }
    })

  const copyPaths = async (paths: string[]) => {
    try {
      await navigator.clipboard.writeText(paths.join('\n'))
      operations.setNotice({ tone: 'info', text: t('sftp.pathCopied'), failures: [] })
    } catch (error) {
      operations.setNotice({ tone: 'error', text: describeError(error), failures: [] })
    }
  }

  const handleConnectProfile = async (profile: PublicServerProfile) => {
    const values = publicProfileToFormValues(profile)
    const validationError = validateConnectionForm(values, messages.validation)
    setPickerError(validationError)

    if (!validationError) {
      await onConnect(values)
    }
  }

  const closeContextMenu = useCallback(() => setContextMenu(null), [])

  const handleContextAction = (action: FileContextMenuAction) => {
    if (!contextMenu) {
      return
    }

    const { side, entries } = contextMenu
    const [first] = entries
    const paths = entries.map((entry) => entry.path)
    const handlers: Record<FileContextMenuAction, () => void> = {
      open: () => first && navigate(side, first.path),
      transfer: () =>
        transferFrom(
          side,
          entries.filter(isTransferableEntry).map((entry) => entry.path),
        ),
      rename: () => first && setDialog({ type: 'rename', side, entry: first }),
      permissions: () =>
        setDialog({
          type: 'permissions',
          side,
          entries: entries.filter((entry) => entry.kind !== 'symlink'),
        }),
      copyPath: () => void copyPaths(paths.length > 0 ? paths : [getPath(side)]),
      delete: () => setDialog({ type: 'delete', side, entries }),
      newFolder: () => setDialog({ type: 'newFolder', side }),
      refresh: () => void getPane(side).reload(),
    }

    setContextMenu(null)
    handlers[action]()
  }

  const handleDropFiles = (files: File[]) => {
    const paths = files.map((file) => window.desktopApi.files.getPathForFile(file)).filter(Boolean)
    transferFrom('local', paths)
  }

  const renderPane = (side: FilePaneSide) => {
    const isLocal = side === 'local'
    const selected = isLocal ? selectedLocal : selectedRemote
    const count = selected.length > 1 ? ` (${selected.length})` : ''

    return (
      <FilePane
        side={side}
        title={t(isLocal ? 'sftp.local' : 'sftp.remote')}
        path={getPath(side)}
        pane={getPane(side)}
        connectionError={isLocal ? null : tab.errorMessage}
        actionLabel={isLocal ? `${t('sftp.upload')} →${count}` : `← ${t('sftp.download')}${count}`}
        actionDisabled={!sessionId || selected.length === 0 || operations.isBusy}
        onAction={() =>
          transferFrom(
            side,
            selected.map((entry) => entry.path),
          )
        }
        onNavigate={(path) => navigate(side, path)}
        onContextMenu={(position, entries) => setContextMenu({ side, ...position, entries })}
        onRename={(entry) => setDialog({ type: 'rename', side, entry })}
        onDelete={(entries) => {
          if (!operations.isBusy) {
            setDialog({ type: 'delete', side, entries })
          }
        }}
        onNewFolder={() => setDialog({ type: 'newFolder', side })}
        onDropTransfer={(payload: TransferDragPayload) => {
          if (payload.sourcePane !== side && sessionId) {
            transferFrom(payload.sourcePane, payload.paths)
          }
        }}
        onDropFiles={isLocal ? undefined : handleDropFiles}
        listDirectoryEntries={isLocal ? listLocalDirectory : listRemoteDirectory}
      />
    )
  }

  const { conflict } = operations

  return (
    // Etkin olmayan sekme bağlı kalır: seçim, arama, kaydırma ve süren aktarım korunur.
    <div
      className={`relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-muted ${
        isActive ? 'flex' : 'hidden'
      }`}
    >
      <OperationBar
        running={operations.running}
        notice={operations.notice}
        onCancel={operations.cancel}
        onDismiss={() => operations.setNotice(null)}
      />

      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-2">
        {renderPane('local')}

        {sessionId ? (
          renderPane('remote')
        ) : (
          <div className="flex min-h-0 min-w-0 flex-col">
            {pickerError ? (
              <p className="border border-status-error/30 bg-status-error/10 px-3 py-2 text-sm text-status-error">
                {pickerError}
              </p>
            ) : null}
            <SftpHostPicker
              profiles={profiles}
              loading={profilesLoading}
              disabled={connectDisabled}
              onConnectProfile={(profile) => void handleConnectProfile(profile)}
            />
          </div>
        )}
      </div>

      {contextMenu ? (
        <FileContextMenu
          {...contextMenu}
          canTransfer={sessionId !== null && !operations.isBusy}
          canDelete={!operations.isBusy}
          supportsPermissions={!usesWindowsPaths(contextMenu.side)}
          onAction={handleContextAction}
          onClose={closeContextMenu}
        />
      ) : null}

      {conflict ? <ConflictDialog names={conflict.names} onChoose={conflict.resolve} /> : null}

      {dialog?.type === 'newFolder' ? (
        <NameDialog
          title={t('sftp.newFolder')}
          confirmLabel={t('sftp.create')}
          windowsNames={usesWindowsPaths(dialog.side)}
          onSubmit={(name) => createFolder(dialog.side, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog?.type === 'rename' ? (
        <NameDialog
          title={t('sftp.rename')}
          confirmLabel={t('sftp.rename')}
          initialName={dialog.entry.name}
          windowsNames={usesWindowsPaths(dialog.side)}
          onSubmit={(name) => renameEntry(dialog.side, dialog.entry, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog?.type === 'permissions' ? (
        <PermissionsDialog
          entries={dialog.entries}
          onSubmit={(permissions) => changePermissions(dialog.side, dialog.entries, permissions)}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog?.type === 'delete' ? (
        <DeleteDialog
          side={dialog.side}
          entries={dialog.entries}
          onConfirm={() => void deleteEntries(dialog.side, dialog.entries)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  )
}
