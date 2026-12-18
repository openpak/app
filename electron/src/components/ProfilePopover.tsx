import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Clock,
  Gamepad2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Phone,
  Send,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import type { PlayerCardData } from '../api/types';
import { PakkaBadge, UserAvatar } from './BrandIcons';

function formatPlaytime(minutes: number): string {
  if (!minutes || minutes < 1) return '<1m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function bannerGradient(role?: string, isOfficial?: boolean): string {
  const lower = (role || '').toLowerCase();
  if (isOfficial) return 'linear-gradient(135deg, #1b7f79 0%, #37c9b8 100%)';
  if (lower === 'admin') return 'linear-gradient(135deg, #7f1d1d 0%, #dc2626 100%)';
  if (lower === 'developer' || lower === 'dev') return 'linear-gradient(135deg, #3730a3 0%, #6366f1 100%)';
  if (lower === 'moderator' || lower === 'mod') return 'linear-gradient(135deg, #115e59 0%, #14b8a6 100%)';
  return 'linear-gradient(135deg, color-mix(in srgb, var(--teal) 52%, #1d2233) 0%, color-mix(in srgb, var(--teal) 26%, #2c2f59) 100%)';
}

function normalizeTitleKey(name: string): string {
  return name.toLowerCase().replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
}

function roleDotColor(role?: string): string {
  const lower = (role || '').toLowerCase();
  if (lower === 'bot' || lower === 'official') return 'var(--role-bot)';
  if (lower === 'admin') return 'var(--role-admin)';
  if (lower === 'developer' || lower === 'dev') return 'var(--role-developer)';
  if (lower === 'moderator' || lower === 'mod') return 'var(--role-moderator)';
  return 'var(--teal)';
}

