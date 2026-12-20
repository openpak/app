import { useLayoutEffect, type RefObject } from 'react';

export interface AutoResizeOptions {
  minHeight?: number;
  maxHeight?: number;
  maxMultiplier?: number;
}

export function autoResizeTextarea(
  el: HTMLTextAreaElement | null,
  opts?: AutoResizeOptions,
): void {
  if (!el) return;
  let computedMin = 0;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const raw = Number.parseFloat(window.getComputedStyle(el).minHeight || '');
    if (Number.isFinite(raw) && raw > 0) computedMin = raw;
  }
  const minHeight = opts?.minHeight ?? (computedMin > 0 ? computedMin : 22);
  const maxHeight = opts?.maxHeight ?? Math.round(minHeight * (opts?.maxMultiplier ?? 2));

  // Reset to minHeight first so deleting text or clearing the draft shrinks smoothly.
  el.style.height = `${minHeight}px`;
  const scrollHeight = el.scrollHeight;
  const target = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
  el.style.height = `${target}px`;
  el.style.overflowY = scrollHeight > maxHeight ? 'auto' : 'hidden';
}

export function useAutoResizeTextarea(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  opts?: AutoResizeOptions,
): void {
  const minHeight = opts?.minHeight;
  const maxHeight = opts?.maxHeight;
  const maxMultiplier = opts?.maxMultiplier;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => autoResizeTextarea(el, { minHeight, maxHeight, maxMultiplier });
    resize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => resize());
      ro.observe(el);
    }
    const onWinResize = () => resize();
    window.addEventListener('resize', onWinResize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onWinResize);
    };
  }, [ref, value, minHeight, maxHeight, maxMultiplier]);
}
