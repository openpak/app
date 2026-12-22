import { mobileCompanion } from '../state/mobileCompanion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  IonBadge,
  IonLabel,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTabBar,
  IonTabButton,
  setupIonicReact,
} from '@ionic/react';
import { platformBridge } from '../platform/bridge';

let ionicInitialized = false;

export function initIonic(): void {
  if (ionicInitialized) return;
  ionicInitialized = true;
  const isTest = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  setupIonicReact({
    mode: 'ios',
    animated: !isTest,
  });
}

export const PHONE_MAX_WIDTH = 680;

export function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= PHONE_MAX_WIDTH : false,
  );
  useEffect(() => {
    const onResize = () => setIsPhone(window.innerWidth <= PHONE_MAX_WIDTH);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isPhone;
}

export interface SectionTabItem<T extends string = string> {
  value: T;
  label: string;
  /** Optional shorter label used in the phone bottom bar. */
  shortLabel?: string;
  icon?: ReactNode;
  badge?: number;
  badgeTone?: 'accent' | 'neutral';
}

function formatBadge(n: number): string {
  return n > 99 ? '99+' : String(n);
}

/**
 * Unified Ionic section tabs across every view in the app:
 * - Desktop (> 680px) or `placement="top"` (root screens like Messages / Notifications):
 *   renders an `IonSegment` with consistent icon + label + `IonBadge`.
 * - Mobile phones (<= 680px) with `placement="auto"`:
 *   renders a fixed bottom `IonTabBar` identical in height, typography, badges,
 *   and active indicator to the main mobile navigation bar.
 */
export function SectionTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  compactSelect = false,
  placement = 'auto',
  block = false,
}: {
  items: ReadonlyArray<SectionTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  compactSelect?: boolean;
  placement?: 'auto' | 'top';
  block?: boolean;
}) {
  const isPhone = useIsPhone();
  const useBottomBar = isPhone && !mobileCompanion() && placement === 'auto';
  const listRef = useRef<HTMLDivElement | null>(null);

  // Ionic's web-component wrappers keep role="tab" inside Shadow DOM; mirror
  // role/aria-selected/aria-label onto the host elements for screen readers & tests.
  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const nodes = root.querySelectorAll<HTMLElement>('ion-tab-button, ion-segment-button');
    nodes.forEach((node, idx) => {
      const item = items[idx];
      if (!item) return;
      node.setAttribute('role', 'tab');
      node.setAttribute('aria-label', item.label);
      node.setAttribute('aria-selected', String(item.value === value));
    });
  }, [items, value, useBottomBar]);

  const select = (next: T) => {
    if (next === value) return;
    if (isPhone) void platformBridge.hapticTap();
    onChange(next);
  };

  if (compactSelect && mobileCompanion() && isPhone) {
    return (
      <select className="cp-filter" aria-label={ariaLabel} value={value}
        onChange={(event) => select(event.target.value as T)}>
        {items.map(item => (
          <option key={item.value} value={item.value}>
            {item.label}{item.badge ? ` (${item.badge})` : ''}
          </option>
        ))}
      </select>
    );
  }
  if (useBottomBar) {
    return (
      <div ref={listRef} style={{ display: 'contents' }}>
        <IonTabBar className="opk-tabbar is-fixed" role="tablist" aria-label={ariaLabel}>
          {items.map((item) => {
            const active = item.value === value;
            const showBadge = typeof item.badge === 'number' && item.badge > 0;
            return (
              <IonTabButton
                key={item.value}
                tab={item.value}
                selected={active}
                onClick={() => select(item.value)}
              >
                <span className="opk-tab-icon">
                  {item.icon}
                  {showBadge && (
                    <IonBadge
                      className={`opk-tab-badge${item.badgeTone === 'neutral' ? ' is-neutral' : ''}`}
                    >
                      {formatBadge(item.badge!)}
                    </IonBadge>
                  )}
                </span>
                <IonLabel>{item.shortLabel || item.label}</IonLabel>
              </IonTabButton>
            );
          })}
        </IonTabBar>
      </div>
    );
  }

  return (
    <div ref={listRef} style={{ display: 'contents' }}>
      <IonSegment
        className={`opk-segment${block && isPhone ? ' is-block' : ''}`}
        value={value}
        scrollable={!(block && isPhone)}
        role="tablist"
        aria-label={ariaLabel}
        onIonChange={(e) => {
          const next = e.detail.value;
          if (typeof next === 'string') select(next as T);
        }}
      >
        {items.map((item) => {
          const showBadge = typeof item.badge === 'number' && (item.badge > 0 || item.badgeTone === 'neutral');
          return (
            <IonSegmentButton
              key={item.value}
              value={item.value}
              onClick={() => select(item.value)}
            >
              <IonLabel>
                <span className="opk-seg-inner">
                  {item.icon}
                  <span>{item.label}</span>
                  {showBadge && (
                    <IonBadge className={`opk-badge${item.badgeTone !== 'neutral' ? ' is-accent' : ''}`}>
                      {formatBadge(item.badge!)}
                    </IonBadge>
                  )}
                </span>
              </IonLabel>
            </IonSegmentButton>
          );
        })}
      </IonSegment>
    </div>
  );
}

