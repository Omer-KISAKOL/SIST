import { randomUUID } from 'node:crypto'

import type {
  OperationFailure,
  OperationProgressEvent,
  RemoveResult,
  SftpTransferResult,
  TransferConflictPolicy,
} from '@shared/contracts/sftp'

import type { FileSystemAdapter, NodeInfo, OpenFile } from './file-system-adapter'
import { mapWithLimit } from './map-with-limit'
import { FileOperationError, toFileOperationError } from './sftp-errors'

const SCAN_CONCURRENCY = 16
/** Seçilen her öğe ayrıca paralel tarandığı için sunucuda açık dizin sayısını sınırlı tutar. */
const REMOVE_SCAN_CONCURRENCY = 4
const REMOVE_CONCURRENCY = 64
const FILE_CONCURRENCY = 8
const CHUNK_CONCURRENCY = 32
const CHUNK_BYTES = 32 * 1024

export type OperationProgress = Omit<OperationProgressEvent, 'operationId'>

export interface OperationContext {
  signal: AbortSignal
  onProgress: (progress: OperationProgress) => void
}

interface PlannedDirectory {
  sourcePath: string
  targetPath: string
  label: string
  mode: number | null
  /** Hedefte zaten varsa oluşturulmaz, içeriği birleştirilir. */
  exists: boolean
}

interface PlannedFile {
  sourcePath: string
  targetPath: string
  label: string
  size: number
  mode: number | null
  exists: boolean
}

interface TransferPlan {
  /** Üst klasörler alt klasörlerden önce gelecek şekilde derinliğe göre gruplu. */
  directoryLevels: PlannedDirectory[][]
  files: PlannedFile[]
  skippedSpecial: string[]
  failures: OperationFailure[]
}

function toFailure(name: string, error: unknown): OperationFailure {
  return { name, message: toFileOperationError(error).message }
}

function permissionBits(info: NodeInfo): number | null {
  // Windows'un ürettiği mod değerleri gerçek izinleri yansıtmaz.
  return info.mode === null || process.platform === 'win32' ? null : info.mode & 0o777
}

async function planTransfer(
  source: FileSystemAdapter,
  target: FileSystemAdapter,
  sources: readonly string[],
  targetDirectory: string,
  context: OperationContext,
): Promise<TransferPlan> {
  const plan: TransferPlan = { directoryLevels: [], files: [], skippedSpecial: [], failures: [] }
  let nextLevel: PlannedDirectory[] = []

  const reportScan = (currentName: string | null) =>
    context.onProgress({
      phase: 'scanning',
      currentName,
      itemsDone: plan.files.length,
      itemsTotal: null,
      bytesDone: 0,
      bytesTotal: null,
    })

  const addNode = async (
    sourcePath: string,
    name: string,
    parent: { targetPath: string; label: string; existingNames: ReadonlySet<string> | null },
    info: NodeInfo,
    isTopLevel: boolean,
  ) => {
    const label = parent.label ? `${parent.label}/${name}` : name

    try {
      const resolved = info.kind === 'symlink' ? await source.stat(sourcePath) : info
      const isNestedDirectoryLink = info.kind === 'symlink' && !isTopLevel && resolved?.kind === 'directory'

      // İç içe klasör bağları sonsuz döngüye yol açabileceği için izlenmez.
      if (!resolved || resolved.kind === 'other' || isNestedDirectoryLink) {
        plan.skippedSpecial.push(label)
        return
      }

      const safeName = target.toSafeName(name)
      const targetPath = target.join(parent.targetPath, safeName)
      const mayExist = parent.existingNames === null ? isTopLevel : parent.existingNames.has(safeName)
      const existing = mayExist
        ? ((await target.stat(targetPath)) ?? (await target.lstat(targetPath)))
        : null
      const isDirectory = resolved.kind === 'directory'

      if (existing && (existing.kind === 'directory') !== isDirectory) {
        throw new FileOperationError('typeMismatch')
      }

      const node = { sourcePath, targetPath, label, exists: existing !== null }

      if (isDirectory) {
        const mode = permissionBits(resolved)
        // Sahibi klasöre yazamazsa içeriği aktarılamaz.
        nextLevel.push({ ...node, mode: mode === null ? null : mode | 0o700 })
      } else {
        plan.files.push({ ...node, size: resolved.size, mode: permissionBits(resolved) })
      }
    } catch (error) {
      plan.failures.push(toFailure(label, error))
    }
  }

  await mapWithLimit(sources, SCAN_CONCURRENCY, async (sourcePath) => {
    const name = source.baseName(sourcePath)

    try {
      const info = await source.lstat(sourcePath)

      if (!info) {
        throw new FileOperationError('notFound')
      }

      const root = { targetPath: targetDirectory, label: '', existingNames: null }
      await addNode(sourcePath, name, root, info, true)
    } catch (error) {
      plan.failures.push(toFailure(name, error))
    }
  })

  while (nextLevel.length > 0 && !context.signal.aborted) {
    const level = nextLevel
    nextLevel = []
    plan.directoryLevels.push(level)

    await mapWithLimit(level, SCAN_CONCURRENCY, async (directory) => {
      if (context.signal.aborted) {
        return
      }

      reportScan(directory.label)

      try {
        const children = await source.list(directory.sourcePath)
        const existingNames = new Set(
          directory.exists ? (await target.list(directory.targetPath)).map((child) => child.name) : [],
        )

        await mapWithLimit(children, SCAN_CONCURRENCY, (child) =>
          addNode(
            source.join(directory.sourcePath, child.name),
            child.name,
            { ...directory, existingNames },
            child.info,
            false,
          ),
        )
      } catch (error) {
        plan.failures.push(toFailure(directory.label, error))
      }
    })
  }

  return plan
}

