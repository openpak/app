import { useInterfaceText } from '../i18n/interfaceText';
import { LinkRow } from '../components/LinkRow';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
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
import { fullOpenPakUrl } from '../components/GameDetailCard';
import { mobileCompanion } from '../state/mobileCompanion';
import { IonFilterSelect, IonSearchField, SectionTabs } from '../components/IonUI';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';
import './gaming.css';

type SortOption = 'recent' | 'name' | 'size';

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

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 3600) {
    const mins = Math.max(1, Math.floor(diffSec / 60));
    return `${mins}m ago`;
  }
  if (diffSec < 86400) {
    return `${Math.floor(diffSec / 3600)}h ago`;
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
    case 'pcloud':
      return 'pCloud';
    default:
      return kind ? kind.toUpperCase() : 'OpenPak Cloud';
  }
}

function platformLabel(platform: string): string {
  switch (platform.toLowerCase()) {
    case 'switch':
      return 'Switch';
    case 'wiiu':
    case 'wii-u':
      return 'Wii U';
    case '3ds':
      return '3DS';
    case 'wii':
      return 'Wii';
    case 'ds':
      return 'DS';
    case 'ps3':
      return 'PS3';
    case 'ps4':
      return 'PS4';
    case 'xbox':
      return 'Xbox';
    case 'xbox360':
    case 'x360':
      return 'Xbox 360';
    default:
      return platform ? platform.toUpperCase() : 'Console';
  }
}

function saveKey(game: CloudSaveGame): string {
  return `${game.platform}:${game.title_id}`;
}

function saveSource(game: CloudSaveGame): string {
  return (game.versions[0]?.console || '').trim();
}

function latestTimestamp(game: CloudSaveGame): number {
  const latest = game.versions[0];
  if (!latest) return 0;
  const ts = Date.parse(latest.saved_at || latest.created_at || '');
  return Number.isNaN(ts) ? 0 : ts;
}

function totalGameBytes(game: CloudSaveGame): number {
  return game.versions.reduce((sum, v) => sum + (v.size || 0), 0);
}

