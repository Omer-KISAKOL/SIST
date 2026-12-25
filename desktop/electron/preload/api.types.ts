import type {
  PasswordResetConfirmRequest,
  PasswordResetQuestionRequest,
  PasswordResetQuestionResponse,
  RegisterRequest,
  SecuritySetupRequest,
  SessionResponse,
} from '@shared/contracts/auth'
import type { HostVerifyRequestEvent } from '@shared/contracts/host'
import type {
  ProfileEditSecrets,
  ProfileExportResult,
  ProfileImportResult,
  ProfileMigrationCandidate,
  PublicServerProfile,
  SaveProfileRequest,
} from '@shared/contracts/profile'
import type { ProfileSnippet, SaveSnippetRequest } from '@shared/contracts/snippet'
import type {
  FileEntry,
  OperationProgressEvent,
  RemoveResult,
  SftpConnectRequest,
  SftpConnectResponse,
  SftpRemoveRequest,
  SftpStatusEvent,
  SftpTransferRequest,
  SftpTransferResult,
} from '@shared/contracts/sftp'
import type { ReleaseCheckResponse } from '@shared/contracts/release'
import type {
  CollectEndpointMonitorResponse,
  CollectIncidentAnalyzerResponse,
  CollectIntelligenceResponse,
  CollectProcessExplorerResponse,
  ListTimelineRequest,
  ListTimelineResponse,
  ServerOpsContextResponse,
} from '@shared/contracts/server-ops'
import type {
  ConnectRequest,
  ConnectResponse,
  SshDataEvent,
  SshStatusEvent,
} from '@shared/contracts/ssh'

export interface DesktopApi {
  app: {
    getVersion(): Promise<string>
    checkForUpdate(): Promise<ReleaseCheckResponse>
    openExternal(url: string): Promise<void>
    openUpdateDownload(downloadUrl: string): Promise<boolean>
    quitAndInstall(): Promise<boolean>
    onUpdateStatus(callback: (status: ReleaseCheckResponse) => void): () => void
    syncLocale(locale: 'tr' | 'en'): Promise<boolean>
    onOpenSftpTab(callback: () => void): () => void
    onFocusSftpTab(callback: () => void): () => void
    windowMinimize(): Promise<void>
    windowToggleMaximize(): Promise<boolean>
    windowClose(): Promise<void>
    windowIsMaximized(): Promise<boolean>
    onWindowMaximizeChanged(callback: (maximized: boolean) => void): () => void
  }
  ssh: {
    connect(input: ConnectRequest): Promise<ConnectResponse>
    write(sessionId: string, data: string): Promise<void>
    /** `onData` ile gelen verinin ekrana yazıldığını bildirir; akış kontrolü buna dayanır. */
    acknowledgeData(sessionId: string, length: number): void
    resize(sessionId: string, cols: number, rows: number): Promise<void>
    disconnect(sessionId: string): Promise<void>
    onData(callback: (event: SshDataEvent) => void): () => void
    onStatus(callback: (event: SshStatusEvent) => void): () => void
    onHostVerifyRequest(callback: (event: HostVerifyRequestEvent) => void): () => void
    respondHostVerification(verificationId: string, approved: boolean): Promise<void>
  }
  sftp: {
    connect(input: SftpConnectRequest): Promise<SftpConnectResponse>
    listDir(sessionId: string, path: string): Promise<FileEntry[]>
    createDirectory(sessionId: string, parent: string, name: string): Promise<void>
    rename(sessionId: string, path: string, name: string): Promise<void>
    changeMode(sessionId: string, path: string, mode: number): Promise<void>
    remove(request: SftpRemoveRequest): Promise<RemoveResult>
    transfer(request: SftpTransferRequest): Promise<SftpTransferResult>
    cancelOperation(operationId: string): Promise<void>
    onOperationProgress(callback: (event: OperationProgressEvent) => void): () => void
    disconnect(sessionId: string): Promise<void>
    onStatus(callback: (event: SftpStatusEvent) => void): () => void
  }
  auth: {
    register(input: RegisterRequest): Promise<SessionResponse>
    login(input: { email: string; password: string; deviceName?: string }): Promise<SessionResponse>
    logout(): Promise<{ isAuthenticated: boolean }>
    refresh(): Promise<SessionResponse>
    getSession(): Promise<SessionResponse>
    completeSecuritySetup(input: SecuritySetupRequest): Promise<SessionResponse>
    getPasswordResetQuestion(input: PasswordResetQuestionRequest): Promise<PasswordResetQuestionResponse>
    resetPassword(input: PasswordResetConfirmRequest): Promise<{ ok: boolean }>
  }
  profiles: {
    list(): Promise<PublicServerProfile[]>
    save(input: SaveProfileRequest): Promise<PublicServerProfile>
    remove(id: string): Promise<void>
    sync(): Promise<PublicServerProfile[]>
    listLocalOnly(): Promise<ProfileMigrationCandidate[]>
    importLocal(): Promise<PublicServerProfile[]>
    exportToFile(input: { includeSecrets: boolean }): Promise<ProfileExportResult>
    importFromFile(): Promise<ProfileImportResult>
    getEditSecrets(id: string): Promise<ProfileEditSecrets>
  }
  snippets: {
    list(): Promise<ProfileSnippet[]>
    save(input: SaveSnippetRequest): Promise<ProfileSnippet>
    remove(snippetId: string): Promise<void>
    reorder(orderedIds: string[]): Promise<ProfileSnippet[]>
  }
  files: {
    selectPrivateKey(): Promise<string | null>
    getHomeDir(): Promise<string>
    listLocalDir(path: string): Promise<FileEntry[]>
    createLocalDirectory(parent: string, name: string): Promise<void>
    renameLocal(path: string, name: string): Promise<void>
    changeLocalMode(path: string, mode: number): Promise<void>
    trashLocal(path: string): Promise<void>
    /** Masaüstünden bırakılan dosyanın yolunu verir; diskte karşılığı yoksa boş döner. */
    getPathForFile(file: File): string
  }
  serverOps: {
    getContext(sessionId: string): Promise<ServerOpsContextResponse>
    collectIntelligence(sessionId: string): Promise<CollectIntelligenceResponse>
    collectProcesses(sessionId: string): Promise<CollectProcessExplorerResponse>
    collectEndpointMonitor(sessionId: string): Promise<CollectEndpointMonitorResponse>
    collectIncidentAnalyzer(sessionId: string): Promise<CollectIncidentAnalyzerResponse>
    listTimeline(input: ListTimelineRequest): Promise<ListTimelineResponse>
    purgeTimeline(): Promise<{ ok: boolean }>
    recordSuggestion(input: {
      sessionId: string
      label: string
      command: string
    }): Promise<void>
  }
}

declare global {
  interface Window {
    desktopApi: DesktopApi
  }
}