/** Uzak gidiş-dönüş gecikmesini gizlemek için parçaları paralel kopyalar. */
async function copyContents(
  input: OpenFile,
  output: OpenFile,
  size: number,
  signal: AbortSignal,
  onBytes: (count: number) => void,
): Promise<void> {
  // Boyutu 0 bildirilen dosyalar (ör. /proc) ancak sırayla ve sonuna kadar okunabilir.
  const isSizeKnown = size > 0
  const chunkCount = isSizeKnown ? Math.ceil(size / CHUNK_BYTES) : 1
  let nextChunk = 0
  let failed = false

  const copyRange = async (buffer: Buffer, start: number, end: number) => {
    let position = start

    while (position < end && !failed) {
      signal.throwIfAborted()
      const count = await input.read(buffer, Math.min(CHUNK_BYTES, end - position), position)

      if (count === 0) {
        return
      }

      await output.write(buffer, count, position)
      position += count
      onBytes(count)
    }
  }

  const worker = async () => {
    const buffer = Buffer.allocUnsafe(CHUNK_BYTES)

    try {
      while (nextChunk < chunkCount && !failed) {
        const start = nextChunk * CHUNK_BYTES
        nextChunk += 1
        await copyRange(buffer, start, isSizeKnown ? Math.min(start + CHUNK_BYTES, size) : Infinity)
      }
    } catch (error) {
      failed = true
      throw error
    }
  }

  // allSettled: dosyalar kapatılmadan önce havadaki bütün okuma/yazmalar bitmeli.
  const results = await Promise.allSettled(
    Array.from({ length: Math.min(CHUNK_CONCURRENCY, chunkCount) }, worker),
  )
  const failure = results.find((result) => result.status === 'rejected')

  if (failure) {
    throw failure.reason
  }
}

