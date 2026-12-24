import { constants, type Stats } from 'node:fs'
import { chmod, lstat, mkdir, open, readdir, realpath, rename, rmdir, stat, unlink } from 'node:fs/promises'
import path from 'node:path'

import { kindFromMode } from '@shared/file-mode'
import { findEntryNameProblem } from '@shared/validation/entry-name'

import type { FileSystemAdapter, NodeInfo } from './file-system-adapter'
import { mapWithLimit } from './map-with-limit'
import { FileOperationError, isNotFound } from './sftp-errors'

const STAT_CONCURRENCY = 64
const isWindows = process.platform === 'win32'

function toNodeInfo(stats: Stats): NodeInfo {
  return {
    kind: kindFromMode(stats.mode),
    size: stats.size,
    mode: stats.mode,
    modifiedAt: stats.mtime,
  }
}

async function nullIfMissing(lookup: Promise<Stats>): Promise<NodeInfo | null> {
  try {
    return toNodeInfo(await lookup)
  } catch (error) {
    if (isNotFound(error)) {
      return null
    }

    throw error
  }
}

export const localFileSystem: FileSystemAdapter = {
  stagesWrites: true,
  join: (directory, name) => path.join(directory, name),
  baseName: (filePath) => path.basename(filePath),
  toSafeName(name) {
    const candidate = isWindows
      ? // eslint-disable-next-line no-control-regex
        name.replace(/[\\:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '_')
      : name

    if (findEntryNameProblem(candidate, { windows: isWindows })) {
      throw new FileOperationError('invalidName')
    }

    return candidate
  },
  lstat: (filePath) => nullIfMissing(lstat(filePath)),
  stat: (filePath) => nullIfMissing(stat(filePath)),
  async list(directory) {
    const names = await readdir(directory)
    const children = await mapWithLimit(names, STAT_CONCURRENCY, async (name) => {
      // Listeleme sırasında silinen ya da okunamayan tek bir öğe tüm dizini düşürmemeli.
      const info = await nullIfMissing(lstat(path.join(directory, name))).catch(() => null)

      return info ? { name, info } : null
    })

    return children.filter((child) => child !== null)
  },
  async makeDirectory(directory, mode) {
    await mkdir(directory, { mode: mode ?? 0o777 })
  },
  removeDirectory: (directory) => rmdir(directory),
  removeFile: (filePath) => unlink(filePath),
  rename: (from, to) => rename(from, to),
  changeMode: (filePath, mode) => chmod(filePath, mode),
  resolveLink: (filePath) => realpath(filePath),
  async open(filePath, flags, mode) {
    // Okurken NONBLOCK: adlandırılmış boru açılırken süresiz beklenmesin.
    const openFlags = flags === 'r' && !isWindows ? constants.O_RDONLY | constants.O_NONBLOCK : flags
    const handle = await open(filePath, openFlags, mode ?? 0o666)

    return {
      async read(buffer, length, position) {
        return (await handle.read(buffer, 0, length, position)).bytesRead
      },
      async write(buffer, length, position) {
        let written = 0

        while (written < length) {
          const result = await handle.write(buffer, written, length - written, position + written)
          written += result.bytesWritten
        }
      },
      close: () => handle.close(),
    }
  },
}
