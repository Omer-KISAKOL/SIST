import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { webContents } from 'electron'
import { Client } from 'ssh2'

import type {
  FileEntry,
  OperationProgressEvent,
  RemoveResult,
  SftpConnectResponse,
  SftpRemoveRequest,
  SftpStatusEvent,
  SftpTransferRequest,
  SftpTransferResult,
} from '@shared/contracts/sftp'
import { IPC_CHANNELS } from '@shared/ipc-channels'

import type { ResolvedConnectRequest } from './connect-resolver'
import {
  removeEntries,
  renameEntry,
  transferEntries,
  type OperationContext,
  type OperationProgress,
} from './file-operations'
import { listEntries } from './file-system-adapter'
import { localFileSystem } from './local-file-system'
import { RemoteFileSystem } from './remote-file-system'
import { FileOperationError, toFileOperationError } from './sftp-errors'
import { mapSshError } from './ssh-errors'
import { buildSshConnectConfig, CONNECTION_TIMEOUT_MS } from './ssh-connection-builder'
import { hostVerificationService } from './host-verification-service'
import { logger } from './logger'

type ConnectionStatus = SftpStatusEvent['status']

interface SftpSession {
  sessionId: string
  client: Client
  fs: RemoteFileSystem | null
  status: ConnectionStatus
  webContentsId: number
  timeoutId: ReturnType<typeof setTimeout> | null
}

interface RunningOperation {
  sessionId: string
  webContentsId: number
  controller: AbortController
}

/** Arayüzü mesaj yağmuruna tutmamak için ilerleme bildirimleri arasındaki en kısa süre. */
const PROGRESS_INTERVAL_MS = 100

function toAbsoluteRemotePath(remotePath: string): string {
  return path.posix.resolve('/', remotePath)
}

/** Kök dizini silme/yeniden adlandırma isteklerini reddeder. */
function toRemovableRemotePath(remotePath: string): string {
  const absolutePath = toAbsoluteRemotePath(remotePath)

  if (absolutePath === '/') {
    throw new FileOperationError('permissionDenied')
  }

  return absolutePath
}

export class SftpSessionManager {
  private readonly sessions = new Map<string, SftpSession>()
  private readonly operations = new Map<string, RunningOperation>()

  async connect(webContentsId: number, request: ResolvedConnectRequest): Promise<SftpConnectResponse> {
    const sessionId = randomUUID()
    const client = new Client()

    const session: SftpSession = {
      sessionId,
      client,
      fs: null,
      status: 'connecting',
      webContentsId,
      timeoutId: null,
    }

    this.sessions.set(sessionId, session)
    this.emitStatus(session, 'connecting')

    session.timeoutId = setTimeout(() => {
      if (session.status === 'connecting') {
        this.finalizeSession(session, 'error', 'Bağlantı zaman aşımına uğradı.')
        client.destroy()
      }
    }, CONNECTION_TIMEOUT_MS)

    let connectOptions

    try {
      connectOptions = await buildSshConnectConfig(request, sessionId, webContentsId)
    } catch (error) {
      this.clearTimeout(session)
      this.sessions.delete(sessionId)
      const message = error instanceof Error ? error.message : 'Bağlantı kurulamadı.'
      throw new Error(message)
    }

    return new Promise<SftpConnectResponse>((resolve, reject) => {
      let settled = false

      const settle = (callback: () => void) => {
        if (settled) {
          return
        }

        settled = true
        callback()
      }

      const sessionReason = () =>
        hostVerificationService.consumeSessionReason(sessionId)
      const passwordless = request.authType === 'password' && !request.password

      client.on('ready', () => {
        client.sftp((sftpError, sftp) => {
          this.clearTimeout(session)

          if (sftpError) {
            const message = mapSshError(sftpError, sessionReason())
            this.finalizeSession(session, 'error', message)
            client.end()
            settle(() => reject(new Error(message)))
            return
          }

          session.fs = new RemoteFileSystem(sftp)
          session.status = 'connected'
          this.emitStatus(session, 'connected')
          settle(() => resolve({ sessionId }))
        })
      })

      client.on('error', (error) => {
        // SSH ajanı hataları (ajan yok / imzalama hatası) kimlik doğrulama merdiveninde
        // ölümcül değildir; ssh2 bir sonraki yönteme geçer.
        if ((error as { level?: string }).level === 'agent') {
          logger.warn('SSH ajanı hatası (atlandı)', { sessionId })
          return
        }

        this.clearTimeout(session)

        if (session.status === 'disconnecting' || session.status === 'disconnected') {
          return
        }

        const message = mapSshError(error, sessionReason(), { passwordless })
        this.finalizeSession(session, 'error', message)
        settle(() => reject(new Error(message)))
      })

      client.on('close', () => {
        this.clearTimeout(session)

        if (
          this.sessions.has(session.sessionId) &&
          (session.status === 'connected' || session.status === 'connecting')
        ) {
          this.finalizeSession(session, 'disconnected')
        }
      })

      client.connect(connectOptions)
    })
  }

  listDirectory(webContentsId: number, sessionId: string, remotePath: string): Promise<FileEntry[]> {
    return this.withRemote(webContentsId, sessionId, (fs) =>
      listEntries(fs, toAbsoluteRemotePath(remotePath)),
    )
  }

