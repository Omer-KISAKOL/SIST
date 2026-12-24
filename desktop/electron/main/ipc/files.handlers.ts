import { ipcMain } from 'electron'

import { IPC_CHANNELS } from '@shared/ipc-channels'
import {
  assertChangeModeRequest,
  assertCreateDirectoryRequest,
  assertLocalListDirRequest,
  assertLocalTrashRequest,
  assertRenameRequest,
} from '@shared/validation/sftp'

import { localFilesService } from '../services/local-files-service'

import { createIpcHandler, createIpcVoidHandler } from './ipc-utils'

export function registerFilesHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.files.getHomeDir, () => {
    return localFilesService.getHomeDirectory()
  })

  ipcMain.handle(
    IPC_CHANNELS.files.listLocalDir,
    createIpcHandler(assertLocalListDirRequest, (_event, payload) => {
      return localFilesService.listDirectory(payload.path)
    }),
  )

  ipcMain.handle(
    IPC_CHANNELS.files.createLocalDirectory,
    createIpcVoidHandler(assertCreateDirectoryRequest, (_event, { parent, name }) =>
      localFilesService.createDirectory(parent, name),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.files.renameLocal,
    createIpcVoidHandler(assertRenameRequest, (_event, { path, name }) =>
      localFilesService.rename(path, name),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.files.changeLocalMode,
    createIpcVoidHandler(assertChangeModeRequest, (_event, { path, mode }) =>
      localFilesService.changeMode(path, mode),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.files.trashLocal,
    createIpcVoidHandler(assertLocalTrashRequest, (_event, { path }) =>
      localFilesService.trash(path),
    ),
  )
}
