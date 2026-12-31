import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../platform/companion';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  ChevronRight,
  Cloud,
  ExternalLink,
  Gamepad2,
  Gift,
  Globe,
  Hash,
  PartyPopper,
  PlayCircle,
  Search,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, CatalogueGame } from '../api/types';
import { platformBridge } from '../platform/bridge';
import { useOptionalApp, type AppContextValue } from '../state/AppContext';
import { buildGameMentionIndex, findChannelMention } from '../utils/mentions';
import { resolveStickerAsset, STANDALONE_STICKER_RE, STICKER_TOKEN_RE } from '../utils/stickers';
import { GameArt, isPakkaAuthor, OpenPakMark, PAKKA_OFFICIAL_HANDLE, PAKKA_OFFICIAL_ID } from './BrandIcons';

function StickerGraphic({ tokenId, solo, baseUrl }: { tokenId: string; solo: boolean; baseUrl?: string }) {
  const resolved = resolveStickerAsset(tokenId, baseUrl);
  const [src, setSrc] = useState(resolved?.src ?? '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(resolved?.src ?? '');
    setFailed(false);
  }, [resolved?.src]);

  if (!resolved || failed) {
    return <span className="rich-sticker-fallback">[{resolved?.label || 'sticker'}]</span>;
  }

  return (
    <figure className={`rich-sticker${solo ? ' is-solo' : ' is-inline'}`} title={resolved.label}>
      <img
        src={src}
        alt={resolved.label}
        loading="lazy"
        onError={() => {
          if (resolved.fallbackSrc && src !== resolved.fallbackSrc) {
            setSrc(resolved.fallbackSrc);
          } else {
            setFailed(true);
          }
        }}
      />
    </figure>
  );
}

export type EmojiCategory = 'Smileys' | 'Gaming' | 'Gestures' | 'Objects' | 'Symbols';

export interface EmojiEntry {
  code: string;
  emoji: string;
  name: string;
  category: EmojiCategory;
}

