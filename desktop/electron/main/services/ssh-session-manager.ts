import { randomUUID } from 'node:crypto'

import { webContents } from 'electron'
import { Client, type ClientChannel, type ConnectConfig } from 'ssh2'

import type {
  ConnectResponse,
  ConnectionStatus,
  SshDataEvent,
  SshStatusEvent,
} from '@shared/contracts/ssh'
import { IPC_CHANNELS } from '@shared/ipc-channels'

import { CommandLineTracker } from './command-line-tracker'
import type { ResolvedConnectRequest } from './connect-resolver'
import { buildServerKey, operationalTimelineStore } from './operational-timeline-store'
import { hostVerificationService } from './host-verification-service'
import { logger } from './logger'
import { profileManager } from './profile-manager'
import { clearCachedIntelligence } from './server-intelligence-cache'
import { mapSshError } from './ssh-errors'
import { buildSshConnectConfig, CONNECTION_TIMEOUT_MS } from './ssh-connection-builder'
import { SshOutputFlow } from './ssh-output-flow'

export interface SshSessionMeta {
  sessionId: string
  serverKey: string
  host: string
  port: number
  username: string
  profileId: string | null
  profileName: string | null
}

interface Session {
  sessionId: string
  client: Client
  stream: ClientChannel | null
  status: ConnectionStatus
  webContentsId: number
  connectRequest: ResolvedConnectRequest
  timeoutId: ReturnType<typeof setTimeout> | null
  serverKey: string
  profileName: string | null
  commandTracker: CommandLineTracker
  output: SshOutputFlow
  closeLogged: boolean
}

export class SshSessionManager {
  private readonly sessions = new Map<string, Session>()

  async connect(webContentsId: number, request: ResolvedConnectRequest): Promise<ConnectResponse> {
    const sessionId = randomUUID()
    const client = new Client()

    const profileName = request.profileId
      ? (profileManager.get(request.profileId)?.name ?? null)
      : null

    const session: Session = {
      sessionId,
      client,
      stream: null,
      status: 'connecting',
      webContentsId,
      connectRequest: request,
      timeoutId: null,
      serverKey: buildServerKey({
        host: request.host,
        port: request.port,
        username: request.username,
        profileId: request.profileId,
      }),
      profileName,
      commandTracker: new CommandLineTracker(
        () => session.connectRequest.cols,
        (command) => this.recordCommand(session, command),
      ),
      output: new SshOutputFlow({
        send: (data) => this.emitData(session, data),
        pause: () => session.stream?.pause(),
        resume: () => session.stream?.resume(),
      }),
      closeLogged: false,
    }

    this.sessions.set(sessionId, session)
    this.emitStatus(session, 'connecting')

    logger.info('SSH bağlantısı başlatılıyor', {
      sessionId,
      host: request.host,
      port: request.port,
      username: request.username,
      authType: request.authType,
    })

    session.timeoutId = setTimeout(() => {
      if (session.status === 'connecting') {
        logger.warn('SSH bağlantısı zaman aşımına uğradı', { sessionId })
        this.finalizeSession(session, 'error', 'Bağlantı zaman aşımına uğradı.')
        client.destroy()
      }
    }, CONNECTION_TIMEOUT_MS)

    let connectOptions: ConnectConfig

    try {
      connectOptions = await buildSshConnectConfig(request, sessionId, webContentsId)
    } catch (error) {
      this.clearTimeout(session)
      this.sessions.delete(sessionId)
      const message = error instanceof Error ? error.message : 'Bağlantı kurulamadı.'
      throw new Error(message)
    }

    return new Promise<ConnectResponse>((resolve, reject) => {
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
        logger.debug('SSH istemcisi hazır', { sessionId })

        client.shell(
          {
            term: 'xterm-256color',
            cols: request.cols,
            rows: request.rows,
          },
          (shellError, stream) => {
            this.clearTimeout(session)

            if (shellError) {
              const message = mapSshError(shellError, sessionReason())
              this.finalizeSession(session, 'error', message)
              client.end()
              settle(() => reject(new Error(message)))
              return
            }

            session.stream = stream
            session.status = 'connected'
            this.attachStreamHandlers(session, stream)
            this.emitStatus(session, 'connected')
            operationalTimelineStore.append({
              serverKey: session.serverKey,
              host: session.connectRequest.host,
              profileId: session.connectRequest.profileId ?? null,
              profileName: session.profileName,
              type: 'connect',
              summary: 'SSH oturumu açıldı',
              detail: `${session.connectRequest.username}@${session.connectRequest.host}:${session.connectRequest.port}`,
            })
            settle(() => resolve({ sessionId }))
          },
        )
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
        logger.error('SSH istemci hatası', {
          sessionId,
          code: 'code' in error ? String(error.code) : undefined,
        })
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

      client.on('end', () => {
        if (this.sessions.has(session.sessionId) && session.status === 'connected') {
          this.finalizeSession(session, 'disconnected')
        }
      })

      client.connect(connectOptions)
    })
  }

