import { useCallback, useEffect, useRef, useState } from 'react'

import type { FileEntry } from '@shared/contracts/sftp'

import { selectEntry, type SelectionModifiers } from '@/lib/file-selection'

type Listing = {
  entries: FileEntry[]
  loading: boolean
  error: string | null
}

type Selection = {
  paths: ReadonlySet<string>
  /** Shift ile aralık seçiminin sabit ucu. */
  anchorPath: string | null
  /** Klavyeyle gezinirken bulunulan satır. */
  cursorPath: string | null
}

type UseFilePaneOptions = {
  path: string
  /** Listenin kaynağı (yerel ya da oturum kimliği); null iken liste yüklenmez. */
  source: string | null
  list: (path: string) => Promise<FileEntry[]>
  describeError: (error: unknown) => string
}

const EMPTY_SELECTION: Selection = { paths: new Set(), anchorPath: null, cursorPath: null }

function selectOnly(entry: FileEntry): Selection {
  return { paths: new Set([entry.path]), anchorPath: entry.path, cursorPath: entry.path }
}

export function useFilePane({ path, source, list, describeError }: UseFilePaneOptions) {
  const [listing, setListing] = useState<Listing>({ entries: [], loading: false, error: null })
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION)
  const requestIdRef = useRef(0)
  const loadedKeyRef = useRef<string | null>(null)
  const optionsRef = useRef({ path, source, list, describeError })

  useEffect(() => {
    optionsRef.current = { path, source, list, describeError }
  })

  /** Bulunulan dizini yeniden okur; seçim, hâlâ var olan öğelerde korunur. */
  const reload = useCallback(async (selectName?: string) => {
    const options = optionsRef.current

    if (options.source === null || !options.path) {
      return
    }

    // Hızlı gezinmede geç gelen eski yanıt yeni listenin üzerine yazmamalı.
    requestIdRef.current += 1
    const requestId = requestIdRef.current

    try {
      const entries = await options.list(options.path)

      if (requestId !== requestIdRef.current) {
        return
      }

      const created = selectName ? entries.find((entry) => entry.name === selectName) : undefined
      setListing({ entries, loading: false, error: null })
      setSelection((current) => {
        if (created) {
          return selectOnly(created)
        }

        const existing = new Set(entries.map((entry) => entry.path))
        const keep = (item: string | null) => (item !== null && existing.has(item) ? item : null)

        return {
          paths: new Set([...current.paths].filter((item) => existing.has(item))),
          anchorPath: keep(current.anchorPath),
          cursorPath: keep(current.cursorPath),
        }
      })
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setListing({ entries: [], loading: false, error: options.describeError(error) })
        setSelection(EMPTY_SELECTION)
      }
    }
  }, [])

  useEffect(() => {
    if (source === null || !path) {
      return
    }

    const key = `${source}\n${path}`

    // Sekmeye geri dönmek ya da dil değiştirmek listeyi yeniden yüklemez.
    if (loadedKeyRef.current === key) {
      return
    }

    loadedKeyRef.current = key
    setListing((current) => ({ ...current, loading: true, error: null }))
    setSelection(EMPTY_SELECTION)
    void reload()
  }, [path, reload, source])

  const select = useCallback(
    (entry: FileEntry, modifiers: SelectionModifiers, visibleEntries: FileEntry[]) => {
      setSelection((current) => {
        const next = selectEntry(visibleEntries, entry, current.paths, current.anchorPath, modifiers)

        return {
          paths: next.selectedPaths,
          anchorPath: next.anchorPath,
          cursorPath: entry.path,
        }
      })
    },
    [],
  )

  const selectAll = useCallback((visibleEntries: FileEntry[]) => {
    setSelection((current) => ({
      ...current,
      paths: new Set(visibleEntries.map((entry) => entry.path)),
    }))
  }, [])

  const clearSelection = useCallback(() => setSelection(EMPTY_SELECTION), [])

  return { ...listing, selection, reload, select, selectAll, clearSelection }
}

export type FilePaneState = ReturnType<typeof useFilePane>
