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
import { FriendsView } from './views/FriendsView';
import { DirectMessagesView } from './views/DirectMessagesView';
import { ChannelView } from './views/ChannelView';
import { MentionsView } from './views/MentionsView';
import { OpenVerseView } from './views/OpenVerseView';
import { FindPlayersView } from './views/FindPlayersView';
import { CalendarView } from './views/CalendarView';
import { EventsView } from './views/EventsView';
import { GameReportsView } from './views/GameReportsView';
import { NetworkStatusView } from './views/NetworkStatusView';
import { VoiceView } from './views/VoiceView';
import { StaffView } from './views/StaffView';
import { SupportTicketsView } from './views/SupportTicketsView';
import { GuidesView } from './views/GuidesView';
import { SuggestionsForumView } from './views/SuggestionsForumView';
import { SavesView } from './views/SavesView';
import { RewardsView } from './views/RewardsView';
import { isHelpChannel } from './utils/channels';
import type { OpenPakClient } from './api/client';

function ActiveView() {
  const { route } = useApp();

  switch (route.kind) {
    case 'friends':
      return <FriendsView />;
    case 'updates':
      return <ChannelView channelName="updates" />;
    case 'rules':
      return <ChannelView channelName="rules" />;
    case 'dms':
      return <DirectMessagesView initialPeer={route.peer} initialGroupId={route.groupId} />;
    case 'calendar':
      return <CalendarView />;
    case 'events':
      return <EventsView id={route.id} />;
    case 'reports':
      return <GameReportsView />;
    case 'find-players':
      return <FindPlayersView />;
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
      return <StaffView tool={route.tool} />;
    default:
      return <ChannelView channelName="updates" />;
  }
}

function CommunityRoot() {
  const { booting, account } = useApp();

  if (booting) {
    return (
      <div className="app-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="empty-state" role="status">
          <strong>OpenPak Community</strong>
          <p>Connecting to OpenPak…</p>
        </div>
      </div>
    );
  }

  if (!account) {
    return <AuthScreen />;
  }

  return (
    <AppShell>
      <ActiveView />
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
