export interface WindowRange {
  start: number;
  end: number;
  topPadding: number;
  bottomPadding: number;
}

/**
 * Computes the visible item slice and spacer heights for a uniform-row virtual list.
 * Keeps DOM size bounded for large datasets without introducing a nested scroll container.
 */
export function computeWindowRange(
  containerOffsetFromViewportTop: number,
  viewportHeight: number,
  itemCount: number,
  rowHeight: number,
  overscan = 10
): WindowRange {
  if (itemCount <= 0 || rowHeight <= 0) {
    return { start: 0, end: 0, topPadding: 0, bottomPadding: 0 };
  }
  const scrolledPastTop = Math.max(0, -containerOffsetFromViewportTop);
  const visibleBottom = scrolledPastTop + Math.max(viewportHeight, rowHeight);

  const rawStart = Math.floor(scrolledPastTop / rowHeight) - overscan;
  const rawEnd = Math.ceil(visibleBottom / rowHeight) + overscan;

  const start = Math.max(0, Math.min(itemCount - 1, rawStart));
  const end = Math.max(start, Math.min(itemCount, rawEnd));

  return {
    start,
    end,
    topPadding: start * rowHeight,
    bottomPadding: Math.max(0, (itemCount - end) * rowHeight),
  };
}
