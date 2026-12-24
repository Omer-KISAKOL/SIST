import { ipcMain } from 'electron'

import { IPC_CHANNELS } from '@shared/ipc-channels'
import {
  assertChangeModeRequest,
  assertCreateDirectoryRequest,
  assertOperationPayload,
  assertRenameRequest,
  assertSftpConnectRequest,
  assertSftpListDirRequest,
  assertSftpRemoveRequest,
  assertSftpSessionPayload,
  assertSftpTransferRequest,
  withSftpSession,
} from '@shared/validation/sftp'

import { profileManager } from '../services/profile-manager'
import { resolveSftpConnectRequest } from '../services/sftp-connect-resolver'
import { sftpSessionManager } from '../services/sftp-session-manager'

import { createIpcHandler, createIpcVoidHandler } from './ipc-utils'

export function registerSftpHandlers(): void {
  ipcMain.handle(
    IPC_CHANNELS.sftp.connect,
    createIpcHandler(assertSftpConnectRequest, async (event, request) => {
      const resolved = await resolveSftpConnectRequest(request)
      const response = await sftpSessionManager.connect(event.sender.id, resolved)

      if (resolved.profileId) {
        void profileManager.updateLastConnected(resolved.profileId)
      }

      return response
    }),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.listDir,
    createIpcHandler(assertSftpListDirRequest, (event, payload) => {
      return sftpSessionManager.listDirectory(
        event.sender.id,
        payload.sessionId,
        payload.path,
      )
    }),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.createDirectory,
    createIpcVoidHandler(
      withSftpSession(assertCreateDirectoryRequest),
      (event, { sessionId, parent, name }) =>
        sftpSessionManager.createDirectory(event.sender.id, sessionId, parent, name),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.rename,
    createIpcVoidHandler(
      withSftpSession(assertRenameRequest),
      (event, { sessionId, path, name }) =>
        sftpSessionManager.rename(event.sender.id, sessionId, path, name),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.changeMode,
    createIpcVoidHandler(
      withSftpSession(assertChangeModeRequest),
      (event, { sessionId, path, mode }) =>
        sftpSessionManager.changeMode(event.sender.id, sessionId, path, mode),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.remove,
    createIpcHandler(assertSftpRemoveRequest, (event, payload) =>
      sftpSessionManager.remove(event.sender.id, payload),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.transfer,
    createIpcHandler(assertSftpTransferRequest, (event, payload) =>
      sftpSessionManager.transfer(event.sender.id, payload),
    ),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.cancelOperation,
    createIpcVoidHandler(assertOperationPayload, (event, { operationId }) => {
      sftpSessionManager.cancelOperation(event.sender.id, operationId)
    }),
  )

  ipcMain.handle(
    IPC_CHANNELS.sftp.disconnect,
    createIpcVoidHandler(assertSftpSessionPayload, (event, payload) => {
      sftpSessionManager.disconnect(event.sender.id, payload.sessionId)
    }),
  )
}
