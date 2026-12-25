import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { TransferConflictPolicy } from '@shared/contracts/sftp'
import { SFTP_ERROR_MESSAGES } from '@shared/errors/sftp-messages'

import { removeEntries, renameEntry, transferEntries } from '../file-operations'
import { listEntries, type FileSystemAdapter } from '../file-system-adapter'
import { localFileSystem } from '../local-file-system'

/** Uzak taraf gibi davranır: geçici dosya kullanmadan doğrudan hedefe yazar. */
const directFileSystem: FileSystemAdapter = { ...localFileSystem, stagesWrites: false }

let root: string
let from: string
let to: string

function transfer(
  names: string[],
  options: {
    policy?: TransferConflictPolicy
    target?: FileSystemAdapter
    signal?: AbortSignal
    onProgress?: () => void
  } = {},
) {
  return transferEntries(
    localFileSystem,
    options.target ?? localFileSystem,
    {
      sources: names.map((name) => path.join(from, name)),
      targetDirectory: to,
      conflictPolicy: options.policy ?? 'ask',
    },
    {
      signal: options.signal ?? new AbortController().signal,
      onProgress: options.onProgress ?? (() => undefined),
    },
  )
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'sist-files-'))
  from = path.join(root, 'from')
  to = path.join(root, 'to')
  mkdirSync(from)
  mkdirSync(to)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** Windows Unix izinlerini tutmaz; orada chmod sonrası gerçekte oluşan değer beklenir. */
function setMode(target: string, mode: number): number {
  chmodSync(target, mode)
  return process.platform === 'win32' ? statSync(target).mode & 0o777 : mode
}

describe('listEntries', () => {
  it('dosya, klasör ve bağları ayırt eder', async () => {
    writeFileSync(path.join(from, 'dosya.txt'), 'abc')
    mkdirSync(path.join(from, 'klasör'))
    symlinkSync('klasör', path.join(from, 'klasör-bağı'))
    symlinkSync('yok', path.join(from, 'kırık'))

    const entries = await listEntries(localFileSystem, from)
    const byName = Object.fromEntries(entries.map((entry) => [entry.name, entry]))

    expect(entries[0]?.name).toBe('klasör')
    expect(byName['dosya.txt']).toMatchObject({ kind: 'file', size: 3, linksToDirectory: false })
    expect(byName['klasör-bağı']).toMatchObject({ kind: 'symlink', linksToDirectory: true })
    expect(byName['kırık']).toMatchObject({ kind: 'symlink', linksToDirectory: false })
  })
})