export const EMOJI_SHORTCODES: EmojiEntry[] = [
  // Smileys
  { code: 'smile', emoji: '😄', name: 'grinning smiling face', category: 'Smileys' },
  { code: 'joy', emoji: '😂', name: 'tears of joy laugh', category: 'Smileys' },
  { code: 'wink', emoji: '😉', name: 'winking face', category: 'Smileys' },
  { code: 'heart_eyes', emoji: '😍', name: 'heart eyes love', category: 'Smileys' },
  { code: 'sunglasses', emoji: '😎', name: 'cool sunglasses', category: 'Smileys' },
  { code: 'thinking', emoji: '🤔', name: 'thinking hmm', category: 'Smileys' },
  { code: 'sweat_smile', emoji: '😅', name: 'nervous sweat smile', category: 'Smileys' },
  { code: 'rofl', emoji: '🤣', name: 'rolling laughing floor', category: 'Smileys' },
  { code: 'blush', emoji: '😊', name: 'blush happy', category: 'Smileys' },
  { code: 'partying', emoji: '🥳', name: 'party celebrate', category: 'Smileys' },
  { code: 'mind_blown', emoji: '🤯', name: 'exploding head mind blown', category: 'Smileys' },
  { code: 'cry', emoji: '😢', name: 'crying sad tear', category: 'Smileys' },
  { code: 'sob', emoji: '😭', name: 'loudly crying sob', category: 'Smileys' },
  { code: 'angry', emoji: '😠', name: 'angry mad', category: 'Smileys' },
  { code: 'skull', emoji: '💀', name: 'skull dead', category: 'Smileys' },
  { code: 'ghost', emoji: '👻', name: 'ghost boo', category: 'Smileys' },
  { code: 'eyes', emoji: '👀', name: 'eyes looking', category: 'Smileys' },
  { code: 'salute', emoji: '🫡', name: 'saluting face respect', category: 'Smileys' },

  // Gaming
  { code: 'gamepad', emoji: '🎮', name: 'video game controller gamepad', category: 'Gaming' },
  { code: 'joystick', emoji: '🕹️', name: 'arcade joystick retro', category: 'Gaming' },
  { code: 'trophy', emoji: '🏆', name: 'trophy winner cup', category: 'Gaming' },
  { code: 'medal', emoji: '🏅', name: 'sports medal rank', category: 'Gaming' },
  { code: 'first_place', emoji: '🥇', name: 'gold first place', category: 'Gaming' },
  { code: 'checkered_flag', emoji: '🏁', name: 'race finish flag kart', category: 'Gaming' },
  { code: 'crown', emoji: '👑', name: 'crown king queen', category: 'Gaming' },
  { code: 'swords', emoji: '⚔️', name: 'crossed swords battle', category: 'Gaming' },
  { code: 'shield', emoji: '🛡️', name: 'shield defense', category: 'Gaming' },
  { code: 'dice', emoji: '🎲', name: 'game die rng', category: 'Gaming' },
  { code: 'dart', emoji: '🎯', name: 'bullseye target', category: 'Gaming' },
  { code: 'alien', emoji: '👾', name: 'alien monster arcade invader', category: 'Gaming' },
  { code: 'star', emoji: '⭐', name: 'star power', category: 'Gaming' },
  { code: 'mushroom', emoji: '🍄', name: 'mushroom powerup', category: 'Gaming' },
  { code: 'squid', emoji: '🦑', name: 'squid splat', category: 'Gaming' },
  { code: 'dragon', emoji: '🐉', name: 'dragon boss', category: 'Gaming' },
  { code: 'racing_car', emoji: '🏎️', name: 'racing car speed', category: 'Gaming' },
  { code: 'crystal_ball', emoji: '🔮', name: 'magic crystal ball', category: 'Gaming' },

  // Gestures
  { code: 'thumbsup', emoji: '👍', name: 'thumbs up yes nice', category: 'Gestures' },
  { code: 'thumbsdown', emoji: '👎', name: 'thumbs down no', category: 'Gestures' },
  { code: 'clap', emoji: '👏', name: 'clapping hands gg', category: 'Gestures' },
  { code: 'wave', emoji: '👋', name: 'waving hand hello hi', category: 'Gestures' },
  { code: 'raised_hands', emoji: '🙌', name: 'celebration hooray hands', category: 'Gestures' },
  { code: 'pray', emoji: '🙏', name: 'please thanks folded hands', category: 'Gestures' },
  { code: 'ok_hand', emoji: '👌', name: 'ok hand perfect', category: 'Gestures' },
  { code: 'victory', emoji: '✌️', name: 'peace victory hand', category: 'Gestures' },
  { code: 'muscle', emoji: '💪', name: 'strong flex muscle', category: 'Gestures' },
  { code: 'handshake', emoji: '🤝', name: 'handshake deal gg', category: 'Gestures' },
  { code: 'point_right', emoji: '👉', name: 'pointing right', category: 'Gestures' },
  { code: 'horns', emoji: '🤘', name: 'rock on metal', category: 'Gestures' },

  // Objects
  { code: 'headphones', emoji: '🎧', name: 'headphones audio voice', category: 'Objects' },
  { code: 'microphone', emoji: '🎙️', name: 'studio microphone mic', category: 'Objects' },
  { code: 'computer', emoji: '💻', name: 'laptop computer dev', category: 'Objects' },
  { code: 'keyboard', emoji: '⌨️', name: 'keyboard typing', category: 'Objects' },
  { code: 'wrench', emoji: '🔧', name: 'wrench fix tool', category: 'Objects' },
  { code: 'bug', emoji: '🐛', name: 'bug glitch issue', category: 'Objects' },
  { code: 'rocket', emoji: '🚀', name: 'rocket launch ship', category: 'Objects' },
  { code: 'tada', emoji: '🎉', name: 'party popper confetti', category: 'Objects' },
  { code: 'coffee', emoji: '☕', name: 'coffee mug break', category: 'Objects' },
  { code: 'pizza', emoji: '🍕', name: 'pizza slice snack', category: 'Objects' },
  { code: 'camera', emoji: '📸', name: 'camera screenshot flash', category: 'Objects' },
  { code: 'bell', emoji: '🔔', name: 'bell notification alert', category: 'Objects' },
  { code: 'lock', emoji: '🔒', name: 'lock private security', category: 'Objects' },
  { code: 'package', emoji: '📦', name: 'package release build', category: 'Objects' },

  // Symbols
  { code: 'fire', emoji: '🔥', name: 'fire hot lit', category: 'Symbols' },
  { code: 'sparkles', emoji: '✨', name: 'sparkles shiny new', category: 'Symbols' },
  { code: 'heart', emoji: '❤️', name: 'red heart love', category: 'Symbols' },
  { code: 'teal_heart', emoji: '🩵', name: 'light blue teal heart', category: 'Symbols' },
  { code: 'check', emoji: '✅', name: 'check mark done verified', category: 'Symbols' },
  { code: 'cross', emoji: '❌', name: 'cross mark wrong error', category: 'Symbols' },
  { code: 'warning', emoji: '⚠️', name: 'warning caution alert', category: 'Symbols' },
  { code: 'zap', emoji: '⚡', name: 'lightning bolt fast', category: 'Symbols' },
  { code: '100', emoji: '💯', name: 'hundred points perfect', category: 'Symbols' },
  { code: 'question', emoji: '❓', name: 'question mark help', category: 'Symbols' },
  { code: 'bulb', emoji: '💡', name: 'light bulb idea tip', category: 'Symbols' },
  { code: 'pin', emoji: '📌', name: 'pushpin pinned', category: 'Symbols' },
];

const CATEGORIES: EmojiCategory[] = ['Smileys', 'Gaming', 'Gestures', 'Objects', 'Symbols'];
let sessionRecents: string[] = [];

function recordRecentEmoji(emoji: string) {
  sessionRecents = [emoji, ...sessionRecents.filter((e) => e !== emoji)].slice(0, 12);
}

function SpoilerSpan({ children }: { children: ReactNode }) {
  const ui = useInterfaceText();
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={revealed ? ui("ui.Hide spoiler") : ui("ui.Reveal spoiler")}
      aria-expanded={revealed}
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((r) => !r);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          setRevealed((r) => !r);
        }
      }}
      style={{
        display: 'inline',
        padding: '0 4px',
        borderRadius: 'var(--radius-xs)',
        background: revealed ? 'var(--bg-raised)' : 'var(--bg-active)',
        color: revealed ? 'inherit' : 'transparent',
        cursor: 'pointer',
        userSelect: revealed ? 'text' : 'none',
        transition: 'background 120ms ease, color 120ms ease',
      }}
      title={revealed ? ui("ui.Click to hide spoiler") : ui("ui.Click to reveal spoiler")}
    >
      {children}
    </span>
  );
}

