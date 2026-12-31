import { useInterfaceText } from '../i18n/interfaceText';
import { gameForFriend } from '../utils/gameActivity';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Gamepad2, Hash, Monitor, Pin, PinOff, Plus, Search, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getServerPlatforms, isCommunityChannel, normalizePlatformSlug, resolveGlobalChannelName } from '../utils/channels';
import { GameArt } from './BrandIcons';
import { SectionTabs } from './IonUI';

export function CataloguePicker() {
  const ui = useInterfaceText();
  const {
    cataloguePickerMode,
    setCataloguePickerMode,
    catalogue,
    friends,
    channels,
    prefs,
    toggleSubscribedGame,
    toggleSubscribedPlatform,
    togglePinnedRailGame,
    togglePinnedRailPlatform,
    toggleSubscribedChannel,
    t,
  } = useApp();

  const dialogRef = useDialogFocus(Boolean(cataloguePickerMode));
  const suggested = useMemo(() => {
    const ids = new Set<number>();
    if (cataloguePickerMode) {
      for (const friend of friends) {
        const game = gameForFriend(friend, catalogue);
        if (game) ids.add(game.id);
      }
    }
    return ids;
  }, [cataloguePickerMode, friends, catalogue]);
  const [query, setQuery] = useState('');
  const [consoleFilter, setConsoleFilter] = useState<string>('All');
  const [railTab, setRailTab] = useState<'games' | 'platforms'>('games');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cataloguePickerMode) {
      setQuery('');
      setConsoleFilter('All');
      setRailTab('games');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [cataloguePickerMode]);

  const subscribedGameSet = useMemo(() => new Set(prefs.subscribedGames), [prefs.subscribedGames]);
  const pinnedGameSet = useMemo(() => new Set(prefs.pinnedRailGames ?? []), [prefs.pinnedRailGames]);

  const subscribedPlatformSet = useMemo(
    () => new Set(prefs.subscribedPlatforms.map(normalizePlatformSlug)),
    [prefs.subscribedPlatforms],
  );
  const pinnedPlatformSet = useMemo(
    () => new Set((prefs.pinnedRailPlatforms ?? []).map(normalizePlatformSlug)),
    [prefs.pinnedRailPlatforms],
  );

  const subscribedChannelSet = useMemo(
    () => new Set((prefs.subscribedChannels ?? []).map((s) => s.trim().toLowerCase())),
    [prefs.subscribedChannels],
  );
  const globalChannelName = useMemo(() => resolveGlobalChannelName(channels), [channels]);

  const allVerseGames = useMemo(
    () => catalogue.filter((g) => Boolean(g.verse_url)),
    [catalogue],
  );

  const unfollowedGames = useMemo(
    () => allVerseGames.filter((g) => !subscribedGameSet.has(g.id)),
    [allVerseGames, subscribedGameSet],
  );

  const gamesSource = cataloguePickerMode === 'rail' ? allVerseGames : unfollowedGames;

  const consoles = useMemo(() => {
    const set = new Set<string>();
    for (const g of gamesSource) {
      if (g.console) set.add(g.console);
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [gamesSource]);

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return gamesSource
      .filter((g) => {
        if (consoleFilter !== 'All' && g.console !== consoleFilter) return false;
        if (!q) return true;
        return g.name.toLowerCase().includes(q) || g.console.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (cataloguePickerMode === 'rail') {
          const pa = pinnedGameSet.has(a.id) ? 0 : subscribedGameSet.has(a.id) ? 1 : 2;
          const pb = pinnedGameSet.has(b.id) ? 0 : subscribedGameSet.has(b.id) ? 1 : 2;
          if (pa !== pb) return pa - pb;
        }
        return Number(suggested.has(b.id)) - Number(suggested.has(a.id)) || a.name.localeCompare(b.name);
      });
  }, [gamesSource, consoleFilter, query, cataloguePickerMode, pinnedGameSet, subscribedGameSet, suggested]);

  const allPlatforms = useMemo(() => getServerPlatforms(channels), [channels]);

  const platformsSource = useMemo(
    () =>
      cataloguePickerMode === 'rail'
        ? allPlatforms
        : allPlatforms.filter((p) => !subscribedPlatformSet.has(p.slug)),
    [allPlatforms, cataloguePickerMode, subscribedPlatformSet],
  );

  const filteredPlatforms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return platformsSource
      .filter((p) => {
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (cataloguePickerMode === 'rail') {
          const pa = pinnedPlatformSet.has(a.slug) ? 0 : subscribedPlatformSet.has(a.slug) ? 1 : 2;
          const pb = pinnedPlatformSet.has(b.slug) ? 0 : subscribedPlatformSet.has(b.slug) ? 1 : 2;
          if (pa !== pb) return pa - pb;
        }
        return a.name.localeCompare(b.name);
      });
  }, [platformsSource, query, cataloguePickerMode, pinnedPlatformSet, subscribedPlatformSet]);

  const browseableChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels
      .filter((c) => {
        if (!isCommunityChannel(c)) return false;
        if (globalChannelName && c.name.toLowerCase() === globalChannelName.toLowerCase()) return false;
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const sa = subscribedChannelSet.has(a.name.toLowerCase()) ? 0 : 1;
        const sb = subscribedChannelSet.has(b.name.toLowerCase()) ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return a.name.localeCompare(b.name);
      });
  }, [channels, globalChannelName, query, subscribedChannelSet]);

  if (!cataloguePickerMode) return null;

  const isGames = cataloguePickerMode === 'games';
  const isPlatforms = cataloguePickerMode === 'platforms';
  const isChannels = cataloguePickerMode === 'channels';
  const isRail = cataloguePickerMode === 'rail';
  const showingGames = isGames || (isRail && railTab === 'games');
  const showingPlatforms = isPlatforms || (isRail && railTab === 'platforms');

  const dialogTitle = isGames
    ? t('picker.gamesTitle')
    : isPlatforms
      ? t('picker.platformsTitle')
      : isChannels
        ? t('picker.channelsTitle')
        : t('picker.railTitle');

  const dialogAria = isGames
    ? 'Add games to sidebar'
    : isPlatforms
      ? 'Add platforms to sidebar'
      : isChannels
        ? t('sidebar.browseCommunity')
        : 'Pin games or platforms to rail';

  const placeholder = showingGames
    ? t('picker.searchGames')
    : showingPlatforms
      ? t('picker.searchPlatforms')
      : t('picker.searchChannels');

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCataloguePickerMode(null);
      }}
    >
      <div
        className="modal-dialog"
        ref={dialogRef}
        aria-modal="true"
        role="dialog"
        aria-label={dialogAria}
        style={{ width: 'min(620px, 100%)' }}
      >
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isGames ? (
              <Gamepad2 size={16} style={{ color: 'var(--teal)' }} />
            ) : isPlatforms ? (
              <Monitor size={16} style={{ color: 'var(--teal)' }} />
            ) : isChannels ? (
              <Hash size={16} style={{ color: 'var(--teal)' }} />
            ) : (
              <Pin size={16} style={{ color: 'var(--teal)' }} />
            )}
            <h2>{dialogTitle}</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCataloguePickerMode(null)}
            aria-label={ui("ui.Close")}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {isRail && (
            <SectionTabs
              ariaLabel="Rail category"
              placement="top"
              value={railTab}
              onChange={(next) => {
                setRailTab(next);
                setConsoleFilter('All');
              }}
              items={[
                { value: 'games', label: t('cat.games'), icon: <Gamepad2 size={13} /> },
                { value: 'platforms', label: t('cat.platforms'), icon: <Monitor size={13} /> },
              ]}
            />
          )}

          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input
              ref={inputRef}
              type="text"
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              style={{ paddingLeft: 32 }}
            />
          </div>

          {showingGames && consoles.length > 2 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {consoles.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`chip${consoleFilter === c ? ' is-active' : ''}`}
                  onClick={() => setConsoleFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {isChannels && globalChannelName && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {t('picker.globalPinnedNote', { name: globalChannelName })}
            </div>
          )}

          {isRail && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {ui("ui.Pinned items appear as round icons in the left rail and are hidden from the sidebar list so nothing is duplicated.")}
            </div>
          )}
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {isChannels ? (
            browseableChannels.length === 0 ? (
              <div className="empty-state">
                <strong>{ui("ui.No community channels found")}</strong>
                <p>{ui("ui.Try another search term.")}</p>
              </div>
            ) : (
              browseableChannels.map((ch) => {
                const added = subscribedChannelSet.has(ch.name.toLowerCase());
                return (
                  <div
                    key={ch.name}
                    className="surface-card"
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      borderColor: added ? 'var(--teal-border)' : 'var(--border-subtle)',
                    }}
                  >
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 'var(--radius-sm)',
                        background: added ? 'var(--teal-soft)' : 'var(--bg-raised)',
                        color: added ? 'var(--teal)' : 'var(--text-secondary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Hash size={15} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 550, fontSize: 13.5 }}>#{ch.name}</div>
                      {ch.description && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ch.description}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm${added ? '' : ' btn-primary'}`}
                      onClick={() => toggleSubscribedChannel(ch.name)}
                    >
                      {added ? <Check size={13} /> : <Plus size={13} />}
                      {added ? ui("ui.Added") : ui("ui.Add")}
                    </button>
                  </div>
                );
              })
            )
          ) : showingGames ? (
            filteredGames.length === 0 ? (
              <div className="empty-state">
                <strong>
                  {gamesSource.length === 0 ? ui("ui.All games are already in your sidebar") : ui("ui.No games found")}
                </strong>
                <p>
                  {gamesSource.length === 0
                    ? ui("ui.Remove a game from your sidebar or inside its channel to re-add it later.")
                    : ui("ui.Try another search term or console filter.")}
                </p>
              </div>
            ) : (
              filteredGames.map((g) => {
                const pinned = pinnedGameSet.has(g.id);
                return (
                  <div
                    key={g.id}
                    className="surface-card"
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      borderColor: pinned ? 'var(--teal-border)' : 'var(--border-subtle)',
                    }}
                  >
                    <GameArt src={g.art_url} size={34} radius={6} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 550, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {g.name}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{g.console}</span>
                        {suggested.has(g.id) && <span className="badge badge-teal">{ui("ui.Friends playing")}</span>}
                        {g.status && (
                          <span className={`badge${g.status === 'live' ? ' badge-teal' : ''}`} style={{ textTransform: 'capitalize' }}>
                            {g.status}
                          </span>
                        )}
                      </div>
                    </div>
                    {isRail ? (
                      <button
                        type="button"
                        className={`btn btn-sm${pinned ? '' : ' btn-primary'}`}
                        onClick={() => togglePinnedRailGame(g.id)}
                      >
                        {pinned ? <PinOff size={13} /> : <Pin size={13} />}
                        {pinned ? ui("ui.Unpin") : ui("ui.Pin")}
                      </button>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title={`Pin ${g.name} to rail`}
                          onClick={() => togglePinnedRailGame(g.id)}
                        >
                          <Pin size={13} />
                          {ui("ui.Pin")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => toggleSubscribedGame(g.id)}
                        >
                          <Plus size={13} />
                          {ui("ui.Add")}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : filteredPlatforms.length === 0 ? (
            <div className="empty-state">
              <strong>
                {platformsSource.length === 0 ? ui("ui.All platforms are already in your sidebar") : ui("ui.No platforms found")}
              </strong>
              <p>
                {platformsSource.length === 0
                  ? ui("ui.Remove a platform from your sidebar or inside its channel to re-add it later.")
                  : ui("ui.Try searching for Switch, Wii U, 3DS, PlayStation, or Xbox.")}
              </p>
            </div>
          ) : (
            filteredPlatforms.map((p) => {
              const ch = channels.find((c) => c.name === p.slug);
              const pinned = pinnedPlatformSet.has(p.slug);
              return (
                <div
                  key={p.slug}
                  className="surface-card"
                  style={{
                    padding: '8px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    borderColor: pinned ? 'var(--teal-border)' : 'var(--border-subtle)',
                  }}
                >
                  <span
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-raised)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={p.icon}
                      alt=""
                      width={20}
                      height={20}
                      style={{ objectFit: 'contain' }}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 550, fontSize: 13.5 }}>{p.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ch?.description || `#${p.slug}`}
                    </div>
                  </div>
                  {isRail ? (
                    <button
                      type="button"
                      className={`btn btn-sm${pinned ? '' : ' btn-primary'}`}
                      onClick={() => togglePinnedRailPlatform(p.slug)}
                    >
                      {pinned ? <PinOff size={13} /> : <Pin size={13} />}
                      {pinned ? ui("ui.Unpin") : ui("ui.Pin")}
                    </button>
                  ) : (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={`Pin ${p.name} to rail`}
                        onClick={() => togglePinnedRailPlatform(p.slug)}
                      >
                        <Pin size={13} />
                        {ui("ui.Pin")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => toggleSubscribedPlatform(p.slug)}
                      >
                        <Plus size={13} />
                        {ui("ui.Add")}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="modal-foot">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCataloguePickerMode(null)}
          >
            {t('picker.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
