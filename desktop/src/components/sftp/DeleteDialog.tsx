import type { FileEntry } from '@shared/contracts/sftp'

import { Button } from '@/components/ui/Button'
import { DialogFrame } from '@/components/ui/DialogFrame'
import { useLocale } from '@/hooks/useLocale'
import type { FilePaneSide } from '@/lib/file-selection'

import { NameList } from './NameList'

type DeleteDialogProps = {
  side: FilePaneSide
  entries: FileEntry[]
  onConfirm: () => void
  onClose: () => void
}

export function DeleteDialog({ side, entries, onConfirm, onClose }: DeleteDialogProps) {
  const { t } = useLocale()
  const isRemote = side === 'remote'
  const hasDirectory = entries.some((entry) => entry.kind === 'directory')
  const description = !isRemote
    ? t('sftp.trashDescription')
    : hasDirectory
      ? t('sftp.deleteFolderDescription')
      : t('sftp.deleteDescription')

  return (
    <DialogFrame
      title={t(isRemote ? 'sftp.deleteTitle' : 'sftp.trashTitle', { count: entries.length })}
      description={description}
      onClose={onClose}
      onSubmit={onConfirm}
      actions={
        <>
          <Button data-autofocus onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger">
            {t(isRemote ? 'sftp.delete' : 'sftp.moveToTrash')}
          </Button>
        </>
      }
    >
      <NameList names={entries.map((entry) => entry.name)} />
    </DialogFrame>
  )
}
