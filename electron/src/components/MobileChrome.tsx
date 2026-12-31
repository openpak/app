import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../platform/companion';
import { embeddedStaff, openStaff } from '../state/staffHandoff';
import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import {
  IonBadge,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonNote,
  IonTabBar,
  IonTabButton,
} from '@ionic/react';
import {
  Activity,
  Bell,
  Calendar,
  Cloud,
  Gift,
  Home,
  LifeBuoy,
  LogOut,
  MessageSquare,
  Palette,
  PartyPopper,
  Pencil,
  PinOff,
  PlayCircle,
  Plus,
  Radar,
  Settings,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { platformBridge } from '../platform/bridge';
import { GameArt, OpenPakMark, UserAvatar } from './BrandIcons';
import { normalizePlatformSlug, resolvePlatformInfo } from '../utils/channels';
import { useContextMenu } from './ContextMenu';
import type { PresenceMode } from '../api/types';

/* Phone-only chrome powered by Ionic primitives (IonTabBar, IonList/IonItem,
 * IonModal sheet) styled via OpenPak's existing theme tokens. Desktop never
 * mounts any of this. */

export type MobileTab = 'home' | 'messages' | 'notifications' | 'you';

function tap() {
  void platformBridge.hapticTap();
}

function countLabel(n: number) {
  return n > 99 ? '99+' : String(n);
}

/* ── Server rail ─────────────────────────────────────────────────────────── */

export function MobileRail({
  onShowMessages,
  showBottomUser = false,
}: {
  onShowMessages: () => void;
  showBottomUser?: boolean;
}) {
  const ui = useInterfaceText();
  const {
    account,
    effectiveStatus,
    prefs,
    catalogue,
    channels,
    route,
    setRoute,
    gameUnreads,
    dmUnreadTotal,
    setCataloguePickerMode,
    setPreferencesOpen,
    togglePinnedRailGame,
    togglePinnedRailPlatform,
    toggleSubscribedGame,
    toggleSubscribedPlatform,
    t,
  } = useApp();
  const contextMenu = useContextMenu();

  const pinnedGameIds = useMemo(
    () => (prefs.pinnedRailGames ?? []).filter((id) => prefs.subscribedGames.includes(id)),
    [prefs.pinnedRailGames, prefs.subscribedGames],
  );
  const pinnedPlatformSlugs = useMemo(
    () =>
      (prefs.pinnedRailPlatforms ?? [])
        .map(normalizePlatformSlug)
        .filter((slug) =>
          prefs.subscribedPlatforms.some((raw) => normalizePlatformSlug(raw) === slug),
        ),
    [prefs.pinnedRailPlatforms, prefs.subscribedPlatforms],
  );

  const games = useMemo(
    () =>
      pinnedGameIds
        .map((id) => catalogue.find((g) => g.id === id))
        .filter((g): g is NonNullable<typeof g> => Boolean(g)),
    [catalogue, pinnedGameIds],
  );
  const platforms = useMemo(
    () => {
      const chBySlug = new Map(channels.map((c) => [normalizePlatformSlug(c.name), c]));
      return pinnedPlatformSlugs
        .filter((slug) => chBySlug.size === 0 || chBySlug.has(slug))
        .map((slug) => resolvePlatformInfo(slug, chBySlug.get(slug)));
    },
    [channels, pinnedPlatformSlugs],
  );

  const isDmRoute = route.kind === 'dms';
  const isGameRoute = route.kind === 'game' && pinnedGameIds.includes(route.gameId);
  const isPlatformRoute = route.kind === 'channel' && pinnedPlatformSlugs.includes(route.channel);
  const isHomeActive = !isDmRoute && !isGameRoute && !isPlatformRoute;
  const dmBadge = dmUnreadTotal;

  return (
    <nav className="m-rail" aria-label={ui("ui.Servers")}>
      <div className="m-rail-list">
        <RailItem label="OpenPak" active={isHomeActive} onClick={() => setRoute({ kind: 'updates' })}>
          <OpenPakMark size={24} />
        </RailItem>
        <RailItem label={t('nav.dms')} selected={isDmRoute} badge={dmBadge} onClick={onShowMessages}>
          <MessageSquare size={19} />
        </RailItem>
        <div className="m-rail-sep" role="separator" />
        {games.map((g) => (
          <RailItem
            key={`g-${g.id}`}
            label={g.name}
            selected={route.kind === 'game' && route.gameId === g.id}
            badge={gameUnreads[g.id] || 0}
            onClick={() => setRoute({ kind: 'game', gameId: g.id })}
            onContextMenu={(e) => {
              contextMenu.open(e, [
                {
                  id: `rail-open-g-${g.id}`,
                  label: `Open ${g.name}`,
                  onSelect: () => setRoute({ kind: 'game', gameId: g.id }),
                },
                {
                  id: `rail-unpin-g-${g.id}`,
                  label: 'Unpin from rail',
                  icon: <PinOff size={14} />,
                  onSelect: () => togglePinnedRailGame(g.id),
                },
                { kind: 'separator' },
                {
                  id: `rail-rm-g-${g.id}`,
                  label: 'Remove from sidebar',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onSelect: () => toggleSubscribedGame(g.id),
                },
              ]);
            }}
          >
            <GameArt src={g.art_url} size={48} radius={16} />
          </RailItem>
        ))}
        {platforms.map((p) => (
          <RailItem
            key={`p-${p.slug}`}
            label={p.name}
            selected={route.kind === 'channel' && route.channel === p.slug}
            onClick={() => setRoute({ kind: 'channel', channel: p.slug })}
            onContextMenu={(e) => {
              contextMenu.open(e, [
                {
                  id: `rail-open-p-${p.slug}`,
                  label: `Open ${p.name}`,
                  onSelect: () => setRoute({ kind: 'channel', channel: p.slug }),
                },
                {
                  id: `rail-unpin-p-${p.slug}`,
                  label: 'Unpin from rail',
                  icon: <PinOff size={14} />,
                  onSelect: () => togglePinnedRailPlatform(p.slug),
                },
                { kind: 'separator' },
                {
                  id: `rail-rm-p-${p.slug}`,
                  label: 'Remove from sidebar',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onSelect: () => toggleSubscribedPlatform(p.slug),
                },
              ]);
            }}
          >
            <img src={p.icon} alt="" className="m-rail-platform" />
          </RailItem>
        ))}
        <RailItem label={ui("ui.Pin to rail")} className="is-add" onClick={() => setCataloguePickerMode('rail')}>
          <Plus size={20} />
        </RailItem>
      </div>
      {showBottomUser && account && (
        <div className="m-rail-foot">
          <button
            type="button"
            className="m-rail-user-btn"
            onClick={() => setPreferencesOpen(true)}
            title={account.display_name || account.handle}
            aria-label={ui("ui.Preferences")}
          >
            <UserAvatar
              label={account.handle || account.display_name || '?'}
              url={account.avatar_url}
              size={34}
              status={effectiveStatus}
            />
          </button>
        </div>
      )}
    </nav>
  );
}

function RailItem({
  label,
  children,
  onClick,
  onContextMenu,
  active,
  selected,
  badge = 0,
  className = '',
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  onContextMenu?: (e: ReactMouseEvent) => void;
  active?: boolean;
  selected?: boolean;
  badge?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`m-rail-item ${className}${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${badge > 0 ? ' is-unread' : ''}`}
      aria-label={label}
      title={label}
      onClick={() => {
        tap();
        onClick();
      }}
      onContextMenu={onContextMenu}
    >
      <span className="m-rail-pill" aria-hidden="true" />
      <span className="m-rail-icon">{children}</span>
      {badge > 0 && <span className="m-rail-badge">{countLabel(badge)}</span>}
    </button>
  );
}