  write(webContentsId: number, sessionId: string, data: string): void {
    const session = this.getOwnedSession(webContentsId, sessionId)

    if (session.status !== 'connected' || !session.stream) {
      throw new Error('Aktif bir SSH oturumu bulunamadı.')
    }

    session.commandTracker.observeInput(data)
    session.stream.write(data)
  }

  /** Arayüz veriyi ekrana yazdı; oturum bu arada kapanmış olabilir. */
  acknowledgeData(webContentsId: number, sessionId: string, length: number): void {
    const session = this.sessions.get(sessionId)

    if (session?.webContentsId === webContentsId) {
      session.output.acknowledge(length)
    }
  }

  getSessionMeta(webContentsId: number, sessionId: string): SshSessionMeta | null {
    const session = this.sessions.get(sessionId)

    if (!session || session.webContentsId !== webContentsId) {
      return null
    }

    return {
      sessionId: session.sessionId,
      serverKey: session.serverKey,
      host: session.connectRequest.host,
      port: session.connectRequest.port,
      username: session.connectRequest.username,
      profileId: session.connectRequest.profileId ?? null,
      profileName: session.profileName,
    }
  }

  exec(
    webContentsId: number,
    sessionId: string,
    command: string,
    timeoutMs = 20_000,
  ): Promise<{ stdout: string; stderr: string; code: number | null }> {
    const session = this.getOwnedSession(webContentsId, sessionId)

    if (session.status !== 'connected') {
      throw new Error('Aktif bir SSH oturumu bulunamadı.')
    }

    return new Promise((resolve, reject) => {
      let settled = false

      const timer = setTimeout(() => {
        if (settled) {
          return
        }

        settled = true
        reject(new Error('Komut zaman aşımına uğradı.'))
      }, timeoutMs)

      session.client.exec(command, (error, stream) => {
        if (error) {
          clearTimeout(timer)
          if (!settled) {
            settled = true
            reject(error)
          }

          return
        }

        const stdout: Buffer[] = []
        const stderr: Buffer[] = []

        stream.on('data', (chunk: Buffer) => {
          stdout.push(chunk)
        })

        stream.stderr.on('data', (chunk: Buffer) => {
          stderr.push(chunk)
        })

        stream.on('close', (code: number | null) => {
          clearTimeout(timer)

          if (settled) {
            return
          }

          settled = true
          resolve({
            stdout: Buffer.concat(stdout).toString('utf8'),
            stderr: Buffer.concat(stderr).toString('utf8'),
            code,
          })
        })
      })
    })
  }

  resize(webContentsId: number, sessionId: string, cols: number, rows: number): void {
    const session = this.getOwnedSession(webContentsId, sessionId)

    if (session.status !== 'connected' || !session.stream) {
      return
    }

    session.stream.setWindow(rows, cols, 0, 0)
    session.connectRequest.cols = cols
    session.connectRequest.rows = rows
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

    if (session.stream) {
      session.stream.end()
      session.stream = null
    }

    this.recordSessionClosed(session)
    session.client.end()
    this.finalizeSession(session, 'disconnected')
  }

