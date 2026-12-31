import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useState } from 'react';
import { BadgeCheck, Gamepad2 } from 'lucide-react';

export function OpenPakMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" fill="none" aria-hidden="true">
      <g transform="rotate(-35 64 64)">
        <path
          fill="#53d3c4"
          d="M60 6H69C92 6 111 19 119 39H92C86 32 78 29 68 29H60C39 29 28 41 28 62V82H5V62C5 28 26 6 60 6Z"
        />
        <path
          fill="currentColor"
          transform="rotate(180 64 64)"
          d="M60 6H69C92 6 111 19 119 39H92C86 32 78 29 68 29H60C39 29 28 41 28 62V82H5V62C5 28 26 6 60 6Z"
        />
        <circle cx="49" cy="64" r="10.5" fill="#53d3c4" />
        <circle cx="79" cy="64" r="10.5" fill="currentColor" />
      </g>
    </svg>
  );
}

export const PAKKA_OFFICIAL_ID = '5904a05f-bd4e-4bb6-ac01-444247624e29';
export const PAKKA_OFFICIAL_HANDLE = 'PakkaOfficial';

export function isPakkaAuthor(
  authorId?: string | null,
  handle?: string | null,
  official?: boolean,
): boolean {
  if (official === true) return true;
  if (authorId === 'pakka' || authorId === PAKKA_OFFICIAL_ID) return true;
  const clean = (handle || '').replace(/^@+/, '').trim().toLowerCase();
  return clean === 'pakka' || clean === 'pakkaofficial';
}

export function PakkaBadge() {
  const ui = useInterfaceText();
  return (
    <span className="badge badge-teal" title={ui("ui.Verified official Pakka service")}>
      <BadgeCheck size={11} />
      {ui("ui.Pakka")}
    </span>
  );
}

export function UserAvatar({
  label,
  url,
  size = 28,
  status,
  isPakka = false,
}: {
  label: string;
  url?: string | null;
  size?: number;
  status?: string;
  isPakka?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const initial = (label.replace(/^@+/, '').trim()[0] || '?').toUpperCase();
  const safeSrc =
    isPakka
      ? './pakka.png'
      : url &&
          (url.startsWith('https://openpak.org/') ||
            url.startsWith('/media/') ||
            url.startsWith('/account/rewards/preview/') ||
            url.startsWith('./'))
        ? url.startsWith('/')
          ? `https://openpak.org${url}`
          : url
        : null;

  useEffect(() => {
    setBroken(false);
  }, [safeSrc]);

  return (
    <span className="avatar-wrap" style={{ width: size, height: size }}>
      <span
        className="avatar-circle"
        style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.42)) }}
      >
        {safeSrc && !broken ? (
          <img src={safeSrc} alt={label} loading="lazy" onError={() => setBroken(true)} />
        ) : (
          initial
        )}
      </span>
      {status && (
        <span
          className={`avatar-status-dot is-${status === 'online' || status === 'away' || status === 'dnd' ? status : 'offline'}`}
          title={status}
        />
      )}
    </span>
  );
}

export function GameArt({
  src,
  size = 22,
  radius = 5,
  fit = 'cover',
}: {
  src?: string | null;
  size?: number;
  radius?: number;
  fit?: 'cover' | 'contain';
}) {
  const [broken, setBroken] = useState(false);
  const full =
    src && /^\/(titles|static|media)\//.test(src)
      ? `https://openpak.org${src}`
      : src && src.startsWith('https://openpak.org/')
        ? src
        : null;

  useEffect(() => {
    setBroken(false);
  }, [full]);

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-raised)',
        color: 'var(--text-muted)',
        flexShrink: 0,
      }}
    >
      {full && !broken ? (
        <img
          src={full}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          style={{ width: '100%', height: '100%', objectFit: fit }}
          onError={() => setBroken(true)}
        />
      ) : (
        <Gamepad2 size={Math.round(size * 0.6)} />
      )}
    </span>
  );
}

export const PLATFORM_CATALOGUE = [
  { slug: 'switch', name: 'Nintendo Switch', icon: './consoles/switch-dark.svg' },
  { slug: 'wii-u', name: 'Wii U', icon: './consoles/wii-u-dark.svg' },
  { slug: '3ds', name: 'Nintendo 3DS', icon: './consoles/3ds-dark.svg' },
  { slug: 'wii', name: 'Wii', icon: './consoles/wii-dark.svg' },
  { slug: 'ds', name: 'Nintendo DS', icon: './consoles/ds-dark.svg' },
  { slug: 'ps3', name: 'PlayStation 3', icon: './consoles/ps3-dark.svg' },
  { slug: 'ps4', name: 'PlayStation 4', icon: './consoles/ps4-dark.svg' },
  { slug: 'ps5', name: 'PlayStation 5', icon: './consoles/ps5-dark.svg' },
  { slug: 'vita', name: 'PS Vita', icon: './consoles/vita-dark.svg' },
  { slug: 'psp', name: 'PSP', icon: './consoles/psp-dark.svg' },
  { slug: 'ps2', name: 'PlayStation 2', icon: './consoles/ps2-dark.svg' },
  { slug: 'xbox', name: 'Xbox', icon: './consoles/xbox-dark.svg' },
  { slug: 'xbox-360', name: 'Xbox 360', icon: './consoles/xbox-360-dark.svg' },
];