async function copyFile(
  source: FileSystemAdapter,
  target: FileSystemAdapter,
  file: PlannedFile,
  signal: AbortSignal,
  onBytes: (count: number) => void,
  onIncomplete: () => void,
): Promise<void> {
  const input = await source.open(file.sourcePath, 'r')

  try {
    let finalPath = file.targetPath
    let mode = file.mode

    if (target.stagesWrites && file.exists) {
      // Bağın kendisi değil gösterdiği dosya değişmeli, mevcut izinler de korunmalı.
      finalPath = await target.resolveLink(file.targetPath).catch(() => file.targetPath)
      mode = (await target.stat(finalPath))?.mode ?? mode
    }

    const writePath = target.stagesWrites ? `${finalPath}.${randomUUID().slice(0, 8)}.sist-part` : finalPath
    const createsFile = target.stagesWrites || !file.exists
    const output = await target.open(writePath, createsFile ? 'wx' : 'w', mode)

    try {
      try {
        await copyContents(input, output, file.size, signal, onBytes)
      } finally {
        await output.close()
      }

      if (target.stagesWrites) {
        // Tarama sonrası oluşan ya da yalnızca harf büyüklüğü farklı bir dosya ezilmesin.
        if (!file.exists && (await target.lstat(finalPath))) {
          throw new FileOperationError('alreadyExists')
        }

        if (file.exists && mode !== null) {
          await target.changeMode(writePath, mode & 0o7777)
        }

        await target.rename(writePath, finalPath)
      }
    } catch (error) {
      if (createsFile) {
        // Bağlantı koptuysa yarım dosya silinemez; kullanıcı en azından haberdar olmalı.
        await target.removeFile(writePath).catch(onIncomplete)
      } else {
        onIncomplete()
      }

      throw error
    }
  } finally {
    await input.close().catch(() => undefined)
  }
}

export async function transferEntries(
  source: FileSystemAdapter,
  target: FileSystemAdapter,
  request: {
    sources: readonly string[]
    targetDirectory: string
    conflictPolicy: TransferConflictPolicy
  },
  context: OperationContext,
): Promise<SftpTransferResult> {
  const { signal } = context
  const plan = await planTransfer(source, target, request.sources, request.targetDirectory, context)
  const conflicts = plan.files.filter((file) => file.exists)

  if (request.conflictPolicy === 'ask' && conflicts.length > 0 && !signal.aborted) {
    return { status: 'conflicts', conflicts: conflicts.map((file) => file.label) }
  }

  const files =
    request.conflictPolicy === 'skip' ? plan.files.filter((file) => !file.exists) : plan.files
  const failures = [...plan.failures]
  const incomplete: string[] = []
  const bytesTotal = files.reduce((total, file) => total + file.size, 0)
  let bytesDone = 0
  let filesDone = 0
  let transferred = 0

  const report = (currentName: string | null) =>
    context.onProgress({
      phase: 'transferring',
      currentName,
      itemsDone: filesDone,
      itemsTotal: files.length,
      bytesDone,
      bytesTotal,
    })

  for (const level of plan.directoryLevels) {
    await mapWithLimit(level, SCAN_CONCURRENCY, async (directory) => {
      if (directory.exists || signal.aborted) {
        return
      }

      try {
        await target.makeDirectory(directory.targetPath, directory.mode)
      } catch (error) {
        failures.push(toFailure(directory.label, error))
      }
    })
  }

  await mapWithLimit(files, FILE_CONCURRENCY, async (file) => {
    if (signal.aborted) {
      return
    }

    report(file.label)
    let fileBytes = 0

    try {
      await copyFile(
        source,
        target,
        file,
        signal,
        (count) => {
          fileBytes += count
          bytesDone += count
          report(file.label)
        },
        () => incomplete.push(file.label),
      )
      transferred += 1
    } catch (error) {
      if (!signal.aborted) {
        failures.push(toFailure(file.label, error))
      }
    }

    // Atlanan ya da aktarım sırasında boyutu değişen dosyalar toplamı kaydırmasın.
    bytesDone += file.size - fileBytes
    filesDone += 1
    report(file.label)
  })

  return {
    status: signal.aborted ? 'cancelled' : 'completed',
    transferred,
    skipped: plan.files.length - files.length,
    skippedSpecial: plan.skippedSpecial,
    failures,
    incomplete,
  }
}

