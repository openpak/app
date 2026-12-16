import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AtSign,
  Check,
  CheckCheck,
  Eye,
  Gamepad2,
  Hash,
  MessageSquare,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { UserAvatar } from '../components/BrandIcons';
import { FormattedText } from '../components/RichMessage';
import type { MentionItem } from '../api/types';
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
  const {
    client,
    catalogue,
    members,
    friends,
    setRoute,
    setProfilePopover,
    refreshMentions,
    subscribeLive,
  } = useApp();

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
        const fetched = Array.isArray(res?.mentions) ? res.mentions : [];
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
    if (m.source === 'dm' && m.peer) {
      return {
        label: m.name ? `DM · ${m.name}` : 'Direct Message',
        icon: <MessageSquare size={11} />,
        navigate: () => setRoute({ kind: 'dms', peer: m.peer }),
      };
    }
    if (m.source === 'group' && m.room) {
      return {
        label: m.name || 'Private Group',
        icon: <Users size={11} />,
        navigate: () => setRoute({ kind: 'dms', groupId: m.room }),
      };
    }
    if (typeof m.game === 'number' && m.game > 0) {
      const game = catalogue.find((g) => g.id === m.game);
      return {
        label: m.name || game?.name || `Game #${m.game}`,
        icon: <Gamepad2 size={11} />,
        navigate: () => setRoute({ kind: 'game', gameId: m.game! }),
      };
    }
    if (m.channel === 'updates') {
      return {
        label: '#updates',
        icon: <Hash size={11} />,
        navigate: () => setRoute({ kind: 'updates' }),
      };
    }
    if (m.channel === 'rules') {
      return {
        label: '#rules',
        icon: <Hash size={11} />,
        navigate: () => setRoute({ kind: 'rules' }),
      };
    }
    if (m.channel) {
      return {
        label: `#${m.channel}`,
        icon: <Hash size={11} />,
        navigate: () => setRoute({ kind: 'channel', channel: m.channel! }),
      };
    }
    return {
      label: m.name || 'Community',
      icon: <AtSign size={11} />,
      navigate: () => setRoute({ kind: 'updates' }),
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
    <section className="msg-page" aria-label="Mentions inbox">
      <div className="msg-toolbar">
        <div className="view-tabs" role="tablist" aria-label="Mentions filter">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`view-tab ${filter === 'all' ? 'is-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'unread'}
            className={`view-tab ${filter === 'unread' ? 'is-active' : ''}`}
            onClick={() => setFilter('unread')}
          >
            Unread
            {unreadOnPage.length > 0 && (
              <span className="badge badge-teal">{unreadOnPage.length}</span>
            )}
          </button>
        </div>

        <div className="msg-toolbar-spacer" />

        <button
          type="button"
          className="btn btn-sm"
          disabled={unreadOnPage.length === 0 || busyMark}
          onClick={() => void markRead(unreadOnPage.map((m) => m.post))}
        >
          <CheckCheck size={14} />
          Mark page read
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Refresh mentions"
          aria-label="Refresh mentions"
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
            Retry
          </button>
        </div>
      )}

      <div className="view-scroll">
        {loading && items.length === 0 ? (
          <div className="empty-state">
            <RefreshCw size={18} className="msg-spin" />
            <p>Loading mentions…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <AtSign size={22} />
            <strong>{filter === 'unread' ? 'All caught up' : 'No mentions yet'}</strong>
            <p>
              {filter === 'unread'
                ? 'You have no unread @handle mentions.'
                : 'When someone mentions your @handle in a DM, group, channel, or OpenVerse community, it appears here.'}
            </p>
          </div>
        ) : (
          <div className="msg-mentions-list">
            {items.map((item) => {
              const dest = resolveDestination(item);
              const authorLabel = formatHandle(item.author);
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
                  {!item.seen && <span className="msg-mention-dot" aria-label="Unread" />}
                  <button
                    type="button"
                    className="msg-avatar-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      openAuthorProfile(item.author);
                    }}
                    aria-label={`View profile for ${authorLabel}`}
                  >
                    <UserAvatar label={authorLabel} size={30} />
                  </button>

                  <div className="msg-mention-body">
                    <div className="msg-mention-head">
                      <button
                        type="button"
                        className="msg-author"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAuthorProfile(item.author);
                        }}
                      >
                        {authorLabel}
                      </button>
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
                          Reveal spoiler preview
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
                      title="Mark read"
                      aria-label="Mark mention read"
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
                  {loadingMore ? 'Loading…' : 'Load more mentions'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
