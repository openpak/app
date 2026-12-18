import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  Gamepad2,
  Gift,
  History,
  Layers,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  CatalogueGame,
  CompanionCard,
  PlayActivityData,
  RewardsItem,
  RewardsSnapshot,
  RewardsTile,
} from '../api/types';
import { useApp } from '../state/AppContext';
import {
  SHOP_PAGE_SIZE,
  buildShopCategories,
  buildShopSubCategories,
  collectRarities,
  filterShopItems,
  formatPriceRange,
  formatRarityLabel,
  formatSlotLabel,
  itemMatchesSubCategory,
  paginateItems,
  shouldDrillIntoSubCategories,
} from './rewardsShop';
import './gaming.css';

type RewardsTab = 'missions' | 'shop' | 'mine' | 'activity' | 'trophies';

function formatPlayDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${m} min`;
}

function networkLabel(ns: string): string {
  switch (ns.toLowerCase()) {
    case 'wfc': return 'Wii / DS';
    case 'xbox': return 'Xbox';
    case 'x360': return 'Xbox 360';
    case 'np': return 'PS3';
    case 'switch': return 'Switch';
    case '3ds': return '3DS';
    case 'wiiu': return 'Wii U';
    default: return ns ? ns.toUpperCase() : '';
  }
}

function makeKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function RewardArtwork({
  src,
  alt,
  wide,
  fallbackText,
  badge,
}: {
  src?: string;
  alt: string;
  wide?: boolean;
  fallbackText?: string;
  badge?: React.ReactNode;
}) {
  const { client } = useApp();
  const [failed, setFailed] = useState(false);
  const url = src ? client.mediaUrl(src) ?? '' : '';
  return (
    <div className={`rw-art-box${wide ? ' is-wide' : ''}`}>
      {url && !failed ? (
        <img
          src={url}
          alt={alt}
          className="rw-art-img"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="rw-art-fallback">
          <Sparkles size={20} style={{ opacity: 0.7 }} />
          {fallbackText && <span>{fallbackText}</span>}
        </div>
      )}
      {badge && <div className="rw-art-badge">{badge}</div>}
    </div>
  );
}

export function RewardsView({
  initialTab,
  initialShopCategory,
}: {
  initialTab?: RewardsTab;
  initialShopCategory?: string;
} = {}) {
  const {
    client,
    catalogue,
    previewTheme,
    setPreviewTheme,
    refreshTheme,
    refreshAll,
    syncRewardsSnapshot,
    openPreferences,
  } = useApp();
  const resolveMediaUrl = (p?: string | null) => client.mediaUrl(p) ?? '';

  const [tab, setTab] = useState<RewardsTab>(() => initialTab ?? (initialShopCategory ? 'shop' : 'missions'));
  const [shopCategory, setShopCategory] = useState<string>(() => initialShopCategory ?? '');
  const [shopSub, setShopSub] = useState<string>('');
  const [shopSlot, setShopSlot] = useState<string>('');
  const [shopRarity, setShopRarity] = useState<string>('');
  const [shopQuery, setShopQuery] = useState<string>('');
  const [shopAffordableOnly, setShopAffordableOnly] = useState<boolean>(false);
  const [shopPage, setShopPage] = useState<number>(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [rewards, setRewards] = useState<RewardsSnapshot | null>(null);
  const [activity, setActivity] = useState<PlayActivityData | null>(null);
  const [trophies, setTrophies] = useState<CompanionCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [selectedTile, setSelectedTile] = useState<{ tile: RewardsTile; mode: 'work' | 'done' | 'mine' } | null>(null);
  const [selectedItem, setSelectedItem] = useState<RewardsItem | null>(null);

  const loadAll = useCallback(
    async (bg = false) => {
      if (bg) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [rRes, aRes, tRes] = await Promise.allSettled([
          client.getRewards(),
          client.getPlayActivity(),
          client.getTrophies(),
        ]);
        if (rRes.status === 'fulfilled') {
          setRewards(rRes.value);
          syncRewardsSnapshot(rRes.value);
        }
        if (aRes.status === 'fulfilled') setActivity(aRes.value);
        if (tRes.status === 'fulfilled') setTrophies(tRes.value);
        if (rRes.status === 'rejected' && aRes.status === 'rejected' && tRes.status === 'rejected') {
          setError('Rewards and play activity are currently unavailable.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, syncRewardsSnapshot],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleClaim = async (missionId: string, period: string) => {
    setBusyId(`claim:${missionId}`);
    setError(null);
    try {
      await client.claimReward(missionId, period);
      setSelectedTile(null);
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not claim mission reward.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRedeem = async (itemId: string) => {
    setBusyId(`redeem:${itemId}`);
    setError(null);
    try {
      await client.redeemReward(itemId, makeKey(`redeem-${itemId}`));
      setSelectedItem(null);
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not redeem item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (slot: string, itemId: string) => {
    setBusyId(`equip:${itemId || slot}`);
    setError(null);
    try {
      await client.equipReward(slot, itemId);
      if (slot === 'theme') {
        setPreviewTheme(null);
        await refreshTheme();
      }
      setSelectedTile(null);
      setSelectedItem(null);
      await Promise.all([
        loadAll(true),
        slot === 'profile_icon' ? refreshAll() : Promise.resolve(),
      ]);
    } catch (err: any) {
      setError(err?.message || 'Could not update equipped item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePreview = async (item: RewardsItem) => {
    if (previewTheme?.id === item.id) {
      setPreviewTheme(null);
      return;
    }
    setBusyId(`preview:${item.id}`);
    setError(null);
    try {
      const tokens = await client.getShopTheme(item.id);
      if (tokens) setPreviewTheme(tokens);
      else setError('Could not load theme preview.');
    } catch (err: any) {
      setError(err?.message || 'Could not load theme preview.');
    } finally {
      setBusyId(null);
    }
  };

  const catalogueLookup = useMemo(() => {
    const byId = new Map<string, CatalogueGame>();
    const byName = new Map<string, CatalogueGame>();
    for (const g of catalogue) {
      if (g.title_id) byId.set(g.title_id.toLowerCase(), g);
      for (const tid of g.title_ids ?? []) byId.set(tid.toLowerCase(), g);
      byName.set(g.name.toLowerCase(), g);
    }
    return { byId, byName };
  }, [catalogue]);

  const scrollShopTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!initialTab && !initialShopCategory) return;
    setTab(initialTab ?? 'shop');
    setShopCategory(initialShopCategory ?? '');
    setShopSub('');
    setShopSlot('');
    setShopRarity('');
    setShopQuery('');
    setShopAffordableOnly(false);
    setShopPage(1);
    scrollShopTop();
  }, [initialTab, initialShopCategory, scrollShopTop]);

  const shopCategories = useMemo(
    () => buildShopCategories(rewards?.shop ?? [], (p) => client.mediaUrl(p) ?? ''),
    [rewards, client],
  );

  const coreShopCategories = useMemo(
    () => shopCategories.filter((c) => c.section === 'core'),
    [shopCategories],
  );

  const gameShopCategories = useMemo(
    () => shopCategories.filter((c) => c.section === 'game'),
    [shopCategories],
  );

  const activeShopCategory = useMemo(
    () => shopCategories.find((c) => c.key === shopCategory) ?? null,
    [shopCategories, shopCategory],
  );

  const shopSubCategories = useMemo(
    () => (activeShopCategory ? buildShopSubCategories(activeShopCategory, (p) => client.mediaUrl(p) ?? '') : []),
    [activeShopCategory, client],
  );

  const drillIntoSubCategories = useMemo(
    () => (activeShopCategory ? shouldDrillIntoSubCategories(activeShopCategory, shopSubCategories) : false),
    [activeShopCategory, shopSubCategories],
  );

  const activeShopSub = useMemo(() => {
    if (!shopSub || shopSub === 'all') return null;
    return shopSubCategories.find((s) => s.key === shopSub) ?? null;
  }, [shopSubCategories, shopSub]);

  const trimmedShopQuery = shopQuery.trim();
  const hasShopFilter = Boolean(trimmedShopQuery || shopAffordableOnly || shopSlot || shopRarity);

  const shopScreenMode: 'categories' | 'subcategories' | 'items' = useMemo(() => {
    if (!activeShopCategory && !trimmedShopQuery && !shopAffordableOnly) return 'categories';
    if (
      activeShopCategory &&
      drillIntoSubCategories &&
      !shopSub &&
      !trimmedShopQuery &&
      !shopAffordableOnly
    ) {
      return 'subcategories';
    }
    return 'items';
  }, [activeShopCategory, drillIntoSubCategories, shopSub, trimmedShopQuery, shopAffordableOnly]);

  const shopScopedItems = useMemo(() => {
    if (!rewards) return [];
    if (!activeShopCategory) {
      return (rewards.shop ?? []).flatMap((g) => g.items ?? []);
    }
    if (activeShopSub) {
      return activeShopCategory.items.filter((it) =>
        itemMatchesSubCategory(it, activeShopSub, activeShopCategory.gameId),
      );
    }
    return activeShopCategory.items;
  }, [rewards, activeShopCategory, activeShopSub]);

  const availableRarities = useMemo(
    () => (activeShopCategory?.isGame ? collectRarities(shopScopedItems) : []),
    [activeShopCategory?.isGame, shopScopedItems],
  );

  const shopFilteredItems = useMemo(
    () => filterShopItems(shopScopedItems, shopQuery, shopAffordableOnly, shopSlot, shopRarity),
    [shopScopedItems, shopQuery, shopAffordableOnly, shopSlot, shopRarity],
  );

  const shopPageSlice = useMemo(
    () => paginateItems(shopFilteredItems, shopPage, SHOP_PAGE_SIZE),
    [shopFilteredItems, shopPage],
  );

  const shopDisplayGroups = useMemo(() => {
    const visible = shopPageSlice.items;
    if (visible.length === 0) return [];
    if (activeShopCategory) {
      return [
        {
          key: `${activeShopCategory.key}:${activeShopSub?.key || 'all'}`,
          label: activeShopSub ? activeShopSub.label : activeShopCategory.label,
          gameImg: activeShopCategory.gameImg,
          wide: Boolean(activeShopCategory.wide),
          items: visible,
          totalCount: shopFilteredItems.length,
        },
      ];
    }
    const grouped = new Map<string, { label: string; gameImg?: string; wide: boolean; items: RewardsItem[] }>();
    for (const it of visible) {
      const k = it.kind || 'other';
      const gameCat =
        k === 'game_cosmetic'
          ? gameShopCategories.find(
              (c) => it.where === c.label || it.where?.startsWith(`${c.label},`),
            )
          : undefined;
      const gKey = gameCat ? gameCat.key : `kind:${k}`;
      const entry = grouped.get(gKey);
      if (entry) {
        entry.items.push(it);
      } else {
        const coreCat = coreShopCategories.find((c) => c.kind === k);
        grouped.set(gKey, {
          label: gameCat?.label || coreCat?.label || it.kind_label || k,
          gameImg: gameCat?.gameImg,
          wide: Boolean(coreCat?.wide || it.wide),
          items: [it],
        });
      }
    }
    return Array.from(grouped.entries()).map(([k, v]) => ({
      key: k,
      label: v.label,
      gameImg: v.gameImg,
      wide: v.wide,
      items: v.items,
      totalCount: v.items.length,
    }));
  }, [
    shopPageSlice.items,
    activeShopCategory,
    activeShopSub,
    coreShopCategories,
    gameShopCategories,
    shopFilteredItems.length,
  ]);

  const openShopRoot = () => {
    setShopCategory('');
    setShopSub('');
    setShopSlot('');
    setShopRarity('');
    setShopQuery('');
    setShopAffordableOnly(false);
    setShopPage(1);
    scrollShopTop();
  };

  const openShopCategory = (key: string) => {
    setShopCategory(key);
    setShopSub('');
    setShopSlot('');
    setShopRarity('');
    setShopPage(1);
    scrollShopTop();
  };

  const openShopSubCategory = (key: string) => {
    setShopSub(key);
    setShopSlot('');
    setShopRarity('');
    setShopPage(1);
    scrollShopTop();
  };

  const shopSearchPlaceholder = activeShopSub
    ? `Search ${activeShopSub.label}...`
    : activeShopCategory
      ? `Search ${activeShopCategory.label}...`
      : 'Search shop items, packs, or games...';

  const topPlaySeconds = Math.max(1, ...(activity?.titles ?? []).map((t) => t.seconds || 0));

  const renderMissionTile = (tile: RewardsTile, mode: 'work' | 'done' | 'mine') => {
    const isReady = mode === 'work' && tile.state === 'ready';
    return (
      <article key={tile.key} className={`rw-tile${isReady ? ' is-ready' : ''}`}>
        <button
          type="button"
          className="rw-tile-click"
          onClick={() => setSelectedTile({ tile, mode })}
        >
          <RewardArtwork
            src={tile.img}
            alt={tile.label || tile.name}
            fallbackText={tile.name}
            badge={
              isReady ? (
                <span className="badge badge-teal">Ready</span>
              ) : tile.complete ? (
                <span className="badge badge-teal">Max</span>
              ) : tile.equipped ? (
                <span className="badge badge-teal">Equipped</span>
              ) : null
            }
          />
          <div className="rw-tile-body">
            <div className="rw-tile-title">{tile.label || tile.name}</div>
            {tile.pips && tile.pips.length > 0 && (
              <div className="rw-pips" aria-label={`${tile.earned ?? 0} of ${tile.pips.length} tiers earned`}>
                {tile.pips.map((on, i) => (
                  <span key={i} className={`rw-pip${on ? ' is-on' : ''}`} />
                ))}
              </div>
            )}
            <div className="rw-tile-bottom">
              {mode === 'work' && tile.state === 'progress' && (
                <div className="rw-bar">
                  <div className="rw-bar-fill" style={{ width: `${Math.min(100, Math.max(3, tile.percent || 0))}%` }} />
                </div>
              )}
              <div className="rw-tile-meta">
                <span className="rw-tile-progress truncate" title={tile.progress}>{tile.progress}</span>
                {tile.reward && !isReady && <span className="rw-tile-reward">{tile.reward}</span>}
              </div>
            </div>
          </div>
        </button>

        {isReady && (
          <div className="rw-tile-foot">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busyId !== null || rewards?.frozen}
              onClick={() => void handleClaim(tile.mission_id, tile.period)}
            >
              {tile.claim_text || `Claim${tile.reward ? ` ${tile.reward}` : ''}`}
            </button>
          </div>
        )}

        {mode === 'mine' && (
          <div className="rw-tile-foot">
            <button
              type="button"
              className={`btn btn-sm ${tile.equipped ? '' : 'btn-primary'}`}
              disabled={busyId !== null || rewards?.frozen}
              onClick={() => void handleEquip('badge', tile.equipped ? '' : tile.equip_item || '')}
            >
              {tile.equipped ? (
                <>
                  <Check size={12} /> Equipped
                </>
              ) : (
                'Equip'
              )}
            </button>
          </div>
        )}
      </article>
    );
  };

  const renderShopItem = (item: RewardsItem, groupWide?: boolean) => {
    const wide = Boolean(item.wide || groupWide);
    return (
      <article key={item.id} className={`rw-tile${item.soon ? ' is-soon' : ''}`}>
        <button
          type="button"
          className="rw-tile-click"
          onClick={() => !item.soon && setSelectedItem(item)}
        >
          <RewardArtwork
            src={item.img}
            alt={item.name}
            wide={wide}
            fallbackText={item.name}
            badge={
              item.equipped ? (
                <span className="badge badge-teal">Equipped</span>
              ) : item.owned ? (
                <span className="badge">Owned</span>
              ) : item.limited ? (
                <span className="badge badge-warn">Limited</span>
              ) : null
            }
          />
          <div className="rw-tile-body">
            <div className="rw-tile-title">{item.name}</div>
            <div className="rw-tile-meta">
              <span className="truncate">{item.soon && item.when ? item.when : item.kind_label || item.kind}</span>
              {!item.owned && item.price != null && (
                <span className={`badge ${item.affordable && !item.soon ? 'badge-teal' : ''}`}>
                  {item.price.toLocaleString()} pts
                </span>
              )}
            </div>
          </div>
        </button>

        {!item.soon && (
          <div className="rw-tile-foot">
            {item.owned ? (
              <button
                type="button"
                className={`btn btn-sm ${item.equipped ? '' : 'btn-primary'}`}
                disabled={busyId !== null || rewards?.frozen}
                onClick={() => void handleEquip(item.kind, item.equipped ? '' : item.id)}
              >
                {item.equipped ? (
                  <>
                    <Check size={12} /> Equipped
                  </>
                ) : (
                  'Equip'
                )}
              </button>
            ) : item.price != null ? (
              <button
                type="button"
                className={`btn btn-sm ${item.affordable ? 'btn-primary' : ''}`}
                disabled={!item.affordable || busyId !== null || rewards?.frozen}
                onClick={() => setSelectedItem(item)}
              >
                {item.affordable ? `Redeem · ${item.price}` : `Need ${item.need ?? item.price} more`}
              </button>
            ) : null}
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="gm-view" aria-label="Rewards and activity">
      <div className="gm-toolbar">
        <div className="view-tabs" role="tablist" aria-label="Rewards tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'missions'}
            className={`view-tab ${tab === 'missions' ? 'is-active' : ''}`}
            onClick={() => setTab('missions')}
          >
            <Gift size={13} /> Missions
            {(rewards?.ready ?? 0) > 0 && <span className="view-tab-count">{rewards!.ready}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'shop'}
            className={`view-tab ${tab === 'shop' ? 'is-active' : ''}`}
            onClick={() => setTab('shop')}
          >
            <ShoppingBag size={13} /> Shop
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            className={`view-tab ${tab === 'mine' ? 'is-active' : ''}`}
            onClick={() => setTab('mine')}
          >
            <Layers size={13} /> My items
            {(rewards?.owned ?? 0) > 0 && <span className="view-tab-count">{rewards!.owned}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'activity'}
            className={`view-tab ${tab === 'activity' ? 'is-active' : ''}`}
            onClick={() => setTab('activity')}
          >
            <Activity size={13} /> Activity
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trophies'}
            className={`view-tab ${tab === 'trophies' ? 'is-active' : ''}`}
            onClick={() => setTab('trophies')}
          >
            <Trophy size={13} /> Trophies
          </button>
        </div>

        <div className="gm-toolbar-spacer" />

        {rewards && (
          <span className="badge badge-teal" style={{ fontVariantNumeric: 'tabular-nums' }}>
            <Sparkles size={11} /> {rewards.balance.toLocaleString()} pts
          </span>
        )}

        <button
          type="button"
          className="icon-btn"
          title="Refresh"
          aria-label="Refresh rewards"
          disabled={loading || refreshing}
          onClick={() => void loadAll(true)}
        >
          <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll" ref={scrollRef}>
        <div className="gm-inner rw-inner">
          {error && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{error}</span>
            </div>
          )}

          {rewards && (tab === 'missions' || tab === 'shop' || tab === 'mine') && (
            <div className="rw-hero">
              <div className="rw-hero-bal">
                {rewards.badge?.img ? (
                  <img
                    src={resolveMediaUrl(rewards.badge.img)}
                    alt={rewards.badge.name || 'Equipped badge'}
                    className="rw-medal"
                  />
                ) : (
                  <span className="rw-medal-blank" aria-hidden="true">
                    <Sparkles size={20} />
                  </span>
                )}
                <div>
                  <div className="rw-bal-num">{rewards.balance.toLocaleString()}</div>
                  <div className="rw-bal-sub">OpenPak Points</div>
                </div>
              </div>

              {rewards.today_cap > 0 && (
                <div className="rw-hero-today">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ fontWeight: 550 }}>Today&apos;s play points</span>
                    <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {rewards.today_points} / {rewards.today_cap} pts
                    </span>
                  </div>
                  <div className="rw-bar">
                    <div className="rw-bar-fill" style={{ width: `${Math.min(100, rewards.today_percent)}%` }} />
                  </div>
                </div>
              )}

              <div className="rw-hero-stats">
                <div className="rw-stat-chip">
                  <strong>{rewards.owned}</strong>
                  <span>Owned</span>
                </div>
                {rewards.play_time && (
                  <div className="rw-stat-chip">
                    <strong>{rewards.play_time}</strong>
                    <span>Play time</span>
                  </div>
                )}
                <div className="rw-stat-chip">
                  <strong>{rewards.ready}</strong>
                  <span>Ready</span>
                </div>
              </div>
            </div>
          )}

          {loading && !rewards && !activity && !trophies ? (
            <div className="empty-state">
              <RefreshCw size={20} className="gm-spin" />
              <strong>Loading…</strong>
            </div>
          ) : tab === 'missions' ? (
            !rewards ? (
              <div className="empty-state" style={{ minHeight: 240 }}>
                <Gift size={24} />
                <strong>Rewards unavailable</strong>
                <p>Rewards and missions are not enabled on this server.</p>
              </div>
            ) : (
              <>
                {rewards.ready_tiles.length > 0 && (
                  <>
                    <div className="rw-shelf-head">
                      <span className="rw-shelf-title">Ready to claim · {rewards.ready_tiles.length}</span>
                    </div>
                    <div className="rw-grid">
                      {rewards.ready_tiles.map((tile) => renderMissionTile(tile, 'work'))}
                    </div>
                  </>
                )}

                {rewards.tiles.length > 0 && (
                  <>
                    <div className="rw-shelf-head">
                      <span className="rw-shelf-title">In progress · {rewards.tiles.length}</span>
                    </div>
                    <div className="rw-grid">
                      {rewards.tiles.map((tile) => renderMissionTile(tile, 'work'))}
                    </div>
                  </>
                )}

                {(rewards.done ?? []).length > 0 && (
                  <>
                    <div className="rw-shelf-head">
                      <span className="rw-shelf-title">Completed · {rewards.done.length}</span>
                    </div>
                    <div className="rw-grid">
                      {rewards.done.map((tile) => renderMissionTile(tile, 'done'))}
                    </div>
                  </>
                )}

                {rewards.ledger.length > 0 && (
                  <>
                    <div className="rw-shelf-head">
                      <History size={13} style={{ color: 'var(--text-muted)' }} />
                      <span className="rw-shelf-title">Recent points</span>
                    </div>
                    <div className="rw-ledger-grid">
                      {rewards.ledger.slice(0, 12).map((entry, idx) => (
                        <div key={`${entry.title}-${idx}`} className="rw-ledger-card">
                          {entry.img ? (
                            <img
                              src={resolveMediaUrl(entry.img)}
                              alt=""
                              className="rw-ledger-img"
                              loading="lazy"
                            />
                          ) : (
                            <span className="rw-ledger-img" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Sparkles size={14} style={{ color: 'var(--teal)' }} />
                            </span>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="truncate" style={{ fontSize: 12.5, fontWeight: 550 }}>{entry.title}</div>
                            {entry.sub && <div className="truncate" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{entry.sub}</div>}
                          </div>
                          <span className={`badge ${entry.delta >= 0 ? 'badge-teal' : ''}`} style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                            {entry.points || (entry.delta >= 0 ? `+${entry.delta}` : `${entry.delta}`)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )
          ) : tab === 'shop' ? (
            !rewards ? (
              <div className="empty-state" style={{ minHeight: 240 }}>
                <ShoppingBag size={24} />
                <strong>Shop unavailable</strong>
              </div>
            ) : (
              <>
                {(shopScreenMode !== 'categories' || trimmedShopQuery || shopAffordableOnly) && (
                  <nav className="rw-shop-nav" aria-label="Shop categories breadcrumb">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={openShopRoot}
                    >
                      <ArrowLeft size={13} /> All categories
                    </button>
                    <div className="rw-crumbs">
                      <button type="button" className="rw-crumb" onClick={openShopRoot}>
                        Shop
                      </button>
                      {activeShopCategory && (
                        <>
                          <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          {shopSub ? (
                            <button
                              type="button"
                              className="rw-crumb"
                              onClick={() => openShopCategory(activeShopCategory.key)}
                            >
                              {activeShopCategory.label}
                            </button>
                          ) : (
                            <span className="rw-crumb is-current">{activeShopCategory.label}</span>
                          )}
                        </>
                      )}
                      {activeShopCategory && shopSub && (
                        <>
                          <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          <span className="rw-crumb is-current">
                            {shopSub === 'all' ? 'All' : activeShopSub?.label || shopSub}
                          </span>
                        </>
                      )}
                      {!activeShopCategory && (trimmedShopQuery || shopAffordableOnly) && (
                        <>
                          <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          <span className="rw-crumb is-current">
                            {trimmedShopQuery ? `Search: ${trimmedShopQuery}` : 'Affordable'}
                          </span>
                        </>
                      )}
                    </div>
                  </nav>
                )}

                <div className="rw-shop-tools">
                  <div className="rw-search-wrap">
                    <Search size={14} className="rw-search-icon" />
                    <input
                      type="search"
                      className="gm-search rw-search-input"
                      value={shopQuery}
                      onChange={(e) => {
                        setShopQuery(e.target.value);
                        setShopPage(1);
                      }}
                      placeholder={shopSearchPlaceholder}
                      aria-label={shopSearchPlaceholder}
                    />
                    {shopQuery && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Clear search"
                        onClick={() => {
                          setShopQuery('');
                          setShopPage(1);
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`rw-chip${shopAffordableOnly ? ' is-active' : ''}`}
                    aria-pressed={shopAffordableOnly}
                    onClick={() => {
                      setShopAffordableOnly((v) => !v);
                      setShopPage(1);
                    }}
                  >
                    Affordable only
                  </button>

                  {hasShopFilter && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setShopQuery('');
                        setShopAffordableOnly(false);
                        setShopSlot('');
                        setShopRarity('');
                        setShopPage(1);
                      }}
                    >
                      Clear
                    </button>
                  )}

                  {shopScreenMode === 'subcategories' && activeShopCategory && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => openShopSubCategory('all')}
                    >
                      View all {activeShopCategory.items.length}
                    </button>
                  )}
                </div>

                {shopScreenMode === 'categories' ? (
                  <div aria-label="Shop categories" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {coreShopCategories.length > 0 && gameShopCategories.length > 0 ? (
                      <>
                        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div className="rw-shelf-head">
                            <span className="rw-shelf-title">Profile &amp; App · {coreShopCategories.length}</span>
                          </div>
                          <div className="rw-cat-grid">
                            {coreShopCategories.map((cat) => {
                              const priceText = formatPriceRange(cat.minPrice, cat.maxPrice);
                              return (
                                <button
                                  key={cat.key}
                                  type="button"
                                  className="rw-cat-card"
                                  onClick={() => openShopCategory(cat.key)}
                                >
                                  <div
                                    className={`rw-cat-art${cat.wide ? ' is-wide' : ' is-mosaic'}${cat.previews.length <= 1 ? ' is-single' : ''}`}
                                  >
                                    {cat.previews.length > 0 ? (
                                      cat.previews.map((src) => <img key={src} src={src} alt="" loading="lazy" />)
                                    ) : (
                                      <span className="rw-art-fallback">
                                        <ShoppingBag size={22} />
                                      </span>
                                    )}
                                  </div>
                                  <div className="rw-cat-body">
                                    <div className="rw-cat-head">
                                      <span className="rw-cat-title">{cat.label}</span>
                                      {cat.affordable > 0 && (
                                        <span className="badge badge-teal">{cat.affordable} affordable</span>
                                      )}
                                    </div>
                                    {cat.subLabel && <div className="rw-cat-sub">{cat.subLabel}</div>}
                                    <div className="rw-cat-foot">
                                      <span>
                                        {cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}
                                        {priceText ? ` · ${priceText}` : ''}
                                      </span>
                                      <ChevronRight size={14} />
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </section>

                        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div className="rw-shelf-head">
                            <span className="rw-shelf-title">Games · {gameShopCategories.length}</span>
                          </div>
                          <div className="rw-cat-grid">
                            {gameShopCategories.map((cat) => {
                              const priceText = formatPriceRange(cat.minPrice, cat.maxPrice);
                              return (
                                <button
                                  key={cat.key}
                                  type="button"
                                  className="rw-cat-card"
                                  onClick={() => openShopCategory(cat.key)}
                                >
                                  <div
                                    className={`rw-cat-art is-mosaic is-game${cat.previews.length <= 1 ? ' is-single' : ''}`}
                                  >
                                    {cat.previews.length > 0 ? (
                                      cat.previews.map((src) => <img key={src} src={src} alt="" loading="lazy" />)
                                    ) : (
                                      <span className="rw-art-fallback">
                                        <Gamepad2 size={22} />
                                      </span>
                                    )}
                                  </div>
                                  <div className="rw-cat-body">
                                    <div className="rw-cat-head">
                                      <span className="rw-cat-title">{cat.label}</span>
                                      {cat.affordable > 0 && (
                                        <span className="badge badge-teal">{cat.affordable} affordable</span>
                                      )}
                                    </div>
                                    {cat.subLabel && <div className="rw-cat-sub">{cat.subLabel}</div>}
                                    <div className="rw-cat-foot">
                                      <span>
                                        {cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}
                                        {priceText ? ` · ${priceText}` : ''}
                                      </span>
                                      <ChevronRight size={14} />
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      </>
                    ) : (
                      <div className="rw-cat-grid">
                        {shopCategories.map((cat) => {
                          const priceText = formatPriceRange(cat.minPrice, cat.maxPrice);
                          return (
                            <button
                              key={cat.key}
                              type="button"
                              className="rw-cat-card"
                              onClick={() => openShopCategory(cat.key)}
                            >
                              <div
                                className={`rw-cat-art${cat.wide ? ' is-wide' : ' is-mosaic'}${cat.isGame ? ' is-game' : ''}${cat.previews.length <= 1 ? ' is-single' : ''}`}
                              >
                                {cat.previews.length > 0 ? (
                                  cat.previews.map((src) => <img key={src} src={src} alt="" loading="lazy" />)
                                ) : (
                                  <span className="rw-art-fallback">
                                    {cat.isGame ? <Gamepad2 size={22} /> : <ShoppingBag size={22} />}
                                  </span>
                                )}
                              </div>
                              <div className="rw-cat-body">
                                <div className="rw-cat-head">
                                  <span className="rw-cat-title">{cat.label}</span>
                                  {cat.affordable > 0 && (
                                    <span className="badge badge-teal">{cat.affordable} affordable</span>
                                  )}
                                </div>
                                {cat.subLabel && <div className="rw-cat-sub">{cat.subLabel}</div>}
                                <div className="rw-cat-foot">
                                  <span>
                                    {cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}
                                    {priceText ? ` · ${priceText}` : ''}
                                  </span>
                                  <ChevronRight size={14} />
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : shopScreenMode === 'subcategories' ? (
                  <div className="rw-cat-grid" aria-label={`${activeShopCategory?.label || 'Shop'} subcategories`}>
                    {shopSubCategories.map((sub) => {
                      const priceText = formatPriceRange(sub.minPrice, sub.maxPrice);
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          className="rw-cat-card"
                          onClick={() => openShopSubCategory(sub.key)}
                        >
                          <div
                            className={`rw-cat-art${sub.wide ? ' is-wide' : ' is-mosaic'}${sub.isGame ? ' is-game' : ''}${sub.previews.length <= 1 ? ' is-single' : ''}`}
                          >
                            {sub.previews.length > 0 ? (
                              sub.previews.map((src) => <img key={src} src={src} alt="" loading="lazy" />)
                            ) : (
                              <span className="rw-art-fallback">
                                {sub.isGame ? <Gamepad2 size={22} /> : <ShoppingBag size={22} />}
                              </span>
                            )}
                          </div>
                          <div className="rw-cat-body">
                            <div className="rw-cat-head">
                              <span className="rw-cat-title">{sub.label}</span>
                              {sub.affordable > 0 && (
                                <span className="badge badge-teal">{sub.affordable} affordable</span>
                              )}
                            </div>
                            {sub.subLabel && <div className="rw-cat-sub">{sub.subLabel}</div>}
                            <div className="rw-cat-foot">
                              <span>
                                {sub.items.length} {sub.items.length === 1 ? 'item' : 'items'}
                                {priceText ? ` · ${priceText}` : ''}
                              </span>
                              <ChevronRight size={14} />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {activeShopCategory &&
                      shopSubCategories.length >= 2 &&
                      shopSubCategories.length <= 8 &&
                      !trimmedShopQuery &&
                      !shopAffordableOnly && (
                        <div className="gm-filter-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={`rw-chip${!shopSub || shopSub === 'all' ? ' is-active' : ''}`}
                            onClick={() => openShopSubCategory('all')}
                          >
                            All
                          </button>
                          {shopSubCategories.map((sub) => (
                            <button
                              key={sub.key}
                              type="button"
                              className={`rw-chip${shopSub === sub.key ? ' is-active' : ''}`}
                              onClick={() => openShopSubCategory(sub.key)}
                            >
                              {sub.label}
                            </button>
                          ))}
                        </div>
                      )}

                    {activeShopCategory?.isGame &&
                      availableRarities.length >= 2 &&
                      activeShopSub?.filterBy !== 'rarity' &&
                      !trimmedShopQuery &&
                      !shopAffordableOnly && (
                        <div className="gm-filter-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={`rw-chip${shopRarity === '' ? ' is-active' : ''}`}
                            onClick={() => {
                              setShopRarity('');
                              setShopPage(1);
                            }}
                          >
                            All rarities
                          </button>
                          {availableRarities.map((r) => (
                            <button
                              key={r}
                              type="button"
                              className={`rw-chip${shopRarity === r ? ' is-active' : ''}`}
                              onClick={() => {
                                setShopRarity(r);
                                setShopPage(1);
                              }}
                            >
                              {formatRarityLabel(r)}
                            </button>
                          ))}
                        </div>
                      )}

                    {activeShopSub &&
                      activeShopSub.filterBy !== 'slot' &&
                      activeShopSub.slots.length >= 2 &&
                      !trimmedShopQuery &&
                      !shopAffordableOnly && (
                        <div className="gm-filter-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={`rw-chip${shopSlot === '' ? ' is-active' : ''}`}
                            onClick={() => {
                              setShopSlot('');
                              setShopPage(1);
                            }}
                          >
                            All slots
                          </button>
                          {activeShopSub.slots.map((sl) => (
                            <button
                              key={sl}
                              type="button"
                              className={`rw-chip${shopSlot === sl ? ' is-active' : ''}`}
                              onClick={() => {
                                setShopSlot(sl);
                                setShopPage(1);
                              }}
                            >
                              {formatSlotLabel(sl)}
                            </button>
                          ))}
                        </div>
                      )}

                    {shopFilteredItems.length === 0 ? (
                      <div className="empty-state" style={{ minHeight: 200 }}>
                        <ShoppingBag size={24} />
                        <strong>No items match your filter</strong>
                        <p>Try clearing the search query or turning off Affordable only.</p>
                        {hasShopFilter && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setShopQuery('');
                              setShopAffordableOnly(false);
                              setShopSlot('');
                              setShopRarity('');
                              setShopPage(1);
                            }}
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        {shopDisplayGroups.map((group) => (
                          <section key={group.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div className="rw-shelf-head">
                              {group.gameImg && (
                                <img src={resolveMediaUrl(group.gameImg)} alt="" className="rw-shelf-icon" loading="lazy" />
                              )}
                              <span className="rw-shelf-title">
                                {group.label} · {group.totalCount}
                              </span>
                            </div>
                            <div className={`rw-grid${group.wide ? ' is-wide' : ''}`}>
                              {group.items.map((item) => renderShopItem(item, group.wide))}
                            </div>
                          </section>
                        ))}

                        {shopPageSlice.totalPages > 1 && (
                          <nav className="rw-pager" aria-label="Shop pagination">
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={shopPageSlice.page <= 1}
                              onClick={() => {
                                setShopPage((p) => Math.max(1, p - 1));
                                scrollShopTop();
                              }}
                            >
                              Previous
                            </button>
                            <span className="rw-pager-sum">
                              Page {shopPageSlice.page} of {shopPageSlice.totalPages} · {shopPageSlice.totalItems} items
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={shopPageSlice.page >= shopPageSlice.totalPages}
                              onClick={() => {
                                setShopPage((p) => Math.min(shopPageSlice.totalPages, p + 1));
                                scrollShopTop();
                              }}
                            >
                              Next
                            </button>
                          </nav>
                        )}
                      </>
                    )}
                  </>
                )}

                {(rewards.upcoming ?? []).length > 0 &&
                  !trimmedShopQuery &&
                  !shopAffordableOnly &&
                  !shopRarity &&
                  (!shopSub || shopSub === 'all') &&
                  shopPageSlice.page === 1 &&
                  (() => {
                    const upcomingVisible = activeShopCategory
                      ? activeShopCategory.isGame
                        ? rewards.upcoming.filter(
                            (it) =>
                              it.kind === 'game_cosmetic' &&
                              Boolean(
                                it.where?.toLowerCase().includes(activeShopCategory.label.toLowerCase()),
                              ),
                          )
                        : rewards.upcoming.filter((it) => (it.kind || 'other') === activeShopCategory.kind)
                      : rewards.upcoming;
                    if (upcomingVisible.length === 0) return null;
                    return (
                      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="rw-shelf-head">
                          <span className="rw-shelf-title">Coming soon · {upcomingVisible.length}</span>
                        </div>
                        <div className="rw-grid">
                          {upcomingVisible.map((item) => renderShopItem({ ...item, soon: true }))}
                        </div>
                      </section>
                    );
                  })()}
              </>
            )
          ) : tab === 'mine' ? (
            !rewards || (rewards.mine ?? []).length === 0 ? (
              <div className="empty-state" style={{ minHeight: 240 }}>
                <Layers size={24} />
                <strong>No items collected yet</strong>
                <p>Badges from missions and items redeemed from the shop appear here.</p>
              </div>
            ) : (
              <>
                {rewards.mine.map((group) => (
                  <section key={group.kind + (group.game || '') + group.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="rw-shelf-head">
                      {group.game_img && (
                        <img src={resolveMediaUrl(group.game_img)} alt="" className="rw-shelf-icon" loading="lazy" />
                      )}
                      <span className="rw-shelf-title">
                        {group.label} · {(group.tiles?.length ?? 0) + (group.items?.length ?? 0)}
                      </span>
                    </div>
                    <div className={`rw-grid${group.wide ? ' is-wide' : ''}`}>
                      {(group.tiles ?? []).map((tile) => renderMissionTile(tile, 'mine'))}
                      {(group.items ?? []).map((item) => renderShopItem({ ...item, owned: true }, group.wide))}
                    </div>
                  </section>
                ))}
              </>
            )
          ) : tab === 'activity' ? (
            !activity || activity.titles.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 240 }}>
                <Activity size={24} />
                <strong>No play activity recorded yet</strong>
                <p>Online play sessions across your linked consoles appear here automatically.</p>
              </div>
            ) : (
              <>
                <div className="rw-stats-grid">
                  <div className="rw-stat-card">
                    <span className="rw-stat-label">Total play time</span>
                    <span className="rw-stat-value">{formatPlayDuration(activity.total_seconds)}</span>
                  </div>
                  <div className="rw-stat-card">
                    <span className="rw-stat-label">Games played</span>
                    <span className="rw-stat-value">{activity.titles.length}</span>
                  </div>
                  <div className="rw-stat-card">
                    <span className="rw-stat-label">Sessions</span>
                    <span className="rw-stat-value">{activity.sessions}</span>
                  </div>
                </div>

                <div className="rw-activity-grid">
                  {[...activity.titles]
                    .sort((a, b) => (b.seconds || 0) - (a.seconds || 0))
                    .map((t) => {
                      const pct = Math.max(4, Math.round(((t.seconds || 0) / topPlaySeconds) * 100));
                      const cat =
                        catalogueLookup.byId.get((t.title_id || '').toLowerCase()) ??
                        catalogueLookup.byName.get((t.title || '').toLowerCase());
                      return (
                        <div key={`${t.network}-${t.title_id}`} className="rw-activity-card">
                          {cat?.art_url ? (
                            <img src={resolveMediaUrl(cat.art_url)} alt="" className="rw-activity-art" loading="lazy" />
                          ) : (
                            <span className="rw-activity-art-fallback">
                              <Gamepad2 size={18} />
                            </span>
                          )}
                          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <strong className="truncate" style={{ fontSize: 12.5 }}>{t.title || cat?.name || t.title_id}</strong>
                              <span className="badge">{networkLabel(t.network)}</span>
                            </div>
                            <div className="rw-bar">
                              <div className="rw-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                              {formatPlayDuration(t.seconds)} · {t.sessions} session{t.sessions === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )
          ) : !trophies || !trophies.linked ? (
            <div className="empty-state" style={{ minHeight: 260 }}>
              <Award size={26} />
              <strong>No PlayStation 3 account linked</strong>
              <p>Link your PS3 account in Preferences to view synced trophies here.</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => openPreferences('account')}
              >
                Link PS3 in Preferences
              </button>
            </div>
          ) : (() => {
            const statMap = new Map<string, { key: string; value: string; n?: number }>();
            for (const st of trophies.stats ?? []) {
              const suffix = (st.key.split('.').pop() || st.key).toLowerCase();
              statMap.set(suffix, st);
            }
            const labelForStat = (suffix: string) => {
              switch (suffix) {
                case 'total':
                  return 'Total trophies';
                case 'points':
                  return 'Trophy score';
                case 'games':
                  return 'Games';
                case 'platinum':
                  return 'Platinum';
                case 'gold':
                  return 'Gold';
                case 'silver':
                  return 'Silver';
                case 'bronze':
                  return 'Bronze';
                default:
                  return suffix ? suffix.charAt(0).toUpperCase() + suffix.slice(1) : 'Stat';
              }
            };
            const gradeKeys: Array<{ key: 'platinum' | 'gold' | 'silver' | 'bronze'; label: string; color: string }> = [
              { key: 'platinum', label: 'Platinum', color: '#a5c8f0' },
              { key: 'gold', label: 'Gold', color: '#e5b94c' },
              { key: 'silver', label: 'Silver', color: '#b8c0cc' },
              { key: 'bronze', label: 'Bronze', color: '#cd8a5b' },
            ];
            const summaryEntries: Array<{ key: string; label: string; value: string }> = [];
            for (const k of ['total', 'points', 'games']) {
              const s = statMap.get(k);
              if (s) summaryEntries.push({ key: k, label: labelForStat(k), value: s.value });
            }
            for (const [k, s] of statMap.entries()) {
              if (
                k !== 'total' &&
                k !== 'points' &&
                k !== 'games' &&
                k !== 'platinum' &&
                k !== 'gold' &&
                k !== 'silver' &&
                k !== 'bronze'
              ) {
                summaryEntries.push({ key: k, label: labelForStat(k), value: s.value });
              }
            }
            const hasGrades = gradeKeys.some((g) => statMap.has(g.key));
            const formatTrophyDate = (raw?: string) => {
              if (!raw) return '';
              const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
              if (!m) return raw;
              const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
              if (Number.isNaN(d.getTime())) return raw;
              return `Last earned ${d.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
              })}`;
            };
            const formatRowValue = (val?: string) => {
              const trimmed = (val || '').trim();
              if (/^\d+$/.test(trimmed)) {
                const n = Number(trimmed);
                return `${n} ${n === 1 ? 'trophy' : 'trophies'}`;
              }
              return trimmed;
            };
            return (
              <>
                <div className="rw-trophy-hero">
                  <div className="rw-trophy-hero-top">
                    <div className="rw-trophy-identity">
                      <span className="rw-trophy-emblem" aria-hidden="true">
                        <Trophy size={18} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="rw-trophy-psn truncate">
                          {trophies.heading ? `PSN · ${trophies.heading}` : 'PlayStation 3 Trophies'}
                        </div>
                        <div className="rw-trophy-sub">Synced from PlayStation Network</div>
                      </div>
                    </div>
                    <span className="badge">PlayStation 3</span>
                  </div>

                  {summaryEntries.length > 0 && (
                    <div className="rw-stats-grid">
                      {summaryEntries.map((st) => (
                        <div key={st.key} className="rw-stat-card is-inset">
                          <span className="rw-stat-label">{st.label}</span>
                          <span className="rw-stat-value">{st.value}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {hasGrades && (
                    <div className="rw-trophy-grades">
                      {gradeKeys.map((g) => (
                        <div key={g.key} className="rw-trophy-grade">
                          <span className="rw-trophy-grade-head">
                            <span
                              className="rw-trophy-grade-dot"
                              style={{ background: g.color }}
                              aria-hidden="true"
                            />
                            <span className="rw-trophy-grade-label">{g.label}</span>
                          </span>
                          <span className="rw-trophy-grade-count" style={{ color: g.color }}>
                            {statMap.get(g.key)?.value ?? '0'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {trophies.rows.length === 0 ? (
                  <div className="surface-card empty-state" style={{ minHeight: 160 }}>
                    <Trophy size={22} />
                    <strong>No trophies synced yet</strong>
                    <p>Unlock trophies on your PS3 and sync from the XMB to see your games and trophy counts here.</p>
                  </div>
                ) : (
                  <>
                    <div className="rw-shelf-head">
                      <span className="rw-shelf-title">
                        Synced games · {trophies.rows.length}
                      </span>
                    </div>
                    <div className="rw-trophy-grid">
                      {trophies.rows.map((row, i) => {
                        const cat =
                          catalogueLookup.byId.get((row.title || '').toLowerCase()) ??
                          catalogueLookup.byName.get((row.title || '').toLowerCase());
                        const subText = formatTrophyDate(row.sub);
                        const valText = formatRowValue(row.value);
                        return (
                          <div key={`${row.title}-${i}`} className="rw-trophy-card">
                            {cat?.art_url ? (
                              <img
                                src={resolveMediaUrl(cat.art_url)}
                                alt=""
                                className="rw-trophy-art"
                                loading="lazy"
                              />
                            ) : (
                              <span className="rw-trophy-art-fallback" aria-hidden="true">
                                <Trophy size={18} />
                              </span>
                            )}
                            <div className="rw-trophy-card-body">
                              <div className="rw-trophy-card-head">
                                <div style={{ minWidth: 0 }}>
                                  <strong className="rw-trophy-card-title truncate">{row.title}</strong>
                                  {subText && <div className="rw-trophy-card-sub">{subText}</div>}
                                </div>
                                {valText && <span className="rw-trophy-count">{valText}</span>}
                              </div>
                              {typeof row.percent === 'number' && row.percent >= 0 && (
                                <div className="rw-bar">
                                  <div
                                    className="rw-bar-fill"
                                    style={{ width: `${Math.min(100, row.percent)}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Mission / Badge Ladder Detail Modal */}
      {selectedTile && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedTile(null)}>
          <div className="modal-dialog" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {selectedTile.tile.img && (
                  <img
                    src={resolveMediaUrl(selectedTile.tile.img)}
                    alt=""
                    style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 6, background: 'var(--bg-raised)', padding: 2 }}
                  />
                )}
                <h3 className="truncate">{selectedTile.tile.name}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelectedTile(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {selectedTile.tile.description && (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                  {selectedTile.tile.description}
                </p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                <span>{selectedTile.tile.progress}</span>
                {selectedTile.tile.reward && <span className="badge badge-teal">{selectedTile.tile.reward}</span>}
              </div>
              {selectedTile.tile.tiers && selectedTile.tile.tiers.length > 0 && (
                <div className="rw-tiers-list">
                  {selectedTile.tile.tiers.map((tier, idx) => (
                    <div key={idx} className={`rw-tier-row${tier.state === 'locked' ? ' is-locked' : ''}`}>
                      {tier.img ? (
                        <img src={resolveMediaUrl(tier.img)} alt="" className="rw-tier-img" />
                      ) : (
                        <span className="rw-tier-img" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Award size={16} />
                        </span>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600 }}>{tier.finish}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {tier.target}{tier.points ? ` · ${tier.points}` : ''}
                        </div>
                      </div>
                      <span className={`badge ${tier.state === 'earned' || tier.ready ? 'badge-teal' : ''}`}>
                        {tier.state === 'earned' ? 'Earned' : tier.ready ? 'Ready' : tier.state === 'current' ? 'In progress' : 'Locked'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setSelectedTile(null)}>
                Close
              </button>
              {selectedTile.mode === 'work' && selectedTile.tile.state === 'ready' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyId !== null || rewards?.frozen}
                  onClick={() => void handleClaim(selectedTile.tile.mission_id, selectedTile.tile.period)}
                >
                  {selectedTile.tile.claim_text || 'Claim'}
                </button>
              )}
              {selectedTile.mode === 'mine' && (
                <button
                  type="button"
                  className={`btn ${selectedTile.tile.equipped ? '' : 'btn-primary'}`}
                  disabled={busyId !== null || rewards?.frozen}
                  onClick={() =>
                    void handleEquip('badge', selectedTile.tile.equipped ? '' : selectedTile.tile.equip_item || '')
                  }
                >
                  {selectedTile.tile.equipped ? 'Unequip' : 'Equip badge'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shop Item Detail & Confirm Modal */}
      {selectedItem && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedItem(null)}>
          <div className="modal-dialog" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 className="truncate">{selectedItem.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setSelectedItem(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <RewardArtwork src={selectedItem.img} alt={selectedItem.name} wide={selectedItem.wide} fallbackText={selectedItem.name} />
              {selectedItem.description && (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>{selectedItem.description}</p>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                <span className="badge">{selectedItem.kind_label || selectedItem.kind}</span>
                {selectedItem.price != null && !selectedItem.owned && (
                  <span className="badge badge-teal">{selectedItem.price.toLocaleString()} pts</span>
                )}
                {selectedItem.where && <span>Used on: {selectedItem.where}</span>}
              </div>
              {!selectedItem.owned && selectedItem.need ? (
                <div className="gm-banner is-warn">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">
                    You need {selectedItem.need.toLocaleString()} more points to redeem this item.
                  </span>
                </div>
              ) : null}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setSelectedItem(null)}>
                Cancel
              </button>
              {selectedItem.kind === 'theme' && (
                <button
                  type="button"
                  className="btn"
                  disabled={busyId !== null}
                  onClick={() => void handleTogglePreview(selectedItem)}
                >
                  {previewTheme?.id === selectedItem.id ? 'Stop preview' : 'Preview theme'}
                </button>
              )}
              {selectedItem.owned ? (
                <button
                  type="button"
                  className={`btn ${selectedItem.equipped ? '' : 'btn-primary'}`}
                  disabled={busyId !== null || rewards?.frozen}
                  onClick={() => void handleEquip(selectedItem.kind, selectedItem.equipped ? '' : selectedItem.id)}
                >
                  {selectedItem.equipped ? 'Unequip' : 'Equip'}
                </button>
              ) : selectedItem.price != null ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedItem.affordable || busyId !== null || rewards?.frozen}
                  onClick={() => void handleRedeem(selectedItem.id)}
                >
                  Redeem for {selectedItem.price.toLocaleString()} pts
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