/** Unified Ionic search bar for toolbars across desktop and mobile. */
export function IonSearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLIonSearchbarElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Ionic's inner <input type="search"> defaults to aria-label="search text";
  // mirror the real label onto the native input for screen readers and tests,
  // and forward native change events as well as Ionic's ionInput.
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let boundInput: HTMLInputElement | null = null;
    const onNativeChange = (e: Event) => {
      onChangeRef.current((e.target as HTMLInputElement).value ?? '');
    };
    const sync = () => {
      const input = host.querySelector<HTMLInputElement>('input.searchbar-input');
      if (!input) return;
      input.setAttribute('aria-label', ariaLabel);
      input.setAttribute('placeholder', placeholder);
      if (boundInput !== input) {
        boundInput?.removeEventListener('change', onNativeChange);
        boundInput = input;
        boundInput.addEventListener('change', onNativeChange);
      }
    };
    sync();
    const timer = window.setTimeout(sync, 0);
    return () => {
      window.clearTimeout(timer);
      boundInput?.removeEventListener('change', onNativeChange);
    };
  }, [ariaLabel, placeholder]);

  return (
    <IonSearchbar
      ref={ref}
      className="opk-searchbar"
      value={value}
      placeholder={placeholder}
      debounce={0}
      showClearButton="focus"
      onIonInput={(e) => onChange(e.detail.value ?? '')}
      onIonClear={() => onChange('')}
    />
  );
}

/** Unified Ionic select dropdown for toolbar filters across desktop and mobile. */
export function IonFilterSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (next: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  ariaLabel: string;
}) {
  const isPhone = useIsPhone();
  const ref = useRef<HTMLIonSelectElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Programmatic/native change events (keyboard automation, tests) don't fire
  // ionChange; forward them so the select behaves like a native <select>.
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const onNativeChange = (e: Event) => {
      const next = (e.target as HTMLIonSelectElement).value;
      if (typeof next === 'string') onChangeRef.current(next as T);
    };
    host.addEventListener('change', onNativeChange);
    return () => host.removeEventListener('change', onNativeChange);
  }, []);

  // Ionic moves aria-label from the host into its shadow DOM; keep it on the
  // host too so the select stays labelled for assistive tech and tests.
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const sync = () => host.setAttribute('aria-label', ariaLabel);
    sync();
    const timer = window.setTimeout(sync, 0);
    return () => window.clearTimeout(timer);
  }, [ariaLabel]);

  return (
    <IonSelect
      ref={ref}
      className="opk-select"
      value={value}
      aria-label={ariaLabel}
      interface={isPhone ? 'action-sheet' : 'popover'}
      interfaceOptions={isPhone ? { header: ariaLabel } : { cssClass: 'opk-select-popover' }}
      onIonChange={(e) => {
        const next = e.detail.value;
        if (typeof next === 'string') onChange(next as T);
      }}
    >
      {options.map((opt) => (
        <IonSelectOption key={opt.value} value={opt.value}>
          {opt.label}
        </IonSelectOption>
      ))}
    </IonSelect>
  );
}
