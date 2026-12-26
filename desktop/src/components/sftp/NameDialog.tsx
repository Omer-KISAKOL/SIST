import { useEffect, useRef, useState } from 'react'

import { findEntryNameProblem } from '@shared/validation/entry-name'

import { Button } from '@/components/ui/Button'
import { DialogFrame } from '@/components/ui/DialogFrame'
import { useLocale } from '@/hooks/useLocale'

type NameDialogProps = {
  title: string
  confirmLabel: string
  initialName?: string
  windowsNames: boolean
  /** Hata iletisi döndürürse pencere açık kalır. */
  onSubmit: (name: string) => Promise<string | null>
  onClose: () => void
}

export function NameDialog({
  title,
  confirmLabel,
  initialName = '',
  windowsNames,
  onSubmit,
  onClose,
}: NameDialogProps) {
  const { t, messages } = useLocale()
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Uzantı dışında kalan bölümü seç; `.bashrc` gibi adlarda tamamını.
    const dot = initialName.lastIndexOf('.')
    inputRef.current?.setSelectionRange(0, dot > 0 ? dot : initialName.length)
  }, [initialName])

  const submit = async () => {
    if (name === initialName) {
      onClose()
      return
    }

    const problem = findEntryNameProblem(name, { windows: windowsNames })

    if (problem) {
      setError(problem === 'empty' ? t('sftp.nameEmpty') : messages.sftpErrors.invalidName)
      return
    }

    setSaving(true)
    const failure = await onSubmit(name)
    setSaving(false)

    if (failure) {
      setError(failure)
    } else {
      onClose()
    }
  }

  return (
    <DialogFrame
      title={title}
      onClose={onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" loading={saving}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <input
        ref={inputRef}
        data-autofocus
        type="text"
        value={name}
        spellCheck={false}
        aria-label={t('filePane.name')}
        aria-invalid={error !== null}
        className="w-full rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-text focus:border-accent focus:outline-none"
        onChange={(event) => {
          setName(event.target.value)
          setError(null)
        }}
      />
      {error ? (
        <p role="alert" className="mt-2 text-sm text-status-error">
          {error}
        </p>
      ) : null}
    </DialogFrame>
  )
}