describe('transferEntries', () => {
  it('klasörü boş alt klasörleri ve izinleriyle aktarır', async () => {
    const content = Buffer.alloc(3 * 1024 * 1024 + 17, 'sist')
    mkdirSync(path.join(from, 'proje/boş'), { recursive: true })
    writeFileSync(path.join(from, 'proje/büyük.bin'), content)
    writeFileSync(path.join(from, 'proje/sıfır'), '')
    writeFileSync(path.join(from, 'proje/çalıştır.sh'), '#!/bin/sh')
    const scriptMode = setMode(path.join(from, 'proje/çalıştır.sh'), 0o700)

    const result = await transfer(['proje'])

    expect(result).toMatchObject({ status: 'completed', transferred: 3, failures: [] })
    expect(readFileSync(path.join(to, 'proje/büyük.bin')).equals(content)).toBe(true)
    expect(statSync(path.join(to, 'proje/sıfır')).size).toBe(0)
    expect(statSync(path.join(to, 'proje/çalıştır.sh')).mode & 0o777).toBe(scriptMode)
    expect(statSync(path.join(to, 'proje/boş')).isDirectory()).toBe(true)
  })

  it('çakışmada sormadan hiçbir şey yazmaz', async () => {
    mkdirSync(path.join(from, 'd'))
    mkdirSync(path.join(to, 'd'))
    writeFileSync(path.join(from, 'd/a'), 'yeni')
    writeFileSync(path.join(from, 'd/b'), 'yeni')
    writeFileSync(path.join(to, 'd/a'), 'eski')

    expect(await transfer(['d'])).toEqual({ status: 'conflicts', conflicts: ['d/a'] })
    expect(readdirSync(path.join(to, 'd'))).toEqual(['a'])

    expect(await transfer(['d'], { policy: 'skip' })).toMatchObject({ transferred: 1, skipped: 1 })
    expect(readFileSync(path.join(to, 'd/a'), 'utf8')).toBe('eski')
    expect(readFileSync(path.join(to, 'd/b'), 'utf8')).toBe('yeni')

    expect(await transfer(['d'], { policy: 'overwrite' })).toMatchObject({ transferred: 2 })
    expect(readFileSync(path.join(to, 'd/a'), 'utf8')).toBe('yeni')
  })

  it('üzerine yazarken mevcut izinleri ve bağı korur', async () => {
    writeFileSync(path.join(from, 'a'), 'yeni')
    writeFileSync(path.join(to, 'gerçek'), 'eski')
    const mode = setMode(path.join(to, 'gerçek'), 0o600)
    symlinkSync('gerçek', path.join(to, 'a'))

    await transfer(['a'], { policy: 'overwrite' })

    expect(lstatSync(path.join(to, 'a')).isSymbolicLink()).toBe(true)
    expect(readFileSync(path.join(to, 'gerçek'), 'utf8')).toBe('yeni')
    expect(statSync(path.join(to, 'gerçek')).mode & 0o777).toBe(mode)
  })

  it('farklı türdeki hedefi değiştirmez', async () => {
    writeFileSync(path.join(from, 'a'), 'dosya')
    mkdirSync(path.join(to, 'a'))

    expect(await transfer(['a'], { policy: 'overwrite' })).toMatchObject({
      transferred: 0,
      failures: [{ name: 'a', message: SFTP_ERROR_MESSAGES.typeMismatch }],
    })
  })

  it('iç içe klasör bağlarını izlemez', async () => {
    mkdirSync(path.join(from, 'd'))
    symlinkSync('.', path.join(from, 'd/döngü'))

    expect(await transfer(['d'])).toMatchObject({ status: 'completed', skippedSpecial: ['d/döngü'] })
  })

  it.each([
    ['geçici dosyayla', localFileSystem],
    ['doğrudan', directFileSystem],
  ])('iptalde yarım dosya bırakmaz (%s)', async (_label, target) => {
    writeFileSync(path.join(from, 'büyük'), Buffer.alloc(8 * 1024 * 1024))
    const controller = new AbortController()
    let reports = 0

    const result = await transfer(['büyük'], {
      target,
      signal: controller.signal,
      onProgress: () => {
        reports += 1

        if (reports === 20) {
          controller.abort()
        }
      },
    })

    expect(result).toMatchObject({ status: 'cancelled', transferred: 0 })
    expect(readdirSync(to)).toEqual([])
  })
})

describe('removeEntries', () => {
  const context = { signal: new AbortController().signal, onProgress: () => undefined }

  it('klasörü siler ama bağın gösterdiği klasöre dokunmaz', async () => {
    mkdirSync(path.join(from, 'd/alt'), { recursive: true })
    writeFileSync(path.join(from, 'd/alt/a'), '')
    writeFileSync(path.join(to, 'değerli'), 'x')
    symlinkSync(to, path.join(from, 'd/bağ'))

    const result = await removeEntries(localFileSystem, [path.join(from, 'd')], context)

    expect(result).toEqual({ status: 'completed', removed: 1, failures: [] })
    expect(existsSync(path.join(from, 'd'))).toBe(false)
    expect(existsSync(path.join(to, 'değerli'))).toBe(true)
  })

  it('bulunamayan öğeyi bildirir, kalanları siler', async () => {
    writeFileSync(path.join(from, 'a'), '')

    const result = await removeEntries(
      localFileSystem,
      [path.join(from, 'yok'), path.join(from, 'a')],
      context,
    )

    expect(result).toMatchObject({
      removed: 1,
      failures: [{ name: 'yok', message: SFTP_ERROR_MESSAGES.notFound }],
    })
  })
})

describe('renameEntry', () => {
  it('mevcut öğenin üzerine yazmaz', async () => {
    writeFileSync(path.join(from, 'a'), 'a')
    writeFileSync(path.join(from, 'b'), 'b')

    await expect(
      renameEntry(localFileSystem, path.join(from, 'a'), path.join(from, 'b')),
    ).rejects.toThrow(SFTP_ERROR_MESSAGES.alreadyExists)
    expect(readFileSync(path.join(from, 'b'), 'utf8')).toBe('b')
  })
})
