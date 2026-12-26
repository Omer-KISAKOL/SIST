import { useState } from 'react'

import type { FileEntry } from '@shared/contracts/sftp'
import { parseOctalPermissions, toOctalPermissions } from '@shared/file-mode'

import { Button } from '@/components/ui/Button'
import { DialogFrame } from '@/components/ui/DialogFrame'
import { useLocale } from '@/hooks/useLocale'

type PermissionsDialogProps = {
  entries: FileEntry[]
  /** Yalnızca rwx bitleri; setuid/sticky gibi özel bitler çağıran tarafta korunur. */
  onSubmit: (permissions: number) => Promise<string | null>
  onClose: () => void
}

export function PermissionsDialog({ entries, onSubmit, onClose }: PermissionsDialogProps) {
  const { t } = useLocale()
  const [octal, setOctal] = useState(() => toOctalPermissions(entries[0]?.mode ?? 0o644))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const permissions = parseOctalPermissions(octal)

  const groups = [t('sftp.permOwner'), t('sftp.permGroup'), t('sftp.permOther')]
  const rights = [t('sftp.permRead'), t('sftp.permWrite'), t('sftp.permExecute')]

  const submit = async () => {
    if (permissions === null) {
      setError(t('sftp.permInvalid'))
      return
    }

    setSaving(true)
    const failure = await onSubmit(permissions)
    setSaving(false)

    if (failure) {
      setError(failure)
    } else {
      onClose()
    }
  }

  return (
    <DialogFrame
      title={t('sftp.permissionsTitle')}
      description={
        entries.length === 1
          ? entries[0]?.name
          : t('sftp.permissionsMany', { count: entries.length })
      }
      onClose={onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" loading={saving}>
            {t('sftp.apply')}
          </Button>
        </>
      }
    >
      <table className="w-full text-sm text-text">
        <thead className="text-xs text-text-muted">
          <tr>
            <th />
            {rights.map((right) => (
              <th key={right} className="pb-2 font-medium">
                {right}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group, groupIndex) => (
            <tr key={group}>
              <th className="py-1 text-left font-medium">{group}</th>
              {rights.map((right, rightIndex) => {
                const bit = 1 << (8 - (groupIndex * 3 + rightIndex))

                return (
                  <td key={right} className="py-1 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-accent"
                      aria-label={`${group}: ${right}`}
                      disabled={permissions === null}
                      checked={((permissions ?? 0) & bit) !== 0}
                      onChange={() => {
                        setOctal(toOctalPermissions((permissions ?? 0) ^ bit))
                        setError(null)
                      }}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <label className="mt-3 flex items-center gap-3 text-sm text-text-muted">
        {t('sftp.permOctal')}
        <input
          data-autofocus
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={octal}
          aria-invalid={error !== null}
          className="w-20 rounded-md border border-border bg-surface px-2 py-1 font-mono text-sm text-text focus:border-accent focus:outline-none"
          onChange={(event) => {
            setOctal(event.target.value)
            setError(null)
          }}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-status-error">
          {error}
        </p>
      ) : null}
    </DialogFrame>
  )
}
