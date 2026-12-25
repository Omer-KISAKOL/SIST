/**
 * `items` üzerinde en fazla `limit` eşzamanlı işle çalışır; sonuç sırası korunur.
 * İlk hatada yeni iş başlatmaz ve hatayı ancak süren işler bittikten sonra fırlatır.
 */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = Array.from<R>({ length: items.length })
  let nextIndex = 0
  let failed = false

  const worker = async () => {
    try {
      while (nextIndex < items.length && !failed) {
        const index = nextIndex
        nextIndex += 1
        results[index] = await run(items[index] as T, index)
      }
    } catch (error) {
      failed = true
      throw error
    }
  }

  const outcomes = await Promise.allSettled(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  )
  const failure = outcomes.find((outcome) => outcome.status === 'rejected')

  if (failure) {
    throw failure.reason
  }

  return results
}
