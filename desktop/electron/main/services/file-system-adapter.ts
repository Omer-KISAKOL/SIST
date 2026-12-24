import type { FileEntry, FileEntryKind } from '@shared/contracts/sftp'
import { formatPermissions } from '@shared/file-mode'

import { mapWithLimit } from './map-with-limit'

export interface NodeInfo {
  kind: FileEntryKind
  size: number
  /** Tür bitleri dahil ham mod; bilinmiyorsa null. */
  mode: number | null
  modifiedAt: Date | null
}

export interface OpenFile {
  /** Okunan bayt sayısını döndürür; dosya sonunda 0. */
  read(buffer: Buffer, length: number, position: number): Promise<number>
  write(buffer: Buffer, length: number, position: number): Promise<void>
  close(): Promise<void>
}

/** Yerel ve uzak dosya sistemlerinin aktarım motoruna sunduğu ortak yüzey. */
export interface FileSystemAdapter {
  /**
   * true ise dosyalar geçici ada yazılıp tamamlanınca yerine taşınır. Uzakta kapalıdır:
   * yeniden adlandırma, üzerine yazılan dosyanın sahibini ve izinlerini değiştirirdi.
   */
  readonly stagesWrites: boolean
  join(directory: string, name: string): string
  baseName(path: string): string
  /** Karşı taraftan gelen adı bu sistemde güvenli hale getirir; mümkün değilse hata verir. */
  toSafeName(name: string): string
  /** Bağı izlemez; öğe yoksa null döner. */
  lstat(path: string): Promise<NodeInfo | null>
  /** Bağı izler; öğe yoksa ya da bağ kırıksa null döner. */
  stat(path: string): Promise<NodeInfo | null>
  /** Çocukları, bağları izlemeden listeler. */
  list(path: string): Promise<{ name: string; info: NodeInfo }[]>
  makeDirectory(path: string, mode: number | null): Promise<void>
  removeDirectory(path: string): Promise<void>
  removeFile(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  changeMode(path: string, mode: number): Promise<void>
  resolveLink(path: string): Promise<string>
  open(path: string, flags: 'r' | 'w' | 'wx', mode?: number | null): Promise<OpenFile>
}

const LINK_LOOKUP_CONCURRENCY = 64
const nameCollator = new Intl.Collator('tr')

/** Dizini arayüzün beklediği biçimde listeler; bağların hedefini de çözer. */
export async function listEntries(fs: FileSystemAdapter, directory: string): Promise<FileEntry[]> {
  const children = await fs.list(directory)

  const entries = await mapWithLimit(children, LINK_LOOKUP_CONCURRENCY, async ({ name, info }) => {
    const path = fs.join(directory, name)
    const target =
      info.kind === 'symlink' ? await fs.stat(path).catch(() => null) : null
    const size = target?.kind === 'file' ? target.size : info.size

    return {
      name,
      path,
      kind: info.kind,
      size: info.kind === 'directory' || target?.kind === 'directory' ? null : size,
      modifiedAt: info.modifiedAt?.toISOString() ?? null,
      permissions: info.mode === null ? null : formatPermissions(info.mode),
      mode: info.mode,
      linksToDirectory: target?.kind === 'directory',
    } satisfies FileEntry
  })

  return entries.sort((left, right) => {
    const rank = Number(right.kind === 'directory') - Number(left.kind === 'directory')

    return rank !== 0 ? rank : nameCollator.compare(left.name, right.name)
  })
}
