import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, FileText, Image as ImageIcon } from 'lucide-react';
import { IMAGE_FILENAME_RE } from '../utils/messageAttachments';

function guessMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'text/plain;charset=utf-8';
}

export function MessageAttachment({
  filename,
  size,
  onDownload,
  onOpenLightbox,
}: {
  filename: string;
  size?: number;
  onDownload: () => Promise<Uint8Array>;
  onOpenLightbox: (url: string, filename: string) => void;
}) {
  const ui = useInterfaceText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const isImage = IMAGE_FILENAME_RE.test(filename);

  const root = useRef<HTMLDivElement>(null);
  const [nearFeed, setNearFeed] = useState(() => typeof IntersectionObserver === 'undefined');
  const [preview, setPreview] = useState<'auto' | 'hidden' | 'manual'>('auto');

  useEffect(() => {
    if (!root.current || !isImage || nearFeed || preview !== 'auto') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        setNearFeed(true);
      }
    }, { root: root.current.closest('.msg-feed'), rootMargin: '350px 0px' });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [isImage, nearFeed, preview]);

  useEffect(() => {
    if (!isImage || preview === 'hidden' || (preview === 'auto' && !nearFeed)) return;
    let active = true;
    let url: string | undefined;
    void onDownload()
      .then((bytes) => {
        if (!active) return;
        const blob = new Blob([bytes.slice().buffer], { type: guessMime(filename) });
        url = URL.createObjectURL(blob);
        setThumbUrl(url);
      })
      .catch(() => {
        if (!active) return;
        if (preview === 'manual') setError(ui("ui.Preview unavailable"));
        setPreview('hidden');
      })
      .finally(() => {
        if (active && preview === 'manual') setBusy(false);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [filename, isImage, preview, nearFeed]);

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const bytes = await onDownload();
      const blob = new Blob([bytes.slice().buffer], { type: guessMime(filename) });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setError(ui("ui.Attachment unavailable"));
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = () => {
    setError(null);
    setBusy(!thumbUrl);
    setPreview(thumbUrl ? 'hidden' : 'manual');
    setThumbUrl(null);
  };

  return (
    <div ref={root} className="msg-attach-wrap">
      <div className="msg-attach-bar">
        <button
          type="button"
          className="msg-attach-card"
          onClick={() => void handleSave()}
          disabled={busy}
        >
          {isImage ? <ImageIcon size={14} /> : <FileText size={14} />}
          <span className="msg-attach-name">{filename}</span>
          {typeof size === 'number' && size > 0 && (
            <span className="msg-attach-size">{Math.ceil(size / 1024)} {ui("ui.KB")}</span>
          )}
          <Download size={13} />
        </button>
        {isImage && (
          <button
            type="button"
            className="chip"
            onClick={handlePreview}
            disabled={busy}
          >
            {thumbUrl ? <EyeOff size={12} /> : <Eye size={12} />}
            {thumbUrl ? ui("ui.Hide") : ui("ui.Preview")}
          </button>
        )}
      </div>
      {thumbUrl && (
        <button
          type="button"
          className="msg-attach-thumb-btn"
          onClick={() => onOpenLightbox(thumbUrl, filename)}
          title={ui("ui.Click to zoom")}
        >
          <img src={thumbUrl} alt={filename} className="msg-attach-thumb" />
        </button>
      )}
      {error && <span className="msg-time">{error}</span>}
    </div>
  );
}
