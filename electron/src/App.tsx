import { useInterfaceText } from './i18n/interfaceText';
import { mobileCompanion } from './state/mobileCompanion';
import { embeddedStaff } from './state/staffHandoff';
import { ScreenRecovery } from './components/Diagnostics';
import { lazy, Suspense, useState, type ComponentType } from 'react';
import '@ionic/react/css/core.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/ionic-theme.css';
import { IonApp } from '@ionic/react';
import { initIonic } from './components/IonUI';
import { AppProvider, useApp } from './state/AppContext';
import { VoiceProvider } from './state/VoiceContext';
import { AppShell } from './components/AppShell';
import { ContextMenuProvider } from './components/ContextMenu';
import { AuthScreen } from './components/AuthScreen';
import { FindPlayersView } from './views/FindPlayersView';
import { GameReportsView } from './views/GameReportsView';
import { GuidesView } from './views/GuidesView';
import { SuggestionsForumView } from './views/SuggestionsForumView';
import { FriendsView } from './views/FriendsView';
import { ChannelView } from './views/ChannelView';
import { isHelpChannel } from './utils/channels';
import type { RewardsViewProps } from './views/RewardsView';
import type { OpenPakClient } from './api/client';

// A failed chunk download should leave navigation and in-memory drafts intact.
function lazyView<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  function createView() {
    return lazy(() => load().catch(() => ({ default: RetryView })));
  }

  function RetryView(props: P) {
    const { t } = useApp();
    const [View, setView] = useState<ReturnType<typeof createView> | null>(null);
    if (View) return <View {...props} />;
    return (
      <div role="status" className="empty-state">
        <p>{t('connection.failed')}</p>
        <button className="btn" onClick={() => setView(createView())}>{t('connection.retry')}</button>
      </div>
    );
  }

  return createView();
}

const CompanionView = lazyView(async () => ({ default: (await import('./views/Companion')).CompanionView }));
const SharedMessages = lazyView(() => import('./views/SharedMessages'));
const DirectMessagesView = lazyView(async () => ({ default: (await import('./views/DirectMessagesView')).DirectMessagesView }));
const OpenVerseView = lazyView(async () => ({ default: (await import('./views/OpenVerseView')).OpenVerseView }));
const VoiceView = lazyView(async () => ({ default: (await import('./views/VoiceView')).VoiceView }));
const MentionsView = lazyView(async () => ({ default: (await import('./views/MentionsView')).MentionsView }));
const StaffView = lazyView<{ tool: Extract<import('./api/types').AppRoute, { kind: 'staff' }>['tool'] }>(async () =>
  import.meta.env.VITE_LEGACY_STAFF === 'true'
    ? { default: (await import('./views/StaffView')).StaffView }
    : { default: () => null },
);
const SavesView = lazyView(async () => ({ default: (await import('./views/SavesView')).SavesView }));
const RewardsView = lazyView<RewardsViewProps>(async () =>
  import.meta.env.VITE_COMPANION_ONLY === 'true'
    ? { default: () => null }
    : { default: (await import('./views/RewardsView')).RewardsView },
);
const NetworkStatusView = lazyView(async () => ({ default: (await import('./views/NetworkStatusView')).NetworkStatusView }));
const SupportTicketsView = lazyView(async () => ({ default: (await import('./views/SupportTicketsView')).SupportTicketsView }));
const EventsView = lazyView(async () => ({ default: (await import('./views/EventsView')).EventsView }));
const CalendarView = lazyView(async () => ({ default: (await import('./views/CalendarView')).CalendarView }));

function ActiveView() {
  const { route, account, client } = useApp();

  switch (route.kind) {
    case 'companion':
      return <CompanionView />;
    case 'friends':
      return <FriendsView key={route.tab ?? 'all'} initialTab={route.tab} />;
    case 'updates':
      return <ChannelView channelName="updates" />;
    case 'rules':
      return <ChannelView channelName="rules" />;
    case 'dms':
      if (mobileCompanion() && !route.groupId && !route.legacy)
        return <SharedMessages key={JSON.stringify([account?.account_id, route.peer, client.communitySession])} peer={route.peer} />;
      return <DirectMessagesView initialPeer={route.peer} initialGroupId={route.groupId} />;
    case 'calendar':
      return <CalendarView />;
    case 'events':
      return <EventsView id={route.id} />;
    case 'reports':
      return <GameReportsView />;
    case 'find-players':
      return <FindPlayersView key={route.title} title={route.title} initialNetwork={route.network} />;
    case 'status':
      return <NetworkStatusView />;
    case 'saves':
      return <SavesView />;
    case 'rewards':
      return <RewardsView initialTab={route.tab} initialShopCategory={route.shopCategory} />;
    case 'mentions':
      return <MentionsView />;
    case 'support':
      return <SupportTicketsView />;
    case 'guides':
      return <GuidesView initialSlug={route.slug} />;
    case 'voice':
      return <VoiceView />;
    case 'channel':
      if (route.channel === 'suggestions') {
        return <SuggestionsForumView key="suggestions" mode="suggestions" initialPostId={route.postId} />;
      }
      if (isHelpChannel(route.channel)) {
        return (
          <SuggestionsForumView
            key="help-forum"
            mode="help"
            initialChannel={route.channel}
            initialPostId={route.postId}
          />
        );
      }
      if (route.channel === 'bugs') return <SupportTicketsView mode="bugs" />;
      return <ChannelView key={route.channel} channelName={route.channel} highlightPostId={route.postId} />;
    case 'game':
      return <OpenVerseView key={route.gameId} gameId={route.gameId} />;
    case 'staff':
      return embeddedStaff() ? <StaffView tool={route.tool} /> : null;
    default:
      return <ChannelView channelName="updates" />;
  }
}

function CommunityRoot() {
  const ui = useInterfaceText();
  const { booting, account, retryBoot, signOut, t } = useApp();

  if (booting) {
    return (
      <div className="app-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="empty-state" role="status">
          <strong>{mobileCompanion() ? 'OpenPak Companion' : 'OpenPak Community'}</strong>
          <p>{ui("ui.Connecting to OpenPak…")}</p>
        </div>
      </div>
    );
  }

  if (retryBoot && !account) {
    return (
      <div className="app-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="empty-state" role="status">
          <strong>{t('connection.failed')}</strong>
          <p>{t('connection.saved')}</p>
          <button className="btn" onClick={retryBoot}>{t('connection.retry')}</button>
          <button className="btn" onClick={() => void signOut()}>{t('presence.signOut')}</button>
        </div>
      </div>
    );
  }

  if (!account) {
    return <AuthScreen />;
  }

  return (
    <AppShell>
      <Suspense fallback={<div className="screen-loading" role="status">{t('connection.loading')}</div>}>
        <ScreenRecovery><ActiveView /></ScreenRecovery>
      </Suspense>
    </AppShell>
  );
}

export default function App({ clientOverride }: { clientOverride?: OpenPakClient }) {
  initIonic();
  return (
    <IonApp>
      <AppProvider clientOverride={clientOverride}>
        <VoiceProvider>
          <ContextMenuProvider>
            <CommunityRoot />
          </ContextMenuProvider>
        </VoiceProvider>
      </AppProvider>
    </IonApp>
  );
}