function highlightQuery(text: string, query?: string): ReactNode {
  const q = query?.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(re);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={i}
        style={{
          background: 'var(--teal-soft)',
          color: 'var(--teal)',
          borderRadius: 2,
          padding: '0 2px',
        }}
      >
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function safeParseHttpUrl(raw: string): URL | null {
  try {
    const cleaned = raw.replace(/[),.;:!?]+$/, '');
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed;
    return null;
  } catch {
    return null;
  }
}

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\|\|.+?\|\||\*\*[^*\n]+?\*\*|__[^_\n]+?__|~~[^~\n]+?~~|\*[^\s*\n](?:[^*\n]*?[^\s*\n])?\*|\[[^\]\n]+\]\(<?https?:\/\/[^\s<>)]+>?\)?|<https?:\/\/[^\s<>]+>|https?:\/\/[^\s<>]+|openpak:\/\/(?:post|channel|dm|guides)(?:\/[^\s<>)\]]+)?|@[\p{L}\p{N}][\p{L}\p{N}_.-]{1,47})/gu;

interface LinkCardMeta {
  provider: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  accent?: boolean;
  inAppRoute?: AppRoute;
  isArtwork?: boolean;
}

function humanizeSlug(raw: string): string {
  return decodeURIComponent(raw)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function describeLinkCard(parsed: URL, app: AppContextValue | null): LinkCardMeta {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
  const segs = cleanPath.split('/').filter(Boolean);

  if (host === 'verse.openpak.org') {
    const normalized = `${parsed.origin}${cleanPath}`;
    const matchedGame = app?.catalogue.find(
      (g) => g.verse_url && g.verse_url.replace(/\/+$/, '') === normalized,
    );
    if (matchedGame) {
      return {
        provider: 'OpenVerse',
        title: matchedGame.name,
        subtitle: `${matchedGame.console} · Open game feed`,
        icon: <GameArt src={matchedGame.art_url} size={38} radius={8} />,
        accent: true,
        inAppRoute: { kind: 'game', gameId: matchedGame.id },
        isArtwork: true,
      };
    }
    const matchedChannel = app?.channels.find(
      (c) => c.verse_url && c.verse_url.replace(/\/+$/, '') === normalized,
    );
    if (matchedChannel) {
      return {
        provider: 'OpenVerse',
        title: `#${matchedChannel.name}`,
        subtitle: 'Open community channel',
        icon: <Hash size={17} />,
        accent: true,
        inAppRoute: { kind: 'channel', channel: matchedChannel.name },
      };
    }
    return {
      provider: 'OpenVerse',
      title: segs.length > 0 ? humanizeSlug(segs[segs.length - 1]) : 'OpenVerse Community',
      subtitle: cleanPath === '/' ? 'verse.openpak.org' : cleanPath,
      icon: <OpenPakMark size={18} />,
      accent: true,
    };
  }

  if (host === 'openpak.org') {
    if (!mobileCompanion() && (cleanPath === '/account/rewards' || cleanPath === '/rewards')) {
      return {
        provider: 'OpenPak',
        title: 'OpenPak Rewards',
        subtitle: 'Points, missions & shop',
        icon: <Gift size={17} />,
        accent: true,
        inAppRoute: { kind: 'rewards' },
      };
    }
    if (cleanPath === '/titles' || cleanPath.startsWith('/titles/') || cleanPath === '/games') {
      const hashMatch = /^#t-(\d+)$/i.exec(parsed.hash);
      const pathIdMatch = /^\/titles\/(\d+)$/i.exec(cleanPath);
      const targetId = Number(hashMatch?.[1] ?? pathIdMatch?.[1] ?? 0);
      const matchedGame = targetId > 0 ? app?.catalogue.find((g) => g.id === targetId) : undefined;
      if (matchedGame) {
        return {
          provider: 'OpenPak Games',
          title: matchedGame.name,
          subtitle: `${matchedGame.console} · Open in app`,
          icon: <GameArt src={matchedGame.art_url} size={38} radius={8} />,
          accent: true,
          inAppRoute: { kind: 'game', gameId: matchedGame.id },
          isArtwork: true,
        };
      }
      const hasAnchor = Boolean(parsed.hash && parsed.hash !== '#');
      return {
        provider: 'OpenPak',
        title: 'Supported Games',
        subtitle: hasAnchor ? `${cleanPath}${parsed.hash}` : 'Browse compatible titles & status',
        icon: <Gamepad2 size={17} />,
        accent: true,
        inAppRoute: hasAnchor ? undefined : { kind: 'reports' },
      };
    }
    if (cleanPath === '/account/saves' || cleanPath === '/saves') {
      return {
        provider: 'OpenPak',
        title: 'Cloud Saves',
        subtitle: 'Backup & sync saved games',
        icon: <Cloud size={17} />,
        accent: true,
        inAppRoute: { kind: 'saves' },
      };
    }
    if (cleanPath === '/account/friends' || cleanPath === '/friends') {
      return {
        provider: 'OpenPak',
        title: 'Friends',
        subtitle: 'Friends & invitations',
        icon: <Users size={17} />,
        accent: true,
        inAppRoute: { kind: 'friends' },
      };
    }
    if (cleanPath === '/events' || cleanPath.startsWith('/events/')) {
      return {
        provider: 'OpenPak',
        title: segs[1] ? humanizeSlug(segs[1]) : 'Community Events',
        subtitle: 'Upcoming events & schedules',
        icon: <PartyPopper size={17} />,
        accent: true,
        inAppRoute: { kind: 'events', id: segs[1] || undefined },
      };
    }
    if (cleanPath === '/calendar') {
      return {
        provider: 'OpenPak',
        title: 'Calendar',
        subtitle: 'Community schedule',
        icon: <Calendar size={17} />,
        accent: true,
        inAppRoute: { kind: 'calendar' },
      };
    }
    return {
      provider: 'OpenPak',
      title: segs.length > 0 ? humanizeSlug(segs[segs.length - 1]) : 'OpenPak',
      subtitle: cleanPath === '/' ? 'openpak.org' : `${cleanPath}${parsed.hash}`,
      icon: <OpenPakMark size={18} />,
      accent: true,
    };
  }

  if (host === 'status.openpak.org') {
    return {
      provider: 'OpenPak',
      title: 'Network Status',
      subtitle: 'Live service health',
      icon: <Activity size={17} />,
      accent: true,
      inAppRoute: { kind: 'status' },
    };
  }

  if (host === 'splat.openpak.org') {
    return {
      provider: 'OpenPak',
      title: 'Splatfest',
      subtitle: 'Live teams, votes & results',
      icon: <PartyPopper size={17} />,
      accent: true,
      inAppRoute: { kind: 'events', id: 'splatfest' },
    };
  }

  if (host === 'docs.openpak.org') {
    const pageTitle = segs.length > 0 ? humanizeSlug(segs[segs.length - 1]) : 'Documentation';
    const section = segs.length > 1 ? humanizeSlug(segs[0]) : 'OpenPak Docs';
    return {
      provider: section === 'OpenPak Docs' ? 'OpenPak Docs' : `OpenPak Docs · ${section}`,
      title: pageTitle,
      subtitle: `${cleanPath}${parsed.hash}`,
      icon: <BookOpen size={17} />,
      accent: true,
    };
  }

  if (host === 'github.com' && segs.length >= 2) {
    const repo = `${segs[0]}/${segs[1]}`;
    if (segs[2] === 'releases' && segs[3] === 'tag' && segs[4]) {
      return {
        provider: 'GitHub Release',
        title: `${repo} · ${decodeURIComponent(segs[4])}`,
        subtitle: 'Download & release notes',
        icon: <Tag size={17} />,
      };
    }
    if ((segs[2] === 'issues' || segs[2] === 'pull') && segs[3]) {
      return {
        provider: segs[2] === 'pull' ? 'GitHub Pull Request' : 'GitHub Issue',
        title: `${repo} #${segs[3]}`,
        subtitle: cleanPath,
        icon: <Globe size={17} />,
      };
    }
    return {
      provider: 'GitHub',
      title: repo,
      subtitle: segs.length > 2 ? `/${segs.slice(2).join('/')}` : 'Repository',
      icon: <Globe size={17} />,
    };
  }

  if (host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com') {
    return {
      provider: 'YouTube',
      title: 'Watch video',
      subtitle: `${host}${cleanPath}${parsed.search}`,
      icon: <PlayCircle size={17} />,
    };
  }

  const tail = segs.length > 0 ? humanizeSlug(segs[segs.length - 1].replace(/\.[a-z0-9]{1,5}$/i, '')) : '';
  const fullPath = cleanPath !== '/' ? `${cleanPath}${parsed.search}${parsed.hash}` : parsed.hash || 'Open link';
  return {
    provider: host,
    title: tail && tail.length >= 2 && tail.length <= 48 ? tail : host,
    subtitle: fullPath,
    icon: <Globe size={17} />,
  };
}

function openHrefInAppOrExternal(parsed: URL, app: AppContextValue | null) {
  if (app) {
    const meta = describeLinkCard(parsed, app);
    if (meta.inAppRoute) {
      app.setRoute(meta.inAppRoute);
      return;
    }
  }
  void platformBridge.openExternal(parsed.toString());
}

function renderInline(
  text: string,
  query: string | undefined,
  linksOut: URL[],
  app: AppContextValue | null,
  gameIndex: Map<string, CatalogueGame>,
  depth = 0,
): ReactNode[] {
  if (!text || depth > 4) return [highlightQuery(text, query)];
  const nodes: ReactNode[] = [];
  let lastIdx = 0;
  const re = new RegExp(INLINE_TOKEN_RE.source, 'gu');

  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = re.exec(text)) !== null) {
    const start = match.index;
    const token = match[0];
    if (start > lastIdx) {
      nodes.push(<Fragment key={`t-${keyCounter++}`}>{highlightQuery(text.slice(lastIdx, start), query)}</Fragment>);
    }

    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      nodes.push(
        <code
          key={`c-${keyCounter++}`}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.9em',
            padding: '1px 5px',
            borderRadius: 'var(--radius-xs)',
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {highlightQuery(token.slice(1, -1), query)}
        </code>,
      );
    } else if (token.startsWith('||') && token.endsWith('||') && token.length > 4) {
      nodes.push(
        <SpoilerSpan key={`sp-${keyCounter++}`}>
          {renderInline(token.slice(2, -2), query, linksOut, app, gameIndex, depth + 1)}
        </SpoilerSpan>,
      );
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      nodes.push(
        <strong key={`b-${keyCounter++}`}>
          {renderInline(token.slice(2, -2), query, linksOut, app, gameIndex, depth + 1)}
        </strong>,
      );
    } else if (token.startsWith('__') && token.endsWith('__') && token.length > 4) {
      nodes.push(
        <u key={`u-${keyCounter++}`}>
          {renderInline(token.slice(2, -2), query, linksOut, app, gameIndex, depth + 1)}
        </u>,
      );
    } else if (token.startsWith('~~') && token.endsWith('~~') && token.length > 4) {
      nodes.push(
        <s key={`s-${keyCounter++}`} style={{ opacity: 0.78 }}>
          {renderInline(token.slice(2, -2), query, linksOut, app, gameIndex, depth + 1)}
        </s>,
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      nodes.push(
        <em key={`i-${keyCounter++}`}>
          {renderInline(token.slice(1, -1), query, linksOut, app, gameIndex, depth + 1)}
        </em>,
      );
    } else if (token.startsWith('[')) {
      const mdLink = token.match(/^\[([^\]\n]+)\]\((<?)(https?:\/\/[^\s<>)]+)(>?)\)$/);
      const parsed = mdLink ? safeParseHttpUrl(mdLink[3]) : null;
      if (mdLink && parsed) {
        const suppressed = mdLink[2] === '<' && mdLink[4] === '>';
        if (!suppressed && !linksOut.some((u) => u.href === parsed.href)) {
          linksOut.push(parsed);
        }
        const rawLabel = mdLink[1].trim();
        let spoofedHost = false;
        if (/^https?:\/\//i.test(rawLabel)) {
          try {
            const claimed = new URL(rawLabel);
            spoofedHost = claimed.hostname.toLowerCase() !== parsed.hostname.toLowerCase();
          } catch {
            spoofedHost = true;
          }
        } else if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(rawLabel)) {
          const claimedHost = rawLabel.split('/')[0].toLowerCase();
          spoofedHost = claimedHost !== parsed.hostname.toLowerCase();
        }
        nodes.push(
          <a
            key={`a-${keyCounter++}`}
            href={parsed.toString()}
            title={parsed.toString()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              openHrefInAppOrExternal(parsed, app);
            }}
          >
            {highlightQuery(mdLink[1], query)}
            {spoofedHost ? ` (${parsed.hostname})` : null}
          </a>,
        );
      } else {
        nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
      }
    } else if (token.startsWith('<http://') || token.startsWith('<https://')) {
      const inner = token.slice(1, -1);
      const parsed = safeParseHttpUrl(inner);
      if (parsed) {
        nodes.push(
          <a
            key={`a-${keyCounter++}`}
            href={parsed.toString()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              openHrefInAppOrExternal(parsed, app);
            }}
            style={{ wordBreak: 'break-all' }}
          >
            {highlightQuery(inner, query)}
          </a>,
        );
      } else {
        nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const trailingMatch = token.match(/[),.;:!?]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const rawUrl = trailing ? token.slice(0, -trailing.length) : token;
      const parsed = safeParseHttpUrl(rawUrl);
      if (parsed) {
        if (!linksOut.some((u) => u.href === parsed.href)) linksOut.push(parsed);
        nodes.push(
          <a
            key={`a-${keyCounter++}`}
            href={parsed.toString()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              openHrefInAppOrExternal(parsed, app);
            }}
            style={{ wordBreak: 'break-all' }}
          >
            {highlightQuery(rawUrl, query)}
          </a>,
        );
        if (trailing) {
          nodes.push(<Fragment key={`tr-${keyCounter++}`}>{trailing}</Fragment>);
        }
      } else {
        nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
      }
    } else if (token.startsWith('openpak://')) {
      try {
        const parsed = new URL(token);
        const host = parsed.hostname.toLowerCase();
        const segs = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
        let label = token;
        let onNav: (() => void) | null = null;
        if (host === 'post' && segs.length >= 2) {
          const chan = decodeURIComponent(segs[0]);
          const postId = Number.parseInt(segs[1], 10);
          label = `#${chan} post #${segs[1]}`;
          onNav = () =>
            app?.setRoute({
              kind: 'channel',
              channel: chan || 'updates',
              ...(Number.isFinite(postId) && postId > 0 ? { postId } : {}),
            });
        } else if (host === 'post' && segs.length === 1) {
          const postId = Number.parseInt(segs[0], 10);
          label = `Post #${segs[0]}`;
          onNav = () =>
            app?.setRoute({
              kind: 'channel',
              channel: 'updates',
              ...(Number.isFinite(postId) && postId > 0 ? { postId } : {}),
            });
        } else if (host === 'channel' && segs[0]) {
          const chan = decodeURIComponent(segs[0]);
          label = `#${chan}`;
          onNav = () => app?.setRoute({ kind: 'channel', channel: chan });
        } else if (host === 'guides') {
          const slug = segs[0] ? decodeURIComponent(segs[0]) : undefined;
          label = slug ? `Video guide: ${slug}` : 'Video guides';
          onNav = () => app?.setRoute({ kind: 'guides', slug });
        } else if (host === 'dm' && segs[0]) {
          const peer = decodeURIComponent(segs[0]);
          label = `DM`;
          onNav = () => app?.setRoute({ kind: 'dms', peer });
        }
        if (onNav && app) {
          nodes.push(
            <a
              key={`opk-${keyCounter++}`}
              href={token}
              onClick={(e) => {
                e.preventDefault();
                onNav?.();
              }}
            >
              {highlightQuery(label, query)}
            </a>,
          );
        } else {
          nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
        }
      } catch {
        nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
      }
    } else if (token.startsWith('@')) {
      const boundaryOk = start === 0 || /[\s([{<'"]/.test(text[start - 1]);
      const trailingDot = token.match(/[.-]+$/)?.[0] ?? '';
      const cleanToken = trailingDot ? token.slice(0, -trailingDot.length) : token;
      const tag = cleanToken.slice(1);
      const lower = tag.toLowerCase();

      if (!boundaryOk || tag.length < 2) {
        nodes.push(<Fragment key={`raw-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
      } else if (lower === 'everyone') {
        nodes.push(
          <span
            key={`m-${keyCounter++}`}
            className="opk-mention-pill is-everyone"
            data-mention-kind="everyone"
            title="Broadcast mention"
          >
            {highlightQuery(cleanToken, query)}
          </span>,
        );
        if (trailingDot) nodes.push(<Fragment key={`td-${keyCounter++}`}>{trailingDot}</Fragment>);
      } else {
        const matchedGame = gameIndex.get(lower);
        if (matchedGame) {
          const titleLabel = matchedGame.console
            ? `${matchedGame.name} (${matchedGame.console}) · OpenVerse`
            : `${matchedGame.name} · OpenVerse`;
          nodes.push(
            <button
              key={`m-${keyCounter++}`}
              type="button"
              className="opk-mention-pill is-game"
              data-mention-kind="game"
              title={titleLabel}
              onClick={(e) => {
                e.stopPropagation();
                app?.setRoute({ kind: 'game', gameId: matchedGame.id });
              }}
            >
              {highlightQuery(cleanToken, query)}
            </button>,
          );
          if (trailingDot) nodes.push(<Fragment key={`td-${keyCounter++}`}>{trailingDot}</Fragment>);
        } else {
          const matchedChannel = findChannelMention(lower, app?.channels ?? []);
          if (matchedChannel) {
            nodes.push(
              <button
                key={`m-${keyCounter++}`}
                type="button"
                className="opk-mention-pill is-channel"
                data-mention-kind="channel"
                title={`Open #${matchedChannel}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!app) return;
                  if (matchedChannel === 'updates') app.setRoute({ kind: 'updates' });
                  else if (matchedChannel === 'rules') app.setRoute({ kind: 'rules' });
                  else if (matchedChannel === 'staff' && app.isStaff) app.setRoute({ kind: 'staff', tool: 'staff-chat' });
                  else app.setRoute({ kind: 'channel', channel: matchedChannel });
                }}
              >
                {highlightQuery(cleanToken, query)}
              </button>,
            );
            if (trailingDot) nodes.push(<Fragment key={`td-${keyCounter++}`}>{trailingDot}</Fragment>);
          } else {
            const selfLower = app?.account?.handle?.replace(/^@+/, '').toLowerCase();
            const isSelf = Boolean(selfLower && selfLower === lower);
            const matchedFriend = app?.friends.find((f) => (f.handle || '').toLowerCase() === lower);
            const matchedMember = app?.members.find((m) => m.handle.toLowerCase() === lower);
            nodes.push(
              <button
                key={`m-${keyCounter++}`}
                type="button"
                className={`opk-mention-pill is-user${isSelf ? ' is-self' : ''}`}
                data-mention-kind="user"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!app) return;
                  if (isPakkaAuthor(undefined, lower)) {
                    app.setProfilePopover({
                      accountId: PAKKA_OFFICIAL_ID,
                      fallbackHandle: PAKKA_OFFICIAL_HANDLE,
                      role: 'bot',
                      status: 'online',
                    });
                    return;
                  }
                  app.setProfilePopover({
                    accountId: matchedFriend?.account_id || matchedMember?.account_id || tag,
                    fallbackHandle: tag,
                    fallbackAvatarUrl: matchedFriend?.avatar_url || matchedMember?.avatar_url || null,
                    role: matchedMember?.role,
                    status: matchedMember?.status || matchedFriend?.status,
                    game: matchedMember?.game || matchedFriend?.title_name,
                  });
                }}
              >
                {highlightQuery(cleanToken, query)}
              </button>,
            );
            if (trailingDot) nodes.push(<Fragment key={`td-${keyCounter++}`}>{trailingDot}</Fragment>);
          }
        }
      }
    } else {
      nodes.push(<Fragment key={`f-${keyCounter++}`}>{highlightQuery(token, query)}</Fragment>);
    }

    lastIdx = start + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(<Fragment key={`e-${keyCounter++}`}>{highlightQuery(text.slice(lastIdx), query)}</Fragment>);
  }

  return nodes;
}

