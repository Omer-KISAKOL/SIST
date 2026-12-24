import { useLocale } from '@/hooks/useLocale'

const MAX_NAMES = 6

export function NameList({ names }: { names: string[] }) {
  const { t } = useLocale()
  const hiddenCount = names.length - MAX_NAMES

  return (
    <ul className="space-y-1 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text">
      {names.slice(0, MAX_NAMES).map((name) => (
        <li key={name} className="truncate" title={name}>
          {name}
        </li>
      ))}
      {hiddenCount > 0 ? (
        <li className="text-text-muted">{t('sftp.andMore', { count: hiddenCount })}</li>
      ) : null}
    </ul>
  )
}
