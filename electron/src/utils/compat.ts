/**
 * Cross-WebKit compatibility helpers for iOS 15.8.8 (Safari 15.6) and older
 * mobile WebViews that lack Safari 16+ APIs such as `AbortSignal.timeout()`
 * or `color-mix()`.
 */

export interface TimeoutSignalHandle {
  signal: AbortSignal;
  cleanup: () => void;
}

function makeTimeoutError(): Error {
  if (typeof DOMException !== 'undefined') {
    try {
      return new DOMException('The operation timed out.', 'TimeoutError');
    } catch {
      // Older WebKit builds can reject the DOMException constructor.
    }
  }
  const err = new Error('The operation timed out.');
  err.name = 'TimeoutError';
  return err;
}

/**
 * Drop-in replacement for `AbortSignal.timeout(ms)` (Safari 16.0+) backed by
 * `AbortController` + `setTimeout`, returning a `cleanup()` handle so callers
 * never leak timers after settled requests.
 */
export function createTimeoutSignal(ms: number): TimeoutSignalHandle {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(makeTimeoutError());
  }, ms);
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timer),
  };
}

/**
 * Safe deep clone for JSON-shaped state objects; uses `structuredClone` when
 * available (Safari 15.4+) and falls back to JSON serialization on iOS 14–15.3.
 */
export function cloneValue<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim();
  if (/^#[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
      parseInt(clean[3] + clean[3], 16),
    ];
  }
  if (/^#[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(1, 3), 16),
      parseInt(clean.slice(3, 5), 16),
      parseInt(clean.slice(5, 7), 16),
    ];
  }
  return null;
}

/**
 * Mixes two hex colors in sRGB space (`baseWeight` in 0..1), returning a plain
 * `#rrggbb` string so themes work on Safari 15.x where `color-mix()` is absent.
 */
export function mixHexColors(baseHex: string, mixHex: string, baseWeight: number): string | null {
  const a = parseHexRgb(baseHex);
  const b = parseHexRgb(mixHex);
  if (!a || !b) return null;
  const w = Math.max(0, Math.min(1, baseWeight));
  const inv = 1 - w;
  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${toHex(a[0] * w + b[0] * inv)}${toHex(a[1] * w + b[1] * inv)}${toHex(a[2] * w + b[2] * inv)}`;
}
