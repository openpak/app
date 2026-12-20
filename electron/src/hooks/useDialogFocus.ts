import { useLayoutEffect, useRef } from 'react';

// Keep keyboard navigation in the topmost dialog and return to its opener.
export function useDialogFocus(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    const controls = () => [...dialog.querySelectorAll<HTMLElement>(
      'a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]',
    )].filter((el) => !el.closest('[hidden],[inert]') && el.getClientRects().length > 0);
    if (!dialog.contains(opener)) controls()[0]?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[role="dialog"],dialog[open]');
      if (dialogs[dialogs.length - 1] !== dialog) return;
      const items = controls();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first) return;
      if (!dialog.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}
