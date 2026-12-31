import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../platform/companion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Search, SmilePlus, Sparkles, X } from 'lucide-react';
import type { GifItem, RewardsSnapshot } from '../api/types';
import { useOptionalApp } from '../state/AppContext';
import {
  extractRewardsStickers,
  formatStickerToken,
  PAKKA_STICKERS,
  type RewardStickerOption,
} from '../utils/stickers';
import { EmojiPicker } from './RichMessage';

export type MediaPickerTab = 'emoji' | 'gifs' | 'stickers';

export interface MediaPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (token: string) => void;
  onSelectGif: (item: GifItem) => void;
  onClose: () => void;
  allowGifs?: boolean;
  initialTab?: MediaPickerTab;
}

let cachedRewardsSnap: RewardsSnapshot | null = null;
let cachedRewardsBase = '';

function StickerTile({
  label,
  src,
  fallbackSrc,
  onClick,
}: {
  label: string;
  src: string;
  fallbackSrc?: string;
  onClick: () => void;
}) {
  const [imgSrc, setImgSrc] = useState(src);
  useEffect(() => {
    setImgSrc(src);
  }, [src]);

  return (
    <button
      type="button"
      className="media-picker-sticker-btn"
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <img
        src={imgSrc}
        alt={label}
        loading="lazy"
        onError={() => {
          if (fallbackSrc && imgSrc !== fallbackSrc) setImgSrc(fallbackSrc);
        }}
      />
      <span className="media-picker-sticker-label">{label}</span>
    </button>
  );
}

