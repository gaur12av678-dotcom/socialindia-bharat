let activeLockCount = 0;
let originalBodyOverflow: string | null = null;

/**
 * Ref-counted body scroll lock so nested or overlapping mobile sheets/modals
 * never capture `'hidden'` as `prevOverflow` and permanently freeze page scroll.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};

  if (activeLockCount === 0) {
    originalBodyOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
  }
  activeLockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0) {
      document.body.style.overflow = originalBodyOverflow && originalBodyOverflow !== 'hidden'
        ? originalBodyOverflow
        : '';
      originalBodyOverflow = null;
    }
  };
}

/**
 * Safety net for route transitions (e.g. returning to Home): if no active lock
 * is held and no modal dialog is open, guarantee vertical page scrolling is unlocked.
 */
export function resetBodyScrollIfIdle(): void {
  if (typeof document === 'undefined') return;
  if (activeLockCount > 0) return;
  if (document.body.style.overflow === 'hidden') {
    const hasOpenModal = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
    if (!hasOpenModal) {
      document.body.style.overflow = '';
      originalBodyOverflow = null;
    }
  }
}
