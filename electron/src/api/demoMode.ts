export function isDemoMode(): boolean {
  if (!import.meta.env?.DEV) return false;
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1' || import.meta.env?.VITE_DEMO_MODE === '1';
}