export function MediaPicker({
  onSelectEmoji,
  onSelectSticker,
  onSelectGif,
  onClose,
  allowGifs = true,
  initialTab = 'emoji',
}: MediaPickerProps) {
  const ui = useInterfaceText();
  const app = useOptionalApp();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<MediaPickerTab>(
    initialTab === 'gifs' && !allowGifs ? 'emoji' : initialTab,
  );

  // GIF state
  const [gifQuery, setGifQuery] = useState('');
  const [gifItems, setGifItems] = useState<GifItem[]>([]);
  const [gifPage, setGifPage] = useState(1);
  const [gifNextPage, setGifNextPage] = useState(0);
  const [gifConfigured, setGifConfigured] = useState<boolean | null>(null);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifError, setGifError] = useState<string | null>(null);
  const [pickingGifId, setPickingGifId] = useState<string | null>(null);

  // Stickers state
  const [stickerQuery, setStickerQuery] = useState('');
  const [rewardsSnap, setRewardsSnap] = useState<RewardsSnapshot | null>(
    cachedRewardsBase === (app?.client.baseUrl ?? '') ? cachedRewardsSnap : null,
  );
  const [rewardsLoading, setRewardsLoading] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      const anchor = rootRef.current?.closest('.msg-picker-anchor');
      if (anchor?.contains(target)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  // Load GIFs when GIF tab is active (280ms debounce)
  useEffect(() => {
    if (tab !== 'gifs' || !allowGifs || !app) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setGifLoading(true);
      setGifError(null);
      app.client
        .searchGifs(gifQuery, 1, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setGifConfigured(Boolean(res.configured));
          setGifItems(Array.isArray(res.items) ? res.items : []);
          setGifPage(1);
          setGifNextPage(Number(res.next_page ?? 0));
        })
        .catch((err) => {
          if (ctrl.signal.aborted) return;
          setGifError(err instanceof Error ? err.message : 'GIF search unavailable.');
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setGifLoading(false);
        });
    }, gifQuery.trim() ? 280 : 0);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [allowGifs, app, gifQuery, tab]);

  const loadMoreGifs = () => {
    if (!app || gifLoading || gifNextPage <= gifPage) return;
    setGifLoading(true);
    setGifError(null);
    const next = gifNextPage;
    app.client
      .searchGifs(gifQuery, next)
      .then((res) => {
        setGifItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          const merged = [...prev];
          for (const item of res.items ?? []) {
            if (!seen.has(item.id)) merged.push(item);
          }
          return merged;
        });
        setGifPage(next);
        setGifNextPage(Number(res.next_page ?? 0));
      })
      .catch((err) => {
        setGifError(err instanceof Error ? err.message : 'Could not load more GIFs.');
      })
      .finally(() => {
        setGifLoading(false);
      });
  };

  // Lazy-load owned Rewards collectibles when Stickers tab opens
  useEffect(() => {
    if (mobileCompanion() || tab !== 'stickers' || !app) return;
    const base = app.client.baseUrl;
    if (cachedRewardsSnap && cachedRewardsBase === base) {
      setRewardsSnap(cachedRewardsSnap);
      return;
    }
    let alive = true;
    setRewardsLoading(true);
    app.client
      .getRewards()
      .then((snap) => {
        cachedRewardsSnap = snap;
        cachedRewardsBase = base;
        if (alive) setRewardsSnap(snap);
      })
      .catch(() => {
        // Keep built-in Pakka stickers available even when Rewards fails.
      })
      .finally(() => {
        if (alive) setRewardsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [app, tab]);

  const filteredPakka = useMemo(() => {
    const q = stickerQuery.trim().toLowerCase();
    if (!q) return PAKKA_STICKERS;
    return PAKKA_STICKERS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q)),
    );
  }, [stickerQuery]);

  const rewardStickers = useMemo<RewardStickerOption[]>(() => {
    const all = extractRewardsStickers(rewardsSnap, app?.client.baseUrl);
    const q = stickerQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.itemId.toLowerCase().includes(q) ||
        s.kind.toLowerCase().includes(q),
    );
  }, [app?.client.baseUrl, rewardsSnap, stickerQuery]);

  return (
    <div
      ref={rootRef}
      className="media-picker"
      role="dialog"
      aria-label={ui("ui.Emoji, GIFs, and stickers")}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="media-picker-tabs">
        <div className="media-picker-tab-list" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'emoji'}
            className={`media-picker-tab${tab === 'emoji' ? ' is-active' : ''}`}
            onClick={() => setTab('emoji')}
          >
            <SmilePlus size={13} />
            {ui("ui.Emoji")}
          </button>
          {allowGifs && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'gifs'}
              className={`media-picker-tab${tab === 'gifs' ? ' is-active' : ''}`}
              onClick={() => setTab('gifs')}
            >
              <ImageIcon size={13} />
              {ui("ui.GIFs")}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'stickers'}
            className={`media-picker-tab${tab === 'stickers' ? ' is-active' : ''}`}
            onClick={() => setTab('stickers')}
          >
            <Sparkles size={13} />
            {ui("ui.Stickers")}
          </button>
        </div>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 24, height: 24 }}
          aria-label={ui("ui.Close media picker")}
          onClick={onClose}
        >
          <X size={13} />
        </button>
      </div>

      {tab === 'emoji' && (
        <div className="media-picker-emoji-body">
          <EmojiPicker
            onSelect={(emoji) => onSelectEmoji(emoji)}
            onClose={onClose}
            embedded
          />
        </div>
      )}

      {tab === 'gifs' && allowGifs && (
        <div className="media-picker-panel">
          <label className="media-picker-search">
            <Search size={13} />
            <input
              type="text"
              value={gifQuery}
              onChange={(e) => setGifQuery(e.target.value)}
              placeholder={ui("ui.Search GIFs…")}
              aria-label={ui("ui.Search GIFs")}
              autoFocus
            />
            {gifQuery && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                aria-label={ui("ui.Clear GIF search")}
                onClick={() => setGifQuery('')}
              >
                <X size={12} />
              </button>
            )}
          </label>

          <div className="media-picker-scroll">
            {gifConfigured === false ? (
              <div className="media-picker-empty">
                <strong>{ui("ui.GIF search isn’t configured yet")}</strong>
                <p>{ui("ui.You can still upload or paste local .gif files directly.")}</p>
              </div>
            ) : gifError ? (
              <div className="media-picker-empty">
                <strong>{ui("ui.Could not load GIFs")}</strong>
                <p>{gifError}</p>
              </div>
            ) : gifLoading && gifItems.length === 0 ? (
              <div className="media-picker-empty">
                <Loader2 size={16} className="msg-spin" />
                <span>{ui("ui.Loading GIFs…")}</span>
              </div>
            ) : gifItems.length === 0 ? (
              <div className="media-picker-empty">
                <span>{ui("ui.No GIFs found.")}</span>
              </div>
            ) : (
              <>
                <div className="media-picker-gif-grid">
                  {gifItems.map((item) => {
                    const previewSrc =
                      item.preview_url.startsWith('./stickers/')
                        ? item.preview_url
                        : app?.client.mediaUrl(item.preview_url) || null;
                    if (!previewSrc) return null;
                    const busy = pickingGifId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="media-picker-gif-btn"
                        disabled={Boolean(pickingGifId)}
                        title={item.title || 'GIF'}
                        aria-label={item.title || ui("ui.Send GIF")}
                        onClick={() => {
                          setPickingGifId(item.id);
                          Promise.resolve(onSelectGif(item)).finally(() => setPickingGifId(null));
                        }}
                      >
                        <img src={previewSrc} alt={item.title || 'GIF'} loading="lazy" />
                        {busy && (
                          <span className="media-picker-gif-busy" aria-hidden="true">
                            <Loader2 size={15} className="msg-spin" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {gifNextPage > gifPage && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost media-picker-more"
                    disabled={gifLoading}
                    onClick={loadMoreGifs}
                  >
                    {gifLoading ? ui("ui.Loading…") : ui("ui.Load more")}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="media-picker-footer">
            <span>{ui("ui.Powered by KLIPY")}</span>
          </div>
        </div>
      )}

      {tab === 'stickers' && (
        <div className="media-picker-panel">
          <label className="media-picker-search">
            <Search size={13} />
            <input
              type="text"
              value={stickerQuery}
              onChange={(e) => setStickerQuery(e.target.value)}
              placeholder={ui("ui.Search stickers…")}
              aria-label={ui("ui.Search stickers")}
              autoFocus
            />
          </label>

          <div className="media-picker-scroll">
            {filteredPakka.length > 0 && (
              <div className="media-picker-group">
                <div className="media-picker-group-label">{ui("ui.Pakka Pack (Free)")}</div>
                <div className="media-picker-sticker-grid">
                  {filteredPakka.map((s) => (
                    <StickerTile
                      key={s.id}
                      label={s.label}
                      src={s.src}
                      fallbackSrc={s.fallbackSrc}
                      onClick={() => onSelectSticker(formatStickerToken(s.id))}
                    />
                  ))}
                </div>
              </div>
            )}

            {!mobileCompanion() && (
              <div className="media-picker-group">
                <div className="media-picker-group-label">{ui("ui.Your Rewards Collectibles")}</div>
                {rewardsLoading ? (
                  <div className="media-picker-hint">{ui("ui.Loading your collectibles…")}</div>
                ) : rewardStickers.length > 0 ? (
                  <div className="media-picker-sticker-grid">
                    {rewardStickers.map((item) => (
                      <StickerTile
                        key={item.tokenId}
                        label={item.label}
                        src={item.src}
                        onClick={() => onSelectSticker(formatStickerToken(item.tokenId))}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="media-picker-hint">
                    {ui("ui.Earn or unlock more collectibles in")}{' '}
                    <button
                      type="button"
                      className="media-picker-link"
                      onClick={() => {
                        app?.setRoute({ kind: 'rewards' });
                        onClose();
                      }}
                    >
                      {ui("ui.Rewards")}
                    </button>
                    .
                  </div>
                )}
              </div>
            )}

            {filteredPakka.length === 0 && rewardStickers.length === 0 && !rewardsLoading && (
              <div className="media-picker-empty">
                <span>{ui("ui.No matching stickers.")}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