/* ── Bottom tab bar (Ionic IonTabBar) ────────────────────────────────────── */

export function MobileTabBar({ active, onSelect }: { active: MobileTab | null; onSelect: (tab: MobileTab) => void }) {
  const ui = useInterfaceText();
  const { account, effectiveStatus, dmUnreadTotal, incomingRequests, mentionUnreadTotal, t } = useApp();
  const messagesBadge = dmUnreadTotal + incomingRequests.length;

  const item = (tab: MobileTab, label: string, icon: ReactNode, badge = 0) => (
    <IonTabButton
      key={tab}
      tab={tab}
      selected={active === tab}
      {...({ role: 'button', 'aria-label': label, 'aria-current': active === tab ? 'page' : undefined } as Record<string, unknown>)}
      onClick={() => {
        tap();
        onSelect(tab);
      }}
    >
      <span className="opk-tab-icon">
        {icon}
        {badge > 0 && <IonBadge className="opk-tab-badge">{countLabel(badge)}</IonBadge>}
      </span>
      <IonLabel>{label}</IonLabel>
    </IonTabButton>
  );

  return (
    <IonTabBar className="opk-tabbar app-mobile-tabbar" role="navigation" aria-label={ui("ui.Primary mobile navigation")}>
      {item('home', t('mobile.home'), <Home size={20} />)}
      {item('messages', t('mobile.messages'), <MessageSquare size={20} />, messagesBadge)}
      {item('notifications', t('mobile.notifications'), <Bell size={20} />, mentionUnreadTotal)}
      {item(
        'you',
        t('mobile.you'),
        <UserAvatar
          label={account?.handle || account?.display_name || '?'}
          url={account?.avatar_url}
          size={22}
          status={effectiveStatus}
        />,
      )}
    </IonTabBar>
  );
}

