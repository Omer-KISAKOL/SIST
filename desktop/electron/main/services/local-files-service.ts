import { homedir } from 'node:os'
import path from 'node:path'
import { stat } from 'node:fs/promises'

import { shell } from 'electron'

import type { FileEntry } from '@shared/contracts/sftp'

import { renameEntry } from './file-operations'
import { listEntries } from './file-system-adapter'
import { localFileSystem } from './local-file-system'
import { FileOperationError, toFileOperationError } from './sftp-errors'

function resolveSafePath(inputPath: string): string {
  const resolved = path.resolve(inputPath)

  if (!path.isAbsolute(resolved)) {
    throw new Error('Geçersiz dosya yolu.')
  }

  return resolved
}

/** Büyük/küçük harf duyarsız disklerde `a` → `A` adlandırması aynı dosyayı gösterir. */
async function isSameFile(left: string, right: string): Promise<boolean> {
  const [leftStats, rightStats] = await Promise.all([
    stat(left, { bigint: true }),
    stat(right, { bigint: true }),
  ])

  return (
    left.toLowerCase() === right.toLowerCase() &&
    leftStats.ino === rightStats.ino &&
    leftStats.dev === rightStats.dev
  )
}

async function withFileErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw toFileOperationError(error)
  }
}

export class LocalFilesService {
  getHomeDirectory(): string {
    return homedir()
  }

  listDirectory(inputPath: string): Promise<FileEntry[]> {
    return withFileErrors(() => listEntries(localFileSystem, resolveSafePath(inputPath)))
  }

  createDirectory(parent: string, name: string): Promise<void> {
    return withFileErrors(async () => {
      const directory = path.join(resolveSafePath(parent), localFileSystem.toSafeName(name))
      await localFileSystem.makeDirectory(directory, null)
    })
  }

  rename(inputPath: string, name: string): Promise<void> {
    return withFileErrors(async () => {
      const from = resolveSafePath(inputPath)
      const to = path.join(path.dirname(from), localFileSystem.toSafeName(name))
      await renameEntry(localFileSystem, from, to, () => isSameFile(from, to))
    })
  }

  changeMode(inputPath: string, mode: number): Promise<void> {
    return withFileErrors(() => localFileSystem.changeMode(resolveSafePath(inputPath), mode))
  }

  async trash(inputPath: string): Promise<void> {
    try {
      await shell.trashItem(resolveSafePath(inputPath))
    } catch {
      throw new FileOperationError('trashFailed')
    }
  }
}

export const localFilesService = new LocalFilesService()