  createDirectory(
    webContentsId: number,
    sessionId: string,
    parent: string,
    name: string,
  ): Promise<void> {
    return this.withRemote(webContentsId, sessionId, async (fs) => {
      const directory = fs.join(toAbsoluteRemotePath(parent), name)

      // OpenSSH "zaten var" durumunu genel hata koduyla bildirir; nedeni önceden ayırt ederiz.
      if (await fs.lstat(directory)) {
        throw new FileOperationError('alreadyExists')
      }

      await fs.makeDirectory(directory, null)
    })
  }

  rename(webContentsId: number, sessionId: string, remotePath: string, name: string): Promise<void> {
    return this.withRemote(webContentsId, sessionId, (fs) => {
      const from = toRemovableRemotePath(remotePath)
      return renameEntry(fs, from, fs.join(path.posix.dirname(from), name))
    })
  }

  changeMode(
    webContentsId: number,
    sessionId: string,
    remotePath: string,
    mode: number,
  ): Promise<void> {
    return this.withRemote(webContentsId, sessionId, (fs) =>
      fs.changeMode(toAbsoluteRemotePath(remotePath), mode),
    )
  }

  remove(webContentsId: number, request: SftpRemoveRequest): Promise<RemoveResult> {
    return this.withRemote(webContentsId, request.sessionId, (fs) => {
      const paths = request.paths.map(toRemovableRemotePath)
      return this.runOperation(webContentsId, request, (context) =>
        removeEntries(fs, paths, context),
      )
    })
  }

  transfer(webContentsId: number, request: SftpTransferRequest): Promise<SftpTransferResult> {
    return this.withRemote(webContentsId, request.sessionId, (fs) => {
      const [source, target] =
        request.direction === 'upload' ? [localFileSystem, fs] : [fs, localFileSystem]
      return this.runOperation(webContentsId, request, (context) =>
        transferEntries(source, target, request, context),
      )
    })
  }

  cancelOperation(webContentsId: number, operationId: string): void {
    const operation = this.operations.get(operationId)

    if (operation?.webContentsId === webContentsId) {
      operation.controller.abort()
    }
  }

  disconnect(webContentsId: number, sessionId: string): void {
    const session = this.sessions.get(sessionId)

    if (!session || session.webContentsId !== webContentsId) {
      return
    }

    if (
      session.status === 'disconnected' ||
      session.status === 'disconnecting' ||
      session.status === 'error'
    ) {
      this.sessions.delete(sessionId)
      return
    }

    session.status = 'disconnecting'
    this.emitStatus(session, 'disconnecting')
    this.clearTimeout(session)
    session.client.end()
    this.finalizeSession(session, 'disconnected')
  }

  disconnectAllForWebContents(webContentsId: number): void {
    for (const session of this.sessions.values()) {
      if (session.webContentsId === webContentsId) {
        this.disconnect(webContentsId, session.sessionId)
      }
    }
  }

  disconnectAll(): void {
    for (const session of this.sessions.values()) {
      this.disconnect(session.webContentsId, session.sessionId)
    }
  }

  private async withRemote<T>(
    webContentsId: number,
    sessionId: string,
    run: (fs: RemoteFileSystem) => Promise<T>,
  ): Promise<T> {
    const session = this.getOwnedSession(webContentsId, sessionId)

    if (!session.fs || session.status !== 'connected') {
      throw new Error('Aktif bir SFTP oturumu bulunamadı.')
    }

    try {
      return await run(session.fs)
    } catch (error) {
      throw toFileOperationError(error)
    }
  }

  private async runOperation<T>(
    webContentsId: number,
    { operationId, sessionId }: { operationId: string; sessionId: string },
    run: (context: OperationContext) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController()
    let lastReportAt = 0

    const onProgress = (progress: OperationProgress) => {
      const now = Date.now()

      if (now - lastReportAt < PROGRESS_INTERVAL_MS) {
        return
      }

      lastReportAt = now
      const event: OperationProgressEvent = { operationId, ...progress }
      this.send(webContentsId, IPC_CHANNELS.sftp.operationProgress, event)
    }

    this.operations.set(operationId, { sessionId, webContentsId, controller })

    try {
      return await run({ signal: controller.signal, onProgress })
    } finally {
      this.operations.delete(operationId)
    }
  }

  private getOwnedSession(webContentsId: number, sessionId: string): SftpSession {
    const session = this.sessions.get(sessionId)

    if (!session) {
      throw new Error('SFTP oturumu bulunamadı.')
    }

    if (session.webContentsId !== webContentsId) {
      throw new Error('Bu oturuma erişim izni yok.')
    }

    return session
  }

  private finalizeSession(session: SftpSession, status: ConnectionStatus, message?: string): void {
    session.status = status
    session.fs?.close()
    this.emitStatus(session, status, message)
    this.sessions.delete(session.sessionId)
  }

  private clearTimeout(session: SftpSession): void {
    if (session.timeoutId) {
      clearTimeout(session.timeoutId)
      session.timeoutId = null
    }
  }

  private emitStatus(session: SftpSession, status: ConnectionStatus, message?: string): void {
    const payload: SftpStatusEvent = {
      sessionId: session.sessionId,
      status,
      message,
    }

    this.send(session.webContentsId, IPC_CHANNELS.sftp.status, payload)
  }

  private send(webContentsId: number, channel: string, payload: unknown): void {
    const contents = webContents.fromId(webContentsId)

    if (contents && !contents.isDestroyed()) {
      contents.send(channel, payload)
    }
  }
}

export const sftpSessionManager = new SftpSessionManager()
