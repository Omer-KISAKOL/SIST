/** Öğeyi yeni konuma taşır; konum değişmiyorsa aynı diziyi döner. */
export function moveItem<T extends { id: string }>(items: T[], id: string, toIndex: number): T[] {
  const fromIndex = items.findIndex((item) => item.id === id)
  const target = Math.min(items.length - 1, Math.max(0, toIndex))

  if (fromIndex < 0 || fromIndex === target) {
    return items
  }

  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(target, 0, moved)
  return next
}

/** Döngüsel olarak `step` kadar ilerideki öğenin kimliği. */
export function cycleItemId(
  items: { id: string }[],
  activeId: string | null,
  step: 1 | -1,
): string | null {
  if (items.length === 0) {
    return null
  }

  const index = items.findIndex((item) => item.id === activeId)

  if (index < 0) {
    return items[0].id
  }

  return items[(index + step + items.length) % items.length].id
}

/** Kapanan sekmenin yerine geçecek sekme: önce sağdaki, yoksa soldaki. */
export function neighborId(items: { id: string }[], closingId: string): string | null {
  const index = items.findIndex((item) => item.id === closingId)
  return items[index + 1]?.id ?? items[index - 1]?.id ?? null
}
