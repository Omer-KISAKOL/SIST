import { Button } from '@/components/ui/Button'
import { DialogFrame } from '@/components/ui/DialogFrame'
import { useLocale } from '@/hooks/useLocale'

import { NameList } from './NameList'

export type ConflictChoice = 'overwrite' | 'skip'

type ConflictDialogProps = {
  names: string[]
  onChoose: (choice: ConflictChoice | null) => void
}

export function ConflictDialog({ names, onChoose }: ConflictDialogProps) {
  const { t } = useLocale()

  return (
    <DialogFrame
      title={t('sftp.conflictTitle')}
      description={t('sftp.conflictDescription', { count: names.length })}
      onClose={() => onChoose(null)}
      onSubmit={() => onChoose('overwrite')}
      actions={
        <>
          <Button data-autofocus onClick={() => onChoose(null)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => onChoose('skip')}>{t('sftp.conflictSkip')}</Button>
          <Button type="submit" variant="danger">
            {t('sftp.conflictOverwrite')}
          </Button>
        </>
      }
    >
      <NameList names={names} />
    </DialogFrame>
  )
}
