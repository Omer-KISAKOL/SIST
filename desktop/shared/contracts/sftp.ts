import type { ConnectionStatus } from '@shared/contracts/ssh'

export type FileEntryKind = 'file' | 'directory' | 'symlink' | 'other'

export interface FileEntry {
  name: string
  path: string
  kind: FileEntryKind
  size: number | null
  modifiedAt: string | null
  permissions: string | null
  /** Tür bitleri dahil ham mod değeri; bilinmiyorsa null. */
  mode: number | null
  /** Sembolik bağ bir klasörü gösteriyorsa true. */
  linksToDirectory: boolean
}

export interface SftpConnectRequest {
  profileId?: string
  host: string
  port: number
  username: string
  authType: 'password' | 'privateKey'
  password?: string
  privateKeyPath?: string
  passphrase?: string
}

export interface SftpConnectResponse {
  sessionId: string
}

export interface SftpStatusEvent {
  sessionId: string
  status: ConnectionStatus
  message?: string
}

export interface SftpListDirRequest {
  sessionId: string
  path: string
}

export type TransferDirection = 'upload' | 'download'

/** `ask`: çakışma varsa hiçbir şey aktarmadan çakışan adları döndürür. */
export type TransferConflictPolicy = 'ask' | 'overwrite' | 'skip'

export interface SftpTransferRequest {
  operationId: string
  sessionId: string
  direction: TransferDirection
  /** Aktarılacak dosya ve klasörlerin tam yolları. */
  sources: string[]
  targetDirectory: string
  conflictPolicy: TransferConflictPolicy
}

export interface OperationFailure {
  name: string
  message: string
}

export type SftpTransferResult =
  | { status: 'conflicts'; conflicts: string[] }
  | {
      status: 'completed' | 'cancelled'
      transferred: number
      skipped: number
      /** Aktarılmayan klasör bağları, kırık bağlar ve aygıt dosyaları. */
      skippedSpecial: string[]
      failures: OperationFailure[]
      /** Hedefte yarım kalan ve temizlenemeyen dosyalar. */
      incomplete: string[]
    }

export interface SftpRemoveRequest {
  operationId: string
  sessionId: string
  paths: string[]
}

export interface RemoveResult {
  status: 'completed' | 'cancelled'
  removed: number
  failures: OperationFailure[]
}

export interface OperationProgressEvent {
  operationId: string
  phase: 'scanning' | 'transferring' | 'removing'
  currentName: string | null
  itemsDone: number
  /** Tarama sürerken null. */
  itemsTotal: number | null
  bytesDone: number
  bytesTotal: number | null
}
