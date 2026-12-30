const routes = {
  calendar: () => import('../views/CalendarView'),
  events: () => import('../views/EventsView'),
  game: () => import('../views/OpenVerseView'),
  saves: () => import('../views/SavesView'),
  rewards: async () => {
    if (import.meta.env.VITE_COMPANION_ONLY !== 'true') await import('../views/RewardsView');
  },
  voice: () => import('../views/VoiceView'),
  mentions: () => import('../views/MentionsView'),
  dms: () => import('../views/DirectMessagesView'),
};

export function preloadOnIntent(route: keyof typeof routes) {
  const preload = () => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (navigator.onLine && !connection?.saveData) void routes[route]().catch(() => {});
  };
  return { onPointerEnter: preload, onFocus: preload };
}
