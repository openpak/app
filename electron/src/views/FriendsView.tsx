import { useInterfaceText } from '../i18n/interfaceText';
import { gameForFriend, normalizeGame } from '../utils/gameActivity';
import { useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Clock,
  Copy,
  Gamepad2,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  ShieldOff,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import { GameArt, isPakkaAuthor, PAKKA_OFFICIAL_HANDLE, PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { IonSearchField, SectionTabs } from '../components/IonUI';
import { useContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { platformBridge } from '../platform/bridge';
import type { BlockedAccount, Friend } from '../api/types';
import './messaging.css';

type FriendsTab = 'online' | 'all' | 'pending' | 'invitations' | 'blocked';
type FriendCodeKind = 'handle' | 'switch' | '3ds' | 'wiiu' | 'email';

const KIND_OPTIONS: Array<{ value: FriendCodeKind; label: string; placeholder: string }> = [
  { value: 'handle', label: 'Handle', placeholder: '@handle' },
  { value: 'switch', label: 'Switch', placeholder: 'SW-0000-0000-0000' },
  { value: '3ds', label: '3DS', placeholder: '0000-0000-0000' },
  { value: 'wiiu', label: 'Wii U', placeholder: 'Wii U NNID' },
  { value: 'email', label: 'Email', placeholder: 'player@example.com' },
];

function friendHandle(item: { handle?: string; display_name?: string }): string {
  const clean = (item.handle || '').trim().replace(/^@+/, '');
  if (clean) return clean;
  const name = (item.display_name || '').trim();
  return name || 'Player';
}

function presenceStatusOf(friend: Friend): string {
  if (!friend.online) return 'offline';
  if (friend.status === 'away' || friend.status === 'dnd' || friend.status === 'invisible') {
    return friend.status;
  }
  return 'online';
}

function friendDeviceLabel(f: Friend): string {
  const explicit = (f.label || '').trim();
  if (explicit) return explicit;
  const raw = (f.client || f.platform || f.namespace || '').trim().toLowerCase();
  switch (raw) {
    case 'switch':
      return 'Switch';
    case 'harbor':
      return 'Harbor';
    case 'lemonx':
      return 'LemoNX';
    case 'wiiu':
      return 'Wii U';
    case '3ds':
      return '3DS';
    case 'wii':
      return 'Wii';
    case 'ds':
    case 'nds':
      return 'NDS';
    case 'ps3':
    case 'np':
      return 'PS3';
    case 'ps4':
      return 'PS4';
    case 'ps5':
      return 'PS5';
    case 'xbox':
      return 'Xbox';
    case 'xbox360':
    case 'xbox-360':
      return 'Xbox 360';
    default:
      return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
  }
}

function presenceLabel(status: string): string {
  switch (status) {
    case 'online':
      return 'Online';
    case 'away':
      return 'Away';
    case 'dnd':
      return 'Do Not Disturb';
    default:
      return 'Offline';
  }
}

export function FriendsView({ initialTab = 'all' }: { initialTab?: FriendsTab } = {}) {
  const ui = useInterfaceText();
  const {
    client,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    invitations,
    catalogue,
    gameActivity,
    setRoute,
    prefs,
    updatePrefs,
    setProfilePopover,
    refreshFriends,
    refreshInvitations,
    t,
  } = useApp();
  const voice = useVoice();
  const contextMenu = useContextMenu();

  const [tab, setTab] = useState<FriendsTab>(initialTab);
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [search, setSearch] = useState('');
  const [addKind, setAddKind] = useState<FriendCodeKind>('handle');
  const [addInput, setAddInput] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState<{ id: string; action: 'remove' | 'block' } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const onlineFriends = useMemo(
    () => friends.filter((f) => f.online && f.status !== 'offline' && f.status !== 'invisible'),
    [friends],
  );

  const q = search.trim().toLowerCase();

  const matchesFriend = (f: Friend) => {
    if (!q) return true;
    const hay = [
      f.handle,
      f.display_name,
      f.title_name,
      f.platform,
      f.namespace,
      f.is_official ? 'pakka pakkaofficial' : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  const matchesBlocked = (b: BlockedAccount) => {
    if (!q) return true;
    return `${b.handle || ''} ${b.display_name || ''}`.toLowerCase().includes(q);
  };

  const visibleFriends = useMemo(() => {
    const base = tab === 'online' ? onlineFriends : friends;
    return base.filter(matchesFriend);
  }, [tab, onlineFriends, friends, q]);

  const titleNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of catalogue) {
      if (g.title_id) map.set(g.title_id.toUpperCase(), g.name);
      for (const id of g.title_ids ?? []) map.set(id.toUpperCase(), g.name);
    }
    return map;
  }, [catalogue]);

  const visibleIncoming = useMemo(() => incomingRequests.filter(matchesFriend), [incomingRequests, q]);
  const visibleOutgoing = useMemo(() => outgoingRequests.filter(matchesFriend), [outgoingRequests, q]);
  const visibleBlocked = useMemo(() => blocked.filter(matchesBlocked), [blocked, q]);
  const visibleInvitations = useMemo(
    () =>
      invitations.filter((inv) => {
        if (!q) return true;
        const gameName = titleNameById.get((inv.title_id || '').toUpperCase()) || inv.title_id;
        return `${inv.from} ${gameName} ${inv.namespace || ''}`.toLowerCase().includes(q);
      }),
    [invitations, q, titleNameById],
  );

  const markBusy = (id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleAddFriend = async (e: FormEvent) => {
    e.preventDefault();
    const raw = addInput.trim();
    if (!raw || addBusy) return;
    setAddBusy(true);
    setFeedback(null);
    try {
      await client.sendFriendRequest(raw, addKind);
      setAddInput('');
      setFeedback({ kind: 'ok', text: `Friend request sent to ${raw}.` });
      await refreshFriends();
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err?.message || 'Could not send friend request.',
      });
    } finally {
      setAddBusy(false);
    }
  };

  const handleCallFriend = async (f: Friend) => {
    const id = f.account_id;
    if (busyIds.has(id)) return;
    markBusy(id, true);
    setFeedback(null);
    try {
      const res = await client.startConversationCall({ peer: id, start: true });
      if (res?.room?.code) {
        await voice.joinRoom(res.room.code, { title: friendHandle(f) });
      }
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Could not start voice call.' });
    } finally {
      markBusy(id, false);
    }
  };

  const runFriendMutation = async (
    id: string,
    fn: () => Promise<unknown>,
    successMsg?: string,
  ) => {
    if (busyIds.has(id)) return;
    markBusy(id, true);
    setFeedback(null);
    try {
      await fn();
      setConfirming(null);
      if (successMsg) setFeedback({ kind: 'ok', text: successMsg });
      await refreshFriends();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Action failed. Please try again.' });
    } finally {
      markBusy(id, false);
    }
  };

  const openProfile = (f: Friend) => {
    const rawHandle = friendHandle(f);
    const isOfficial = Boolean(f.is_official) || isPakkaAuthor(f.account_id, rawHandle);
    const deviceLabel = f.online ? friendDeviceLabel(f) : '';
    setProfilePopover({
      accountId: f.account_id,
      fallbackHandle: isOfficial ? PAKKA_OFFICIAL_HANDLE : f.handle || f.display_name,
      fallbackAvatarUrl: f.avatar_url ?? null,
      role: isOfficial ? 'bot' : undefined,
      status: isOfficial && !f.online ? 'online' : presenceStatusOf(f),
      game: f.online ? f.title_name : undefined,
      gameActivity: f.online ? f.game_activity : undefined,
      console: deviceLabel || undefined,
    });
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshFriends();
    } finally {
      setRefreshing(false);
    }
  };

  const activeKindMeta = KIND_OPTIONS.find((k) => k.value === addKind) ?? KIND_OPTIONS[0];
  const pendingTotal = incomingRequests.length + outgoingRequests.length;

  return (
    <section className="msg-page" aria-label={ui("ui.Friends")}>
      <div className="msg-toolbar">
        <SectionTabs
          compactSelect
          ariaLabel="Friends filter"
          value={tab}
          onChange={(next: FriendsTab) => {
            if (!prefs.companion) return setTab(next);
            if (next !== 'invitations') updatePrefs({ companionFriendsTab: next });
            setRoute({ kind: 'friends', tab: next });
          }}
          items={[
            { value: 'all', label: t('friends.all'), icon: <Users size={13} />, badge: friends.length, badgeTone: 'neutral' },
            { value: 'online', label: t('friends.online'), icon: <UserCheck size={13} />, badge: onlineFriends.length, badgeTone: 'neutral' },
            {
              value: 'pending',
              label: t('friends.pending'),
              icon: <Clock size={13} />,
              badge: incomingRequests.length > 0 ? incomingRequests.length : pendingTotal,
              badgeTone: incomingRequests.length > 0 ? 'accent' : 'neutral',
            },
            { value: 'invitations', label: 'Invitations', icon: <Mail size={13} />, badge: invitations.length, badgeTone: 'accent' },
            { value: 'blocked', label: t('friends.blocked'), icon: <Ban size={13} />, badge: blocked.length, badgeTone: 'neutral' },
          ]}
        />

        <div className="msg-toolbar-spacer" />

        <IonSearchField
          value={search}
          onChange={setSearch}
          placeholder={t('friends.filter')}
          ariaLabel="Filter friends"
        />

        <button
          type="button"
          className={`btn btn-sm ${showAddFriend ? 'btn-primary' : ''}`}
          onClick={() => setShowAddFriend((v) => !v)}
          aria-expanded={showAddFriend}
        >
          <UserPlus size={13} />
          {t('friends.addFriend')}
        </button>

        <button
          type="button"
          className="icon-btn"
          title={ui("ui.Refresh friends")}
          aria-label={ui("ui.Refresh friends")}
          onClick={() => void handleRefresh()}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? 'msg-spin' : ''} />
        </button>
      </div>

      {/* Collapsible Add Friend Bar */}
      {showAddFriend && (
      <form className="msg-add-friend-bar" onSubmit={(e) => void handleAddFriend(e)}>
        <span className="msg-add-friend-label">
          <UserPlus size={14} />
          {ui("ui.Add friend")}
        </span>
        <select
          className="select msg-add-friend-kind"
          value={addKind}
          onChange={(e) => setAddKind(e.target.value as FriendCodeKind)}
          aria-label={ui("ui.Friend identifier type")}
        >
          {KIND_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          className="input msg-add-friend-input"
          value={addInput}
          onChange={(e) => setAddInput(e.target.value)}
          placeholder={activeKindMeta.placeholder}
          aria-label={ui("ui.Friend handle or console code")}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!addInput.trim() || addBusy}
        >
          {addBusy ? ui("ui.Sending…") : ui("ui.Send request")}
        </button>
      </form>
      )}

      {feedback && (
        <div className={`msg-inline-banner ${feedback.kind === 'error' ? 'is-error' : 'is-teal'}`}>
          <span className="msg-inline-banner-text">{feedback.text}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={ui("ui.Dismiss message")}
            onClick={() => setFeedback(null)}
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="view-scroll">
        {(tab === 'online' || tab === 'all') && (
          <div className="msg-friends-list">
            {visibleFriends.length === 0 ? (
              <div className="empty-state">
                <Users size={22} />
                <strong>
                  {q
                    ? ui("ui.No matching friends")
                    : tab === 'online'
                      ? ui("ui.No friends online right now")
                      : ui("ui.No friends yet")}
                </strong>
                <p>
                  {q
                    ? ui("ui.Try clearing your search filter.")
                    : ui("ui.Use the Add friend bar above to connect by @handle, Switch, 3DS, Wii U, or email.")}
                </p>
              </div>
            ) : (
              <>
                <div className="msg-section-label">
                  {tab === 'online' ? ui("ui.Online") : ui("ui.All Friends")} · {visibleFriends.length}
                </div>
                {visibleFriends.map((f) => {
                  const status = presenceStatusOf(f);
                  const rawHandle = friendHandle(f);
                  const isOfficial = Boolean(f.is_official) || isPakkaAuthor(f.account_id, rawHandle);
                  const handle = isOfficial ? 'Pakka' : rawHandle;
                  const isBusy = busyIds.has(f.account_id);
                  const isLobby = f.game_activity === 'lobby';
                  const game = gameForFriend(f, catalogue);
                  const room = gameActivity.rooms.get(f.account_id);
                  const matchingRoom = isLobby && room && normalizeGame(room.title) === normalizeGame(f.title_name || '') ? room : null;
                  const since = f.since ? Date.parse(f.since) : NaN;
                  const minutes = Math.floor((Date.now() - since) / 60000);
                  const deviceLabel = f.online ? friendDeviceLabel(f) : '';
                  const isConfirming = confirming?.id === f.account_id;

                  return (
                    <div
                      key={f.account_id}
                      className="msg-friend-row cp-contact"
                      onContextMenu={(e) => {
                        const mention = `@${(isOfficial ? PAKKA_OFFICIAL_HANDLE : rawHandle).replace(/^@+/, '')}`;
                        const items: ContextMenuItem[] = [];
                        if (!isOfficial) {
                          items.push({
                            id: 'fr-dm',
                            label: 'Send message',
                            icon: <MessageSquare size={14} />,
                            onSelect: () => setRoute({ kind: 'dms', peer: f.account_id }),
                          });
                        }
                        items.push(
                          {
                            id: 'fr-profile',
                            label: 'View profile',
                            icon: <User size={14} />,
                            onSelect: () => openProfile(f),
                          },
                          {
                            id: 'fr-copy-handle',
                            label: `Copy ${mention}`,
                            icon: <Copy size={14} />,
                            onSelect: () => {
                              void platformBridge.copyText(mention);
                            },
                          },
                        );
                        if (!isOfficial) {
                          items.push(
                            { kind: 'separator' },
                            {
                              id: 'fr-remove',
                              label: 'Remove friend',
                              icon: <UserMinus size={14} />,
                              danger: true,
                              onSelect: () => setConfirming({ id: f.account_id, action: 'remove' }),
                            },
                            {
                              id: 'fr-block',
                              label: 'Block',
                              icon: <Ban size={14} />,
                              danger: true,
                              onSelect: () => setConfirming({ id: f.account_id, action: 'block' }),
                            },
                          );
                        }
                        contextMenu.open(e, items);
                      }}
                    >
                      <button
                        type="button"
                        className="msg-avatar-btn"
                        onClick={() => openProfile(f)}
                        aria-label={`View profile for ${handle}`}
                      >
                        <UserAvatar
                          label={handle}
                          url={f.avatar_url}
                          size={34}
                          status={isOfficial && status === 'offline' ? 'online' : status}
                          isPakka={isOfficial}
                        />
                      </button>

                      <div className="msg-friend-info">
                        <div className="msg-friend-name-row">
                          <button
                            type="button"
                            className="msg-friend-handle"
                            onClick={() => openProfile(f)}
                          >
                            {handle}
                          </button>
                          {isOfficial && <PakkaBadge />}
                          {!isOfficial &&
                            f.display_name &&
                            f.handle &&
                            f.display_name.toLowerCase() !== f.handle.toLowerCase() && (
                              <span className="msg-friend-display">{f.display_name}</span>
                            )}
                        </div>

                        {gameActivity.recent.includes(f.account_id) &&
                          <small>{matchingRoom?.together ? ui("ui.In your room") : ui("ui.Recently in your room")}</small>}
                        <div className="msg-friend-sub">
                          {f.online && f.title_name ? (
                            <>
                              <span
                                className={`msg-activity-pill ${isLobby ? 'is-lobby' : 'is-connected'}`}
                              >
                                <Gamepad2 size={11} />
                                {isLobby ? ui("ui.In lobby") : ui("ui.Connected")}
                              </span>
                              {game?.art_url && <GameArt src={game.art_url} size={19} radius={4} />}
                              {game ? (
                                <button type="button" className="msg-friend-game" title={ui("ui.View game and plan a session")}
                                  onClick={() => setRoute({ kind: 'game', gameId: game.id })}>{f.title_name}</button>
                              ) : <span className="msg-friend-game">{f.title_name}</span>}
                              {minutes >= 1 && <span title={ui("ui.Online duration")}>{minutes} {ui("ui.min online")}</span>}
                              {matchingRoom && matchingRoom.seats > 0 && <span>{matchingRoom.seats} {ui("ui.open")}</span>}
                              {deviceLabel && <span className="msg-friend-device">{ui("ui.on")} {deviceLabel}</span>}
                            </>
                          ) : f.online && deviceLabel ? (
                            <span className="msg-activity-pill is-connected">
                              <Gamepad2 size={11} />
                              {ui("ui.Online on")} {deviceLabel}
                            </span>
                          ) : isOfficial ? (
                            <span>{ui("ui.Official Bot")}</span>
                          ) : (
                            <span>{presenceLabel(status)}</span>
                          )}
                        </div>
                      </div>

                      <div className="msg-friend-actions">
                        {!isOfficial && !isConfirming && f.online && isLobby && f.title_name && (
                          <button type="button" className="btn btn-sm"
                            aria-label={`View ${handle}’s lobbies for ${f.title_name}`}
                            onClick={() => setRoute({ kind: 'find-players', title: f.title_name, network: f.namespace })}>
                            <Gamepad2 size={14} /> {ui("ui.Lobbies")}
                          </button>
                        )}
                        {isOfficial ? (
                          <button
                            type="button"
                            className="icon-btn"
                            title={ui("ui.View profile")}
                            aria-label={`View profile for ${handle}`}
                            onClick={() => openProfile(f)}
                          >
                            <User size={15} />
                          </button>
                        ) : isConfirming ? (
                          <div className="msg-inline-confirm">
                            <span>
                              {confirming.action === 'remove' ? ui("ui.Remove friend?") : ui("ui.Block player?")}
                            </span>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={isBusy}
                              onClick={() =>
                                void runFriendMutation(
                                  f.account_id,
                                  () =>
                                    confirming.action === 'remove'
                                      ? client.removeFriend(f.account_id)
                                      : client.blockAccount(f.account_id),
                                  confirming.action === 'remove'
                                    ? `Removed ${handle}.`
                                    : `Blocked ${handle}.`,
                                )
                              }
                            >
                              {ui("ui.Confirm")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirming(null)}
                            >
                              {ui("ui.Cancel")}
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="icon-btn"
                              title={ui("ui.Message")}
                              aria-label={`Message ${handle}`}
                              onClick={() => setRoute({ kind: 'dms', peer: f.account_id })}
                            >
                              <MessageSquare size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={ui("ui.Voice call")}
                              aria-label={`Voice call ${handle}`}
                              disabled={isBusy}
                              onClick={() => void handleCallFriend(f)}
                            >
                              <Phone size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={ui("ui.View profile")}
                              aria-label={`View profile for ${handle}`}
                              onClick={() => openProfile(f)}
                            >
                              <User size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={ui("ui.Remove friend")}
                              aria-label={`Remove ${handle}`}
                              disabled={isBusy}
                              onClick={() =>
                                setConfirming({ id: f.account_id, action: 'remove' })
                              }
                            >
                              <UserMinus size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn is-danger"
                              title={ui("ui.Block")}
                              aria-label={`Block ${handle}`}
                              disabled={isBusy}
                              onClick={() =>
                                setConfirming({ id: f.account_id, action: 'block' })
                              }
                            >
                              <Ban size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {tab === 'invitations' && (
          <div className="msg-friends-list">
            {visibleInvitations.length === 0 ? (
              <div className="empty-state">
                <Mail size={22} />
                <strong>{ui("ui.No game invitations")}</strong>
                <p>{ui("ui.Multiplayer invitations sent to your linked consoles appear here without consuming them.")}</p>
              </div>
            ) : (
              <>
                <div className="msg-section-label">
                  {ui("ui.Waiting on console ·")} {visibleInvitations.length}
                </div>
                {visibleInvitations.map((inv) => {
                  const expired = inv.expires_at ? new Date(inv.expires_at).getTime() <= Date.now() : false;
                  const gameName = titleNameById.get((inv.title_id || '').toUpperCase()) || 'Game invitation';
                  const isBusy = busyIds.has(inv.invitation_id);
                  return (
                    <div key={inv.invitation_id} className="msg-friend-row invitation-row">
                      <UserAvatar
                        label={inv.from}
                        url={inv.from_avatar_url ? client.mediaUrl(inv.from_avatar_url) : null}
                        size={32}
                      />
                      <div className="msg-friend-info">
                        <div className="msg-friend-name-row">
                          <strong style={{ fontSize: 13.5 }}>{inv.from}</strong>
                          <span className={`badge ${expired ? '' : 'badge-teal'}`}>
                            {expired ? ui("ui.Expired") : gameName}
                          </span>
                          {inv.namespace && <span className="badge">{inv.namespace.toUpperCase()}</span>}
                        </div>
                        <div className="msg-friend-sub">
                          <span>{ui("ui.Accept on your console to join this session")}</span>
                        </div>
                      </div>
                      <div className="msg-friend-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={async () => {
                            markBusy(inv.invitation_id, true);
                            try {
                              await client.declineInvitation(inv.invitation_id);
                              await refreshInvitations();
                              setFeedback({ kind: 'ok', text: `Declined invitation from ${inv.from}.` });
                            } catch (err: any) {
                              setFeedback({ kind: 'error', text: err?.message || 'Could not decline invitation.' });
                            } finally {
                              markBusy(inv.invitation_id, false);
                            }
                          }}
                        >
                          {ui("ui.Decline")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {tab === 'pending' && (
          <div className="msg-friends-list">
            {visibleIncoming.length === 0 && visibleOutgoing.length === 0 ? (
              <div className="empty-state">
                <UserPlus size={22} />
                <strong>{ui("ui.No pending friend requests")}</strong>
                <p>{ui("ui.Incoming and outgoing friend requests will appear here.")}</p>
              </div>
            ) : (
              <>
                <div className="msg-section-label">
                  {ui("ui.Incoming ·")} {visibleIncoming.length}
                </div>
                {visibleIncoming.length === 0 ? (
                  <div className="app-nav-empty">{ui("ui.No incoming requests.")}</div>
                ) : (
                  visibleIncoming.map((req) => {
                    const handle = friendHandle(req);
                    const isBusy = busyIds.has(req.account_id);
                    return (
                      <div
                        key={req.account_id}
                        className="msg-friend-row"
                        onContextMenu={(e) => {
                          const mention = `@${handle.replace(/^@+/, '')}`;
                          contextMenu.open(e, [
                            {
                              id: 'in-accept',
                              label: 'Accept request',
                              icon: <Check size={14} />,
                              onSelect: () =>
                                void runFriendMutation(
                                  req.account_id,
                                  () => client.acceptFriendRequest(req.account_id),
                                  `Accepted friend request from ${handle}.`,
                                ),
                            },
                            {
                              id: 'in-decline',
                              label: 'Decline request',
                              icon: <X size={14} />,
                              danger: true,
                              onSelect: () =>
                                void runFriendMutation(
                                  req.account_id,
                                  () => client.declineFriendRequest(req.account_id),
                                  `Declined request from ${handle}.`,
                                ),
                            },
                            { kind: 'separator' },
                            {
                              id: 'in-profile',
                              label: 'View profile',
                              icon: <User size={14} />,
                              onSelect: () => openProfile(req),
                            },
                            {
                              id: 'in-copy-handle',
                              label: `Copy ${mention}`,
                              icon: <Copy size={14} />,
                              onSelect: () => {
                                void platformBridge.copyText(mention);
                              },
                            },
                          ]);
                        }}
                      >
                        <UserAvatar
                          label={handle}
                          url={req.avatar_url}
                          size={32}
                          status={presenceStatusOf(req)}
                        />
                        <div className="msg-friend-info">
                          <div className="msg-friend-name-row">
                            <button
                              type="button"
                              className="msg-friend-handle"
                              onClick={() => openProfile(req)}
                            >
                              {handle}
                            </button>
                            <span className="badge badge-teal">{ui("ui.Incoming")}</span>
                          </div>
                          <div className="msg-friend-sub">{ui("ui.Wants to be your friend")}</div>
                        </div>
                        <div className="msg-friend-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isBusy}
                            onClick={() =>
                              void runFriendMutation(
                                req.account_id,
                                () => client.acceptFriendRequest(req.account_id),
                                `Accepted friend request from ${handle}.`,
                              )
                            }
                          >
                            <Check size={13} />
                            {ui("ui.Accept")}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() =>
                              void runFriendMutation(
                                req.account_id,
                                () => client.declineFriendRequest(req.account_id),
                                `Declined request from ${handle}.`,
                              )
                            }
                          >
                            <X size={13} />
                            {ui("ui.Decline")}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                <div className="msg-section-label">
                  {ui("ui.Outgoing ·")} {visibleOutgoing.length}
                </div>
                {visibleOutgoing.length === 0 ? (
                  <div className="app-nav-empty">{ui("ui.No outgoing requests.")}</div>
                ) : (
                  visibleOutgoing.map((req) => {
                    const handle = friendHandle(req);
                    const isBusy = busyIds.has(req.account_id);
                    return (
                      <div
                        key={req.account_id}
                        className="msg-friend-row"
                        onContextMenu={(e) => {
                          const mention = `@${handle.replace(/^@+/, '')}`;
                          contextMenu.open(e, [
                            {
                              id: 'out-cancel',
                              label: 'Cancel request',
                              icon: <X size={14} />,
                              danger: true,
                              onSelect: () =>
                                void runFriendMutation(
                                  req.account_id,
                                  () => client.declineFriendRequest(req.account_id),
                                  `Cancelled request to ${handle}.`,
                                ),
                            },
                            { kind: 'separator' },
                            {
                              id: 'out-profile',
                              label: 'View profile',
                              icon: <User size={14} />,
                              onSelect: () => openProfile(req),
                            },
                            {
                              id: 'out-copy-handle',
                              label: `Copy ${mention}`,
                              icon: <Copy size={14} />,
                              onSelect: () => {
                                void platformBridge.copyText(mention);
                              },
                            },
                          ]);
                        }}
                      >
                        <UserAvatar
                          label={handle}
                          url={req.avatar_url}
                          size={32}
                          status={presenceStatusOf(req)}
                        />
                        <div className="msg-friend-info">
                          <div className="msg-friend-name-row">
                            <button
                              type="button"
                              className="msg-friend-handle"
                              onClick={() => openProfile(req)}
                            >
                              {handle}
                            </button>
                            <span className="badge">{ui("ui.Outgoing")}</span>
                          </div>
                          <div className="msg-friend-sub">{ui("ui.Waiting for response")}</div>
                        </div>
                        <div className="msg-friend-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() =>
                              void runFriendMutation(
                                req.account_id,
                                () => client.declineFriendRequest(req.account_id),
                                `Cancelled request to ${handle}.`,
                              )
                            }
                          >
                            <X size={13} />
                            {ui("ui.Cancel request")}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        )}

        {tab === 'blocked' && (
          <div className="msg-friends-list">
            {visibleBlocked.length === 0 ? (
              <div className="empty-state">
                <ShieldOff size={22} />
                <strong>{ui("ui.No blocked accounts")}</strong>
                <p>{ui("ui.Accounts you block cannot message or call you.")}</p>
              </div>
            ) : (
              <>
                <div className="msg-section-label">{ui("ui.Blocked ·")} {visibleBlocked.length}</div>
                {visibleBlocked.map((b) => {
                  const handle = friendHandle(b);
                  const isBusy = busyIds.has(b.account_id);
                  return (
                    <div
                      key={b.account_id}
                      className="msg-friend-row"
                      onContextMenu={(e) => {
                        const mention = `@${handle.replace(/^@+/, '')}`;
                        contextMenu.open(e, [
                          {
                            id: 'blk-unblock',
                            label: 'Unblock',
                            icon: <ShieldOff size={14} />,
                            onSelect: () =>
                              void runFriendMutation(
                                b.account_id,
                                () => client.unblockAccount(b.account_id),
                                `Unblocked ${handle}.`,
                              ),
                          },
                          { kind: 'separator' },
                          {
                            id: 'blk-copy-handle',
                            label: `Copy ${mention}`,
                            icon: <Copy size={14} />,
                            onSelect: () => {
                              void platformBridge.copyText(mention);
                            },
                          },
                        ]);
                      }}
                    >
                      <UserAvatar label={handle} url={b.avatar_url} size={32} />
                      <div className="msg-friend-info">
                        <div className="msg-friend-name-row">
                          <span className="msg-friend-handle">{handle}</span>
                        </div>
                        <div className="msg-friend-sub">{ui("ui.Blocked")}</div>
                      </div>
                      <div className="msg-friend-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runFriendMutation(
                              b.account_id,
                              () => client.unblockAccount(b.account_id),
                              `Unblocked ${handle}.`,
                            )
                          }
                        >
                          {ui("ui.Unblock")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
