import { mobileCompanion } from '../state/mobileCompanion';
import { openStaff } from '../state/staffHandoff';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChevronRight,
  Eye,
  Gift,
  Inbox,
  LifeBuoy,
  PlayCircle,
  Lock,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import type { ActivityTitle, CatalogueGame } from '../api/types';
import { GameArt, UserAvatar } from '../components/BrandIcons';
import { formatTitleStatus, GameFeatureList } from '../components/GameDetailCard';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';

const discordEnabled = import.meta.env.VITE_COMPANION_DISCORD !== 'false';
const discord = () => void platformBridge.openExternal('https://discord.gg/dmztkueT5u');

function LinkRow({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button className="cp-link" onClick={onClick}>
      {icon}
      <span>
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

function AccountPage() {
  const {
    account,
    openPreferences,
    isStaff,
    t,
    setRoute,
    gameAudience,
    equippedBadge,
    equippedTitle,
    incomingRequests,
    signOut,
  } = useApp();
  const [preview, setPreview] = useState(false);
  if (!account) return null;
  const name = account.display_name || account.handle;
  return (
    <div className="cp-page">
      <div className="cp-row">
        <h1>{preview ? 'Profile preview' : 'Account'}</h1>
        <button className="btn" aria-pressed={preview} onClick={() => setPreview(!preview)}>
          <Eye size={16} />
          {preview ? 'Back to account' : 'Preview profile'}
        </button>
      </div>
      <div className="cp-columns">
        <section className="cp-card cp-profile">
          <UserAvatar label={name} url={account.avatar_url} size={76} />
          <h2>{name}</h2>
          <p>@{account.handle}</p>
          {account.motto && <strong>{account.motto}</strong>}
          {account.bio && <p>{account.bio}</p>}
          {equippedTitle && <div className="cp-title">{equippedTitle}</div>}
          {equippedBadge?.name && <span>{equippedBadge.name}</span>}
          {!preview && (
            <>
              <div className="cp-actions">
                <button className="btn btn-primary" onClick={() => openPreferences('account')}>
                  {t('mobile.editProfile')}
                </button>
                <button className="btn" onClick={() => setRoute({ kind: 'rewards', tab: 'mine' })}>
                  My items
                </button>
              </div>
              {account.friend_codes?.map((f) => (
                <small key={f.namespace + f.code}>
                  {f.namespace} · {f.code}
                </small>
              ))}
              {!account.friend_codes?.length && account.friend_code && (
                <small>Friend code · {account.friend_code}</small>
              )}
            </>
          )}
        </section>
        {preview ? (
          <p>
            Preview for another player. This shows your profile design only. Activity, private codes and account
            details are hidden.
          </p>
        ) : (
          <div className="cp-links">
            <LinkRow
              icon={<ShieldCheck />}
              title="Account & security"
              detail={
                account.two_factor_enabled
                  ? 'Two-step sign-in enabled · Manage sessions'
                  : 'Password, two-step sign-in and sessions'
              }
              onClick={() => openPreferences('security')}
            />
            <LinkRow
              icon={<Settings />}
              title="Linked accounts & consoles"
              detail="Email, connected devices and Discord"
              onClick={() => openPreferences('account')}
            />
            <LinkRow
              icon={<Eye />}
              title="Privacy & presence"
              detail={
                'Current game · ' + { friends: 'Friends', community: 'Everyone', nobody: 'Nobody' }[gameAudience]
              }
              onClick={() => openPreferences('privacy')}
            />
            <LinkRow
              icon={<Lock />}
              title="Parental controls"
              detail="Nintendo Switch · Alpha"
              onClick={() => openPreferences('parental')}
            />
            <LinkRow
              icon={<Gift />}
              title={t('nav.rewards')}
              detail="Missions, points and shop"
              onClick={() => setRoute({ kind: 'rewards', tab: 'missions' })}
            />
            <LinkRow
              icon={<Trophy />}
              title="Trophies"
              detail="View your achievements"
              onClick={() => setRoute({ kind: 'rewards', tab: 'trophies' })}
            />
            <LinkRow
              icon={<Activity />}
              title="Play activity"
              detail="Games and play time"
              onClick={() => setRoute({ kind: 'rewards', tab: 'activity' })}
            />
            <LinkRow
              icon={<Users />}
              title="Friend requests"
              detail={incomingRequests.length + ' incoming'}
              onClick={() => setRoute({ kind: 'friends', tab: 'pending' })}
            />
            {isStaff && (
              <LinkRow icon={<ShieldCheck />} title="OpenPak Staff" detail="Sign in separately with two-step verification" onClick={() => void openStaff()} />
            )}
            <LinkRow
              icon={<Bell />}
              title={t('mobile.appearanceNotifications')}
              detail="Themes, alerts and notification details"
              onClick={() => openPreferences('appearance')}
            />
            <LinkRow
              icon={<PlayCircle />}
              title="Video guides"
              detail="Setup, error codes and troubleshooting"
              onClick={() => setRoute({ kind: 'guides' })}
            />
            <LinkRow
              icon={<LifeBuoy />}
              title="Help & support"
              detail="Private support tickets"
              onClick={() => setRoute({ kind: 'support' })}
            />
            <button className="btn" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function HomePage() {
  const {
    account,
    client,
    catalogue,
    friends,
    invitations,
    setRoute,
    snapshot,
    t,
    serviceAlertCount,
    refreshCommunity,
  } = useApp();
  const [recent, setRecent] = useState<ActivityTitle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    void client
      .getPlayActivity()
      .then((data) => {
        if (current)
          setRecent(
            [...(data.titles || [])]
              .filter((a) => a.title && a.last_played)
              .sort((a, b) => Date.parse(b.last_played!) - Date.parse(a.last_played!))
              .slice(0, 5),
          );
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [client, attempt]);
  useEffect(() => {
    void refreshCommunity();
    const id = window.setInterval(() => {
      if (!document.hidden) void refreshCommunity();
    }, 60000);
    return () => window.clearInterval(id);
  }, [refreshCommunity]);
  const next = (snapshot?.events ?? [])
    .filter((e) => e.id && e.title && Date.parse(e.start) < Date.parse(e.end) && Date.parse(e.end) > Date.now())
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const featured = catalogue.find((g) => g.name === next?.game);
  const online = friends.filter((f) => f.online && f.status !== 'invisible' && f.status !== 'offline').length;
  return (
    <div className="cp-page">
      <div className="cp-row">
        <h1>Welcome back, {account?.display_name || account?.handle}</h1>
        <button className="btn" onClick={() => setRoute({ kind: 'status' })}>
          <Activity size={16} />
          {t('nav.status')}
          {serviceAlertCount > 0 && ' · ' + serviceAlertCount}
        </button>
      </div>
      <section className="cp-hero">
        {featured?.art_url ? <GameArt src={featured.art_url} size={142} radius={22} /> : <OpenPakArt />}
        <div>
          <small>{next ? next.game : 'OpenPak · Multiplayer'}</small>
          <h2>{next?.title || 'Find your next game'}</h2>
          <p>
            {next
              ? new Date(next.start).toLocaleString()
              : 'Explore supported games and find people to play with.'}
          </p>
          <div className="cp-actions">
            <button
              className="btn btn-primary"
              onClick={() =>
                setRoute(next ? { kind: 'events', id: next.id } : { kind: 'companion', page: 'titles' })
              }
            >
              {next ? 'View event' : 'Browse titles'}
            </button>
            {discordEnabled && (
              <button className="btn" onClick={discord}>
                Open Discord <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </div>
      </section>
      <div className="cp-grid cp-shortcuts">
        <LinkRow
          icon={<Users />}
          title={t('nav.friends')}
          detail={t('mobile.friendsOnline', { count: online })}
          onClick={() => setRoute({ kind: 'friends' })}
        />
        <LinkRow
          icon={<Inbox />}
          title="Invitations"
          detail={invitations.length ? invitations.length + ' waiting' : 'None pending'}
          onClick={() => setRoute({ kind: 'friends', tab: 'invitations' })}
        />
        <LinkRow
          icon={<CalendarDays />}
          title={t('nav.events')}
          detail={mobileCompanion() ? 'Schedule' : 'Schedule and reminders'}
          onClick={() => setRoute({ kind: 'events' })}
        />
      </div>
      <div className="cp-row">
        <h2>Recently played</h2>
        <button className="btn" onClick={() => setRoute({ kind: 'rewards', tab: 'activity' })}>
          Activity
        </button>
      </div>
      {failed ? (
        <button className="btn" onClick={() => setAttempt((a) => a + 1)}>
          Retry play history
        </button>
      ) : recent === null ? (
        <p role="status">{t('connection.loading')}</p>
      ) : recent.length === 0 ? (
        <p>Your recent games will appear here.</p>
      ) : (
        <div className="cp-grid">
          {recent.map((a) => {
            const g = catalogue.find(
              (game) =>
                a.title_id &&
                [game.title_id, ...(game.title_ids ?? [])].some(
                  (id) => id?.toUpperCase() === a.title_id.toUpperCase(),
                ),
            );
            return (
              <LinkRow
                key={a.network + a.title_id + a.title}
                icon={<GameArt src={g?.art_url} size={46} />}
                title={a.title}
                detail={new Date(a.last_played!).toLocaleDateString()}
                onClick={() =>
                  setRoute(
                    g ? { kind: 'companion', page: 'titles', gameId: g.id } : { kind: 'rewards', tab: 'activity' },
                  )
                }
              />
            );
          })}
        </div>
      )}
      <div className="cp-actions">
        <button className="btn" onClick={() => setRoute({ kind: 'updates' })}>
          {t('nav.updates')}
        </button>
        <button className="btn" onClick={() => setRoute({ kind: 'find-players' })}>
          Find players
        </button>
        <button className="btn" onClick={() => setRoute({ kind: 'support' })}>
          {t('sidebar.supportTickets')}
        </button>
      </div>
    </div>
  );
}

function OpenPakArt() {
  return <img alt="" width="142" height="142" src={import.meta.env.BASE_URL + 'stickers/pakka-race.png'} />;
}

function TitlesPage({ gameId }: { gameId?: number }) {
  const { catalogue, client, setRoute, refreshAll, prefs, updatePrefs, t } = useApp();
  const [query, setQuery] = useState('');
  const system = prefs.companionSystem || '';
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [votes, setVotes] = useState<Record<number, { voted: boolean; votes: number }>>({});
  const platforms = useMemo(
    () => [...new Set(catalogue.map((g) => g.console).filter(Boolean))].sort(),
    [catalogue],
  );
  const list = catalogue.filter(
    (g) => (!system || g.console === system) && g.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = catalogue.find((g) => g.id === gameId);
  async function vote(g: CatalogueGame) {
    setBusy(true);
    setError('');
    try {
      const result = await client.voteRequest(g.id);
      setVotes((old) => ({ ...old, [g.id]: result }));
    } catch {
      setError('Could not update your request. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  if (gameId)
    return (
      <div className="cp-page">
        <div>
          <button
            className="btn"
            onClick={() => {
              setError('');
              setRoute({ kind: 'companion', page: 'titles' });
            }}
          >
            Back to titles
          </button>
        </div>
        {selected ? (
          <section className="cp-card">
            <GameArt src={selected.art_url} size={90} />
            <h1>{selected.name}</h1>
            <p>
              {selected.console} · {formatTitleStatus(selected.status)}
            </p>
            <GameFeatureList features={selected.features ?? []} />
            {selected.votable && (
              <button className="btn btn-primary" disabled={busy} onClick={() => void vote(selected)}>
                {(votes[selected.id]?.voted ?? selected.voted) ? 'Withdraw request' : 'Request support'}
              </button>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="cp-actions">
              <button className="btn" onClick={discord}>
                Discuss on Discord <ArrowUpRight size={16} />
              </button>
              {!mobileCompanion() && <button className="btn" onClick={() => setRoute({ kind: 'game', gameId: selected.id })}>
                OpenVerse
              </button>}
            </div>
          </section>
        ) : (
          <p>Title unavailable.</p>
        )}
      </div>
    );
  return (
    <div className="cp-page">
      <div className="cp-row">
        <h1>Titles</h1>
        <button className="btn" onClick={() => setRoute({ kind: 'status' })}>
          {t('nav.status')}
        </button>
      </div>
      <div className="cp-actions">
        <input
          className="input"
          type="search"
          aria-label="Search titles"
          placeholder="Search titles"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(30);
          }}
        />
        <select
          className="input"
          aria-label="Console"
          value={system}
          onChange={(e) => {
            updatePrefs({ companionSystem: e.target.value });
            setLimit(30);
          }}
        >
          <option value="">All consoles</option>
          {platforms.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {!catalogue.length ? (
        <button className="btn" onClick={() => void refreshAll()}>
          Reload catalogue
        </button>
      ) : (
        !list.length && <p>No matching titles.</p>
      )}
      <div className="cp-grid">
        {list.slice(0, limit).map((g) => (
          <LinkRow
            key={g.id}
            icon={<GameArt src={g.art_url} size={52} radius={10} />}
            title={g.name}
            detail={g.console + ' · ' + formatTitleStatus(g.status)}
            onClick={() => setRoute({ kind: 'companion', page: 'titles', gameId: g.id })}
          />
        ))}
      </div>
      {list.length > limit && (
        <button className="btn" onClick={() => setLimit((n) => n + 30)}>
          Load more
        </button>
      )}
    </div>
  );
}

export function CompanionView() {
  const { route, account } = useApp();
  if (route.kind !== 'companion') return null;
  if (route.page === 'account') return <AccountPage />;
  if (route.page === 'titles') return <TitlesPage gameId={route.gameId} />;
  return <HomePage key={account?.account_id} />;
}
