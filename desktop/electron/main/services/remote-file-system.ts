import path from 'node:path'

import type { SFTPWrapper, Stats } from 'ssh2'

import { kindFromMode } from '@shared/file-mode'
import { findEntryNameProblem } from '@shared/validation/entry-name'

import type { FileSystemAdapter, NodeInfo, OpenFile } from './file-system-adapter'
import { FileOperationError, isNotFound } from './sftp-errors'

type Callback<T> = (error: Error | null | undefined, value: T) => void

type Attributes = Pick<Stats, 'mode' | 'size' | 'mtime'>

function toNodeInfo(attributes: Attributes): NodeInfo {
  // Sunucu isteğe bağlı alanları göndermeyebilir; ssh2 tipleri bunu yansıtmaz.
  const { mode, size, mtime } = attributes as Partial<Attributes>

  return {
    kind: kindFromMode(mode ?? 0),
    size: size ?? 0,
    mode: mode ?? null,
    modifiedAt: mtime ? new Date(mtime * 1000) : null,
  }
}

export class RemoteFileSystem implements FileSystemAdapter {
  readonly stagesWrites = false
  private readonly pending = new Set<(error: Error) => void>()
  private readonly sftp: SFTPWrapper
  private closed = false

  constructor(sftp: SFTPWrapper) {
    this.sftp = sftp
  }

  /** ssh2 kapanan kanala gönderilen istekleri hiç yanıtlamaz; bekleyenleri burada düşürürüz. */
  close(): void {
    this.closed = true

    for (const reject of this.pending) {
      reject(new FileOperationError('connectionLost'))
    }

    this.pending.clear()
  }

  join(directory: string, name: string): string {
    return path.posix.join(directory, name)
  }

  baseName(filePath: string): string {
    return path.posix.basename(filePath)
  }

  toSafeName(name: string): string {
    if (findEntryNameProblem(name)) {
      throw new FileOperationError('invalidName')
    }

    return name
  }

  lstat(filePath: string): Promise<NodeInfo | null> {
    return this.lookup((done) => this.sftp.lstat(filePath, done))
  }

  stat(filePath: string): Promise<NodeInfo | null> {
    return this.lookup((done) => this.sftp.stat(filePath, done))
  }

  async list(directory: string): Promise<{ name: string; info: NodeInfo }[]> {
    const items = await this.call<{ filename: string; attrs: Attributes }[]>((done) =>
      this.sftp.readdir(directory, done),
    )

    return items
      .filter((item) => item.filename !== '.' && item.filename !== '..')
      .map((item) => ({ name: item.filename, info: toNodeInfo(item.attrs) }))
  }

  makeDirectory(directory: string, mode: number | null): Promise<void> {
    return this.call((done) =>
      mode === null
        ? this.sftp.mkdir(directory, done as Callback<void>)
        : this.sftp.mkdir(directory, { mode }, done as Callback<void>),
    )
  }

  removeDirectory(directory: string): Promise<void> {
    return this.call((done) => this.sftp.rmdir(directory, done as Callback<void>))
  }

  removeFile(filePath: string): Promise<void> {
    return this.call((done) => this.sftp.unlink(filePath, done as Callback<void>))
  }

  rename(from: string, to: string): Promise<void> {
    return this.call((done) => this.sftp.rename(from, to, done as Callback<void>))
  }

  changeMode(filePath: string, mode: number): Promise<void> {
    return this.call((done) => this.sftp.chmod(filePath, mode, done as Callback<void>))
  }

  resolveLink(filePath: string): Promise<string> {
    return this.call((done) => this.sftp.realpath(filePath, done))
  }

  async open(filePath: string, flags: 'r' | 'w' | 'wx', mode?: number | null): Promise<OpenFile> {
    const handle = await this.call<Buffer>((done) =>
      this.sftp.open(filePath, flags, { mode: mode ?? 0o666 }, done),
    )

    return {
      read: (buffer, length, position) =>
        this.call<number>((done) => this.sftp.read(handle, buffer, 0, length, position, done)),
      write: (buffer, length, position) =>
        this.call((done) =>
          this.sftp.write(handle, buffer, 0, length, position, done as Callback<void>),
        ),
      close: () => this.call((done) => this.sftp.close(handle, done as Callback<void>)),
    }
  }

  private async lookup(run: (done: Callback<Stats>) => void): Promise<NodeInfo | null> {
    try {
      return toNodeInfo(await this.call(run))
    } catch (error) {
      if (isNotFound(error)) {
        return null
      }

      throw error
    }
  }

  private call<T>(run: (done: Callback<T>) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.closed) {
        reject(new FileOperationError('connectionLost'))
        return
      }

      this.pending.add(reject)

      run((error, value) => {
        this.pending.delete(reject)

        if (error) {
          reject(error)
        } else {
          resolve(value)
        }
      })
    })
  }
}