/* ── You screen (Ionic IonList / IonItem) ────────────────────────────────── */

const PRESENCE: Array<{ mode: PresenceMode; key: 'presence.online' | 'presence.away' | 'presence.dnd' | 'presence.invisible'; dot: string }> = [
  { mode: 'online', key: 'presence.online', dot: 'is-online' },
  { mode: 'away', key: 'presence.away', dot: 'is-away' },
  { mode: 'dnd', key: 'presence.dnd', dot: 'is-dnd' },
  { mode: 'invisible', key: 'presence.invisible', dot: 'is-offline' },
];

export function MobileYouScreen({ onClose }: { onClose: () => void }) {
  const ui = useInterfaceText();
  const {
    account,
    effectiveStatus,
    presenceMode,
    setPresence,
    friends,
    incomingRequests,
    rewardsReadyCount,
    isStaff,
    setRoute,
    openPreferences,
    signOut,
    t,
  } = useApp();
  const [statusOpen, setStatusOpen] = useState(false);
  const current = PRESENCE.find((p) => p.mode === presenceMode) || PRESENCE[0];
  const onlineFriends = friends.filter((f) => f.online).length;

  const go = (fn: () => void) => () => {
    tap();
    fn();
  };

  return (
    <section className="m-you" aria-label={ui("ui.You")}>
      <div className="m-you-banner">
        <button type="button" className="icon-btn m-you-settings" aria-label={ui("ui.Settings")} onClick={go(() => openPreferences())}>
          <Settings size={20} />
        </button>
      </div>
      <div className="m-you-head">
        <div className="m-you-avatar">
          <UserAvatar
            label={account?.handle || account?.display_name || '?'}
            url={account?.avatar_url}
            size={84}
            status={effectiveStatus}
          />
        </div>
        <h2 className="m-you-name">{account?.display_name || account?.handle || ui("ui.Player")}</h2>
        <div className="m-you-handle">@{account?.handle || 'player'}</div>
        {account?.motto && <div className="m-you-motto">{account.motto}</div>}
        <div className="m-you-actions">
          <button type="button" className="btn btn-primary m-you-edit" onClick={go(() => openPreferences('account'))}>
            <Pencil size={15} />
            {t('mobile.editProfile')}
          </button>
          <button
            type="button"
            className="btn m-you-status"
            aria-expanded={statusOpen}
            onClick={go(() => setStatusOpen((o) => !o))}
          >
            <span className={`avatar-status-dot ${current.dot}`} />
            {t(current.key)}
          </button>
        </div>
        {statusOpen && (
          <IonList className="opk-inset-list m-you-status-list" role="radiogroup" aria-label={t('mobile.status')}>
            {PRESENCE.map((p) => (
              <IonItem
                key={p.mode}
                button
                detail={false}
                role="radio"
                aria-checked={presenceMode === p.mode}
                className={presenceMode === p.mode ? 'is-active' : undefined}
                onClick={go(() => {
                  void setPresence(p.mode);
                  setStatusOpen(false);
                })}
              >
                <span slot="start" className={`avatar-status-dot ${p.dot}`} style={{ position: 'static', border: 0, width: 10, height: 10, marginRight: 12 }} />
                <IonLabel>{t(p.key)}</IonLabel>
              </IonItem>
            ))}
          </IonList>
        )}
      </div>

      <div className="m-you-section-title">{t('mobile.yourOpenPak')}</div>
      <IonList className="opk-inset-list">
        <YouRow icon={<Users size={18} />} label={t('nav.friends')} meta={t('mobile.friendsOnline', { count: onlineFriends })} badge={incomingRequests.length} onClick={go(() => setRoute({ kind: 'friends' }))} />
        {!mobileCompanion() && (
          <YouRow icon={<Gift size={18} />} label={t('nav.rewards')} badge={rewardsReadyCount} onClick={go(() => setRoute({ kind: 'rewards' }))} />
        )}
        <YouRow icon={<Cloud size={18} />} label={t('nav.saves')} onClick={go(() => setRoute({ kind: 'saves' }))} />
        <YouRow icon={<Radar size={18} />} label={t('nav.lobbies')} onClick={go(() => setRoute({ kind: 'find-players' }))} />
        <YouRow icon={<PartyPopper size={18} />} label={t('nav.events')} onClick={go(() => setRoute({ kind: 'events' }))} />
        <YouRow icon={<Calendar size={18} />} label={t('nav.calendar')} onClick={go(() => setRoute({ kind: 'calendar' }))} />
      </IonList>

      <div className="m-you-section-title">{t('mobile.help')}</div>
      <IonList className="opk-inset-list">
        <YouRow icon={<PlayCircle size={18} />} label={t('sidebar.guides')} onClick={go(() => setRoute({ kind: 'guides' }))} />
        <YouRow icon={<LifeBuoy size={18} />} label={t('sidebar.supportTickets')} onClick={go(() => setRoute({ kind: 'support' }))} />
        <YouRow icon={<Activity size={18} />} label={t('nav.status')} onClick={go(() => setRoute({ kind: 'status' }))} />
        {isStaff && (
          <YouRow icon={<Shield size={18} />} label={embeddedStaff() ? t('staff.tickets') : 'OpenPak Staff'} onClick={go(() => embeddedStaff() ? setRoute({ kind: 'staff', tool: 'tickets' }) : void openStaff())} />
        )}
      </IonList>

      <div className="m-you-section-title">{t('mobile.appSettings')}</div>
      <IonList className="opk-inset-list">
        <YouRow icon={<Settings size={18} />} label={t('mobile.accountPrivacy')} onClick={go(() => openPreferences('account'))} />
        <YouRow icon={<Palette size={18} />} label={t('mobile.appearanceNotifications')} onClick={go(() => openPreferences('appearance'))} />
        <YouRow
          icon={<LogOut size={18} />}
          label={t('presence.signOut')}
          danger
          onClick={go(() => {
            onClose();
            void signOut();
          })}
        />
      </IonList>
    </section>
  );
}

