import React, { useEffect, useRef, useState } from 'react';
import { computeWindowRange } from '../../lib/virtualWindow';

interface VirtualTableBodyProps<T> {
  items: T[];
  colSpan: number;
  rowHeight?: number;
  threshold?: number;
  overscan?: number;
  renderRow: (item: T, index: number) => React.ReactNode;
  emptyState?: React.ReactNode;
}

/**
 * Windowed table body that tracks native document scrolling via requestAnimationFrame.
 * Falls back to normal full rendering below threshold or during browser print.
 */
export function VirtualTableBody<T>({
  items,
  colSpan,
  rowHeight = 52,
  threshold = 60,
  overscan = 12,
  renderRow,
  emptyState,
}: VirtualTableBodyProps<T>) {
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const active = items.length > threshold && !isPrinting;

  const [range, setRange] = useState(() =>
    computeWindowRange(0, typeof window !== 'undefined' ? window.innerHeight : 800, items.length, rowHeight, overscan)
  );

  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  useEffect(() => {
    if (!active) return;

    let rafId = 0;
    const measure = () => {
      rafId = 0;
      const el = tbodyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const next = computeWindowRange(rect.top, window.innerHeight, items.length, rowHeight, overscan);
      setRange(prev =>
        prev.start === next.start &&
        prev.end === next.end &&
        prev.topPadding === next.topPadding &&
        prev.bottomPadding === next.bottomPadding
          ? prev
          : next
      );
    };

    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [active, items.length, rowHeight, overscan]);

  if (items.length === 0) {
    return <tbody ref={tbodyRef}>{emptyState}</tbody>;
  }

  if (!active) {
    return (
      <tbody ref={tbodyRef}>
        {items.map((item, idx) => renderRow(item, idx))}
      </tbody>
    );
  }

  const visibleSlice = items.slice(range.start, range.end);

  return (
    <tbody ref={tbodyRef}>
      {range.topPadding > 0 && (
        <tr aria-hidden="true" className="hover:!bg-transparent">
          <td colSpan={colSpan} style={{ height: range.topPadding, padding: 0, border: 0 }} />
        </tr>
      )}
      {visibleSlice.map((item, offset) => renderRow(item, range.start + offset))}
      {range.bottomPadding > 0 && (
        <tr aria-hidden="true" className="hover:!bg-transparent">
          <td colSpan={colSpan} style={{ height: range.bottomPadding, padding: 0, border: 0 }} />
        </tr>
      )}
    </tbody>
  );
}
