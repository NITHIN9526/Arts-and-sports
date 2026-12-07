import { useEffect } from 'react';

let activeLocks = 0;
let previousOverflow = '';

/**
 * Locks document body vertical scrolling while an overlay/modal is open.
 * Reference-counted so nested modals restore original overflow cleanly.
 */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked || typeof document === 'undefined') return;
    if (activeLocks === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeLocks += 1;
    return () => {
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = previousOverflow;
      }
    };
  }, [locked]);
}
