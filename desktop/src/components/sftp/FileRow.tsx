import { memo } from 'react'

import type { FileEntry } from '@shared/contracts/sftp'
import type { AppLocale } from '@shared/i18n/locale'

import { useLocale } from '@/hooks/useLocale'
import { isTransferableEntry } from '@/lib/file-selection'
import { formatBytes } from '@/lib/format-bytes'
import { formatShortDateTime } from '@/lib/format-date'

/** Sanal liste bu yüksekliğe güvenir; `h-12` ile birlikte değiştirilmelidir. */
export const FILE_ROW_HEIGHT = 48

type FileRowProps = {
  id: string
  entry: FileEntry
  index: number
  selected: boolean
  focused: boolean
  locale: AppLocale
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-accent" fill="currentColor" aria-hidden="true">
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.8c.6 0 1.2.3 1.6.8L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11Z" />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M14 3v5h5" />
    </svg>
  )
}

function LinkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />
    </svg>
  )
}

function EntryIcon({ kind }: { kind: FileEntry['kind'] }) {
  return kind === 'directory' ? <FolderIcon /> : kind === 'symlink' ? <LinkIcon /> : <FileIcon />
}

const KIND_LABELS = {
  directory: 'filePane.kindFolder',
  symlink: 'filePane.kindSymlink',
  file: 'filePane.kindFile',
  other: 'filePane.kindOther',
} as const

/** Olaylar satır başına değil, `data-row-index` üzerinden tabloda dinlenir. */
export const FileRow = memo(function FileRow({
  id,
  entry,
  index,
  selected,
  focused,
  locale,
}: FileRowProps) {
  const { t } = useLocale()

  return (
    <tr
      id={id}
      data-row-index={index}
      aria-rowindex={index + 2}
      aria-selected={selected}
      draggable={isTransferableEntry(entry)}
      className={`h-12 cursor-pointer transition-colors hover:bg-surface ${
        selected ? 'bg-accent/10' : ''
      } ${focused ? 'group-focus/list:outline group-focus/list:-outline-offset-1 group-focus/list:outline-accent/70' : ''}`}
    >
      <td className="border-t border-border/60 px-3 py-0">
        <div className="flex items-center gap-2">
          <EntryIcon kind={entry.kind} />
          <div className="min-w-0">
            <div className="truncate leading-5 font-medium text-text" title={entry.name}>
              {entry.name}
            </div>
            {entry.permissions ? (
              <div className="font-mono text-[11px] leading-4 text-text-muted">
                {entry.permissions}
              </div>
            ) : null}
          </div>
        </div>
      </td>
      <td className="truncate border-t border-border/60 px-3 py-0 text-text-muted">
        {formatShortDateTime(entry.modifiedAt, locale)}
      </td>
      <td className="truncate border-t border-border/60 px-3 py-0 text-text-muted">
        {formatBytes(entry.size, locale)}
      </td>
      <td className="truncate border-t border-border/60 px-3 py-0 text-text-muted">
        {t(KIND_LABELS[entry.kind])}
      </td>
    </tr>
  )
})
