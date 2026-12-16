import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  Check,
  Gift,
  History,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { CompanionCard, PlayActivityData, RewardsSnapshot } from '../api/types';
import { useApp } from '../state/AppContext';
import './gaming.css';

type RewardsTab = 'missions' | 'shop' | 'activity' | 'trophies';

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
    case 'np': return 'PlayStation 3';
    case 'switch': return 'Nintendo Switch';
    case '3ds': return 'Nintendo 3DS';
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

export function RewardsView() {
  const { client } = useApp();

  const [tab, setTab] = useState<RewardsTab>('missions');
  const [rewards, setRewards] = useState<RewardsSnapshot | null>(null);
  const [activity, setActivity] = useState<PlayActivityData | null>(null);
  const [trophies, setTrophies] = useState<CompanionCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
        if (rRes.status === 'fulfilled') setRewards(rRes.value);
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
    [client],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleClaim = async (missionId: string, period: string) => {
    setBusyId(`claim:${missionId}`);
    setError(null);
    try {
      await client.claimReward(missionId, period);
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
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not update equipped item.');
    } finally {
      setBusyId(null);
    }
  };

  const topPlaySeconds = Math.max(1, ...(activity?.titles ?? []).map((t) => t.seconds || 0));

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
            <ShoppingBag size={13} /> Shop &amp; items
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

      <div className="gm-scroll">
        <div className="gm-inner gm-forum-inner">
          {error && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{error}</span>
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
                {/* Daily progress card */}
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <strong style={{ fontSize: 13 }}>Daily points</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {rewards.today_points} / {rewards.today_cap} pts
                      {rewards.play_time ? ` · ${rewards.play_time}` : ''}
                    </span>
                  </div>
                  <div style={{ height: 5, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, rewards.today_percent)}%`, height: '100%', background: 'var(--teal)' }} />
                  </div>
                </div>

                {/* Claimable missions */}
                {rewards.ready_tiles.length > 0 && (
                  <>
                    <div className="gm-section-head">
                      <span>Ready to claim ({rewards.ready_tiles.length})</span>
                    </div>
                    <div className="gm-forum-list">
                      {rewards.ready_tiles.map((tile) => (
                        <div key={tile.key} className="gm-forum-card" style={{ borderColor: 'var(--teal-border)' }}>
                          <div className="gm-forum-card-body">
                            <div className="gm-forum-card-head">
                              <span className="gm-forum-card-title">{tile.name}</span>
                              {tile.reward && <span className="badge badge-teal">{tile.reward}</span>}
                            </div>
                            <p className="gm-forum-card-preview">{tile.description || tile.label}</p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId !== null}
                            onClick={() => void handleClaim(tile.mission_id, tile.period)}
                          >
                            {tile.claim_text || 'Claim'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Active missions */}
                {rewards.tiles.length > 0 && (
                  <>
                    <div className="gm-section-head">
                      <span>In progress ({rewards.tiles.length})</span>
                    </div>
                    <div className="gm-forum-list">
                      {rewards.tiles.map((tile) => (
                        <div key={tile.key} className="gm-forum-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 13.5 }}>{tile.name}</strong>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {tile.progress} {tile.reward ? `· ${tile.reward}` : ''}
                            </span>
                          </div>
                          {tile.description && (
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{tile.description}</span>
                          )}
                          <div style={{ height: 4, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, tile.percent)}%`, height: '100%', background: 'var(--teal)' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Points history */}
                {rewards.ledger.length > 0 && (
                  <>
                    <div className="gm-section-head">
                      <span><History size={12} style={{ verticalAlign: -1, marginRight: 4 }} />Recent points</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {rewards.ledger.slice(0, 10).map((entry, idx) => (
                        <div key={`${entry.title}-${idx}`} className="surface-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px' }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 550 }}>{entry.title}</div>
                            {entry.sub && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{entry.sub}</div>}
                          </div>
                          <span className={`badge ${entry.delta >= 0 ? 'badge-teal' : ''}`} style={{ fontVariantNumeric: 'tabular-nums' }}>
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
                {rewards.shop.map((group) => (
                  <section key={group.kind + (group.game || '')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="gm-section-head">
                      <span>{group.label}</span>
                    </div>
                    <div className="gm-reports-grid">
                      {(group.items ?? []).map((item) => (
                        <article key={item.id} className="gm-report-tile">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <strong className="truncate" style={{ fontSize: 13 }}>{item.name}</strong>
                            <span className="badge">{item.kind_label || item.kind}</span>
                          </div>
                          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', flex: 1 }}>
                            {item.description}
                          </p>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--teal)' }}>
                              {item.owned ? 'Owned' : item.price != null ? `${item.price} pts` : 'Milestone'}
                            </span>
                            {item.owned ? (
                              <button
                                type="button"
                                className={`btn btn-sm ${item.equipped ? 'btn-primary' : ''}`}
                                disabled={busyId !== null}
                                onClick={() => void handleEquip(item.kind, item.equipped ? '' : item.id)}
                              >
                                {item.equipped ? <><Check size={12} /> Equipped</> : 'Equip'}
                              </button>
                            ) : item.price != null ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={!item.affordable || busyId !== null}
                                onClick={() => void handleRedeem(item.id)}
                              >
                                Redeem
                              </button>
                            ) : null}
                          </div>
                        </article>
                      ))}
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
                <div className="gm-network-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                  <div className="gm-net-tile">
                    <span className="gm-net-label">Total play time</span>
                    <span className="gm-net-count">{formatPlayDuration(activity.total_seconds)}</span>
                  </div>
                  <div className="gm-net-tile">
                    <span className="gm-net-label">Games played</span>
                    <span className="gm-net-count">{activity.titles.length}</span>
                  </div>
                  <div className="gm-net-tile">
                    <span className="gm-net-label">Sessions</span>
                    <span className="gm-net-count">{activity.sessions}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[...activity.titles]
                    .sort((a, b) => (b.seconds || 0) - (a.seconds || 0))
                    .map((t) => {
                      const pct = Math.max(4, Math.round(((t.seconds || 0) / topPlaySeconds) * 100));
                      return (
                        <div key={`${t.network}-${t.title_id}`} className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <strong className="truncate" style={{ fontSize: 13 }}>{t.title || t.title_id}</strong>
                              <span className="badge">{networkLabel(t.network)}</span>
                            </div>
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                              {formatPlayDuration(t.seconds)} · {t.sessions} session{t.sessions === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div style={{ height: 4, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--teal)' }} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )
          ) : !trophies || !trophies.linked ? (
            <div className="empty-state" style={{ minHeight: 240 }}>
              <Award size={24} />
              <strong>No PlayStation 3 account linked</strong>
              <p>Link your PS3 account in Preferences to view synced trophies here.</p>
            </div>
          ) : (
            <>
              {trophies.heading && (
                <div className="gm-section-head">
                  <span>PSN · {trophies.heading}</span>
                </div>
              )}
              {trophies.stats.length > 0 && (
                <div className="gm-network-grid" style={{ gridTemplateColumns: `repeat(${Math.min(4, trophies.stats.length)}, minmax(0, 1fr))` }}>
                  {trophies.stats.map((st) => (
                    <div key={st.key} className="gm-net-tile">
                      <span className="gm-net-label">{st.key.split('.').pop()}</span>
                      <span className="gm-net-count">{st.value}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {trophies.rows.map((row, i) => (
                  <div key={`${row.title}-${i}`} className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 13 }}>{row.title}</strong>
                        {row.sub && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{row.sub}</div>}
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--teal)' }}>{row.value}</span>
                    </div>
                    {typeof row.percent === 'number' && row.percent >= 0 && (
                      <div style={{ height: 4, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, row.percent)}%`, height: '100%', background: 'var(--teal)' }} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
