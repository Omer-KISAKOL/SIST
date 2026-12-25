export interface VirtualRange {
  start: number
  end: number
}

/** Sabit yükseklikli satırlardan görünür alana (ve payına) düşen aralık; `end` hariçtir. */
export function getVirtualRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan: number,
): VirtualRange {
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight)
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + 1

  return { start: Math.max(0, first - overscan), end: first + visibleCount + overscan }
}

/** Satırı görünür yapmak için gereken kaydırma konumu; zaten görünüyorsa aynı konum. */
export function getScrollTopForRow(
  index: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
): number {
  const rowTop = index * rowHeight
  const rowBottom = rowTop + rowHeight

  if (rowTop < scrollTop) {
    return rowTop
  }

  return rowBottom > scrollTop + viewportHeight ? rowBottom - viewportHeight : scrollTop
}
