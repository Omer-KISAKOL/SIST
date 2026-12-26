import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { DialogFrame } from '@/components/ui/DialogFrame'
import { useLocale } from '@/hooks/useLocale'

type CloseTabDialogProps = {
  label: string
  onConfirm: (dontAskAgain: boolean) => void
  onClose: () => void
}

export function CloseTabDialog({ label, onConfirm, onClose }: CloseTabDialogProps) {
  const { t } = useLocale()
  const [dontAskAgain, setDontAskAgain] = useState(false)

  return (
    <DialogFrame
      title={t('workspace.closeConnectedTitle')}
      description={t('workspace.closeConnectedConfirm', { label })}
      onClose={onClose}
      onSubmit={() => onConfirm(dontAskAgain)}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button data-autofocus type="submit" variant="danger">
            {t('workspace.closeConnectedAction')}
          </Button>
        </>
      }
    >
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
          checked={dontAskAgain}
          onChange={(event) => setDontAskAgain(event.target.checked)}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm text-text">{t('workspace.closeDontAskAgain')}</span>
          <span className="text-xs text-text-muted">{t('workspace.closeDontAskAgainHelp')}</span>
        </span>
      </label>
    </DialogFrame>
  )
}