export function ProfilePopover() {
  const {
    account,
    client,
    catalogue,
    equippedBadge,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    profilePopover,
    setProfilePopover,
    setRoute,
    refreshFriends,
    refreshDmsAndGroups,
    refreshRewards,
  } = useApp();
  const voice = useVoice();

  const [card, setCard] = useState<PlayerCardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'remove' | 'block' | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickMsg, setQuickMsg] = useState('');

  const isBotPopover = Boolean(
    profilePopover &&
      (profilePopover.accountId === 'pakka' ||
        (profilePopover.role || '').toLowerCase() === 'bot' ||
        (profilePopover.fallbackHandle || '').trim().toLowerCase() === 'pakka'),
  );

  useEffect(() => {
    if (!profilePopover) {
      setCard(null);
      setError(null);
      setConfirmAction(null);
      setMoreOpen(false);
      setQuickMsg('');
      return;
    }
    if (isBotPopover) {
      setCard({ account_id: 'pakka', handle: 'Pakka', relationship: 'official', recent: [] });
      setLoading(false);
      setError(null);
      setConfirmAction(null);
      setMoreOpen(false);
      setQuickMsg('');
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    setConfirmAction(null);
    setMoreOpen(false);
    setQuickMsg('');
    if (profilePopover.accountId === account?.account_id) {
      void refreshRewards();
    }
    client
      .getPlayerCard(profilePopover.accountId)
      .then((res) => {
        if (alive) setCard(res);
      })
      .catch((err: any) => {
        if (alive) setError(err?.message || 'Could not load player profile');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [account?.account_id, client, isBotPopover, profilePopover, refreshRewards]);

  const catalogueByName = useMemo(() => {
    const map = new Map<string, (typeof catalogue)[number]>();
    for (const item of catalogue) {
      map.set(normalizeTitleKey(item.name), item);
    }
    return map;
  }, [catalogue]);

  const derivedRelationship = useMemo(() => {
    if (!profilePopover) return 'none';
    if (isBotPopover) return 'official';
    if (card?.relationship) return card.relationship;
    const id = profilePopover.accountId;
    if (account?.account_id === id) return 'self';
    if (blocked.some((b) => b.account_id === id)) return 'blocked';
    if (friends.some((f) => f.account_id === id)) return 'friends';
    if (incomingRequests.some((f) => f.account_id === id)) return 'incoming';
    if (outgoingRequests.some((f) => f.account_id === id)) return 'outgoing';
    return 'none';
  }, [account?.account_id, blocked, card?.relationship, friends, incomingRequests, isBotPopover, outgoingRequests, profilePopover]);

  if (!profilePopover) return null;

  const accountId = profilePopover.accountId;
  const handle = card?.handle || profilePopover.fallbackHandle || accountId;
  const avatarUrl = card?.avatar_url ?? profilePopover.fallbackAvatarUrl;
  const isSelf = derivedRelationship === 'self';
  const isOfficial = derivedRelationship === 'official';
  const displayName = isOfficial ? 'Pakka' : handle;
  const atHandle = isOfficial ? 'pakka' : handle.replace(/^@+/, '');
  const isFriend = derivedRelationship === 'friends';
  const isPrivateProfile = !isSelf && !isOfficial && !isFriend && derivedRelationship !== 'blocked';
  const recentGames = (card?.recent ?? []).slice(0, 4);
  const activeGame = profilePopover.game;
  const activeCat = activeGame ? catalogueByName.get(normalizeTitleKey(activeGame)) : undefined;
  const consoleLabel = profilePopover.console || activeCat?.console;
  const isLobby = profilePopover.gameActivity === 'lobby';
  const roleLabel =
    profilePopover.role && profilePopover.role !== 'member' && profilePopover.role !== 'online'
      ? profilePopover.role.charAt(0).toUpperCase() + profilePopover.role.slice(1)
      : null;

  const runAction = async (fn: () => Promise<void>, nextRelationship?: string) => {
    setBusy(true);
    setError(null);
    setMoreOpen(false);
    try {
      await fn();
      await refreshFriends();
      if (nextRelationship) {
        setCard((prev) =>
          prev
            ? { ...prev, relationship: nextRelationship }
            : { account_id: accountId, handle, avatar_url: avatarUrl || undefined, relationship: nextRelationship, recent: [] },
        );
      }
      setConfirmAction(null);
    } catch (err: any) {
      setError(err?.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDm = () => {
    setProfilePopover(null);
    setRoute({ kind: 'dms', peer: accountId });
  };

  const handleQuickSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = quickMsg.trim();
    if (!text) {
      handleOpenDm();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await client.sendDm(accountId, { body: text });
      void refreshDmsAndGroups();
      setQuickMsg('');
      setProfilePopover(null);
      setRoute({ kind: 'dms', peer: accountId });
    } catch (err: any) {
      setError(err?.message || 'Could not send message. Add them as a friend first.');
    } finally {
      setBusy(false);
    }
  };

  const handleVoiceCall = async () => {
    setBusy(true);
    setError(null);
    setMoreOpen(false);
    try {
      const res = await client.startConversationCall({ peer: accountId, start: true });
      await voice.joinRoom(res.room.code, { title: `@${handle}` });
      setProfilePopover(null);
      setRoute({ kind: 'voice' });
    } catch (err: any) {
      setError(err?.message || 'Could not start voice call');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setProfilePopover(null);
      }}
    >
      <div className="profile-card" role="dialog" aria-label={`Player profile for @${atHandle}`}>
        {isPrivateProfile && (
          <div className="profile-card-privacy-strip">
            <Lock size={11} />
            <span>Private Profile</span>
          </div>
        )}

        <div className="profile-card-banner" style={{ background: bannerGradient(profilePopover.role, isOfficial) }}>
          <div className="profile-card-banner-actions">
            {!isSelf && !isOfficial && derivedRelationship === 'none' && (
              <button
                type="button"
                className="profile-banner-btn"
                title="Add friend"
                aria-label="Add friend"
                disabled={busy}
                onClick={() => runAction(() => client.sendFriendRequest(handle, 'handle'), 'outgoing')}
              >
                <UserPlus size={14} />
              </button>
            )}
            {!isSelf && !isOfficial && isFriend && (
              <button
                type="button"
                className="profile-banner-btn"
                title="Start voice call"
                aria-label="Start voice call"
                disabled={busy}
                onClick={() => void handleVoiceCall()}
              >
                <Phone size={14} />
              </button>
            )}
            {!isSelf && !isOfficial && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="profile-banner-btn"
                  title="More actions"
                  aria-label="More actions"
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={14} />
                </button>
                {moreOpen && (
                  <div className="profile-more-menu">
                    {derivedRelationship !== 'blocked' && (
                      <button type="button" className="popover-item" onClick={handleOpenDm}>
                        <MessageSquare size={13} />
                        Open DM
                      </button>
                    )}
                    {isFriend && (
                      <button
                        type="button"
                        className="popover-item"
                        onClick={() => {
                          setMoreOpen(false);
                          setConfirmAction('remove');
                        }}
                      >
                        <UserMinus size={13} />
                        Remove friend
                      </button>
                    )}
                    {derivedRelationship === 'blocked' ? (
                      <button
                        type="button"
                        className="popover-item"
                        onClick={() => runAction(() => client.unblockAccount(accountId), 'none')}
                      >
                        <UserCheck size={13} />
                        Unblock
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="popover-item"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => {
                          setMoreOpen(false);
                          setConfirmAction('block');
                        }}
                      >
                        <Ban size={13} />
                        Block
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              className="profile-banner-btn"
              onClick={() => setProfilePopover(null)}
              aria-label="Close profile"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="profile-card-avatar-row">
          <div className="profile-card-avatar-ring">
            <UserAvatar
              label={displayName}
              url={avatarUrl}
              size={72}
              status={profilePopover.status}
              isPakka={isOfficial}
            />
          </div>

          <div className="profile-card-badges">
            {isOfficial && <PakkaBadge />}
            {isSelf && equippedBadge?.img && (
              <img
                src={client.mediaUrl(equippedBadge.img) ?? ''}
                alt={equippedBadge.name || 'Equipped badge'}
                title={equippedBadge.name || 'Equipped badge'}
                className="profile-card-medal"
              />
            )}
            {roleLabel && (
              <span className="profile-role-pill">
                <span className="profile-role-dot" style={{ background: roleDotColor(profilePopover.role) }} />
                {roleLabel}
              </span>
            )}
          </div>
        </div>

        <div className="profile-card-body">
          <div className="profile-card-identity">
            <h3 className="profile-card-display">{displayName}</h3>
            <div className="profile-card-handle">@{atHandle}</div>
          </div>

          {isOfficial && (
            <div className="profile-card-box">
              <div className="profile-card-box-label">Official Bot</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Automated OpenPak Community assistant for release announcements, tournament alerts, service updates, and moderation support.
              </div>
            </div>
          )}

          {error && (
            <div className="profile-card-error" role="alert">
              {error}
            </div>
          )}

          {!isSelf && !isOfficial && (derivedRelationship === 'incoming' || derivedRelationship === 'outgoing' || derivedRelationship === 'blocked') && (
            <div className="profile-card-rel-actions">
              {derivedRelationship === 'incoming' && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => client.acceptFriendRequest(accountId), 'friends')}
                  >
                    <Check size={13} />
                    Accept friend request
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => client.declineFriendRequest(accountId), 'none')}
                  >
                    Decline
                  </button>
                </>
              )}
              {derivedRelationship === 'outgoing' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => runAction(() => client.declineFriendRequest(accountId), 'none')}
                >
                  <X size={13} />
                  Cancel friend request
                </button>
              )}
              {derivedRelationship === 'blocked' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => runAction(() => client.unblockAccount(accountId), 'none')}
                >
                  <UserCheck size={13} />
                  Unblock @{handle}
                </button>
              )}
            </div>
          )}

          {confirmAction && (
            <div className="profile-card-confirm">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <ShieldAlert size={14} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                <span>
                  {confirmAction === 'remove'
                    ? `Remove @${handle} from your friends list?`
                    : `Block @${handle}? They won't be able to message or call you.`}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" onClick={() => setConfirmAction(null)} disabled={busy}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy}
                  onClick={() =>
                    confirmAction === 'remove'
                      ? runAction(() => client.removeFriend(accountId), 'none')
                      : runAction(() => client.blockAccount(accountId), 'blocked')
                  }
                >
                  {confirmAction === 'remove' ? 'Remove' : 'Block'}
                </button>
              </div>
            </div>
          )}

          {isPrivateProfile && (
            <div className="profile-card-box profile-card-private-note">
              <strong>@{handle}&apos;s</strong> profile is private, so some info is hidden. Add them as a friend to see more.
            </div>
          )}

          {activeGame && (
            <div className="profile-card-box">
              <div className="profile-card-box-label">
                {isLobby ? 'In a Lobby' : 'Playing'}
              </div>
              <div className="profile-playing-row">
                {activeCat?.art_url ? (
                  <img
                    src={client.mediaUrl(activeCat.art_url) ?? activeCat.art_url}
                    alt=""
                    className="profile-playing-art"
                  />
                ) : (
                  <span className="profile-playing-art-fallback">
                    <Gamepad2 size={18} />
                  </span>
                )}
                <div className="profile-playing-info">
                  {activeCat?.verse_url ? (
                    <button
                      type="button"
                      className="profile-playing-title profile-playing-link"
                      onClick={() => {
                        setProfilePopover(null);
                        setRoute({ kind: 'game', gameId: activeCat.id });
                      }}
                    >
                      {activeGame}
                    </button>
                  ) : (
                    <div className="profile-playing-title">{activeGame}</div>
                  )}
                  {consoleLabel && <div className="profile-playing-sub">{consoleLabel}</div>}
                  <div className="profile-playing-live">
                    <Gamepad2 size={12} />
                    <span>{isLobby ? 'Open lobby' : 'Online on OpenPak'}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!activeGame &&
            consoleLabel &&
            ['online', 'away', 'dnd'].includes((profilePopover.status || '').toLowerCase()) && (
              <div className="profile-card-box">
                <div className="profile-card-box-label">Online</div>
                <div className="profile-playing-live">
                  <Gamepad2 size={14} />
                  <span>Online on {consoleLabel}</span>
                </div>
              </div>
            )}

          {(isFriend || isSelf) && (
            <div className="profile-card-box">
              <div className="profile-card-box-label">Recent Games</div>
              {loading ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading activity…</div>
              ) : recentGames.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No recent game activity shared.</div>
              ) : (
                <div className="profile-recent-list">
                  {recentGames.map((entry, idx) => {
                    const cat = catalogueByName.get(normalizeTitleKey(entry.game));
                    return (
                      <div key={`${entry.game}-${idx}`} className="profile-recent-row">
                        {cat?.art_url ? (
                          <img
                            src={client.mediaUrl(cat.art_url) ?? cat.art_url}
                            alt=""
                            className="profile-recent-art"
                          />
                        ) : (
                          <span className="profile-recent-art-fallback">
                            <Gamepad2 size={12} />
                          </span>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="truncate" style={{ fontSize: 12.5, fontWeight: 550 }}>{entry.game}</div>
                          {entry.network && (
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                              {entry.network}
                            </div>
                          )}
                        </div>
                        <span className="badge" style={{ flexShrink: 0, fontSize: 10.5 }}>
                          <Clock size={10} />
                          {formatPlaytime(entry.minutes)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {!isSelf && !isOfficial && derivedRelationship !== 'blocked' && (
            <form className="profile-quick-msg" onSubmit={(e) => void handleQuickSend(e)}>
              <input
                type="text"
                className="profile-quick-input"
                placeholder={`Message @${handle}`}
                value={quickMsg}
                disabled={busy}
                onChange={(e) => setQuickMsg(e.target.value)}
              />
              <button
                type="submit"
                className="icon-btn"
                title={quickMsg.trim() ? `Send to @${handle}` : `Open DM with @${handle}`}
                aria-label={quickMsg.trim() ? `Send to @${handle}` : `Open DM with @${handle}`}
                disabled={busy}
              >
                <Send size={13} />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
