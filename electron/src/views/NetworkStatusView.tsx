import { useInterfaceText } from '../i18n/interfaceText';
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import type { NetworkStatusData } from '../api/types';
import { useApp } from '../state/AppContext';
import './gaming.css';

function formatCheckTime(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatGeneratedTime(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function NetworkStatusView() {
  const ui = useInterfaceText();
  const { client, syncNetworkStatus } = useApp();

  const [data, setData] = useState<NetworkStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [initializedExpand, setInitializedExpand] = useState(false);

  const loadStatus = useCallback(
    async (background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await client.getNetworkStatus();
        setData(res);
        syncNetworkStatus(res);
        setError(null);
        setInitializedExpand((done) => {
          if (!done && Array.isArray(res.Networks)) {
            const initial = new Set<string>();
            for (const net of res.Networks) {
              if (net.Up < net.Total || net.State !== 'up') {
                initial.add(net.ID);
              }
            }
            if (initial.size === 0 && res.Networks[0]) {
              initial.add(res.Networks[0].ID);
            }
            setExpanded(initial);
          }
          return true;
        });
      } catch {
        setError(ui("ui.Could not reach status.openpak.org. Check your connection and refresh."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, syncNetworkStatus],
  );

  useEffect(() => {
    let alive = true;
    let pending = false;

    const poll = async (background: boolean) => {
      if (!alive || pending) return;
      if (background && document.hidden) return;
      pending = true;
      try {
        await loadStatus(background);
      } finally {
        pending = false;
      }
    };

    void poll(false);
    const timer = window.setInterval(() => {
      void poll(true);
    }, 60000);
    const onVis = () => {
      if (!document.hidden) void poll(true);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadStatus]);

  const toggleNet = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const networks = data?.Networks ?? [];
  const allExpanded = networks.length > 0 && networks.every((n) => expanded.has(n.ID));
  const operationalCount = data ? Math.max(0, data.Total - data.Down) : 0;
  const isAllUp = data ? data.Down === 0 : true;

  void initializedExpand;

  return (
    <section className="gm-view" aria-label={ui("ui.Network status")}>
      <div className="gm-toolbar">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 550 }}>
          <Activity size={14} style={{ color: 'var(--teal)' }} />
          {ui("ui.status.openpak.org")}
        </span>

        <div className="gm-toolbar-spacer" />

        {networks.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (allExpanded) setExpanded(new Set());
              else setExpanded(new Set(networks.map((n) => n.ID)));
            }}
          >
            {allExpanded ? ui("ui.Collapse all") : ui("ui.Expand all")}
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          title={ui("ui.Refresh status")}
          aria-label={ui("ui.Refresh status")}
          disabled={loading || refreshing}
          onClick={() => void loadStatus(true)}
        >
          <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner">
          {loading && !data ? (
            <div className="empty-state" role="status">
              <RefreshCw size={22} className="gm-spin" />
              <strong>{ui("ui.Checking network status…")}</strong>
            </div>
          ) : error && !data ? (
            <div className="empty-state" role="alert">
              <AlertCircle size={24} />
              <strong>{ui("ui.Status unavailable")}</strong>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void loadStatus(false)}
              >
                {ui("ui.Retry")}
              </button>
            </div>
          ) : data ? (
            <>
              {error && (
                <div className="gm-banner is-warn" role="status">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">{error}</span>
                </div>
              )}

              {/* Overall Status Banner */}
              <div className={`gm-stat-banner ${isAllUp ? 'is-up' : 'is-down'}`}>
                <div className="gm-stat-headline">
                  {isAllUp ? (
                    <CheckCircle2 size={22} style={{ color: 'var(--status-online)', flexShrink: 0 }} />
                  ) : (
                    <AlertCircle size={22} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                  )}
                  <div>
                    <h2>{data.Headline}</h2>
                    <small>
                      {ui("ui.Last updated")} {formatGeneratedTime(data.Generated)} {ui("ui.· auto-refreshes every 60s")}
                    </small>
                  </div>
                </div>

                <div className="gm-stat-metrics">
                  <div className="gm-stat-metric">
                    <strong style={{ color: 'var(--status-online)' }}>{operationalCount}</strong>
                    <small>{ui("ui.Operational")}</small>
                  </div>
                  <div className="gm-stat-metric">
                    <strong style={{ color: data.Down > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                      {data.Down}
                    </strong>
                    <small>{ui("ui.Down")}</small>
                  </div>
                </div>
              </div>

              {/* Per-Network Expandable Service Rows */}
              <div className="gm-stat-nets">
                {networks.map((net) => {
                  const isOpen = expanded.has(net.ID);
                  const netHealthy = net.Up === net.Total && net.State === 'up';
                  const netDown = net.Up === 0 && net.Total > 0;

                  return (
                    <article className="gm-stat-net" key={net.ID}>
                      <button
                        type="button"
                        className="gm-stat-net-head"
                        aria-expanded={isOpen}
                        onClick={() => toggleNet(net.ID)}
                      >
                        <span
                          className={`gm-dot ${netHealthy ? 'is-up' : netDown ? 'is-down' : 'is-warn'}`}
                        />
                        <span className="gm-stat-net-title">{net.Title}</span>
                        <span
                          className={`badge ${netHealthy ? 'badge-teal' : netDown ? 'badge-danger' : 'badge-warn'}`}
                        >
                          {net.Label}
                        </span>
                        <span className="badge">
                          {net.Up}/{net.Total}
                        </span>
                        <ChevronDown
                          size={16}
                          className={`gm-chevron ${isOpen ? 'is-open' : ''}`}
                        />
                      </button>

                      {isOpen && (
                        <div className="gm-stat-net-body">
                          {(net.Cats ?? []).map((cat) => (
                            <div key={`${net.ID}-${cat.Title}`}>
                              {cat.Title && <div className="gm-stat-cat-title">{cat.Title}</div>}
                              <div className="gm-stat-rows">
                                {(cat.Rows ?? []).map((row) => (
                                  <div className="gm-stat-row" key={`${net.ID}-${cat.Title}-${row.Name}`}>
                                    <span className={`gm-dot ${row.Up ? 'is-up' : 'is-down'}`} />
                                    <span className="gm-stat-row-name">{row.Name}</span>
                                    {row.Checked && (
                                      <span className="gm-stat-row-time">
                                        {formatCheckTime(row.Checked)}
                                      </span>
                                    )}
                                    {row.Latency && (
                                      <span className="gm-stat-row-lat">{row.Latency}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
