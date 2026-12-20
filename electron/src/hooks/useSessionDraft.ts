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
    seed: (key: string, value: T) => values.set(key, { value }),
    notify,
    get: (key: string) => values.get(key)?.value ?? empty,
    clear() {
      generation++;
      values.clear();
      notify();
    },
  };
}

// Persist only text, separately from files and session-only delivery state.
export function createTextDrafts(namespace: string) {
  const store = createDraftStore('');
  const prefix = (accountId: string) => 'openpak.drafts.' + namespace + ':' + encodeURIComponent(accountId) + ':';
  const loaded = new Set<string>();
  function load(accountId: string | undefined, key: string) {
    if (!accountId || !key) return '';
    const id = prefix(accountId) + key;
    if (!loaded.has(id)) {
      loaded.add(id);
      try {
        const saved = localStorage.getItem(id);
        if (saved) store.seed(id, saved);
      } catch { /* Storage disabled. Keep in-memory drafts. */ }
    }
    return id;
  }
  function persist(id: string, value: string) {
    if (!id) return;
    try {
      if (value) localStorage.setItem(id, value);
      else localStorage.removeItem(id);
    } catch { /* Storage disabled or full. */ }
  }
  return {
    useDraft(accountId: string | undefined, key: string) {
      const id = load(accountId, key);
      const [text, set, clear, version] = store.useDraft(id);
      return [text, (next: string) => {
        set(next);
        persist(id, store.get(id));
      }, () => {
        clear();
        persist(id, store.get(id));
      }, version] as const;
    },
    get: (accountId: string | undefined, key: string) => store.get(load(accountId, key)),
    append(accountId: string, key: string, text: string) {
      const id = load(accountId, key);
      if (!id) return;
      const next = [store.get(id), text].filter(Boolean).join('\n');
      store.seed(id, next);
      persist(id, next);
      store.notify();
    },
    clear(accountId?: string) {
      try {
        if (accountId) {
          const start = prefix(accountId);
          for (const key of Object.keys(localStorage)) {
            if (key.startsWith(start)) localStorage.removeItem(key);
          }
        }
        for (const key of loaded) localStorage.removeItem(key);
      } catch { /* Storage disabled. */ }
      loaded.clear();
      store.clear();
    },
  };
}