  disconnectAllForWebContents(webContentsId: number): void {
    hostVerificationService.cancelForWebContents(webContentsId)

    for (const session of this.sessions.values()) {
      if (session.webContentsId === webContentsId) {
        this.disconnect(webContentsId, session.sessionId)
      }
    }
  }

  disconnectAll(): void {
    hostVerificationService.cancelAll()

    for (const session of this.sessions.values()) {
      this.disconnect(session.webContentsId, session.sessionId)
    }
  }

  private attachStreamHandlers(session: Session, stream: ClientChannel): void {
    stream.on('data', (chunk: Buffer) => {
      session.commandTracker.observeOutput(session.output.push(chunk))
    })

    stream.on('close', () => {
      if (session.status === 'connected') {
        this.finalizeSession(session, 'disconnected')
      }
    })
  }

  private getOwnedSession(webContentsId: number, sessionId: string): Session {
    const session = this.sessions.get(sessionId)

    if (!session) {
      throw new Error('SSH oturumu bulunamadı.')
    }

    if (session.webContentsId !== webContentsId) {
      throw new Error('Bu oturuma erişim izni yok.')
    }

    return session
  }

  private recordSessionClosed(session: Session): void {
    if (session.closeLogged) {
      return
    }

    session.closeLogged = true
    operationalTimelineStore.append({
      serverKey: session.serverKey,
      host: session.connectRequest.host,
      profileId: session.connectRequest.profileId ?? null,
      profileName: session.profileName,
      type: 'disconnect',
      summary: 'SSH oturumu kapatıldı',
    })
    clearCachedIntelligence(session.sessionId)
  }

  private recordCommand(session: Session, command: string): void {
    operationalTimelineStore.append({
      serverKey: session.serverKey,
      host: session.connectRequest.host,
      profileId: session.connectRequest.profileId ?? null,
      profileName: session.profileName,
      type: 'command',
      summary: command.length > 72 ? `${command.slice(0, 72)}…` : command,
      detail: command,
    })
  }

  private finalizeSession(session: Session, status: ConnectionStatus, message?: string): void {
    if (session.status === 'connected' && status !== 'connected') {
      this.recordSessionClosed(session)
    }

    this.drainOutput(session)
    session.status = status
    this.emitStatus(session, status, message)
    this.sessions.delete(session.sessionId)
  }

  /** Duraklatılmış akışta kalan son çıktıyı da arayüze iletir. */
  private drainOutput(session: Session): void {
    while (session.stream && session.stream.read() !== null) {
      // read() veriyi 'data' dinleyicisine de iletir.
    }

    session.output.end()
  }

  private clearTimeout(session: Session): void {
    if (session.timeoutId) {
      clearTimeout(session.timeoutId)
      session.timeoutId = null
    }
  }

  private emitData(session: Session, data: string): void {
    const payload: SshDataEvent = {
      sessionId: session.sessionId,
      data,
    }

    this.sendToWebContents(session.webContentsId, IPC_CHANNELS.ssh.data, payload)
  }

  private emitStatus(session: Session, status: ConnectionStatus, message?: string): void {
    const payload: SshStatusEvent = {
      sessionId: session.sessionId,
      status,
      message,
    }

    this.sendToWebContents(session.webContentsId, IPC_CHANNELS.ssh.status, payload)
  }

  private sendToWebContents(
    webContentsId: number,
    channel: string,
    payload: SshDataEvent | SshStatusEvent,
  ): void {
    const contents = webContents.fromId(webContentsId)

    if (!contents || contents.isDestroyed()) {
      return
    }

    contents.send(channel, payload)
  }
}

export const sshSessionManager = new SshSessionManager()
