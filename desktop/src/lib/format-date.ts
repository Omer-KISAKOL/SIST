import type { AppLocale } from '@shared/i18n/locale'

// Biçimlendirici oluşturmak pahalıdır; dil başına bir kez oluşturulur.
const formatters = new Map<AppLocale, Intl.DateTimeFormat>()

function getFormatter(locale: AppLocale): Intl.DateTimeFormat {
  let formatter = formatters.get(locale)

  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
    formatters.set(locale, formatter)
  }

  return formatter
}

export function formatShortDateTime(value: string | null, locale: AppLocale): string {
  return value ? getFormatter(locale).format(new Date(value)) : '—'
}
