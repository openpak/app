import { useLayoutEffect, useRef, useState, type TouchEvent } from 'react';

const positions = new Map<string, number>();
export function clearMessagePositions() {
  positions.clear();
}

export function useMessageNavigation(key: string) {
  const [unread, setUnread] = useState<number | null>(null);
  const restore = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    setUnread(null);
    restore.current = positions.get(key);
  }, [key]);
  function remember(element: HTMLElement, near: boolean) {
    if (!key) return;
    if (near) positions.delete(key);
    else positions.set(key, element.scrollTop);
  }
  function restorePosition(element: HTMLElement | null) {
    if (!element || restore.current === undefined) return false;
    element.scrollTop = restore.current;
    restore.current = undefined;
    return true;
  }
  return { unread, setUnread, restore, remember, restorePosition };
}

// One-finger right swipe on message text, ignoring vertical scrolling and interactive controls.
export function swipeReply(reply: () => void) {
  let start: { x: number; y: number } | null = null;
  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const point = event.touches[0];
      start = event.touches.length === 1 && !(event.target as Element).closest('button,a,input,textarea,video')
        ? { x: point.clientX, y: point.clientY } : null;
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const point = event.changedTouches[0];
      if (start && point && !event.touches.length && !window.getSelection()?.toString()
        && point.clientX - start.x > 72 && Math.abs(point.clientY - start.y) < 30) reply();
      start = null;
    },
  };
}
