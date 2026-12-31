import { useInterfaceText } from '../i18n/interfaceText';
import { embeddedStaff } from '../state/staffHandoff';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Clock,
  Copy,
  Gamepad2,
  Lock,
  MessageSquare,
  MessageSquareOff,
  MoreHorizontal,
  Phone,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import type { PlayerCardData } from '../api/types';
import { isPakkaAuthor, PAKKA_OFFICIAL_HANDLE, PAKKA_OFFICIAL_ID, PakkaBadge, UserAvatar } from './BrandIcons';

function formatPlaytime(minutes: number): string {
  if (!minutes || minutes < 1) return '<1m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatStaffDate(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatStaffDateTime(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatModActionVerb(action: string, hours?: number): string {
  switch (action) {
    case 'warn':
      return 'Warned';
    case 'restrict':
      return hours && hours > 0 ? `Muted (${hours}h)` : 'Muted';
    case 'restore':
      return 'Mute lifted';
    case 'ban':
      return 'Account banned';
    case 'unban':
      return 'Account unbanned';
    default:
      return action;
  }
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
  const ui = useInterfaceText();
  const {
    account,
    client,
    catalogue,
    equippedBadge,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    roles,
    profilePopover,
    setProfilePopover,
    setRoute,
    refreshFriends,
    refreshDmsAndGroups,
    refreshRewards,
    refreshCommunity,
  } = useApp();
  const voice = useVoice();

  const viewerIsStaff = embeddedStaff() && (roles.includes('admin') || roles.includes('moderator'));

  const [card, setCard] = useState<PlayerCardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staffNotice, setStaffNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'remove' | 'block' | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickMsg, setQuickMsg] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [modMode, setModMode] = useState<'warn' | 'restrict' | 'restore' | 'ban' | 'unban' | null>(null);
  const [modReason, setModReason] = useState('');
  const [modHours, setModHours] = useState<number>(24);

  const isBotPopover = Boolean(
    profilePopover &&
      (isPakkaAuthor(
        profilePopover.accountId,
        profilePopover.fallbackHandle,
        (profilePopover.role || '').toLowerCase() === 'bot',
      ) ||
        friends.some((f) => f.account_id === profilePopover.accountId && f.is_official)),
  );

  useEffect(() => {
    if (!profilePopover) {
      setCard(null);
      setError(null);
      setStaffNotice(null);
      setConfirmAction(null);
      setMoreOpen(false);
      setQuickMsg('');
      setCopiedId(false);
      setModMode(null);
      setModReason('');
      setModHours(24);
      return;
    }
    if (isBotPopover) {
      setCard({ account_id: PAKKA_OFFICIAL_ID, handle: PAKKA_OFFICIAL_HANDLE, relationship: 'official', recent: [] });
      setLoading(false);
      setError(null);
      setStaffNotice(null);
      setConfirmAction(null);
      setMoreOpen(false);
      setQuickMsg('');
      setModMode(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    setStaffNotice(null);
    setConfirmAction(null);
    setMoreOpen(false);
    setQuickMsg('');
    setCopiedId(false);
    setModMode(null);
    setModReason('');
    if (profilePopover.accountId === account?.account_id) {
      void refreshRewards();
    }
    client
      .getPlayerCard(profilePopover.accountId, { staffView: viewerIsStaff })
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
  }, [account?.account_id, client, isBotPopover, profilePopover, refreshRewards, viewerIsStaff]);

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

  const isSelf = derivedRelationship === 'self';
  const isOfficial = derivedRelationship === 'official';
  const accountId = isOfficial ? PAKKA_OFFICIAL_ID : profilePopover.accountId;
  const handle = card?.handle || profilePopover.fallbackHandle || accountId;
  const avatarUrl = card?.avatar_url ?? profilePopover.fallbackAvatarUrl;
  const staff = viewerIsStaff && !isOfficial ? card?.staff : undefined;
  const hasStaffView = Boolean(staff);
  const displayName = isOfficial ? 'Pakka' : staff?.display_name?.trim() || handle;
  const atHandle = isOfficial ? PAKKA_OFFICIAL_HANDLE : handle.replace(/^@+/, '');
  const isFriend = derivedRelationship === 'friends';
  const isPrivateProfile = !isSelf && !isOfficial && !hasStaffView && !isFriend && derivedRelationship !== 'blocked';
  const recentGames = (card?.recent ?? []).slice(0, hasStaffView ? 6 : 4);
  const activeGame = profilePopover.game || staff?.presence?.game;
  const activeCat = activeGame ? catalogueByName.get(normalizeTitleKey(activeGame)) : undefined;
  const consoleLabel = profilePopover.console || staff?.presence?.console || activeCat?.console;
  const effectivePresenceStatus =
    profilePopover.status && profilePopover.status !== 'offline'
      ? profilePopover.status
      : staff?.presence?.online
        ? staff.presence.status || 'online'
        : profilePopover.status;
  const isLobby = profilePopover.gameActivity === 'lobby';
  const rawRole = staff?.role && staff.role !== 'member' ? staff.role : profilePopover.role;
  const roleLabel =
    rawRole && rawRole !== 'member' && rawRole !== 'online'
      ? rawRole.charAt(0).toUpperCase() + rawRole.slice(1)
      : null;

  const staffPerms = staff?.permissions;
  const canShowModerationBox = Boolean(
    staff &&
      staffPerms &&
      (staffPerms.can_warn ||
        staffPerms.can_restrict ||
        staffPerms.can_restore_chat ||
        staffPerms.can_ban ||
        staffPerms.can_unban ||
        staffPerms.can_manage_roles),
  );
  const staffRolesList = staff?.roles ?? staff?.community?.roles ?? [];
  const staffStatusKind =
    staff?.status === 'banned' ? 'is-banned' : staff?.community?.restricted ? 'is-muted' : 'is-active';
  const staffStatusText =
    staff?.status === 'banned'
      ? 'Banned'
      : staff?.community?.restricted
        ? 'Muted'
        : staff?.status
          ? staff.status.charAt(0).toUpperCase() + staff.status.slice(1)
          : 'Active';
  const modActions = staff?.community?.recent_actions ?? [];

  const handleCopyAccountId = () => {
    try {
      void navigator.clipboard?.writeText(accountId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be blocked in tests
    }
  };

  const handleModSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!modMode) return;
    const reason = modReason.trim();
    if ((modMode === 'ban' || modMode === 'unban' || modMode === 'warn') && !reason) {
      setError(ui("ui.Please enter a moderation reason."));
      return;
    }
    setBusy(true);
    setError(null);
    setStaffNotice(null);
    try {
      const updated = await client.moderatePlayer(accountId, {
        action: modMode,
        reason,
        hours: modMode === 'restrict' ? modHours : undefined,
      });
      setCard(updated);
      setStaffNotice(`${formatModActionVerb(modMode, modMode === 'restrict' ? modHours : undefined)} applied to @${atHandle}.`);
      setModMode(null);
      setModReason('');
      void refreshCommunity();
    } catch (err: any) {
      setError(err?.message || 'Moderation action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleToggle = async (role: 'moderator' | 'developer') => {
    const currentlyHas = staffRolesList.includes(role);
    const action = currentlyHas ? 'revoke' : 'grant';
    setBusy(true);
    setError(null);
    setStaffNotice(null);
    try {
      await client.community({ action, target: accountId, role });
      const updated = await client.getPlayerCard(accountId, { staffView: true });
      setCard(updated);
      setStaffNotice(`${action === 'grant' ? 'Granted' : 'Revoked'} ${role} role for @${atHandle}.`);
      void refreshCommunity();
    } catch (err: any) {
      setError(err?.message || 'Role update failed');
    } finally {
      setBusy(false);
    }
  };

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
      <div
        className={`profile-card${hasStaffView ? ' has-staff-view' : ''}`}
        role="dialog"
        aria-label={`Player profile for @${atHandle}`}
      >
        {hasStaffView && staff ? (
          <div className="profile-card-privacy-strip is-staff">
            <span className="profile-staff-strip-badge">
              <ShieldCheck size={12} />
              <span>{staff.viewer_role === 'admin' ? ui("ui.Admin View") : ui("ui.Moderator View")}</span>
            </span>
            <span className={`profile-staff-status ${staffStatusKind}`}>{staffStatusText}</span>
          </div>
        ) : isPrivateProfile ? (
          <div className="profile-card-privacy-strip">
            <Lock size={11} />
            <span>{ui("ui.Private Profile")}</span>
          </div>
        ) : null}

        <div className="profile-card-banner" style={{ background: bannerGradient(rawRole, isOfficial) }}>
          <div className="profile-card-banner-actions">
            {!isSelf && !isOfficial && derivedRelationship === 'none' && (
              <button
                type="button"
                className="profile-banner-btn"
                title={ui("ui.Add friend")}
                aria-label={ui("ui.Add friend")}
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
                title={ui("ui.Start voice call")}
                aria-label={ui("ui.Start voice call")}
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
                  title={ui("ui.More actions")}
                  aria-label={ui("ui.More actions")}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={14} />
                </button>
                {moreOpen && (
                  <div className="profile-more-menu">
                    {derivedRelationship !== 'blocked' && (
                      <button type="button" className="popover-item" onClick={handleOpenDm}>
                        <MessageSquare size={13} />
                        {ui("ui.Open DM")}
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
                        {ui("ui.Remove friend")}
                      </button>
                    )}
                    {derivedRelationship === 'blocked' ? (
                      <button
                        type="button"
                        className="popover-item"
                        onClick={() => runAction(() => client.unblockAccount(accountId), 'none')}
                      >
                        <UserCheck size={13} />
                        {ui("ui.Unblock")}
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
                        {ui("ui.Block")}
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
              aria-label={ui("ui.Close profile")}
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
              status={effectivePresenceStatus}
              isPakka={isOfficial}
            />
          </div>

          <div className="profile-card-badges">
            {isOfficial && <PakkaBadge />}
            {isSelf && equippedBadge?.img && (
              <img
                src={client.mediaUrl(equippedBadge.img) ?? ''}
                alt={equippedBadge.name || ui("ui.Equipped badge")}
                title={equippedBadge.name || ui("ui.Equipped badge")}
                className="profile-card-medal"
              />
            )}
            {roleLabel && (
              <span className="profile-role-pill">
                <span className="profile-role-dot" style={{ background: roleDotColor(rawRole) }} />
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
              <div className="profile-card-box-label">{ui("ui.Official Bot")}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {ui("ui.Automated OpenPak Community assistant for release announcements, tournament alerts, service updates, and moderation support.")}
              </div>
            </div>
          )}

          {error && (
            <div className="profile-card-error" role="alert">
              {error}
            </div>
          )}

          {staffNotice && (
            <div className="profile-staff-notice" role="status">
              {staffNotice}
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
                    {ui("ui.Accept friend request")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => client.declineFriendRequest(accountId), 'none')}
                  >
                    {ui("ui.Decline")}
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
                  {ui("ui.Cancel friend request")}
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
                  {ui("ui.Unblock @")}{handle}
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
                  {ui("ui.Cancel")}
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
                  {confirmAction === 'remove' ? ui("ui.Remove") : ui("ui.Block")}
                </button>
              </div>
            </div>
          )}

          {isPrivateProfile && (
            <div className="profile-card-box profile-card-private-note">
              <strong>@{handle}&apos;s</strong> {ui("ui.profile is private, so some info is hidden. Add them as a friend to see more.")}
            </div>
          )}

          {activeGame && (
            <div className="profile-card-box">
              <div className="profile-card-box-label">
                {isLobby ? ui("ui.In a Lobby") : ui("ui.Playing")}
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
                    <span>{isLobby ? ui("ui.Open lobby") : ui("ui.Online on OpenPak")}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!activeGame &&
            consoleLabel &&
            ['online', 'away', 'dnd'].includes((effectivePresenceStatus || '').toLowerCase()) && (
              <div className="profile-card-box">
                <div className="profile-card-box-label">{ui("ui.Online")}</div>
                <div className="profile-playing-live">
                  <Gamepad2 size={14} />
                  <span>{ui("ui.Online on")} {consoleLabel}</span>
                </div>
              </div>
            )}

          {(isFriend || isSelf || hasStaffView) && (
            <div className="profile-card-box">
              <div className="profile-staff-box-head">
                <div className="profile-card-box-label">{ui("ui.Recent Games")}</div>
                {hasStaffView && typeof staff?.total_playtime_minutes === 'number' && staff.total_playtime_minutes > 0 && (
                  <span className="badge" style={{ fontSize: 10 }}>
                    {ui("ui.Total")} {formatPlaytime(staff.total_playtime_minutes)}
                  </span>
                )}
              </div>
              {loading ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Loading activity…")}</div>
              ) : recentGames.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.No recent game activity shared.")}</div>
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

          {hasStaffView && staff && (
            <div className="profile-card-box" data-testid="staff-account-info">
              <div className="profile-staff-box-head">
                <div className="profile-card-box-label">{ui("ui.Account Info (Staff)")}</div>
                <button
                  type="button"
                  className="profile-staff-copy-id"
                  onClick={handleCopyAccountId}
                  title={ui("ui.Copy full account ID")}
                >
                  <Copy size={10} />
                  <span>{copiedId ? ui("ui.Copied ID") : accountId.length > 18 ? `${accountId.slice(0, 14)}…` : accountId}</span>
                </button>
              </div>

              <div className="profile-staff-grid">
                <div className="profile-staff-field is-full">
                  <span className="profile-staff-label">{ui("ui.Email & Security")}</span>
                  <span className="profile-staff-val">
                    <span>{staff.email || '—'}</span>
                    <span className={`profile-staff-pill ${staff.email_verified ? 'is-ok' : 'is-warn'}`}>
                      {staff.email_verified ? ui("ui.Verified") : ui("ui.Unverified")}
                    </span>
                    <span className={`profile-staff-pill ${staff.two_factor_enabled ? 'is-ok' : ''}`}>
                      {staff.two_factor_enabled ? '2FA On' : '2FA Off'}
                    </span>
                  </span>
                </div>

                {staff.country && (
                  <div className="profile-staff-field">
                    <span className="profile-staff-label">{ui("ui.Country")}</span>
                    <span className="profile-staff-val">{staff.country}</span>
                  </div>
                )}

                {staff.created_at && (
                  <div className="profile-staff-field">
                    <span className="profile-staff-label">{ui("ui.Joined")}</span>
                    <span className="profile-staff-val">{formatStaffDate(staff.created_at)}</span>
                  </div>
                )}

                {staff.presence && (
                  <div className="profile-staff-field is-full">
                    <span className="profile-staff-label">{ui("ui.Live Visibility")}</span>
                    <span className="profile-staff-val">
                      <span className="profile-staff-pill">{ui("ui.Mode:")} {staff.presence.mode || staff.presence.status || 'offline'}</span>
                      {staff.presence.audience && (
                        <span className="profile-staff-pill">{ui("ui.Audience:")} {staff.presence.audience}</span>
                      )}
                      {staff.presence.console && <span className="profile-staff-pill">{staff.presence.console}</span>}
                    </span>
                  </div>
                )}

                {staff.rewards && (
                  <div className="profile-staff-field is-full">
                    <span className="profile-staff-label">{ui("ui.Rewards")}</span>
                    <span className="profile-staff-val">
                      <span>{staff.rewards.balance ?? 0} {ui("ui.pts")}</span>
                      <span>· {staff.rewards.badge_count ?? 0} {ui("ui.badges")}</span>
                      <span>· {staff.rewards.redemptions_count ?? 0} {ui("ui.items")}</span>
                      {staff.rewards.frozen && <span className="profile-staff-pill is-warn">{ui("ui.Frozen")}</span>}
                    </span>
                  </div>
                )}

                {staff.linked_platforms && staff.linked_platforms.length > 0 && (
                  <div className="profile-staff-field is-full">
                    <span className="profile-staff-label">{ui("ui.Linked Consoles")}</span>
                    <span className="profile-staff-val">
                      {staff.linked_platforms.map((lp, idx) => (
                        <span key={`${lp.namespace}-${lp.link_id}-${idx}`} className="profile-staff-pill">
                          {lp.namespace.toUpperCase()}
                          {lp.public_code ? ` · ${lp.public_code}` : lp.unit ? ` · ${lp.unit}` : ''}
                        </span>
                      ))}
                    </span>
                  </div>
                )}

                {(staff.motto || staff.bio) && (
                  <div className="profile-staff-field is-full">
                    <span className="profile-staff-label">{ui("ui.Bio & Motto")}</span>
                    <span className="profile-staff-val" style={{ color: 'var(--text-secondary)' }}>
                      {staff.motto ? `“${staff.motto}” ` : ''}
                      {staff.bio || ''}
                    </span>
                  </div>
                )}

                {staff.ban_reason && (
                  <div className="profile-staff-field is-full">
                    <span className="profile-staff-label">{ui("ui.Ban Reason")}</span>
                    <span className="profile-staff-val" style={{ color: 'var(--danger)' }}>
                      {staff.ban_reason}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {canShowModerationBox && staff && staffPerms && (
            <div className="profile-card-box" data-testid="staff-moderation-box">
              <div className="profile-staff-box-head">
                <div className="profile-card-box-label">{ui("ui.Moderation")}</div>
                {typeof staff.community?.warnings_count === 'number' && staff.community.warnings_count > 0 && (
                  <span className="profile-staff-pill is-warn">
                    {staff.community.warnings_count} {ui("ui.warning")}{staff.community.warnings_count === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <div className="profile-staff-actions">
                {staffPerms.can_warn && (
                  <button
                    type="button"
                    className={`btn btn-sm ${modMode === 'warn' ? 'btn-primary' : ''}`}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModMode(modMode === 'warn' ? null : 'warn');
                    }}
                  >
                    <AlertTriangle size={12} />
                    {ui("ui.Warn")}
                  </button>
                )}
                {staffPerms.can_restrict && (
                  <button
                    type="button"
                    className={`btn btn-sm ${modMode === 'restrict' ? 'btn-primary' : ''}`}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModMode(modMode === 'restrict' ? null : 'restrict');
                    }}
                  >
                    <MessageSquareOff size={12} />
                    {ui("ui.Mute")}
                  </button>
                )}
                {staffPerms.can_restore_chat && (
                  <button
                    type="button"
                    className={`btn btn-sm ${modMode === 'restore' ? 'btn-primary' : ''}`}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModMode(modMode === 'restore' ? null : 'restore');
                    }}
                  >
                    <Check size={12} />
                    {ui("ui.Lift Mute")}
                  </button>
                )}
                {staffPerms.can_ban && (
                  <button
                    type="button"
                    className={`btn btn-danger btn-sm`}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModMode(modMode === 'ban' ? null : 'ban');
                    }}
                  >
                    <Ban size={12} />
                    {ui("ui.Ban")}
                  </button>
                )}
                {staffPerms.can_unban && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModMode(modMode === 'unban' ? null : 'unban');
                    }}
                  >
                    <UserCheck size={12} />
                    {ui("ui.Unban")}
                  </button>
                )}
              </div>

              {modMode && (
                <form className="profile-staff-form" onSubmit={(e) => void handleModSubmit(e)}>
                  <div className="profile-staff-form-row">
                    <span className="profile-staff-label" style={{ flex: 1 }}>
                      {formatModActionVerb(modMode, modMode === 'restrict' ? modHours : undefined)}
                    </span>
                    {modMode === 'restrict' && (
                      <select
                        className="input"
                        style={{ width: 'auto', padding: '4px 8px', fontSize: 11.5 }}
                        aria-label={ui("ui.Mute duration")}
                        value={modHours}
                        onChange={(e) => setModHours(Number(e.target.value))}
                      >
                        <option value={1}>{ui("ui.1 hour")}</option>
                        <option value={24}>{ui("ui.24 hours")}</option>
                        <option value={168}>{ui("ui.7 days")}</option>
                        <option value={720}>{ui("ui.30 days")}</option>
                      </select>
                    )}
                  </div>
                  <input
                    type="text"
                    className="input"
                    placeholder={ui("ui.Reason (required for warn/ban/unban)…")}
                    aria-label={ui("ui.Moderation reason")}
                    value={modReason}
                    disabled={busy}
                    onChange={(e) => setModReason(e.target.value)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setModMode(null)}>
                      {ui("ui.Cancel")}
                    </button>
                    <button
                      type="submit"
                      className={`btn btn-sm ${modMode === 'ban' ? 'btn-danger' : 'btn-primary'}`}
                      disabled={busy}
                    >
                      {ui("ui.Confirm")} {modMode === 'restore' ? ui("ui.Lift Mute") : modMode.charAt(0).toUpperCase() + modMode.slice(1)}
                    </button>
                  </div>
                </form>
              )}

              {staffPerms.can_manage_roles && (
                <div className="profile-staff-roles">
                  <span className="profile-staff-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Shield size={11} />
                    {ui("ui.Roles")}
                  </span>
                  <div className="profile-staff-actions">
                    {(['moderator', 'developer'] as const).map((r) => {
                      const active = staffRolesList.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                          disabled={busy}
                          onClick={() => void handleRoleToggle(r)}
                        >
                          {active ? `Revoke ${r}` : `Grant ${r}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {hasStaffView && staff && (staff.community?.restricted || modActions.length > 0) && (
            <div className="profile-card-box" data-testid="staff-history-box">
              <div className="profile-card-box-label">{ui("ui.Moderation History")}</div>
              {staff.community?.restricted && (
                <div className="profile-staff-pill is-warn" style={{ alignSelf: 'flex-start' }}>
                  {ui("ui.Currently muted")}
                  {staff.community.muted_until ? ` until ${formatStaffDateTime(staff.community.muted_until)}` : ''}
                  {staff.community.muted_reason ? ` · ${staff.community.muted_reason}` : ''}
                </div>
              )}
              <div className="profile-staff-history">
                {modActions.slice(0, 6).map((act, idx) => (
                  <div key={`${act.at}-${act.action}-${idx}`} className="profile-staff-history-item">
                    <div className="profile-staff-history-top">
                      <span>{formatModActionVerb(act.action, act.hours)}</span>
                      <span className="profile-staff-history-meta">{formatStaffDateTime(act.at)}</span>
                    </div>
                    {act.reason && <div style={{ color: 'var(--text-secondary)' }}>{act.reason}</div>}
                  </div>
                ))}
              </div>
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