export function SavesView() {
  const ui = useInterfaceText();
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
  const [sourceFilter, setSourceFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [nextcloudOpen, setNextcloudOpen] = useState(false);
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

  const closeStorageModal = useCallback(() => {
    setStorageModalOpen(false);
    setNextcloudOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDelete) setConfirmDelete(null);
      else if (storageModalOpen) closeStorageModal();
      else if (selectedKey) setSelectedKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeStorageModal, confirmDelete, selectedKey, storageModalOpen]);

  const selectedGame = useMemo(
    () => (selectedKey ? saves.find((s) => saveKey(s) === selectedKey) ?? null : null),
    [saves, selectedKey],
  );

  useEffect(() => {
    if (selectedKey && !selectedGame && !loading) {
      setSelectedKey(null);
    }
  }, [loading, selectedGame, selectedKey]);

  const availableSources = useMemo(() => {
    const seen = new Set<string>();
    for (const s of saves) {
      const src = saveSource(s);
      if (src) seen.add(src);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [saves]);

  const visibleSaves = useMemo(() => {
    const q = query.trim().toLowerCase();
    return saves
      .filter((s) => {
        if (sourceFilter && saveSource(s).toLowerCase() !== sourceFilter.toLowerCase()) {
          return false;
        }
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.title_id.toLowerCase().includes(q) ||
          s.platform.toLowerCase().includes(q) ||
          saveSource(s).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'size') {
          return totalGameBytes(b) - totalGameBytes(a) || a.name.localeCompare(b.name);
        }
        return latestTimestamp(b) - latestTimestamp(a) || a.name.localeCompare(b.name);
      });
  }, [query, saves, sortBy, sourceFilter]);

  const totalBackups = useMemo(
    () => saves.reduce((sum, g) => sum + g.versions.length, 0),
    [saves],
  );
  const totalLocalBytes = useMemo(
    () => saves.reduce((sum, g) => sum + totalGameBytes(g), 0),
    [saves],
  );
  const conflictCount = useMemo(
    () => saves.reduce((sum, g) => sum + g.versions.filter((v) => v.conflict).length, 0),
    [saves],
  );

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
        setSelectedKey(null);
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
        closeStorageModal();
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
      setNotice(ui("ui.Opened Nextcloud login in your browser. Refresh once connected."));
      closeStorageModal();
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
      setNotice(ui("ui.Disconnected external storage."));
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

  const connectedKind = storage?.connected ? (storage.kind || '').toLowerCase() : '';
  const hasKindMap = Object.keys(kinds).length > 0;
  const isKindAvailable = (k: string) =>
    (hasKindMap ? kinds[k] === true : true) && connectedKind !== k;
  const oauthProviders = (['gdrive', 'onedrive', 'dropbox', 'pcloud'] as const).filter((k) =>
    isKindAvailable(k),
  );
  const showNextcloud = isKindAvailable('nextcloud');

  return (
    <section className="gm-view" aria-label={ui("ui.Cloud saves")}>
      <div className="gm-toolbar cp-save-tools">
        <IonSearchField
          value={query}
          onChange={setQuery}
          placeholder={ui("ui.Search saved games…")}
          ariaLabel="Search saved games"
        />

        {availableSources.length >= 2 && (
          <SectionTabs
            compactSelect
            placement="top"
            ariaLabel="Filter by source"
            value={sourceFilter}
            onChange={setSourceFilter}
            items={[{ value: '', label: mobileCompanion() ? 'All sources' : 'All' }, ...availableSources.map((src) => ({ value: src, label: src }))]}
          />
        )}

        <IonFilterSelect
          ariaLabel="Sort saved games"
          value={sortBy}
          onChange={setSortBy}
          options={[
            { value: 'recent', label: 'Recent' },
            { value: 'name', label: 'Name' },
            { value: 'size', label: 'Largest' },
          ]}
        />

        <div className="gm-toolbar-spacer" />

        {(!mobileCompanion() || !storage?.connected) && <button
          type="button"
          className="btn btn-sm"
          onClick={() => setStorageModalOpen(true)}
        >
          {storage?.connected && <span className="sv-conn-dot" aria-hidden="true" />}
          <HardDrive size={13} />
          {storage?.connected ? storageKindLabel(storage.kind) : ui("ui.Connect storage")}
        </button>}

        <button
          type="button"
          className="icon-btn"
          title={ui("ui.Refresh saves")}
          aria-label={ui("ui.Refresh saves")}
          disabled={loading || refreshing}
          onClick={() => void loadAll(true)}
        >
          <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner">
          {error && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{error}</span>
            </div>
          )}

          {notice && (
            <div
              className="gm-banner"
              role="status"
              style={{
                borderColor: 'var(--teal-border)',
                background: 'var(--teal-soft)',
                color: 'var(--teal)',
              }}
            >
              <CheckCircle2 size={14} />
              <span className="gm-banner-text">{notice}</span>
              <button type="button" className="icon-btn" onClick={() => setNotice(null)} aria-label={ui("ui.Dismiss")}>
                <X size={13} />
              </button>
            </div>
          )}

          {(storage || usage || saves.length > 0) && (
            <div className="sv-hero">
              <div className="sv-hero-storage">
                {mobileCompanion() && storage?.connected ? (
                  <button type="button" className="icon-btn" aria-label={`Manage ${storageKindLabel(storage.kind)} storage`} onClick={() => setStorageModalOpen(true)}>
                    <HardDrive size={19} />
                  </button>
                ) : <div className="sv-cloud-badge" aria-hidden="true">
                  <Cloud size={18} />
                </div>}
                <div className="sv-hero-storage-text">
                  <div className="sv-hero-title-row">
                    <strong>
                      {storage?.connected
                        ? `${storageKindLabel(storage.kind)} connected`
                        : 'OpenPak Save Allowance'}
                    </strong>
                    {storage?.last_error && (
                      <span className="badge badge-warn">{storage.last_error}</span>
                    )}
                  </div>
                  <span className="sv-hero-sub">
                    {storage?.connected
                      ? ui("ui.Automatic cross-device cloud backups")
                      : ui("ui.Connect Drive, Dropbox, OneDrive, or Nextcloud for unlimited backups")}
                  </span>
                  {usage && usage.allowance > 0 && !storage?.connected && (
                    <div className="sv-allowance-row">
                      <div className="sv-allowance-track" aria-hidden="true">
                        <div className="sv-allowance-fill" style={{ width: `${usagePercent}%` }} />
                      </div>
                      <span className="sv-allowance-text">
                        {formatBytes(usage.allowance_used)} / {formatBytes(usage.allowance)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="sv-hero-kpis">
                <div className="sv-kpi">
                  <span className="sv-kpi-label">{ui("ui.Games")}</span>
                  <span className="sv-kpi-val">{saves.length}</span>
                </div>
                <div className="sv-kpi">
                  <span className="sv-kpi-label">{ui("ui.Backups")}</span>
                  <span className="sv-kpi-val">{totalBackups}</span>
                </div>
                <div className="sv-kpi">
                  <span className="sv-kpi-label">{ui("ui.Backed up")}</span>
                  <span className="sv-kpi-val">{formatBytes(usage?.total ?? totalLocalBytes)}</span>
                </div>
                {conflictCount > 0 && (
                  <div className="sv-kpi is-warn">
                    <span className="sv-kpi-label">{ui("ui.Conflicts")}</span>
                    <span className="sv-kpi-val">{conflictCount}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {loading && saves.length === 0 ? (
            <div className="empty-state">
              <RefreshCw size={20} className="gm-spin" />
              <strong>{ui("ui.Loading cloud saves…")}</strong>
            </div>
          ) : visibleSaves.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 240 }}>
              <Cloud size={24} style={{ color: 'var(--teal)' }} />
              <strong>{query || sourceFilter ? ui("ui.No matching saves") : ui("ui.No cloud saves yet")}</strong>
              <p>
                {query || sourceFilter
                  ? ui("ui.Try clearing your search or source filter.")
                  : ui("ui.Console save backups uploaded from your Nintendo Switch or Harbor appear here.")}
              </p>
            </div>
          ) : (
            <div className={mobileCompanion() ? 'cp-links sv-rows' : 'sv-grid'}>
              {visibleSaves.map((game) => {
                const key = saveKey(game);
                const latest = game.versions[0];
                const totalSize = totalGameBytes(game);
                const source = saveSource(game);
                const hasConflict = game.versions.some((v) => v.conflict);
                const shortDate = formatShortDate(latest?.saved_at || latest?.created_at);
                const platform = platformLabel(game.platform);
                const distinctSource = source && source.toLowerCase() !== platform.toLowerCase();
                const backups = `${game.versions.length} backup${game.versions.length === 1 ? '' : 's'} · ${formatBytes(totalSize)}`;
                if (mobileCompanion()) {
                  return (
                    <LinkRow
                      key={key}
                      icon={<GameArt src={game.icon} size={64} radius={10} fit="contain" />}
                      title={game.name}
                      detail={
                        <>
                          <span className="sv-row-info">
                            <span>{distinctSource ? platform + ' · ' + source : platform}</span>
                            {shortDate && <span>{shortDate}</span>}
                          </span>
                          <span>{backups}</span>
                          {hasConflict && <strong className="sv-row-conflict">{ui("ui.Conflict")}</strong>}
                        </>
                      }
                      onClick={() => setSelectedKey(key)}
                    />
                  );
                }
                const bg = fullOpenPakUrl(game.icon);

                return (
                  <button
                    key={key}
                    type="button"
                    className={`sv-card ${selectedKey === key ? 'is-selected' : ''}`}
                    onClick={() => setSelectedKey(key)}
                  >
                    <div className="sv-card-media">
                      {bg && <img className="gm-art-backdrop" src={bg} alt="" loading="lazy" aria-hidden="true" />}
                      <div className="sv-card-art-fg">
                        <GameArt src={game.icon} size={72} radius={14} />
                      </div>
                      <span className="sv-card-plat">{platform}</span>
                      {hasConflict ? (
                        <span className="sv-card-conflict">{ui("ui.Conflict")}</span>
                      ) : distinctSource ? (
                        <span className="sv-card-source">{source}</span>
                      ) : null}
                    </div>

                    <div className="sv-card-body">
                      <strong className="sv-card-title">{game.name}</strong>
                      <div className="sv-card-meta">
                        <span>{backups}</span>
                        {shortDate && <span>{shortDate}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Layered Slide-Over Backup History Drawer */}
      {selectedGame && (
        <div
          className="sv-drawer-backdrop"
          onClick={() => setSelectedKey(null)}
        >
          <aside
            className="sv-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedGame.name} backup history`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sv-drawer-head">
              <GameArt src={selectedGame.icon} size={56} radius={12} />
              <div className="sv-drawer-head-info">
                <h3>{selectedGame.name}</h3>
                <div className="sv-drawer-tags">
                  <span className="badge">{platformLabel(selectedGame.platform)}</span>
                  <code className="gm-tid">{selectedGame.title_id}</code>
                </div>
                <span className="sv-drawer-sub">
                  {selectedGame.versions.length} {ui("ui.backup")}{selectedGame.versions.length === 1 ? '' : 's'} ·{' '}
                  {formatBytes(totalGameBytes(selectedGame))}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Close backup history")}
                onClick={() => setSelectedKey(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="sv-drawer-bar">
              <div className="sv-drawer-bar-title">
                <span>{ui("ui.Backup history")}</span>
                <span className="badge">{selectedGame.versions.length}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger-ghost"
                disabled={busyKey !== null}
                onClick={() =>
                  setConfirmDelete({
                    kind: 'title',
                    platform: selectedGame.platform,
                    titleId: selectedGame.title_id,
                    name: selectedGame.name,
                  })
                }
              >
                <Trash2 size={13} /> {ui("ui.Delete all")}
              </button>
            </div>

            <div className="sv-drawer-body">
              <div className="sv-ver-list">
                {selectedGame.versions.map((ver, idx) => (
                  <div key={ver.id} className={`sv-ver-card ${idx === 0 ? 'is-current' : ''}`}>
                    <div className="sv-ver-top">
                      <div className="sv-ver-badges">
                        <strong>v{ver.number}</strong>
                        {idx === 0 && <span className="badge badge-teal">{ui("ui.Current")}</span>}
                        {ver.conflict && <span className="badge badge-warn">{ui("ui.Conflict")}</span>}
                        {ver.pinned && <span className="badge">{ui("ui.Pinned")}</span>}
                        {ver.console && <span className="badge">{ver.console}</span>}
                      </div>
                      <span className="sv-ver-size">{formatBytes(ver.size)}</span>
                    </div>

                    <div className="sv-ver-meta">
                      <span>{formatDate(ver.saved_at || ver.created_at)}</span>
                      {ver.parts > 1 && <span>· {ver.parts} {ui("ui.parts")}</span>}
                      {ver.sha256 && <code className="gm-tid">#{ver.sha256.slice(0, 8)}</code>}
                    </div>

                    <div className="sv-ver-actions">
                      {idx > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyKey !== null}
                          onClick={() => void handleRestore(selectedGame, ver)}
                        >
                          <RotateCcw size={12} /> {ui("ui.Restore")}
                        </button>
                      )}
                      {ver.parts <= 1 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyKey !== null}
                          onClick={() => void handleDownload(selectedGame, ver)}
                        >
                          <Download size={12} /> {ui("ui.Download")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title={ui("ui.Delete backup version")}
                        aria-label={`Delete version ${ver.number}`}
                        disabled={busyKey !== null}
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'version',
                            id: ver.id,
                            label: `${selectedGame.name} v${ver.number}`,
                          })
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Storage provider modal */}
      {storageModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeStorageModal}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{ui("ui.Cloud save storage")}</h3>
              <button type="button" className="icon-btn" onClick={closeStorageModal} aria-label={ui("ui.Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {storage?.connected ? (
                <div className="surface-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{storageKindLabel(storage.kind)}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {ui("ui.Connected")}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyKey !== null}
                    onClick={() => void handleDisconnectStorage()}
                  >
                    <Unlink size={13} /> {ui("ui.Disconnect")}
                  </button>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Connect your own cloud storage to keep unlimited Switch &amp; Harbor save backups.
                </p>
              )}

              {(oauthProviders.length > 0 || showNextcloud) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {storage?.connected && (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {ui("ui.Switch to another provider")}
                    </span>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {oauthProviders.map((provider) => (
                      <button
                        key={provider}
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey !== null}
                        onClick={() => void handleConnectOAuth(provider)}
                      >
                        <ExternalLink size={12} /> {ui("ui.Connect")} {storageKindLabel(provider)}
                      </button>
                    ))}
                    {showNextcloud && (
                      <button
                        type="button"
                        className={`btn btn-sm ${nextcloudOpen ? 'btn-primary' : ''}`}
                        aria-expanded={nextcloudOpen}
                        disabled={busyKey !== null}
                        onClick={() => setNextcloudOpen((open) => !open)}
                      >
                        <Cloud size={12} /> {ui("ui.Connect Nextcloud")}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {showNextcloud && nextcloudOpen && (
                <form
                  style={{ display: 'flex', gap: 8 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleStartNextcloud();
                  }}
                >
                  <input
                    type="url"
                    className="input"
                    aria-label={ui("ui.Nextcloud server URL")}
                    placeholder={ui("ui.https://cloud.example.com")}
                    value={nextcloudUrl}
                    onChange={(e) => setNextcloudUrl(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-sm btn-primary"
                    disabled={!nextcloudUrl.trim() || busyKey !== null}
                  >
                    {ui("ui.Connect")}
                  </button>
                </form>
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
              <h3>{ui("ui.Delete cloud backup?")}</h3>
              <button type="button" className="icon-btn" onClick={() => setConfirmDelete(null)} aria-label={ui("ui.Close")}>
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
                {ui("ui.Cancel")}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busyKey !== null}
                onClick={() => void handleConfirmedDelete()}
              >
                <Trash2 size={13} /> {ui("ui.Delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
