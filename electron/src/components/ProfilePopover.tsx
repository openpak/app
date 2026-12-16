import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Gamepad2,
  MessageSquare,
  Phone,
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

export function ProfilePopover() {
  const {
    account,
    client,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    profilePopover,
    setProfilePopover,
    setRoute,
    refreshFriends,
  } = useApp();
  const voice = useVoice();

  const [card, setCard] = useState<PlayerCardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'remove' | 'block' | null>(null);

  useEffect(() => {
    if (!profilePopover) {
      setCard(null);
      setError(null);
      setConfirmAction(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    setConfirmAction(null);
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
  }, [client, profilePopover]);

  const derivedRelationship = useMemo(() => {
    if (!profilePopover) return 'none';
    if (card?.relationship) return card.relationship;
    const id = profilePopover.accountId;
    if (account?.account_id === id) return 'self';
    if (blocked.some((b) => b.account_id === id)) return 'blocked';
    if (friends.some((f) => f.account_id === id)) return 'friends';
    if (incomingRequests.some((f) => f.account_id === id)) return 'incoming';
    if (outgoingRequests.some((f) => f.account_id === id)) return 'outgoing';
    return 'none';
  }, [account?.account_id, blocked, card?.relationship, friends, incomingRequests, outgoingRequests, profilePopover]);

  if (!profilePopover) return null;

  const accountId = profilePopover.accountId;
  const handle = card?.handle || profilePopover.fallbackHandle || accountId;
  const avatarUrl = card?.avatar_url ?? profilePopover.fallbackAvatarUrl;
  const isSelf = derivedRelationship === 'self';
  const isOfficial = derivedRelationship === 'official';
  const recentGames = (card?.recent ?? []).slice(0, 5);

  const runAction = async (fn: () => Promise<void>, nextRelationship?: string) => {
    setBusy(true);
    setError(null);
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

  const handleMessage = () => {
    setProfilePopover(null);
    setRoute({ kind: 'dms', peer: accountId });
  };

  const handleVoiceCall = async () => {
    setBusy(true);
    setError(null);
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
      <div className="modal-dialog" role="dialog" aria-label={`Player profile for @${handle}`} style={{ width: 'min(420px, 100%)' }}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <UserAvatar
              label={handle}
              url={avatarUrl}
              size={40}
              status={profilePopover.status}
              isPakka={isOfficial}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>@{handle}</h3>
                {isOfficial && <PakkaBadge />}
                {profilePopover.role && profilePopover.role !== 'member' && (
                  <span className="badge" style={{ textTransform: 'capitalize' }}>
                    {profilePopover.role}
                  </span>
                )}
              </div>
              {profilePopover.game && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Gamepad2 size={12} />
                  <span>Playing {profilePopover.game}</span>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setProfilePopover(null)}
            aria-label="Close profile"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {error && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {!isSelf && !isOfficial && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {derivedRelationship !== 'blocked' && (
                <>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleMessage} disabled={busy}>
                    <MessageSquare size={13} />
                    Message
                  </button>
                  <button type="button" className="btn btn-sm" onClick={handleVoiceCall} disabled={busy}>
                    <Phone size={13} />
                    Voice call
                  </button>
                </>
              )}

              {derivedRelationship === 'none' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => runAction(() => client.sendFriendRequest(handle, 'handle'), 'outgoing')}
                >
                  <UserPlus size={13} />
                  Add friend
                </button>
              )}

              {derivedRelationship === 'incoming' && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => client.acceptFriendRequest(accountId), 'friends')}
                  >
                    <Check size={13} />
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => client.declineFriendRequest(accountId), 'none')}
                  >
                    <X size={13} />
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
                  Cancel request
                </button>
              )}

              {derivedRelationship === 'friends' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => setConfirmAction('remove')}
                >
                  <UserMinus size={13} />
                  Remove friend
                </button>
              )}

              {derivedRelationship === 'blocked' ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => runAction(() => client.unblockAccount(accountId), 'none')}
                >
                  <UserCheck size={13} />
                  Unblock
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy}
                  onClick={() => setConfirmAction('block')}
                >
                  <Ban size={13} />
                  Block
                </button>
              )}
            </div>
          )}

          {confirmAction && (
            <div
              className="surface-card"
              style={{
                borderColor: 'rgb(248 113 113 / 35%)',
                background: 'var(--danger-soft)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-primary)' }}>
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
                  {confirmAction === 'remove' ? 'Confirm remove' : 'Confirm block'}
                </button>
              </div>
            </div>
          )}

          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-faint)',
                marginBottom: 6,
              }}
            >
              Recent games
            </div>
            {loading ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '6px 0' }}>Loading activity...</div>
            ) : recentGames.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '6px 0' }}>
                No recent game activity shared.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {recentGames.map((entry, idx) => (
                  <div
                    key={`${entry.game}-${idx}`}
                    className="surface-card"
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {entry.game}
                      </div>
                      {entry.network && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          {entry.network}
                        </div>
                      )}
                    </div>
                    <span className="badge" style={{ flexShrink: 0 }}>
                      <Clock size={11} />
                      {formatPlaytime(entry.minutes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
