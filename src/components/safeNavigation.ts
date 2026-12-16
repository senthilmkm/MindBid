/**
 * Defers a screen navigation or follow-up Alert/ActionSheet until the current
 * iOS native Alert or modal dismissal animation finishes, preventing UIKit's
 * "Attempt to present/dismiss while a presentation or dismiss is in progress"
 * race condition.
 */
export function runAfterModalDismiss(fn: () => void, delayMs = 260): () => void {
  let cancelled = false;
  let rafId: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  rafId = requestAnimationFrame(() => {
    rafId = null;
    if (cancelled) return;
    timer = setTimeout(() => {
      timer = null;
      if (!cancelled) fn();
    }, delayMs);
  });

  return () => {
    cancelled = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
}
