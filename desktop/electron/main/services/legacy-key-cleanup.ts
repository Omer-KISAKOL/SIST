import { readdir, rm, rmdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const LEGACY_KEY_DIRECTORY_PREFIX = 'terminalssh-key-'

/**
 * Eski sürümler buluttaki özel anahtarı bağlanırken geçici klasöre yazıp silmiyordu.
 * O sürümlerden kalan anahtar dosyalarını temizler.
 */
export async function removeLegacyTemporaryKeys(tempRoot = os.tmpdir()): Promise<number> {
  const entries = await readdir(tempRoot, { withFileTypes: true }).catch(() => [])
  let removed = 0

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(LEGACY_KEY_DIRECTORY_PREFIX)) {
      continue
    }

    const directory = path.join(tempRoot, entry.name)

    try {
      await rm(path.join(directory, 'id_key'), { force: true })
      // Yalnızca boş klasör silinir; beklenmeyen içerik varsa yerinde bırakılır.
      await rmdir(directory)
      removed += 1
    } catch {
      // Başka kullanıcıya ait ya da boş olmayan klasör atlanır.
    }
  }

  return removed
}
