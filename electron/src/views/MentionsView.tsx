import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion, visibleMention } from '../state/mobileCompanion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AtSign,
  Check,
  CheckCheck,
  Eye,
  Gamepad2,
  Hash,
  Megaphone,
  MessageSquare,
  RefreshCw,
  ScrollText,
  Users,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { SectionTabs } from '../components/IonUI';
import { isPakkaAuthor, PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { FormattedText } from '../components/RichMessage';
import type { MentionItem } from '../api/types';
import {
  buildGameMentionIndex,
  formatMentionTargetLabel,
  resolveMentionDestination,
} from '../utils/mentions';
import './messaging.css';

function formatRelativeTime(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatHandle(raw?: string): string {
  const clean = (raw || '').trim().replace(/^@+/, '');
  return clean ? `@${clean}` : '@member';
}

export function MentionsView() {
  const ui = useInterfaceText();
  const {
    client,
    catalogue,
    members,
    friends,
    isStaff,
    setRoute,
    setProfilePopover,
    refreshMentions,
    subscribeLive,
    t,
  } = useApp();

  const gameIndex = useMemo(() => buildGameMentionIndex(catalogue), [catalogue]);

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<MentionItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyMark, setBusyMark] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(() => new Set());

  const loadMentions = useCallback(
    async (opts: { offset?: number; append?: boolean } = {}) => {
      if (opts.append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.getMentions({
          offset: opts.offset,
          unread: filter === 'unread',
          private: true,
        });
        const fetched = Array.isArray(res?.mentions) ? res.mentions.filter(visibleMention) : [];
        setItems((prev) => {
          if (!opts.append) return fetched;
          const seen = new Set(prev.map((m) => m.post));
          return [...prev, ...fetched.filter((m) => !seen.has(m.post))];
        });
        setHasMore(Boolean(res?.more));
      } catch (err: any) {
        setError(err?.message || 'Could not load mentions.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [client, filter],
  );

  useEffect(() => {
    void loadMentions();
  }, [loadMentions]);

  useEffect(() => {
    return subscribeLive((ev) => {
      if (ev.kind === 'mentions') {
        void loadMentions();
      }
    });
  }, [loadMentions, subscribeLive]);

  const unreadOnPage = useMemo(() => items.filter((m) => !m.seen), [items]);

  const markRead = async (postIds: string[]) => {
    if (postIds.length === 0 || busyMark) return;
    setBusyMark(true);
    try {
      await client.markMentionsRead(postIds);
      setItems((prev) =>
        filter === 'unread'
          ? prev.filter((m) => !postIds.includes(m.post))
          : prev.map((m) => (postIds.includes(m.post) ? { ...m, seen: true } : m)),
      );
      await refreshMentions();
    } catch (err: any) {
      setError(err?.message || 'Could not update read status.');
    } finally {
      setBusyMark(false);
    }
  };

  const resolveDestination = (m: MentionItem) => {
    const dest = resolveMentionDestination(m, catalogue, isStaff);
    const icon =
      dest.kind === 'dm' ? (
        <MessageSquare size={11} />
      ) : dest.kind === 'group' ? (
        <Users size={11} />
      ) : dest.kind === 'game' ? (
        <Gamepad2 size={11} />
      ) : dest.kind === 'updates' ? (
        <Megaphone size={11} />
      ) : dest.kind === 'rules' ? (
        <ScrollText size={11} />
      ) : (
        <Hash size={11} />
      );
    return {
      label: dest.label,
      icon,
      navigate: () => setRoute(dest.route),
    };
  };

  const openAuthorProfile = (handle: string) => {
    const clean = handle.replace(/^@+/, '').toLowerCase();
    const matchedFriend = friends.find((f) => (f.handle || '').toLowerCase() === clean);
    const matchedMember = members.find((m) => m.handle.toLowerCase() === clean);
    const accountId = matchedFriend?.account_id || matchedMember?.account_id || clean;
    setProfilePopover({
      accountId,
      fallbackHandle: handle.replace(/^@+/, ''),
      fallbackAvatarUrl: matchedFriend?.avatar_url || matchedMember?.avatar_url || null,
      role: matchedMember?.role,
      status: matchedMember?.status || matchedFriend?.status,
      game: matchedMember?.game || matchedFriend?.title_name,
    });
  };

  return (
    <section className="msg-page" aria-label={ui("ui.Mentions inbox")}>
      <div className="msg-toolbar">
        <SectionTabs
          placement="top"
          block
          ariaLabel="Mentions filter"
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'all', label: t('mentions.all') },
            { value: 'unread', label: t('mentions.unread'), badge: unreadOnPage.length > 0 ? unreadOnPage.length : undefined, badgeTone: 'accent' },
          ]}
        />

        <div className="msg-toolbar-spacer" />

        <button
          type="button"
          className="btn btn-sm"
          disabled={unreadOnPage.length === 0 || busyMark}
          onClick={() => void markRead(unreadOnPage.map((m) => m.post))}
        >
          <CheckCheck size={14} />
          {ui("ui.Mark page read")}
        </button>

        <button
          type="button"
          className="icon-btn"
          title={ui("ui.Refresh mentions")}
          aria-label={ui("ui.Refresh mentions")}
          disabled={loading}
          onClick={() => void loadMentions()}
        >
          <RefreshCw size={14} className={loading ? 'msg-spin' : ''} />
        </button>
      </div>

      {error && (
        <div className="msg-inline-banner is-error">
          <span className="msg-inline-banner-text">{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void loadMentions()}>
            {ui("ui.Retry")}
          </button>
        </div>
      )}

      <div className="view-scroll">
        {loading && items.length === 0 ? (
          <div className="empty-state">
            <RefreshCw size={18} className="msg-spin" />
            <p>{ui("ui.Loading mentions…")}</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <AtSign size={22} />
            <strong>{filter === 'unread' ? ui("ui.All caught up") : ui("ui.No mentions yet")}</strong>
            <p>
              {filter === 'unread'
                ? ui("ui.You have no unread @handle mentions.")
                : mobileCompanion() ? ui("ui.Mentions in messages and groups appear here.") : ui("ui.When someone mentions your @handle in a DM, group, channel, or OpenVerse community, it appears here.")}
            </p>
          </div>
        ) : (
          <div className="msg-mentions-list">
            {items.map((item) => {
              const dest = resolveDestination(item);
              const authorLabel = formatHandle(item.author);
              const isPakka = isPakkaAuthor(item.author, authorLabel, item.official);
              const targetBadge = formatMentionTargetLabel(item.target, gameIndex);
              const isHiddenSpoiler = Boolean(item.spoiler) && !revealedSpoilers.has(item.post);

              return (
                <div
                  key={item.post}
                  role="button"
                  tabIndex={0}
                  className={`msg-mention-card ${!item.seen ? 'is-unread' : ''}`}
                  onClick={() => {
                    if (!item.seen) void markRead([item.post]);
                    dest.navigate();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!item.seen) void markRead([item.post]);
                      dest.navigate();
                    }
                  }}
                >
                  {!item.seen && <span className="msg-mention-dot" aria-label={ui("ui.Unread")} />}
                  <button
                    type="button"
                    className="msg-avatar-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isPakka) openAuthorProfile(item.author);
                    }}
                    aria-label={isPakka ? ui("ui.Pakka") : `View profile for ${authorLabel}`}
                  >
                    <UserAvatar label={isPakka ? ui("ui.Pakka") : authorLabel} size={30} isPakka={isPakka} />
                  </button>

                  <div className="msg-mention-body">
                    <div className="msg-mention-head">
                      <button
                        type="button"
                        className="msg-author"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isPakka) openAuthorProfile(item.author);
                        }}
                      >
                        {isPakka ? ui("ui.Pakka") : authorLabel}
                      </button>
                      {isPakka && <PakkaBadge />}
                      {targetBadge && (
                        <span
                          className={`msg-mention-target-badge${targetBadge.isEveryone ? ' is-everyone' : ''}`}
                        >
                          {targetBadge.text}
                        </span>
                      )}
                      <span className="msg-mention-source">
                        {dest.icon}
                        {dest.label}
                      </span>
                      <span className="msg-time">{formatRelativeTime(item.created)}</span>
                    </div>

                    {isHiddenSpoiler ? (
                      <div>
                        <button
                          type="button"
                          className="msg-spoiler-gate"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRevealedSpoilers((prev) => new Set(prev).add(item.post));
                          }}
                        >
                          <Eye size={13} />
                          {ui("ui.Reveal spoiler preview")}
                        </button>
                      </div>
                    ) : (
                      <div className="msg-mention-preview">
                        <FormattedText text={item.preview || ''} />
                      </div>
                    )}
                  </div>

                  {!item.seen && (
                    <button
                      type="button"
                      className="icon-btn"
                      title={ui("ui.Mark read")}
                      aria-label={ui("ui.Mark mention read")}
                      disabled={busyMark}
                      onClick={(e) => {
                        e.stopPropagation();
                        void markRead([item.post]);
                      }}
                    >
                      <Check size={14} />
                    </button>
                  )}
                </div>
              );
            })}

            {hasMore && (
              <div className="msg-load-more-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loadingMore}
                  onClick={() => void loadMentions({ offset: items.length, append: true })}
                >
                  {loadingMore ? ui("ui.Loading…") : ui("ui.Load more mentions")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