interface TextSegment {
  kind: 'code' | 'text';
  lang?: string;
  content: string;
}

function splitFencedBlocks(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const fenceRe = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(input)) !== null) {
    if (m.index > last) {
      segments.push({ kind: 'text', content: input.slice(last, m.index) });
    }
    segments.push({ kind: 'code', lang: m[1] || undefined, content: m[2].replace(/\n$/, '') });
    last = m.index + m[0].length;
  }
  if (last < input.length) {
    segments.push({ kind: 'text', content: input.slice(last) });
  }
  return segments;
}

export function FormattedText({ text, query }: { text: string; query?: string }) {
  const app = useOptionalApp();
  const gameIndex = useMemo(
    () => buildGameMentionIndex(app?.catalogue ?? []),
    [app?.catalogue],
  );
  const { blocks, links } = useMemo(() => {
    const foundLinks: URL[] = [];
    const segments = splitFencedBlocks(text || '');
    const renderedBlocks: ReactNode[] = [];

    segments.forEach((seg, segIdx) => {
      if (seg.kind === 'code') {
        renderedBlocks.push(
          <pre
            key={`pre-${segIdx}`}
            style={{
              margin: '6px 0',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              overflowX: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            {seg.lang && (
              <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginBottom: 4 }}>
                {seg.lang}
              </div>
            )}
            <code>{highlightQuery(seg.content, query)}</code>
          </pre>,
        );
        return;
      }

      const lines = seg.content.split('\n');
      let i = 0;
      while (i < lines.length) {
        const line = lines[i];

        // Blockquote group
        if (/^>\s?/.test(line)) {
          const quoteLines: string[] = [];
          while (i < lines.length && /^>\s?/.test(lines[i])) {
            quoteLines.push(lines[i].replace(/^>\s?/, ''));
            i++;
          }
          renderedBlocks.push(
            <blockquote
              key={`q-${segIdx}-${i}`}
              style={{
                margin: '4px 0',
                padding: '2px 0 2px 10px',
                borderLeft: '2.5px solid var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              {quoteLines.map((ql, qi) => (
                <div key={qi}>{renderInline(ql, query, foundLinks, app, gameIndex)}</div>
              ))}
            </blockquote>,
          );
          continue;
        }

        // Unordered list group
        if (/^\s*[-*]\s+/.test(line)) {
          const items: string[] = [];
          while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
            i++;
          }
          renderedBlocks.push(
            <ul
              key={`ul-${segIdx}-${i}`}
              style={{ margin: '4px 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 2 }}
            >
              {items.map((item, ii) => (
                <li key={ii}>{renderInline(item, query, foundLinks, app, gameIndex)}</li>
              ))}
            </ul>,
          );
          continue;
        }

        // Heading (# / ## / ###)
        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          const level = headingMatch[1].length;
          const size = level === 1 ? 15.5 : level === 2 ? 14.5 : 13.5;
          renderedBlocks.push(
            <div
              key={`h-${segIdx}-${i}`}
              style={{ fontSize: size, fontWeight: 650, margin: '6px 0 3px', color: 'var(--text-primary)' }}
            >
              {renderInline(headingMatch[2], query, foundLinks, app, gameIndex)}
            </div>,
          );
          i++;
          continue;
        }

        if (line === '') {
          if (i > 0 && i < lines.length - 1) {
            renderedBlocks.push(<div key={`br-${segIdx}-${i}`} style={{ height: 6 }} />);
          }
          i++;
          continue;
        }

        const soloStickerMatch = line.match(STANDALONE_STICKER_RE);
        if (soloStickerMatch) {
          renderedBlocks.push(
            <StickerGraphic
              key={`stk-${segIdx}-${i}`}
              tokenId={soloStickerMatch[1]}
              solo
              baseUrl={app?.client.baseUrl}
            />,
          );
          i++;
          continue;
        }

        if (line.includes('[[sticker:')) {
          const parts: ReactNode[] = [];
          const re = new RegExp(STICKER_TOKEN_RE.source, 'g');
          let last = 0;
          let m: RegExpExecArray | null;
          let idx = 0;
          while ((m = re.exec(line)) !== null) {
            if (m.index > last) {
              parts.push(
                <Fragment key={`stxt-${idx++}`}>
                  {renderInline(line.slice(last, m.index), query, foundLinks, app, gameIndex)}
                </Fragment>,
              );
            }
            parts.push(
              <StickerGraphic
                key={`sinl-${idx++}`}
                tokenId={m[1]}
                solo={false}
                baseUrl={app?.client.baseUrl}
              />,
            );
            last = m.index + m[0].length;
          }
          if (last < line.length) {
            parts.push(
              <Fragment key={`send-${idx++}`}>
                {renderInline(line.slice(last), query, foundLinks, app, gameIndex)}
              </Fragment>,
            );
          }
          renderedBlocks.push(
            <div key={`p-${segIdx}-${i}`} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {parts}
            </div>,
          );
          i++;
          continue;
        }

        renderedBlocks.push(
          <div key={`p-${segIdx}-${i}`} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {renderInline(line, query, foundLinks, app, gameIndex)}
          </div>,
        );
        i++;
      }
    });

    return { blocks: renderedBlocks, links: foundLinks.slice(0, 3) };
  }, [app, gameIndex, query, text]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {blocks}
      {links.length > 0 && (
        <div className="rich-link-cards">
          {links.map((u) => {
            const meta = describeLinkCard(u, app);
            const isInApp = Boolean(app && meta.inAppRoute);
            return (
              <button
                key={u.href}
                type="button"
                className={`rich-link-card${meta.accent ? ' is-accent' : ''}`}
                onClick={() => openHrefInAppOrExternal(u, app)}
                title={u.href}
              >
                <span className={`rich-link-thumb${meta.isArtwork ? ' is-art' : ''}${meta.accent ? ' is-accent' : ''}`}>
                  {meta.icon}
                </span>
                <span className="rich-link-meta">
                  <span className="rich-link-provider">{meta.provider}</span>
                  <span className="rich-link-title">{meta.title}</span>
                  {meta.subtitle && <span className="rich-link-sub">{meta.subtitle}</span>}
                </span>
                <span className="rich-link-action" aria-hidden="true">
                  {isInApp ? <ChevronRight size={15} /> : <ExternalLink size={14} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EmojiPicker({
  onSelect,
  onClose,
  embedded = false,
}: {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  embedded?: boolean;
}) {
  const ui = useInterfaceText();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<EmojiCategory | 'All'>('All');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (embedded) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [embedded, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^:/, '');
    return EMOJI_SHORTCODES.filter((item) => {
      if (activeCategory !== 'All' && !q && item.category !== activeCategory) return false;
      if (!q) return true;
      return item.code.toLowerCase().includes(q) || item.name.toLowerCase().includes(q);
    });
  }, [activeCategory, search]);

  const handlePick = (emoji: string) => {
    recordRecentEmoji(emoji);
    onSelect(emoji);
  };

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label={ui("ui.Emoji picker")}
      style={{
        width: 300,
        background: 'var(--bg-panel)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-md)',
        boxShadow: '0 14px 36px rgb(0 0 0 / 50%)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: 90,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 8px 6px', borderBottom: '1px solid var(--border-subtle)' }}>
        <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <input
          ref={inputRef}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={ui("ui.Search emoji...")}
          style={{
            flex: 1,
            minWidth: 0,
            background: 'transparent',
            border: 0,
            outline: 'none',
            fontSize: 12.5,
            color: 'var(--text-primary)',
          }}
        />
        <button type="button" className="icon-btn" onClick={onClose} aria-label={ui("ui.Close emoji picker")} style={{ width: 22, height: 22 }}>
          <X size={13} />
        </button>
      </div>

      {!search.trim() && (
        <div style={{ display: 'flex', gap: 2, padding: '5px 6px', borderBottom: '1px solid var(--border-subtle)', overflowX: 'auto' }}>
          {(['All', ...CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`chip${activeCategory === cat ? ' is-active' : ''}`}
              style={{ padding: '2px 7px', fontSize: 11 }}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      <div style={{ maxHeight: 230, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {!search.trim() && activeCategory === 'All' && sessionRecents.length > 0 && (
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-faint)', marginBottom: 4 }}>
              {ui("ui.Recent")}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
              {sessionRecents.map((emoji) => (
                <button
                  key={`recent-${emoji}`}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  style={{
                    height: 30,
                    fontSize: 17,
                    borderRadius: 'var(--radius-xs)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
            {ui("ui.No matching emoji")}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
            {filtered.map((item) => (
              <button
                key={item.code}
                type="button"
                title={`:${item.code}: — ${item.name}`}
                aria-label={item.name}
                onClick={() => handlePick(item.emoji)}
                style={{
                  height: 30,
                  fontSize: 17,
                  borderRadius: 'var(--radius-xs)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--bg-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                }}
              >
                {item.emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function applyFormattingShortcut(
  textarea: HTMLTextAreaElement,
  key: string,
  shiftKey: boolean,
  value: string,
  onChange: (next: string) => void,
): boolean {
  const lower = key.toLowerCase();
  let wrapper: string | null = null;

  if (!shiftKey && lower === 'b') wrapper = '**';
  else if (!shiftKey && lower === 'i') wrapper = '*';
  else if (!shiftKey && lower === 'u') wrapper = '__';
  else if (!shiftKey && lower === 'e') wrapper = '`';
  else if (shiftKey && lower === 'x') wrapper = '~~';
  else if (shiftKey && lower === 's') wrapper = '||';

  if (!wrapper) return false;

  const start = textarea.selectionStart ?? value.length;
  const end = textarea.selectionEnd ?? value.length;
  const selected = value.slice(start, end);
  const wLen = wrapper.length;

  let next: string;
  let nextStart: number;
  let nextEnd: number;

  if (
    start >= wLen &&
    value.slice(start - wLen, start) === wrapper &&
    value.slice(end, end + wLen) === wrapper
  ) {
    next = value.slice(0, start - wLen) + selected + value.slice(end + wLen);
    nextStart = start - wLen;
    nextEnd = end - wLen;
  } else if (selected.startsWith(wrapper) && selected.endsWith(wrapper) && selected.length >= wLen * 2) {
    const inner = selected.slice(wLen, -wLen);
    next = value.slice(0, start) + inner + value.slice(end);
    nextStart = start;
    nextEnd = start + inner.length;
  } else {
    next = value.slice(0, start) + wrapper + selected + wrapper + value.slice(end);
    nextStart = start + wLen;
    nextEnd = end + wLen;
  }

  onChange(next);
  requestAnimationFrame(() => {
    textarea.focus();
    textarea.setSelectionRange(nextStart, nextEnd);
  });
  return true;
}
