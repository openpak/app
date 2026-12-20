import { useSyncExternalStore } from 'react';

// Each edit gets its own identity, even when the user types the same text twice.
export function createDraftStore<T>(empty: T) {
  const values = new Map<string, { value: T }>();
  const listeners = new Set<() => void>();
  let generation = 0;
  let revision = 0;
  function notify() {
    revision++;
    listeners.forEach((listener) => listener());
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }
  function useDraft(key: string) {
    const version = useSyncExternalStore(subscribe, () => revision);
    const entry = values.get(key);
    const session = generation;
    function set(value: T) {
      if (!key || session !== generation) return;
      if (value === empty) values.delete(key);
      else values.set(key, { value });
      notify();
    }
    function clearSubmitted() {
      if (entry && values.get(key) === entry) set(empty);
    }
    return [entry?.value ?? empty, set, clearSubmitted, version] as const;
  }
  return {
    useDraft,
    get: (key: string) => values.get(key)?.value ?? empty,
    clear() {
      generation++;
      values.clear();
      notify();
    },
  };
}