function YouRow({
  icon,
  label,
  meta,
  badge = 0,
  danger,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  meta?: string;
  badge?: number;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <IonItem
      button
      detail={!danger}
      role="button"
      aria-label={label}
      className={danger ? 'is-danger' : undefined}
      onClick={onClick}
    >
      <span slot="start" className="m-you-row-icon" style={{ marginRight: 14 }}>
        {icon}
      </span>
      <IonLabel>{label}</IonLabel>
      {meta && <IonNote slot="end" style={{ fontSize: 13, color: 'var(--text-faint)', marginRight: badge > 0 ? 8 : 0 }}>{meta}</IonNote>}
      {badge > 0 && <IonBadge slot="end" className="opk-badge is-accent">{countLabel(badge)}</IonBadge>}
    </IonItem>
  );
}

/* ── Long-press message action sheet (Ionic IonModal sheet) ──────────────── */

interface SheetAction {
  key: number;
  label: string;
  html: string;
  danger: boolean;
  emoji: boolean;
  button: HTMLButtonElement;
}

interface SheetState {
  author: string;
  preview: string;
  actions: SheetAction[];
}

const EMOJI_ONLY = /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\u200d\ufe0f\p{Emoji_Modifier}]*$/u;

function collectActions(row: Element): SheetState | null {
  const buttons = Array.from(row.querySelectorAll<HTMLButtonElement>(':scope > .msg-actions button'));
  if (buttons.length === 0) return null;
  const actions = buttons
    .filter((b) => !b.disabled)
    .map((b, key) => {
      const text = (b.textContent || '').trim();
      const emoji = !b.querySelector('svg') && EMOJI_ONLY.test(text);
      const label = b.getAttribute('aria-label') || b.getAttribute('title') || text || 'Action';
      return {
        key,
        label,
        html: b.innerHTML,
        danger: b.classList.contains('is-danger') || /delete|remove|report|flag/i.test(label),
        emoji,
        button: b,
      };
    });
  const author = row.querySelector('.msg-author')?.textContent?.trim() || '';
  const preview = (row.querySelector('.msg-body')?.textContent || '').trim().slice(0, 140);
  return { author, preview, actions };
}

