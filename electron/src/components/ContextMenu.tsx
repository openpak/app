import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Redo2,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  SquareMousePointer,
  Undo2,
} from 'lucide-react';
import { platformBridge } from '../platform/bridge';
import { useOptionalApp } from '../state/AppContext';

export type ContextMenuItem =
  | {
      kind?: 'item';
      id: string;
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      danger?: boolean;
      checked?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | { kind: 'separator'; id?: string }
  | { kind: 'label'; id?: string; label: string };

interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
  returnFocus: HTMLElement | null;
}

interface ContextMenuApi {
  open: (
    event: MouseEvent | ReactMouseEvent,
    items: ContextMenuItem[],
  ) => void;
  close: () => void;
}

const ContextMenuContext = createContext<ContextMenuApi>({
  open: () => {},
  close: () => {},
});

export function useContextMenu(): ContextMenuApi {
  return useContext(ContextMenuContext);
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isEditableTarget(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  if (el instanceof HTMLInputElement) {
    return !el.disabled && !el.readOnly && !NON_TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  }
  const ce = el.closest?.('[contenteditable="true"], [contenteditable=""]');
  return Boolean(ce);
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const app = useOptionalApp();
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setMenu(null);
    setActiveIndex(-1);
  }, []);

  const open = useCallback(
    (event: MouseEvent | ReactMouseEvent, items: ContextMenuItem[]) => {
      const cleaned = items.filter((item, idx, arr) => {
        if (item.kind !== 'separator') return true;
        if (idx === 0 || idx === arr.length - 1) return false;
        return arr[idx - 1].kind !== 'separator';
      });
      if (cleaned.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPos({ left: event.clientX, top: event.clientY });
      setActiveIndex(-1);
      setMenu({ x: event.clientX, y: event.clientY, items: cleaned, returnFocus });
    },
    [],
  );

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(Math.max(pad, menu.x), maxLeft),
      top: Math.min(Math.max(pad, menu.y), maxTop),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const selectableIndices = menu.items
      .map((item, i) => (item.kind === 'separator' || item.kind === 'label' || item.disabled ? -1 : i))
      .filter((i) => i >= 0);

    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        close();
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const prev = menu.returnFocus;
        close();
        prev?.focus?.();
        return;
      }
      if (selectableIndices.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const curPos = selectableIndices.indexOf(activeIndex);
        const next = selectableIndices[(curPos + 1) % selectableIndices.length];
        setActiveIndex(next);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const curPos = selectableIndices.indexOf(activeIndex);
        const next = selectableIndices[(curPos - 1 + selectableIndices.length) % selectableIndices.length];
        setActiveIndex(next);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIndex(selectableIndices[0]);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIndex(selectableIndices[selectableIndices.length - 1]);
      } else if ((e.key === 'Enter' || e.key === ' ') && activeIndex >= 0) {
        const chosen = menu.items[activeIndex];
        if (chosen && chosen.kind !== 'separator' && chosen.kind !== 'label' && !chosen.disabled) {
          e.preventDefault();
          close();
          chosen.onSelect();
        }
      }
    };
    const onBlur = () => close();
    const onResize = () => close();

    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
    };
  }, [activeIndex, close, menu]);

  useEffect(() => {
    const onDocContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      const selectedText = window.getSelection?.()?.toString() || '';
      const isElectron = platformBridge.isElectron();
      const items: ContextMenuItem[] = [];

      if (isEditableTarget(target)) {
        const editable = target;
        const hasSelection =
          editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement
            ? (editable.selectionEnd ?? 0) > (editable.selectionStart ?? 0)
            : Boolean(selectedText);
        const focusBack = () => {
          editable.focus();
        };
        items.push({
          id: 'edit-undo',
          label: 'Undo',
          icon: <Undo2 size={14} />,
          shortcut: 'Ctrl+Z',
          onSelect: () => {
            focusBack();
            void platformBridge.editAction('undo');
          },
        });
        if (isElectron) {
          items.push({
            id: 'edit-redo',
            label: 'Redo',
            icon: <Redo2 size={14} />,
            shortcut: 'Ctrl+Y',
            onSelect: () => {
              focusBack();
              void platformBridge.editAction('redo');
            },
          });
        }
        items.push(
          { kind: 'separator' },
          {
            id: 'edit-cut',
            label: 'Cut',
            icon: <Scissors size={14} />,
            shortcut: 'Ctrl+X',
            disabled: !hasSelection,
            onSelect: () => {
              focusBack();
              void platformBridge.editAction('cut');
            },
          },
          {
            id: 'edit-copy',
            label: 'Copy',
            icon: <Copy size={14} />,
            shortcut: 'Ctrl+C',
            disabled: !hasSelection,
            onSelect: () => {
              focusBack();
              void platformBridge.editAction('copy');
            },
          },
          {
            id: 'edit-paste',
            label: 'Paste',
            icon: <ClipboardPaste size={14} />,
            shortcut: 'Ctrl+V',
            onSelect: () => {
              focusBack();
              void platformBridge.editAction('paste');
            },
          },
        );
        if (isElectron) {
          items.push({
            id: 'edit-paste-plain',
            label: 'Paste as plain text',
            icon: <ClipboardPaste size={14} />,
            onSelect: () => {
              focusBack();
              void platformBridge.editAction('pasteAndMatchStyle');
            },
          });
        }
        items.push(
          { kind: 'separator' },
          {
            id: 'edit-select-all',
            label: 'Select all',
            icon: <SquareMousePointer size={14} />,
            shortcut: 'Ctrl+A',
            onSelect: () => {
              focusBack();
              if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
                editable.select();
              } else {
                void platformBridge.editAction('selectAll');
              }
            },
          },
        );
      } else {
        const linkEl = target?.closest('a[href]') as HTMLAnchorElement | null;
        const imgEl = target?.closest('img[src]') as HTMLImageElement | null;
        const linkHref = linkEl?.href || '';
        const imgSrc = imgEl?.currentSrc || imgEl?.src || '';

        if (selectedText.trim()) {
          items.push({
            id: 'sel-copy',
            label: 'Copy',
            icon: <Copy size={14} />,
            shortcut: 'Ctrl+C',
            onSelect: () => {
              void platformBridge.copyText(selectedText);
            },
          });
        }

        if (linkHref) {
          if (items.length > 0) items.push({ kind: 'separator' });
          if (isSafeExternalUrl(linkHref)) {
            items.push({
              id: 'link-open',
              label: 'Open link',
              icon: <ExternalLink size={14} />,
              onSelect: () => {
                void platformBridge.openExternal(linkHref);
              },
            });
          }
          items.push({
            id: 'link-copy',
            label: 'Copy link address',
            icon: <Copy size={14} />,
            onSelect: () => {
              void platformBridge.copyText(linkHref);
            },
          });
        }

        if (imgSrc) {
          if (items.length > 0) items.push({ kind: 'separator' });
          if (isElectron) {
            const x = e.clientX;
            const y = e.clientY;
            items.push({
              id: 'img-copy',
              label: 'Copy image',
              icon: <ImageIcon size={14} />,
              onSelect: () => {
                void platformBridge.editAction('copyImageAt', { x, y });
              },
            });
          }
          if (isSafeExternalUrl(imgSrc)) {
            items.push(
              {
                id: 'img-copy-url',
                label: 'Copy image URL',
                icon: <Copy size={14} />,
                onSelect: () => {
                  void platformBridge.copyText(imgSrc);
                },
              },
              {
                id: 'img-open',
                label: 'Open image in browser',
                icon: <ExternalLink size={14} />,
                onSelect: () => {
                  void platformBridge.openExternal(imgSrc);
                },
              },
            );
          }
        }

        if (items.length === 0) {
          if (app?.account) {
            items.push(
              {
                id: 'app-jump',
                label: 'Jump to…',
                icon: <Search size={14} />,
                shortcut: 'Ctrl+K',
                onSelect: () => app.setQuickSwitcherOpen(true),
              },
              {
                id: 'app-mark-all-read',
                label: 'Mark all as read',
                icon: <CheckCheck size={14} />,
                onSelect: () => {
                  void app.markAllRead();
                },
              },
              {
                id: 'app-refresh',
                label: 'Refresh view',
                icon: <RefreshCw size={14} />,
                onSelect: () => {
                  void Promise.all([app.refreshCommunity(), app.refreshFriends()]);
                },
              },
              { kind: 'separator' },
              {
                id: 'app-prefs',
                label: 'Preferences',
                icon: <Settings size={14} />,
                onSelect: () => app.setPreferencesOpen(true),
              },
            );
          } else {
            items.push({
              id: 'app-select-all',
              label: 'Select all',
              icon: <SquareMousePointer size={14} />,
              shortcut: 'Ctrl+A',
              onSelect: () => {
                void platformBridge.editAction('selectAll');
              },
            });
          }
        } else if (selectedText.trim()) {
          items.push(
            { kind: 'separator' },
            {
              id: 'sel-all',
              label: 'Select all',
              icon: <SquareMousePointer size={14} />,
              shortcut: 'Ctrl+A',
              onSelect: () => {
                void platformBridge.editAction('selectAll');
              },
            },
          );
        }
      }

      if (items.length > 0) {
        open(e, items);
      }
    };

    document.addEventListener('contextmenu', onDocContextMenu);
    return () => document.removeEventListener('contextmenu', onDocContextMenu);
  }, [app, open]);

  return (
    <ContextMenuContext.Provider value={{ open, close }}>
      {children}
      {menu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            className="ctx-menu"
            role="menu"
            style={{ left: pos.left, top: pos.top }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menu.items.map((item, idx) => {
              if (item.kind === 'separator') {
                return <div key={item.id ?? `sep-${idx}`} className="ctx-sep" role="separator" />;
              }
              if (item.kind === 'label') {
                return (
                  <div key={item.id ?? `lbl-${idx}`} className="ctx-label">
                    {item.label}
                  </div>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  role={typeof item.checked === 'boolean' ? 'menuitemcheckbox' : 'menuitem'}
                  aria-checked={typeof item.checked === 'boolean' ? item.checked : undefined}
                  disabled={item.disabled}
                  className={`ctx-item${item.danger ? ' is-danger' : ''}${item.checked ? ' is-active' : ''}${activeIndex === idx ? ' is-focused' : ''}`}
                  onMouseEnter={() => {
                    if (!item.disabled) setActiveIndex(idx);
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (item.disabled) return;
                    close();
                    item.onSelect();
                  }}
                >
                  <span className="ctx-item-icon">
                    {item.icon ?? (item.checked ? <Check size={13} /> : null)}
                  </span>
                  <span className="ctx-item-label">{item.label}</span>
                  {item.shortcut && <span className="ctx-shortcut">{item.shortcut}</span>}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </ContextMenuContext.Provider>
  );
}