interface RemovalTree {
  name: string
  files: string[]
  /** Üst klasörler önce; silerken tersinden gidilir. */
  directoryLevels: string[][]
}

/** Klasörleri içerikleriyle siler. Bağlar izlenmez, yalnızca bağın kendisi silinir. */
export async function removeEntries(
  fs: FileSystemAdapter,
  paths: readonly string[],
  context: OperationContext,
): Promise<RemoveResult> {
  const { signal } = context
  const failures: OperationFailure[] = []
  let removed = 0
  let itemsDone = 0
  let itemsTotal = 0

  const report = (phase: 'scanning' | 'removing', currentName: string) =>
    context.onProgress({
      phase,
      currentName,
      itemsDone: phase === 'scanning' ? itemsTotal : itemsDone,
      itemsTotal: phase === 'scanning' ? null : itemsTotal,
      bytesDone: 0,
      bytesTotal: null,
    })

  /** Bir öğedeki hata diğerlerini durdurmaz; iptal hata sayılmaz. */
  const attempt = async <T>(name: string, run: () => Promise<T>): Promise<T | null> => {
    if (signal.aborted) {
      return null
    }

    try {
      return await run()
    } catch (error) {
      if (!signal.aborted) {
        failures.push(toFailure(name, error))
      }

      return null
    }
  }

  const scan = async (path: string): Promise<RemovalTree> => {
    const name = fs.baseName(path)
    const info = await fs.lstat(path)

    if (!info) {
      throw new FileOperationError('notFound')
    }

    const isDirectory = info.kind === 'directory'
    const tree: RemovalTree = {
      name,
      files: isDirectory ? [] : [path],
      directoryLevels: isDirectory ? [[path]] : [],
    }
    itemsTotal += 1

    for (let depth = 0; depth < tree.directoryLevels.length; depth += 1) {
      const childDirectories: string[] = []

      await mapWithLimit(tree.directoryLevels[depth] ?? [], REMOVE_SCAN_CONCURRENCY, async (directory) => {
        signal.throwIfAborted()

        for (const child of await fs.list(directory)) {
          const childPath = fs.join(directory, fs.toSafeName(child.name))
          const siblings = child.info.kind === 'directory' ? childDirectories : tree.files
          siblings.push(childPath)
          itemsTotal += 1
        }

        report('scanning', name)
      })

      if (childDirectories.length > 0) {
        tree.directoryLevels.push(childDirectories)
      }
    }

    return tree
  }

  const removeTree = async ({ name, files, directoryLevels }: RemovalTree) => {
    const removeAll = (targets: string[], remove: (target: string) => Promise<void>) =>
      mapWithLimit(targets, REMOVE_CONCURRENCY, async (target) => {
        signal.throwIfAborted()
        await remove(target)
        itemsDone += 1
        report('removing', name)
      })

    await removeAll(files, (target) => fs.removeFile(target))

    for (const level of directoryLevels.toReversed()) {
      await removeAll(level, (target) => fs.removeDirectory(target))
    }

    removed += 1
  }

  // Önce her şey taranır: tarama sırasında iptal edilirse hiçbir şey silinmemiş olur.
  const trees = await mapWithLimit(paths, REMOVE_CONCURRENCY, (path) =>
    attempt(fs.baseName(path), () => scan(path)),
  )

  await mapWithLimit(trees, REMOVE_CONCURRENCY, async (tree) => {
    if (tree) {
      await attempt(tree.name, () => removeTree(tree))
    }
  })

  return { status: signal.aborted ? 'cancelled' : 'completed', removed, failures }
}

/** Hedefte aynı ad varsa üzerine yazmak yerine hata verir. */
export async function renameEntry(
  fs: FileSystemAdapter,
  from: string,
  to: string,
  isSameEntry: () => Promise<boolean> = async () => false,
): Promise<void> {
  if (from === to) {
    return
  }

  if ((await fs.lstat(to)) && !(await isSameEntry())) {
    throw new FileOperationError('alreadyExists')
  }

  await fs.rename(from, to)
}