export function useMessageLongPress(enabled: boolean) {
  const [sheet, setSheet] = useState<SheetState | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let startX = 0;
    let startY = 0;
    let pressOpen = false;
    let suppressUntil = 0;

    const cancel = () => {
      if (timer) window.clearTimeout(timer);
      timer = undefined;
    };
    const onStart = (event: TouchEvent) => {
      const target = event.target as Element | null;
      const row = target?.closest?.('.msg-row');
      if (!row || target?.closest('a, input, textarea, select, .msg-actions')) return;
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      cancel();
      timer = window.setTimeout(() => {
        timer = undefined;
        const state = collectActions(row);
        if (!state) return;
        pressOpen = true;
        row.classList.add('is-pressed');
        window.setTimeout(() => row.classList.remove('is-pressed'), 250);
        tap();
        setSheet(state);
      }, 450);
    };
    const onMove = (event: TouchEvent) => {
      if (!timer) return;
      const touch = event.touches[0];
      if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) cancel();
    };
    const onEnd = () => {
      cancel();
      if (pressOpen) {
        pressOpen = false;
        suppressUntil = Date.now() + 450;
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!pressOpen && Date.now() > suppressUntil) return;
      suppressUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    };
    const onContextMenu = (event: Event) => {
      if ((event.target as Element | null)?.closest?.('.msg-row')) event.preventDefault();
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    window.addEventListener('click', onClick, true);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      cancel();
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [enabled]);

  return { sheet, openSheetFor: (row: Element) => setSheet(collectActions(row)), closeSheet: () => setSheet(null) };
}

export function MessageActionSheet({ sheet, onClose }: { sheet: SheetState; onClose: () => void }) {
  const ui = useInterfaceText();
  const reactions = sheet.actions.filter((a) => a.emoji);
  const rest = sheet.actions.filter((a) => !a.emoji);
  const run = (a: SheetAction) => {
    tap();
    onClose();
    window.setTimeout(() => a.button.click(), 0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <IonModal
      isOpen
      className="opk-sheet-modal"
      initialBreakpoint={0.55}
      breakpoints={[0, 0.55, 0.85]}
      onDidDismiss={onClose}
    >
      <div className="m-sheet" role="dialog" aria-label={ui("ui.Message actions")}>
        {(sheet.author || sheet.preview) && (
          <div className="m-sheet-preview">
            {sheet.author && <strong>{sheet.author}</strong>}
            {sheet.preview && <span>{sheet.preview}</span>}
          </div>
        )}
        {reactions.length > 0 && (
          <div className="m-sheet-reactions">
            {reactions.map((a) => (
              <button
                key={a.key}
                type="button"
                className="m-sheet-reaction"
                aria-label={a.label}
                onClick={() => run(a)}
                dangerouslySetInnerHTML={{ __html: a.html }}
              />
            ))}
          </div>
        )}
        <IonList className="opk-inset-list" style={{ margin: 0 }}>
          {rest.map((a) => (
            <IonItem
              key={a.key}
              button
              detail={false}
              role="button"
              aria-label={a.label}
              className={a.danger ? 'is-danger' : undefined}
              onClick={() => run(a)}
            >
              <span slot="start" className="m-sheet-item-icon" style={{ marginRight: 14 }} dangerouslySetInnerHTML={{ __html: a.html }} />
              <IonLabel>{a.label}</IonLabel>
            </IonItem>
          ))}
        </IonList>
        <button type="button" className="m-sheet-cancel" onClick={onClose}>
          <X size={16} />
          {ui("ui.Close")}
        </button>
      </div>
    </IonModal>
  );
}
