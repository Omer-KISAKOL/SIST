import type { OperationNotice, RunningOperation } from '@/hooks/useFileOperations'

import { Button } from '@/components/ui/Button'
import { useLocale } from '@/hooks/useLocale'
import { formatBytes } from '@/lib/format-bytes'

const MAX_FAILURES = 4

type OperationBarProps = {
  running: RunningOperation | null
  notice: OperationNotice | null
  onCancel: () => void
  onDismiss: () => void
}

function getRatio({ progress }: RunningOperation): number | null {
  if (!progress || progress.phase === 'scanning') {
    return null
  }

  if (progress.bytesTotal) {
    return Math.min(1, progress.bytesDone / progress.bytesTotal)
  }

  return progress.itemsTotal ? progress.itemsDone / progress.itemsTotal : null
}

export function OperationBar({ running, notice, onCancel, onDismiss }: OperationBarProps) {
  const { t, locale } = useLocale()

  if (running) {
    const { progress, kind, cancelling, operationId } = running
    const ratio = getRatio(running)
    const percent = ratio === null ? null : Math.floor(ratio * 100)
    const title = cancelling
      ? t('sftp.cancelling')
      : !progress || progress.phase === 'scanning'
        ? t('sftp.preparing')
        : t(
            { upload: 'sftp.uploading', download: 'sftp.downloading', remove: 'sftp.removing' }[kind],
          )

    return (
      <div className="border-b border-border bg-surface-raised px-4 py-2 text-sm">
        <div className="flex items-center gap-3">
          <span className="shrink-0 font-medium text-text">{title}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-text-muted">
            {progress?.currentName}
          </span>
          {progress?.itemsTotal ? (
            <span className="shrink-0 text-xs text-text-muted tabular-nums">
              {progress.itemsDone}/{progress.itemsTotal}
              {progress.bytesTotal
                ? ` · ${formatBytes(progress.bytesDone, locale)} / ${formatBytes(progress.bytesTotal, locale)}`
                : ''}
              {percent === null ? '' : ` · %${percent}`}
            </span>
          ) : null}
          {operationId ? (
            <Button className="px-2 py-1 text-xs" disabled={cancelling} onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          ) : null}
        </div>
        <div
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"
        >
          <div
            className={`h-full rounded-full bg-accent ${ratio === null ? 'animate-pulse' : 'transition-[width]'}`}
            style={{ width: ratio === null ? '100%' : `${ratio * 100}%` }}
          />
        </div>
      </div>
    )
  }

  if (!notice) {
    return null
  }

  const hiddenCount = notice.failures.length - MAX_FAILURES

  return (
    <div
      role="status"
      className={`flex items-start gap-3 border-b px-4 py-2 text-sm ${
        notice.tone === 'error'
          ? 'border-status-error/30 bg-status-error/10 text-status-error'
          : 'border-border bg-surface-raised text-text-muted'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="break-words">{notice.text}</p>
        {notice.failures.length > 0 ? (
          <ul className="mt-1 space-y-0.5 text-xs">
            {notice.failures.slice(0, MAX_FAILURES).map((failure) => (
              <li key={failure.name} className="truncate">
                <span className="font-mono">{failure.name}</span>: {failure.message}
              </li>
            ))}
            {hiddenCount > 0 ? <li>{t('sftp.andMore', { count: hiddenCount })}</li> : null}
          </ul>
        ) : null}
      </div>
      <button
        type="button"
        className="shrink-0 rounded px-1.5 text-text-muted hover:text-text"
        aria-label={t('common.close')}
        onClick={onDismiss}
      >
        ✕
      </button>
    </div>
  )
}
