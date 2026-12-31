import { useInterfaceText } from '../i18n/interfaceText';
import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, EyeOff, FileText, Paperclip, RefreshCw, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { TicketAttachment } from '../api/types';

const MAX_TEXT_PREVIEW_BYTES = 64 * 1024; // 64 KiB
const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const SAFE_IMAGE_EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
const TEXT_EXTENSIONS = new Set(['txt', 'log', 'json', 'toml', 'ini', 'cfg', 'md', 'csv', 'yml', 'yaml']);

function fileExt(name: string): string {
  const clean = name.split(/[\\/]/).pop() ?? name;
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

function normalizeMime(ct?: string): string {
  return (ct || '').split(';')[0].trim().toLowerCase();
}

function formatBytes(bytes?: number): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function safeDownloadName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() || 'attachment';
  return base.replace(/[\x00-\x1f\x7f"]/g, '') || 'attachment';
}

function detectImageMime(att: TicketAttachment): string | null {
  const mime = normalizeMime(att.content_type);
  if (SAFE_IMAGE_MIMES.has(mime)) return mime;
  const ext = fileExt(att.name);
  if (mime === '' || mime === 'application/octet-stream') {
    return SAFE_IMAGE_EXT_MIME[ext] ?? null;
  }
  return null;
}

function isTextAttachment(att: TicketAttachment): boolean {
  const mime = normalizeMime(att.content_type);
  if (mime.startsWith('text/') || mime === 'application/json') return true;
  if (mime === '' || mime === 'application/octet-stream') {
    return TEXT_EXTENSIONS.has(fileExt(att.name));
  }
  return false;
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeDownloadName(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TicketAttachmentPreview({ attachment }: { attachment: TicketAttachment }) {
  const ui = useInterfaceText();
  const { client } = useApp();
  const imageMime = detectImageMime(attachment);
  const isText = !imageMime && isTextAttachment(attachment);
  const sizeLabel = formatBytes(attachment.size);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [textOpen, setTextOpen] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textTruncated, setTextTruncated] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageMime || !attachment.url) return;
    let active = true;
    let created: string | null = null;
    const controller = new AbortController();
    setLoadingImage(true);
    setImageError(null);

    const previewUrl = attachment.url.includes('?') ? `${attachment.url}&inline=1` : `${attachment.url}?inline=1`;
    client
      .fetchAuthorizedBlob(previewUrl, controller.signal)
      .then(({ blob }) => {
        if (!active) return;
        const typedBlob = new Blob([blob], { type: imageMime });
        created = URL.createObjectURL(typedBlob);
        setImageBlob(typedBlob);
        setImageUrl(created);
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        setImageError(err instanceof Error ? err.message : 'Preview unavailable');
      })
      .finally(() => {
        if (active) setLoadingImage(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (created) URL.revokeObjectURL(created);
    };
  }, [attachment.url, client, imageMime, imageRetry]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const handleDownload = useCallback(async () => {
    if (!attachment.url || downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      if (imageBlob) {
        triggerBrowserDownload(imageBlob, attachment.name);
        return;
      }
      const { blob } = await client.fetchAuthorizedBlob(attachment.url);
      triggerBrowserDownload(blob, attachment.name);
    } catch (err: unknown) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  }, [attachment.name, attachment.url, client, downloading, imageBlob]);

  const handleToggleText = useCallback(async () => {
    if (!attachment.url) return;
    if (textOpen) {
      setTextOpen(false);
      return;
    }
    setTextOpen(true);
    if (textContent !== null || loadingText) return;
    setLoadingText(true);
    setTextError(null);
    try {
      const { blob } = await client.fetchAuthorizedBlob(attachment.url);
      const truncated = blob.size > MAX_TEXT_PREVIEW_BYTES;
      const slice = truncated ? blob.slice(0, MAX_TEXT_PREVIEW_BYTES) : blob;
      const text = await slice.text();
      setTextContent(text);
      setTextTruncated(truncated);
    } catch (err: unknown) {
      setTextError(err instanceof Error ? err.message : 'Could not load preview');
    } finally {
      setLoadingText(false);
    }
  }, [attachment.url, client, loadingText, textContent, textOpen]);

  if (!attachment.url) {
    return (
      <span className="support-file-pill">
        <Paperclip size={12} />
        <span>{attachment.name}</span>
        {sizeLabel && <span className="sv-faint">({sizeLabel})</span>}
      </span>
    );
  }

  return (
    <div className="ticket-attachment-card">
      {imageMime && (
        <div className="ticket-attachment-media">
          {loadingImage && !imageUrl && (
            <div className="ticket-attachment-placeholder">{ui("ui.Loading image preview…")}</div>
          )}
          {imageError && !imageUrl && (
            <div className="ticket-attachment-placeholder is-error">
              <span>{imageError}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setImageRetry((n) => n + 1)}
              >
                <RefreshCw size={12} /> {ui("ui.Retry")}
              </button>
            </div>
          )}
          {imageUrl && (
            <button
              type="button"
              className="ticket-attachment-thumb-btn"
              onClick={() => setLightboxOpen(true)}
              aria-label={`Preview ${attachment.name}`}
              title={ui("ui.View full image")}
            >
              <img
                src={imageUrl}
                alt={attachment.name}
                className="ticket-attachment-thumb"
                loading="lazy"
              />
            </button>
          )}
        </div>
      )}

      <div className="ticket-attachment-bar">
        {isText ? <FileText size={13} /> : <Paperclip size={13} />}
        <span className="ticket-attachment-name" title={attachment.name}>
          {attachment.name}
        </span>
        {sizeLabel && <span className="ticket-attachment-size">{sizeLabel}</span>}
        <span className="sv-spacer" />
        {isText && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => void handleToggleText()}
          >
            {textOpen ? <EyeOff size={12} /> : <Eye size={12} />}
            {textOpen ? ui("ui.Hide") : ui("ui.Preview")}
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          disabled={downloading}
          onClick={() => void handleDownload()}
        >
          <Download size={12} />
          {downloading ? ui("ui.Downloading…") : ui("ui.Download")}
        </button>
      </div>

      {downloadError && (
        <div className="ticket-attachment-note is-error">{downloadError}</div>
      )}

      {isText && textOpen && (
        <div className="ticket-attachment-text-wrap">
          {loadingText && <div className="ticket-attachment-note">{ui("ui.Loading preview…")}</div>}
          {textError && (
            <div className="ticket-attachment-note is-error">
              <span>{textError}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setTextContent(null);
                  setTextOpen(false);
                  void handleToggleText();
                }}
              >
                <RefreshCw size={12} /> {ui("ui.Retry")}
              </button>
            </div>
          )}
          {textContent !== null && (
            <>
              <pre className="ticket-attachment-pre">{textContent}</pre>
              {textTruncated && (
                <div className="ticket-attachment-note">
                  {ui("ui.Preview truncated to the first 64 KiB. Download to view the full file.")}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {lightboxOpen && imageUrl && (
        <div
          className="modal-backdrop ticket-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={attachment.name}
          onClick={() => setLightboxOpen(false)}
        >
          <div className="ticket-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="ticket-lightbox-head">
              <strong className="ticket-attachment-name">{attachment.name}</strong>
              {sizeLabel && <span className="ticket-attachment-size">{sizeLabel}</span>}
              <span className="sv-spacer" />
              <button
                type="button"
                className="btn btn-sm"
                disabled={downloading}
                onClick={() => void handleDownload()}
              >
                <Download size={12} /> {ui("ui.Download")}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLightboxOpen(false)}
                aria-label={ui("ui.Close preview")}
              >
                <X size={16} />
              </button>
            </div>
            <div className="ticket-lightbox-body">
              <img src={imageUrl} alt={attachment.name} className="ticket-lightbox-img" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
