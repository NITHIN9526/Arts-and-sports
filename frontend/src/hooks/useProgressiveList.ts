import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Incrementally reveals large card lists using IntersectionObserver so initial
 * render stays lightweight without adding nested scroll containers.
 */
export function useProgressiveList<T>(items: T[], initialCount = 24, batchSize = 24) {
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(initialCount);
  }, [items, initialCount]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= items.length || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setVisibleCount(c => Math.min(items.length, c + batchSize));
        }
      },
      { rootMargin: '250px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, items.length, batchSize]);

  const visibleItems = useMemo(
    () => (visibleCount >= items.length ? items : items.slice(0, visibleCount)),
    [items, visibleCount]
  );

  const showMore = useCallback(() => {
    setVisibleCount(c => Math.min(items.length, c + batchSize));
  }, [items.length, batchSize]);

  return {
    visibleItems,
    hasMore: visibleCount < items.length,
    remainingCount: Math.max(0, items.length - visibleCount),
    showMore,
    sentinelRef,
  };
}
