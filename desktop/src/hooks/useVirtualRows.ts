import { useCallback, useEffect, useRef, useState } from 'react'

import { getScrollTopForRow, getVirtualRange, type VirtualRange } from '@/lib/virtual-range'

const OVERSCAN = 10

type VirtualRowsOptions = {
  count: number
  rowHeight: number
  /** Kaydırma alanının üstünde yapışık duran başlığın yüksekliği. */
  headerHeight: number
}

export function useVirtualRows({ count, rowHeight, headerHeight }: VirtualRowsOptions) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState<VirtualRange>({ start: 0, end: 0 })

  const updateRange = useCallback(() => {
    const container = containerRef.current

    if (!container) {
      return
    }

    const next = getVirtualRange(container.scrollTop, container.clientHeight, rowHeight, OVERSCAN)

    setRange((current) =>
      current.start === next.start && current.end === next.end ? current : next,
    )
  }, [rowHeight])

  useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return
    }

    const observer = new ResizeObserver(updateRange)
    observer.observe(container)
    container.addEventListener('scroll', updateRange, { passive: true })

    return () => {
      observer.disconnect()
      container.removeEventListener('scroll', updateRange)
    }
  }, [updateRange])

  const scrollToRow = useCallback(
    (index: number) => {
      const container = containerRef.current

      if (container) {
        container.scrollTop = getScrollTopForRow(
          index,
          container.scrollTop,
          container.clientHeight - headerHeight,
          rowHeight,
        )
      }
    },
    [headerHeight, rowHeight],
  )

  const end = Math.min(range.end, count)

  return { containerRef, start: Math.min(range.start, end), end, scrollToRow }
}
