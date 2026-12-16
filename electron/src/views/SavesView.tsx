import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type { CloudSaveGame, SaveStorageStatus, SaveUsage, SaveVersion } from '../api/types';
import { GameArt } from '../components/BrandIcons';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';
import './gaming.css';

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function storageKindLabel(kind: string): string {
  switch (kind.toLowerCase()) {
    case 'gdrive':
      return 'Google Drive';
    case 'nextcloud':
      return 'Nextcloud';
    case 'webdav':
      return 'WebDAV';
    case 's3':
      return 'S3 storage';
    case 'dropbox':
      return 'Dropbox';
    case 'onedrive':
      return 'OneDrive';
    default:
      return kind ? kind.toUpperCase() : 'OpenPak Cloud';
  }
}

export function SavesView() {
  const { client } = useApp();

  const [saves, setSaves] = useState<CloudSaveGame[]>([]);
  const [usage, setUsage] = useState<SaveUsage | null>(null);
  const [storage, setStorage] = useState<SaveStorageStatus | null>(null);
  const [kinds, setKinds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [nextcloudUrl, setNextcloudUrl] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'version'; id: number; label: string }
    | { kind: 'title'; platform: string; titleId: string; name: string }
    | null
  >(null);

  const loadAll = useCallback(
    async (bg = false) => {
      if (bg) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [savesRes, storageRes, kindsRes] = await Promise.all([
          client.getSaves(),
          client.getSavesStorage().catch(() => null),
          client.getSavesStorageKinds().catch(() => ({})),
        ]);
        setSaves(savesRes.saves ?? []);
        setUsage(savesRes.usage ?? storageRes?.usage ?? null);
        setStorage(storageRes);
        setKinds(kindsRes ?? {});
      } catch (err: any) {
        setError(err?.message || 'Cloud saves are currently unavailable.');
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

  const visibleSaves = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return saves;
    return saves.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.title_id.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q),
    );
  }, [query, saves]);

  const toggleExpand = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownload = async (game: CloudSaveGame, ver: SaveVersion) => {
    const key = `dl-${ver.id}`;
    setBusyKey(key);
    setError(null);
    try {
      const blob = await client.downloadSaveVersion(ver.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${game.title_id}-v${ver.number}.bin`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setNotice(`Downloaded ${game.name} v${ver.number}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not download save version.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestore = async (game: CloudSaveGame, ver: SaveVersion) => {
    const key = `restore-${ver.id}`;
    setBusyKey(key);
    setError(null);
    try {
      await client.restoreSaveVersion(ver.id);
      setNotice(`Restored ${game.name} v${ver.number} as current backup.`);
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not restore save version.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setBusyKey('delete');
    setError(null);
    try {
      if (confirmDelete.kind === 'version') {
        await client.deleteSaveVersion(confirmDelete.id);
        setNotice(`Deleted ${confirmDelete.label}.`);
      } else {
        await client.deleteSaveTitle(confirmDelete.platform, confirmDelete.titleId);
        setNotice(`Deleted all cloud saves for ${confirmDelete.name}.`);
      }
      setConfirmDelete(null);
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not delete backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConnectOAuth = async (provider: string) => {
    setBusyKey(`oauth-${provider}`);
    setError(null);
    try {
      const { url } = await client.getSavesStorageOAuthUrl(provider);
      if (url) {
        await platformBridge.openExternal(url);
        setNotice(`Opened ${storageKindLabel(provider)} sign-in in your browser. Click Refresh once finished.`);
        setStorageModalOpen(false);
      }
    } catch (err: any) {
      setError(err?.message || `Could not start ${storageKindLabel(provider)} connection.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartNextcloud = async () => {
    const server = nextcloudUrl.trim();
    if (!server) return;
    setBusyKey('nc');
    setError(null);
    try {
      const { login_url } = await client.startNextcloudStorage(server);
      await platformBridge.openExternal(login_url);
      setNotice('Opened Nextcloud login in your browser. Refresh once connected.');
      setStorageModalOpen(false);
      setNextcloudUrl('');
    } catch (err: any) {
      setError(err?.message || 'Could not connect to Nextcloud server.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDisconnectStorage = async () => {
    setBusyKey('disconnect');
    setError(null);
    try {
      await client.disconnectSavesStorage();
      setNotice('Disconnected external storage.');
      await loadAll(true);
    } catch (err: any) {
      setError(err?.message || 'Could not disconnect storage.');
    } finally {
      setBusyKey(null);
    }
  };

  const usagePercent =
    usage && usage.allowance > 0
      ? Math.min(100, Math.round((usage.allowance_used / usage.allowance) * 100))
      : 0;

  return (
    <section className="gm-view" aria-label="Cloud saves">
      <div className="gm-toolbar">
        <label className="gm-search-box">
          <Search size={13} />
          <input
            type="text"
            placeholder="Search saved games…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={12} />
            </button>
          )}
        </label>

        <div className="gm-toolbar-spacer" />

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setStorageModalOpen(true)}
        >
          <HardDrive size={13} />
          {storage?.connected ? storageKindLabel(storage.kind) : 'Connect storage'}
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Refresh saves"
          aria-label="Refresh saves"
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

          {notice && (
            <div className="gm-banner" role="status" style={{ borderColor: 'var(--teal-border)', background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <CheckCircle2 size={14} />
              <span className="gm-banner-text">{notice}</span>
              <button type="button" className="icon-btn" onClick={() => setNotice(null)} aria-label="Dismiss">
                <X size={13} />
              </button>
            </div>
          )}

          {/* Storage summary strip */}
          {(storage || usage) && (
            <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Cloud size={15} style={{ color: 'var(--teal)' }} />
                  <strong style={{ fontSize: 13 }}>
                    {storage?.connected
                      ? `${storageKindLabel(storage.kind)} connected`
                      : 'OpenPak Save Allowance'}
                  </strong>
                  {storage?.account && <span className="badge">{storage.account}</span>}
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {usage
                    ? storage?.connected
                      ? `${formatBytes(usage.total)} backed up`
                      : `${formatBytes(usage.allowance_used)} / ${formatBytes(usage.allowance)}`
                    : ''}
                </span>
              </div>
              {usage && usage.allowance > 0 && !storage?.connected && (
                <div style={{ height: 5, borderRadius: 999, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                  <div style={{ width: `${usagePercent}%`, height: '100%', background: 'var(--teal)' }} />
                </div>
              )}
            </div>
          )}

          {loading && saves.length === 0 ? (
            <div className="empty-state">
              <RefreshCw size={20} className="gm-spin" />
              <strong>Loading cloud saves…</strong>
            </div>
          ) : visibleSaves.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 240 }}>
              <Cloud size={24} style={{ color: 'var(--teal)' }} />
              <strong>{query ? 'No matching saves' : 'No cloud saves yet'}</strong>
              <p>
                {query
                  ? 'Try a different game title or title ID.'
                  : 'Console save backups uploaded from your Nintendo Switch or Harbor appear here.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {visibleSaves.map((game) => {
                const key = `${game.platform}:${game.title_id}`;
                const isOpen = expanded.has(key);
                const latest = game.versions[0];
                const totalSize = game.versions.reduce((s, v) => s + (v.size || 0), 0);

                return (
                  <article key={key} className="gm-game-card">
                    <div
                      className="gm-game-head"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpand(key)}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, textAlign: 'left' }}
                      >
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <GameArt src={game.icon} size={34} radius={6} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                            <strong className="truncate" style={{ fontSize: 13.5 }}>{game.name}</strong>
                            <span className="badge">{game.platform.toUpperCase()}</span>
                            {latest?.console && <span className="badge badge-teal">{latest.console}</span>}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            {game.versions.length} backup{game.versions.length === 1 ? '' : 's'} · {formatBytes(totalSize)}
                            {latest ? ` · Last saved ${formatDate(latest.saved_at || latest.created_at)}` : ''}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        className="icon-btn"
                        title="Delete all backups for this game"
                        aria-label={`Delete all backups for ${game.name}`}
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'title',
                            platform: game.platform,
                            titleId: game.title_id,
                            name: game.name,
                          })
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {isOpen && (
                      <div className="gm-room-list">
                        {game.versions.map((ver, idx) => (
                          <div key={ver.id} className="gm-room-row" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                              <strong>v{ver.number}</strong>
                              {idx === 0 && <span className="badge badge-teal">Current</span>}
                              {ver.conflict && <span className="badge badge-warn">Conflict</span>}
                              <span style={{ color: 'var(--text-muted)' }}>{formatBytes(ver.size)}</span>
                              <span style={{ color: 'var(--text-faint)' }}>{formatDate(ver.saved_at || ver.created_at)}</span>
                              {ver.console && <span className="badge">{ver.console}</span>}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {idx > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busyKey !== null}
                                  onClick={() => void handleRestore(game, ver)}
                                >
                                  <RotateCcw size={12} /> Restore
                                </button>
                              )}
                              {ver.parts <= 1 && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busyKey !== null}
                                  onClick={() => void handleDownload(game, ver)}
                                >
                                  <Download size={12} /> Download
                                </button>
                              )}
                              <button
                                type="button"
                                className="icon-btn"
                                title="Delete backup version"
                                aria-label={`Delete version ${ver.number}`}
                                disabled={busyKey !== null}
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'version',
                                    id: ver.id,
                                    label: `${game.name} v${ver.number}`,
                                  })
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Storage provider modal */}
      {storageModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setStorageModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Cloud save storage</h3>
              <button type="button" className="icon-btn" onClick={() => setStorageModalOpen(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {storage?.connected ? (
                <div className="surface-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{storageKindLabel(storage.kind)}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {storage.account || storage.bucket || storage.url || 'Connected'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyKey !== null}
                    onClick={() => void handleDisconnectStorage()}
                  >
                    <Unlink size={13} /> Disconnect
                  </button>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Connect your own cloud storage to keep unlimited Switch &amp; Harbor save backups.
                </p>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(['gdrive', 'dropbox', 'onedrive'] as const)
                  .filter((k) => kinds[k] !== false)
                  .map((provider) => (
                    <button
                      key={provider}
                      type="button"
                      className="btn btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => void handleConnectOAuth(provider)}
                    >
                      <ExternalLink size={12} /> Connect {storageKindLabel(provider)}
                    </button>
                  ))}
              </div>

              {kinds.nextcloud !== false && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="url"
                    className="input"
                    placeholder="https://cloud.example.com (Nextcloud)"
                    value={nextcloudUrl}
                    onChange={(e) => setNextcloudUrl(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!nextcloudUrl.trim() || busyKey !== null}
                    onClick={() => void handleStartNextcloud()}
                  >
                    Connect
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConfirmDelete(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Delete cloud backup?</h3>
              <button type="button" className="icon-btn" onClick={() => setConfirmDelete(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 13 }}>
                {confirmDelete.kind === 'version'
                  ? `Permanently delete ${confirmDelete.label}? This cannot be undone.`
                  : `Permanently delete every cloud save backup for ${confirmDelete.name}?`}
              </p>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busyKey !== null}
                onClick={() => void handleConfirmedDelete()}
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
