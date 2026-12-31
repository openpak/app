import { useInterfaceText } from '../i18n/interfaceText';
import { PrivateValue } from './PrivateDetails';
import { mobileCompanion } from '../state/mobileCompanion';
import { microphoneSettings } from '../state/voiceMedia';
import { cloneValue } from '../utils/compat';
import { DiagnosticsSetting } from './Diagnostics';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { MobilePushSetting } from './MobileIntegration';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Baby,
  Check,
  Copy,
  Download,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Mic,
  Palette,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import type { AvatarChoice, ConsolePasswordStatus, DiscordLinkStatus, GameAudience, ParentalDevice, PlayDay, WebSession } from '../api/types';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../i18n';
import { ParentalSchedule } from './ParentalSchedule';
import { protectParental, verifyParental } from '../platform/parentalLock';
import { isMobileApp, platformBridge, type UpdateState } from '../platform/bridge';
import { getCountryOptions } from '../utils/countries';
import { UserAvatar } from './BrandIcons';

type PrefTabId =
  | 'account'
  | 'security'
  | 'privacy'
  | 'parental'
  | 'appearance'
  | 'voice'
  | 'updates';

const TABS: Array<{ id: PrefTabId; label: string; keywords: string; icon: ReactNode }> = [
  { id: 'account', label: 'Account & Profile', keywords: 'profile display name motto bio country avatar email console wfc link sign out', icon: <User size={15} /> },
  { id: 'security', label: 'Security & 2FA', keywords: 'password two factor 2fa totp recovery codes sessions revoke', icon: <Shield size={15} /> },
  { id: 'privacy', label: 'Privacy & Presence', keywords: 'privacy presence rich presence game playing opt out hide audience friends community nobody blocked unblock', icon: <Eye size={15} /> },
  { id: 'parental', label: 'Parental Controls', keywords: 'parental controls switch pairing pin play activity rename remove', icon: <Baby size={15} /> },
  { id: 'appearance', label: 'Appearance & Notifications', keywords: 'theme dark light sidebar members notifications desktop mute accessibility motion density font size contrast', icon: <Palette size={15} /> },
  { id: 'voice', label: 'Voice & Audio', keywords: 'voice audio microphone input output speaker push to talk ptt mic test', icon: <Volume2 size={15} /> },
  { id: 'updates', label: 'App Updates', keywords: 'updates version download install restart release', icon: <Download size={15} /> },
];

function AvatarChoiceTile({
  choice,
  imgUrl,
  active,
  equipped,
  disabled,
  onSelect,
}: {
  choice: AvatarChoice;
  imgUrl: string | null;
  active: boolean;
  equipped?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [imgUrl]);

  const label = choice.name || choice.id;
  const initial = (label.replace(/^@+/, '').trim()[0] || '?').toUpperCase();
  const highlighted = Boolean(equipped || active);

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      title={label}
      aria-label={equipped ? `${label} (Equipped)` : label}
      aria-pressed={highlighted}
      style={{
        position: 'relative',
        width: 40,
        height: 40,
        padding: 2,
        borderRadius: 10,
        border: highlighted ? '2px solid var(--teal)' : '1px solid var(--border-subtle)',
        boxShadow: equipped ? '0 0 0 2px var(--teal-soft)' : undefined,
        background: 'var(--bg-raised)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: disabled ? 'wait' : 'pointer',
        flexShrink: 0,
      }}
    >
      {imgUrl && !failed ? (
        <img
          src={imgUrl}
          alt={label}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            borderRadius: 7,
            display: 'block',
          }}
        />
      ) : (
        <span
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 7,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-primary)',
          }}
        >
          {initial}
        </span>
      )}
      {equipped && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: -4,
            bottom: -4,
            width: 15,
            height: 15,
            borderRadius: '50%',
            background: 'var(--teal)',
            color: 'var(--teal-on)',
            border: '2px solid var(--bg-panel)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Check size={9} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

function BrowserNotificationPermission() {
  const ui = useInterfaceText();
  const [permission, setPermission] = useState(() => Notification.permission);
  if (permission === 'granted') return null;
  if (permission === 'denied') return <small>{ui("ui.Allow notifications in your browser’s site settings to receive alerts.")}</small>;
  return <button type="button" className="btn btn-sm" onClick={() => {
    void Notification.requestPermission().then(setPermission).catch(() => setPermission('denied'));
  }}>{ui("ui.Allow browser alerts")}</button>;
}

export function PreferencesModal() {
  const ui = useInterfaceText();
  const {
    account,
    client,
    prefs,
    updatePrefs,
    channels,
    blocked,
    gameAudience,
    setGameAudience,
    preferencesOpen,
    setPreferencesOpen,
    preferencesTab,
    setRoute,
    equippedTheme,
    ownedThemes,
    switchingTheme,
    selectShopTheme,
    refreshRewards,
    refreshAll,
    refreshCommunity,
    refreshFriends,
    signOut,
    t,
  } = useApp();
  const dialogRef = useDialogFocus(preferencesOpen);
  const bodyRef = useRef<HTMLDivElement>(null);
  const voice = useVoice();

  const [tab, setTab] = useState<PrefTabId>(() => TABS.find(item => item.id === preferencesTab)?.id ?? 'account');
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [birthday, setBirthday] = useState(account?.birthday || '');
  const [freshAccount, setFreshAccount] = useState(account);
  const activeAccount = freshAccount ?? account;

  const reloadAccount = useCallback(async () => {
    try {
      const me = await client.getMe();
      setFreshAccount(me);
    } catch {
      // keep existing account snapshot
    }
  }, [client]);

  // Account & Profile state
  const [displayName, setDisplayName] = useState('');
  const [motto, setMotto] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');
  const countryOptions = useMemo(
    () => getCountryOptions(prefs.language && prefs.language !== 'auto' ? prefs.language : undefined),
    [prefs.language],
  );
  const [avatarPresets, setAvatarPresets] = useState<AvatarChoice[]>([]);
  const [selectedAvatarKey, setSelectedAvatarKey] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [wfcCode, setWfcCode] = useState('');
  const [wfcName, setWfcName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const discordRequest = useRef(0);
  const [unlinkPending, setUnlinkPending] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [discordLink, setDiscordLink] = useState<DiscordLinkStatus | null>(null);
  const [consolePw, setConsolePw] = useState<ConsolePasswordStatus | null>(null);
  const [consoleCurPw, setConsoleCurPw] = useState('');
  const [consoleNewPw, setConsoleNewPw] = useState('');
  const [savingConsolePw, setSavingConsolePw] = useState(false);

  // Security & 2FA state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [sessions, setSessions] = useState<WebSession[]>([]);
  const [tfaPassword, setTfaPassword] = useState('');
  const [tfaSetup, setTfaSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [tfaCode, setTfaCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePw, setDisablePw] = useState('');
  const [disableCode, setDisableCode] = useState('');

  // Account deletion state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deleteCode, setDeleteCode] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Parental Controls state
  const [parentalUnlocked, setParentalUnlocked] = useState(false);
  const [parentalPassword, setParentalPassword] = useState('');
  const [parentalDevices, setParentalDevices] = useState<ParentalDevice[]>([]);
  const [pairingInfo, setPairingInfo] = useState<{ pairing_code: string; expires_at?: string } | null>(null);
  const [pinValues, setPinValues] = useState<Record<string, string>>({});
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [activityByDevice, setActivityByDevice] = useState<Record<string, PlayDay[]>>({});
  const [confirmRemoveMoon, setConfirmRemoveMoon] = useState<string | null>(null);
  const [editingSettingMoon, setEditingSettingMoon] = useState<string | null>(null);
  const [settingDraft, setSettingDraft] = useState<{
    schedule: Record<string, any>;
    level: string;
    rating: string;
    restrictionMode: 'ALARM' | 'FORCED_TERMINATION';
    ageRestricted: boolean;
    ratingAge: number;
    ugcRestricted: boolean;
    snsRestricted: boolean;
    vrRestricted: boolean;
  }>({
    schedule: {},
    level: 'NONE',
    rating: '',
    restrictionMode: 'ALARM',
    ageRestricted: false,
    ratingAge: 12,
    ugcRestricted: false,
    snsRestricted: false,
    vrRestricted: false,
  });
  const [savingSetting, setSavingSetting] = useState(false);

  // Discard sensitive state on tab changes and on backgrounding.
  const parentalEpoch = useRef(0);
  const [pinPassword, setPinPassword] = useState('');
  const [parentalHidden, setParentalHidden] = useState(false);
  const lockParental = useCallback(() => {
    parentalEpoch.current++;
    setParentalUnlocked(false);
    setParentalPassword('');
    setPinPassword('');
    setParentalDevices([]);
    setPairingInfo(null);
    setPinValues({});
    setPinDrafts({});
    setRenameDrafts({});
    setActivityByDevice({});
    setConfirmRemoveMoon(null);
    setEditingSettingMoon(null);
  }, []);
  useEffect(() => {
    if (tab !== 'parental' || !preferencesOpen) { lockParental(); return; }
    let hiddenAt = 0;
    let timer: number | undefined;
    const visibility = () => {
      setParentalHidden(document.hidden);
      window.clearTimeout(timer);
      if (document.hidden) {
        hiddenAt = Date.now();
        if (!isMobileApp()) lockParental();
        else timer = window.setTimeout(lockParental, 60_000);
      } else if (hiddenAt && Date.now() - hiddenAt >= 60_000) {
        lockParental();
      }
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      parentalEpoch.current++;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      void protectParental(false).catch(() => undefined);
    };
  }, [tab, preferencesOpen, lockParental]);

  // Voice & Audio state
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micSecondsLeft, setMicSecondsLeft] = useState(0);
  const micCleanupRef = useRef<(() => void) | null>(null);

  // App Updates state
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // Keep owned shop themes fresh whenever Appearance tab opens
  useEffect(() => {
    if (!preferencesOpen || tab !== 'appearance') return;
    void refreshRewards();
  }, [preferencesOpen, refreshRewards, tab]);

  const refreshDiscord = useCallback(async () => {
    const current = ++discordRequest.current;
    try {
      const result = await client.getDiscordLink();
      if (current === discordRequest.current) setDiscordLink(result);
    } catch {
      if (current === discordRequest.current) setDiscordLink(null);
    }
  }, [client]);

  useEffect(() => {
    setDiscordLink(null);
    setConfirmUnlink(false);
    if (!preferencesOpen || tab !== 'account') return;
    const refresh = () => {
      if (!document.hidden) {
        setConfirmUnlink(false);
        void refreshDiscord();
      }
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      ++discordRequest.current;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [preferencesOpen, tab, account?.account_id, refreshDiscord]);

  const handleSelectShopTheme = async (themeId: string) => {
    setStatusMsg(null);
    try {
      await selectShopTheme(themeId);
      setStatusMsg({ kind: 'ok', text: themeId ? 'Shop theme applied.' : 'Reverted to default OpenPak theme.' });
    } catch (err: any) {
      setStatusMsg({ kind: 'err', text: err?.message || 'Could not update shop theme.' });
    }
  };

  const stopMicCheck = useCallback(() => {
    micCleanupRef.current?.();
    micCleanupRef.current = null;
    setMicTesting(false);
    setMicLevel(0);
    setMicSecondsLeft(0);
  }, []);

  useEffect(() => {
    if (!preferencesOpen || !preferencesTab) return;
    if (TABS.some((item) => item.id === preferencesTab)) {
      setTab(preferencesTab as PrefTabId);
    }
  }, [preferencesOpen, preferencesTab]);

  useEffect(() => {
    if (!preferencesOpen) {
      stopMicCheck();
      setStatusMsg(null);
      return;
    }
    setFreshAccount(account);
    void reloadAccount();
    setDisplayName(account?.display_name || '');
    setMotto(account?.motto || '');
    setBio(account?.bio || '');
    setBirthday(account?.birthday || '');
    setCountry(account?.country || '');
    setStatusMsg(null);
  }, [account, preferencesOpen, reloadAccount, stopMicCheck]);

  useEffect(() => {
    if (!preferencesOpen) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [preferencesOpen, tab]);

  useEffect(() => () => stopMicCheck(), [stopMicCheck]);

  // Load tab-specific data lazily
  useEffect(() => {
    if (!preferencesOpen) return;
    if (tab === 'account') {
      let alive = true;
      setSelectedAvatarKey(null);
      Promise.allSettled([client.getAvatarPresets(), mobileCompanion() ? null : client.getRewards()]).then(
        ([presetsRes, rewardsRes]) => {
          if (!alive) return;
          const base: AvatarChoice[] =
            presetsRes.status === 'fulfilled'
              ? (presetsRes.value.avatars ?? []).map((av) => ({ ...av }))
              : [];
          const byId = new Map<string, AvatarChoice>();
          for (const item of base) {
            if (item.kind === 'profile_icon') byId.set(item.id, item);
          }
          if (rewardsRes.status === 'fulfilled' && rewardsRes.value) {
            for (const grp of rewardsRes.value.mine ?? []) {
              for (const it of grp.items ?? []) {
                if (it.kind !== 'profile_icon') continue;
                const existing = byId.get(it.id);
                if (existing) {
                  if (existing.equipped === undefined && it.equipped !== undefined) {
                    existing.equipped = Boolean(it.equipped);
                  }
                  if (!existing.name && it.name) {
                    existing.name = it.name;
                  }
                  continue;
                }
                const previewPath = `/account/rewards/preview/${encodeURIComponent(it.id)}`;
                const choice: AvatarChoice = {
                  id: it.id,
                  url: client.mediaUrl(previewPath) ?? previewPath,
                  name: it.name,
                  kind: 'profile_icon',
                  equipped: Boolean(it.equipped),
                };
                byId.set(it.id, choice);
                base.push(choice);
              }
            }
          }
          setAvatarPresets(base);
        },
      );
      client
        .getConsolePassword()
        .then((res) => {
          if (alive) setConsolePw(res);
        })
        .catch(() => {
          if (alive) setConsolePw(null);
        });
      return () => {
        alive = false;
      };
    } else if (tab === 'security') {
      client
        .getSessions()
        .then((res) => setSessions(res.sessions ?? []))
        .catch(() => {});
    } else if (tab === 'voice') {
      if (navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((list) => {
            setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
            setAudioOutputs(list.filter((d) => d.kind === 'audiooutput'));
          })
          .catch(() => {});
      }
    } else if (tab === 'updates') {
      platformBridge
        .getUpdateState()
        .then(setUpdateState)
        .catch(() => {});
    }
  }, [client, preferencesOpen, tab]);

  useEffect(() => {
    if (!preferencesOpen || tab !== 'updates') return;
    return platformBridge.onUpdateState((next) => setUpdateState(next));
  }, [preferencesOpen, tab]);

  const filteredTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return TABS;
    return TABS.filter((t) => t.label.toLowerCase().includes(q) || t.keywords.includes(q));
  }, [search]);

  useEffect(() => {
    if (filteredTabs.length > 0 && !filteredTabs.some((t) => t.id === tab)) {
      setTab(filteredTabs[0].id);
    }
  }, [filteredTabs, tab]);

  const standardAvatars = useMemo(
    () => avatarPresets.filter((av) => av.kind !== 'profile_icon'),
    [avatarPresets],
  );
  const shopIcons = useMemo(
    () => avatarPresets.filter((av) => av.kind === 'profile_icon'),
    [avatarPresets],
  );

  if (!preferencesOpen) return null;

  const notifyOk = (text: string) => setStatusMsg({ kind: 'ok', text });
  const notifyErr = (err: unknown, fallback = 'Operation failed') =>
    setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : fallback });

  const appMuted = channels.some((c) => c.app_muted);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setStatusMsg(null);
    try {
      await client.updateProfile({
        display_name: displayName.trim(),
        motto: motto.trim(),
        bio: bio.trim(),
        country: country.trim().toUpperCase(),
        ...(birthday && birthday !== account?.birthday ? { birthday } : {}),
      });
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Profile updated.');
    } catch (err) {
      notifyErr(err, 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setStatusMsg(null);
    try {
      await client.uploadAvatar(file);
      setSelectedAvatarKey(null);
      setAvatarPresets((prev) =>
        prev.map((item) => (item.kind === 'profile_icon' ? { ...item, equipped: false } : item)),
      );
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Avatar uploaded.');
    } catch (err) {
      notifyErr(err, 'Could not upload avatar.');
    }
  };

  const handleSelectAvatar = async (av: AvatarChoice) => {
    setSavingAvatar(true);
    setStatusMsg(null);
    try {
      const kind = av.kind ?? 'preset';
      await client.setAvatarPreset(av.id, kind);
      setSelectedAvatarKey(`${kind}:${av.id}`);
      setAvatarPresets((prev) =>
        prev.map((item) => ({
          ...item,
          equipped: kind === 'profile_icon' && item.kind === 'profile_icon' && item.id === av.id,
        })),
      );
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Avatar updated.');
    } catch (err) {
      notifyErr(err, 'Could not update avatar.');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleChangeEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !emailPassword) return;
    setStatusMsg(null);
    try {
      await client.changeEmail(newEmail.trim(), emailPassword);
      setNewEmail('');
      setEmailPassword('');
      notifyOk('Verification sent to your new email address.');
    } catch (err) {
      notifyErr(err, 'Could not update email.');
    }
  };

  const handleLinkWfc = async (e: FormEvent) => {
    e.preventDefault();
    if (!wfcCode.trim()) return;
    setStatusMsg(null);
    try {
      await client.linkWfc(wfcCode.trim(), wfcName.trim() || undefined);
      setWfcCode('');
      setWfcName('');
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Wii / DS WFC friend code linked.');
    } catch (err) {
      notifyErr(err, 'Could not link WFC friend code.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!curPw || !newPw) return;
    setStatusMsg(null);
    try {
      await client.changePassword(curPw, newPw);
      setCurPw('');
      setNewPw('');
      notifyOk('Password updated.');
    } catch (err) {
      notifyErr(err, 'Could not change password.');
    }
  };

  const handleStart2faSetup = async (e: FormEvent) => {
    e.preventDefault();
    if (!tfaPassword) return;
    setStatusMsg(null);
    try {
      const res = await client.setupTwoFactor(tfaPassword);
      setTfaSetup(res);
      setTfaPassword('');
    } catch (err) {
      notifyErr(err, 'Could not start 2FA setup.');
    }
  };

  const handleEnable2fa = async (e: FormEvent) => {
    e.preventDefault();
    if (!tfaCode.trim()) return;
    setStatusMsg(null);
    try {
      const res = await client.enableTwoFactor(tfaCode.trim());
      setRecoveryCodes(res.recovery_codes ?? []);
      setTfaSetup(null);
      setTfaCode('');
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Two-factor authentication enabled. Save your recovery codes.');
    } catch (err) {
      notifyErr(err, 'Invalid authenticator code.');
    }
  };

  const handleDisable2fa = async (e: FormEvent) => {
    e.preventDefault();
    if (!disablePw || !disableCode.trim()) return;
    setStatusMsg(null);
    try {
      await client.disableTwoFactor(disablePw, disableCode.trim());
      setDisablePw('');
      setDisableCode('');
      setRecoveryCodes(null);
      await Promise.all([reloadAccount(), refreshAll()]);
      notifyOk('Two-factor authentication disabled.');
    } catch (err) {
      notifyErr(err, 'Could not disable 2FA.');
    }
  };

  const handleUnlockParental = async (e: FormEvent) => {
    e.preventDefault();
    if (!isMobileApp() && !parentalPassword) return;
    setStatusMsg(null);
    try {
      const epoch = ++parentalEpoch.current;
      await verifyParental(parentalPassword, password => client.unlockParentalControls(password));
      if (epoch !== parentalEpoch.current) return;
      setParentalPassword('');
      const res = await client.getParentalControls();
      if (epoch !== parentalEpoch.current) return;
      setParentalUnlocked(true);
      setParentalDevices(res.devices ?? []);
    } catch (err) {
      notifyErr(err, 'Could not unlock parental controls.');
    }
  };

  const verifyPinAccess = async () => {
    const epoch = parentalEpoch.current;
    setPinPassword('');
    setPinValues({});
    try {
      await verifyParental(pinPassword, password => client.unlockParentalControls(password));
      return epoch === parentalEpoch.current;
    } catch (error) {
      if (epoch === parentalEpoch.current) lockParental();
      throw error;
    }
  };

  const refreshParental = async () => {
    const epoch = parentalEpoch.current;
    const res = await client.getParentalControls();
    if (epoch !== parentalEpoch.current) return;
    setParentalDevices(res.devices ?? []);
  };

  const startMicCheck = async () => {
    stopMicCheck();
    setStatusMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      notifyErr(new Error('Microphone access is unavailable in this environment.'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: microphoneSettings(prefs),
        video: false,
      });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let rafId = 0;
      let alive = true;
      const endAt = Date.now() + 15000;

      setMicTesting(true);
      setMicSecondsLeft(15);

      const tick = () => {
        if (!alive) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        setMicLevel(Math.min(100, Math.round(rms * 280)));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);

      const countdown = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        setMicSecondsLeft(left);
        if (left <= 0) {
          stopMicCheck();
        }
      }, 250);

      micCleanupRef.current = () => {
        alive = false;
        cancelAnimationFrame(rafId);
        window.clearInterval(countdown);
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => {});
      };
    } catch (err) {
      notifyErr(err, 'Could not access microphone.');
    }
  };

  const handleToggleAppMute = async () => {
    try {
      await client.community({ action: appMuted ? 'unmute' : 'mute', scope: 'app' });
      await refreshCommunity();
      notifyOk(appMuted ? 'App notifications unmuted.' : 'App notifications muted.');
    } catch (err) {
      notifyErr(err, 'Could not update mute setting.');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setPreferencesOpen(false);
      }}
    >
      <div
        className="modal-dialog is-wide"
        ref={dialogRef}
        aria-modal="true"
        role="dialog"
        aria-label={ui("ui.Preferences")}
        style={{ height: 'min(82vh, 680px)' }}
      >
        <div className="modal-head">
          <h2>{t('prefs.title')}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setPreferencesOpen(false)}
            aria-label={ui("ui.Close preferences")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="prefs-layout">
          {/* Left sidebar tabs */}
          <nav aria-label={ui("ui.Preference sections")} className="prefs-nav">
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={13} style={{ position: 'absolute', left: 9, color: 'var(--text-muted)', pointerEvents: 'none' }} />
              <input
                type="text"
                className="input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={ui("ui.Search settings...")}
                style={{ padding: '5px 8px 5px 28px', fontSize: 12 }}
              />
            </div>

            <div className="prefs-nav-list">
              {filteredTabs.map((item) => {
                const localizedLabel =
                  item.id === 'privacy'
                    ? t('prefs.tabPrivacy')
                    : item.id === 'appearance'
                      ? t('mobile.appearanceNotifications')
                      : item.id === 'voice'
                        ? t('prefs.tabVoice')
                        : item.id === 'updates'
                          ? t('prefs.tabUpdates')
                          : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`app-nav-item${tab === item.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setTab(item.id);
                      setStatusMsg(null);
                    }}
                  >
                    <span className="app-nav-item-icon">{item.icon}</span>
                    <span className="app-nav-item-label">{localizedLabel}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right pane */}
          <div ref={bodyRef} className="modal-body">
            <div className="prefs-pane-stack">
            {statusMsg && (
              <div
                role="status"
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 12.5,
                  background: statusMsg.kind === 'ok' ? 'var(--teal-soft)' : 'var(--danger-soft)',
                  color: statusMsg.kind === 'ok' ? 'var(--teal)' : 'var(--danger)',
                  border: `1px solid ${statusMsg.kind === 'ok' ? 'var(--teal-border)' : 'rgb(248 113 113 / 30%)'}`,
                }}
              >
                {statusMsg.text}
              </div>
            )}

            {/* 1. Account & Profile */}
            {tab === 'account' && (
              <>
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <UserAvatar
                        label={activeAccount?.handle || 'player'}
                        url={activeAccount?.avatar_url}
                        size={44}
                      />
                      <div>
                        <div style={{ fontWeight: 600 }}>{activeAccount?.display_name || activeAccount?.handle}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{activeAccount?.handle}</div>
                      </div>
                    </div>
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} />
                      {ui("ui.Upload avatar")}
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleAvatarUpload(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {standardAvatars.length > 0 && (
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>{ui("ui.Standard avatars")}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {standardAvatars.map((av) => {
                          const imgUrl = client.mediaUrl(av.url) ?? av.url;
                          const isChosen = selectedAvatarKey
                            ? selectedAvatarKey === `preset:${av.id}`
                            : !shopIcons.some((ic) => ic.equipped) &&
                              Boolean(activeAccount?.avatar_url) &&
                              (activeAccount?.avatar_url === av.url || activeAccount?.avatar_url === imgUrl);
                          return (
                            <AvatarChoiceTile
                              key={av.id}
                              choice={av}
                              imgUrl={imgUrl}
                              active={isChosen}
                              disabled={savingAvatar}
                              onSelect={() => void handleSelectAvatar(av)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!mobileCompanion() && (
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          marginBottom: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{ui("ui.Purchased shop icons")}</span>
                          {shopIcons.some((ic) => ic.equipped) && (
                            <span className="badge badge-teal">{ui("ui.Equipped")}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setPreferencesOpen(false);
                            setRoute({ kind: 'rewards' });
                          }}
                        >
                          {ui("ui.Browse shop")}
                        </button>
                      </div>
                      {shopIcons.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {shopIcons.map((av) => {
                            const imgUrl = client.mediaUrl(av.url) ?? av.url;
                            const isEquipped = Boolean(av.equipped);
                            return (
                              <AvatarChoiceTile
                                key={av.id}
                                choice={av}
                                imgUrl={imgUrl}
                                active={selectedAvatarKey === `profile_icon:${av.id}`}
                                equipped={isEquipped}
                                disabled={savingAvatar}
                                onSelect={() => void handleSelectAvatar(av)}
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ui("ui.No shop icons owned yet — unlock icons in the Rewards Shop.")}
                        </div>
                      )}
                    </div>
                  )}

                  <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 8 }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Display name")}</span>
                        <input
                          type="text"
                          className="input"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                        />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Country")}</span>
                        <select
                          className="input"
                          value={country.toUpperCase()}
                          onChange={(e) => setCountry(e.target.value)}
                        >
                          <option value="">{ui("ui.Not set")}</option>
                          {country && !countryOptions.some((c) => c.code === country.toUpperCase()) && (
                            <option value={country.toUpperCase()}>{country.toUpperCase()}</option>
                          )}
                          {countryOptions.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label style={{ display: 'grid', gap: 4 }}>
                        {ui("ui.Date of birth (private)")}
                        <input type="date" className="input" value={birthday} required={!!account?.birthday}
                          onChange={e => setBirthday(e.target.value)} />
                      </label>
                    </div>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Motto")}</span>
                      <input
                        type="text"
                        className="input"
                        value={motto}
                        onChange={(e) => setMotto(e.target.value)}
                        placeholder={ui("ui.Short tagline")}
                      />
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Bio")}</span>
                      <textarea
                        className="textarea"
                        rows={3}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder={ui("ui.About you")}
                      />
                    </label>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={savingProfile}>
                        {savingProfile ? 'Saving...' : ui("ui.Save profile")}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Email address")}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {activeAccount?.email ? <PrivateValue label={ui("ui.email address")} value={activeAccount.email} /> : ui("ui.No email set")}{' '}
                        {activeAccount?.email_verified ? (
                          <span className="badge badge-teal">{ui("ui.Verified")}</span>
                        ) : (
                          <span className="badge badge-warn">{ui("ui.Unverified")}</span>
                        )}
                      </div>
                    </div>
                    {!activeAccount?.email_verified && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          try {
                            await client.resendVerification();
                            notifyOk('Verification email sent.');
                          } catch (err) {
                            notifyErr(err);
                          }
                        }}
                      >
                        {ui("ui.Resend verification")}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleChangeEmail} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                    <input
                      type="email"
                      className="input"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder={ui("ui.New email")}
                    />
                    <input
                      type="password"
                      className="input"
                      value={emailPassword}
                      onChange={(e) => setEmailPassword(e.target.value)}
                      placeholder={ui("ui.Current password")}
                    />
                    <button type="submit" className="btn btn-sm">
                      {ui("ui.Update email")}
                    </button>
                  </form>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Linked consoles")}</div>
                  {(activeAccount?.linked_platforms ?? []).length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{ui("ui.No linked consoles yet.")}</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(activeAccount?.linked_platforms ?? []).map((lp, idx) => (
                        <div
                          key={`${lp.namespace}-${lp.link_id || idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 500 }}>{lp.label || lp.namespace}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {lp.username || lp.friend_code ? <PrivateValue label={lp.label || lp.namespace} value={lp.username || lp.friend_code!} /> : lp.namespace}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={async () => {
                              try {
                                await client.unlinkConsole(lp.namespace, lp.link_id);
                                await Promise.all([reloadAccount(), refreshAll()]);
                                notifyOk('Console unlinked.');
                              } catch (err) {
                                notifyErr(err);
                              }
                            }}
                          >
                            {ui("ui.Unlink")}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleLinkWfc} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginTop: 4 }}>
                    <input
                      type="text"
                      className="input"
                      value={wfcCode}
                      onChange={(e) => setWfcCode(e.target.value)}
                      placeholder={ui("ui.Wii / DS WFC friend code")}
                    />
                    <input
                      type="text"
                      className="input"
                      value={wfcName}
                      onChange={(e) => setWfcName(e.target.value)}
                      placeholder={ui("ui.Label (optional)")}
                    />
                    <button type="submit" className="btn btn-sm">
                      {ui("ui.Link WFC")}
                    </button>
                  </form>
                </div>

                {/* Wii U / 3DS Console Password */}
                {consolePw && consolePw.nnid && (
                  <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Wii U / 3DS console password")}</div>
                      <span className="badge">{ui("ui.NNID:")} {consolePw.nnid}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {consolePw.mode === 'custom'
                        ? ui("ui.Using a separate console password for Wii U & 3DS.")
                        : consolePw.mode === 'incompatible'
                          ? ui("ui.Your OpenPak password is too long or uses characters Wii U cannot type. Set a separate console password below.")
                          : ui("ui.Synced with your OpenPak password.")}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!consoleCurPw || !consoleNewPw || savingConsolePw) return;
                        setSavingConsolePw(true);
                        try {
                          const updated = await client.setConsolePassword({
                            current_password: consoleCurPw,
                            console_password: consoleNewPw,
                          });
                          setConsolePw(updated);
                          setConsoleCurPw('');
                          setConsoleNewPw('');
                          notifyOk('Console password updated.');
                        } catch (err) {
                          notifyErr(err);
                        } finally {
                          setSavingConsolePw(false);
                        }
                      }}
                      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}
                    >
                      <input
                        type="password"
                        className="input"
                        value={consoleCurPw}
                        onChange={(e) => setConsoleCurPw(e.target.value)}
                        placeholder={ui("ui.OpenPak password")}
                      />
                      <input
                        type="password"
                        className="input"
                        value={consoleNewPw}
                        onChange={(e) => setConsoleNewPw(e.target.value)}
                        placeholder={`Console password (${consolePw.min ?? 6}–${consolePw.max ?? 16} chars)`}
                      />
                      <button type="submit" className="btn btn-sm" disabled={savingConsolePw}>
                        {ui("ui.Save")}
                      </button>
                    </form>
                  </div>
                )}

                {/* Discord Link */}
                {(discordLink?.configured || discordLink?.linked) && (
                  <div className="surface-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                    <div style={{ flex: '1 1 220px' }}>
                      <strong>{ui("ui.Discord")}</strong>
                      <div role="status">{discordLink.linked ? `Linked as ${discordLink.username || 'Discord user'}` : ui("ui.Not linked")}</div>
                      <small>{ui("ui.Optional for online play and public help. Sign in as @")}{account?.handle} {ui("ui.on the website to manage your link and choose public roles.")}</small>
                    </div>
                    {discordLink.configured && (
                      <button type="button" className="btn btn-sm" onClick={() => void platformBridge.openExternal('https://openpak.org/account#devices')}>
                        {discordLink.linked ? ui("ui.Manage Discord") : ui("ui.Link Discord")}
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => void refreshDiscord()}>{ui("ui.Refresh Discord status")}</button>
                    {discordLink.linked && (confirmUnlink ? (
                      <>
                        <small>{ui("ui.Unlinking removes verification and roles added by Pakka. You can still play.")}</small>
                        <button type="button" className="btn btn-sm" disabled={unlinkPending} onClick={() => setConfirmUnlink(false)}>{ui("ui.Cancel")}</button>
                        <button type="button" className="btn btn-danger btn-sm" disabled={unlinkPending} onClick={async () => {
                          setUnlinkPending(true);
                          try {
                            await client.unlinkDiscord();
                            ++discordRequest.current;
                            setDiscordLink({ ...discordLink, linked: false, username: '' });
                            notifyOk('Discord unlinked.');
                          } catch (err) {
                            notifyErr(err);
                          } finally {
                            setConfirmUnlink(false);
                            setUnlinkPending(false);
                          }
                        }}>{ui("ui.Confirm unlink")}</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmUnlink(true)}>{ui("ui.Unlink Discord")}</button>
                    ))}
                  </div>
                )}

                {/* Delete account (in-app deletion + 30-day restore grace period) */}
                <div
                  className="surface-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    borderColor: 'rgb(248 113 113 / 28%)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--danger)' }}>
                        {t('account.deleteTitle')}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>
                        {t('account.deleteSummary')}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void platformBridge.openExternal('https://openpak.org/privacy#delete')}
                    >
                      {t('account.deletePolicyLink')}
                    </button>
                    {!deleteOpen && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          setDeleteOpen(true);
                          setDeleteError(null);
                          setDeletePw('');
                          setDeleteCode('');
                        }}
                      >
                        {t('account.deleteTrigger')}
                      </button>
                    )}
                  </div>

                  {deleteOpen && (
                    <form
                      style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (deletingAccount) return;
                        const needs2fa = Boolean(activeAccount?.two_factor_enabled);
                        if (!deletePw) {
                          setDeleteError(t('account.deleteNeedPassword'));
                          return;
                        }
                        if (needs2fa && !deleteCode.trim()) {
                          setDeleteError(t('account.deleteNeedCode'));
                          return;
                        }
                        setDeletingAccount(true);
                        setDeleteError(null);
                        try {
                          await client.deleteAccount(deletePw, needs2fa ? deleteCode.trim() : undefined);
                          setDeleteOpen(false);
                          setDeletePw('');
                          setDeleteCode('');
                          setPreferencesOpen(false);
                          await signOut();
                        } catch (err: any) {
                          const code = String(err?.code || err?.message || '').toLowerCase();
                          if (code === 'wrong_password' || code === 'wrong password') {
                            setDeleteError(t('account.deleteWrongPassword'));
                          } else if (code === 'wrong_code' || code === 'wrong code') {
                            setDeleteError(t('account.deleteWrongCode'));
                          } else if (err?.status === 429) {
                            setDeleteError(t('account.deleteLocked'));
                          } else {
                            setDeleteError(err?.message || 'Could not delete account.');
                          }
                        } finally {
                          setDeletingAccount(false);
                        }
                      }}
                    >
                      <input
                        type="password"
                        className="input"
                        autoComplete="current-password"
                        value={deletePw}
                        onChange={(e) => setDeletePw(e.target.value)}
                        placeholder={t('account.deletePasswordPlaceholder')}
                        aria-label={t('account.deletePasswordPlaceholder')}
                        disabled={deletingAccount}
                      />
                      {activeAccount?.two_factor_enabled && (
                        <>
                          <input
                            type="text"
                            className="input"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={deleteCode}
                            onChange={(e) => setDeleteCode(e.target.value)}
                            placeholder={t('account.deleteCodePlaceholder')}
                            aria-label={t('account.deleteCodePlaceholder')}
                            disabled={deletingAccount}
                          />
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {t('account.deleteCodeHelp')}
                          </div>
                        </>
                      )}
                      {deleteError && (
                        <div role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>
                          {deleteError}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={deletingAccount}
                          onClick={() => {
                            setDeleteOpen(false);
                            setDeleteError(null);
                            setDeletePw('');
                            setDeleteCode('');
                          }}
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="submit"
                          className="btn btn-danger btn-sm"
                          disabled={deletingAccount}
                        >
                          {deletingAccount ? t('account.deleteDeleting') : t('account.deleteConfirmBtn')}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void platformBridge.openExternal('https://openpak.org/privacy')}
                    >
                      {t('legal.privacy')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void platformBridge.openExternal('https://openpak.org/terms')}
                    >
                      {t('legal.terms')}
                    </button>
                  </div>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => void signOut()}>
                    <LogOut size={13} />
                    {ui("ui.Sign out")}
                  </button>
                </div>
              </>
            )}

            {/* 2. Security & 2FA */}
            {tab === 'security' && (
              <>
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Change password")}</div>
                  <form onSubmit={handleChangePassword} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                    <input
                      type="password"
                      className="input"
                      value={curPw}
                      onChange={(e) => setCurPw(e.target.value)}
                      placeholder={ui("ui.Current password")}
                    />
                    <input
                      type="password"
                      className="input"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      placeholder={ui("ui.New password")}
                    />
                    <button type="submit" className="btn btn-primary btn-sm">
                      {ui("ui.Change")}
                    </button>
                  </form>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Two-factor authentication")}</div>
                    <span className={`badge${activeAccount?.two_factor_enabled ? ' badge-teal' : ''}`}>
                      {activeAccount?.two_factor_enabled ? ui("ui.Enabled") : ui("ui.Disabled")}
                    </span>
                  </div>

                  {!activeAccount?.two_factor_enabled && !tfaSetup && (
                    <form onSubmit={handleStart2faSetup} style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="password"
                        className="input"
                        value={tfaPassword}
                        onChange={(e) => setTfaPassword(e.target.value)}
                        placeholder={ui("ui.Confirm password to set up 2FA")}
                      />
                      <button type="submit" className="btn btn-primary btn-sm">
                        <KeyRound size={13} />
                        {ui("ui.Set up 2FA")}
                      </button>
                    </form>
                  )}

                  {tfaSetup && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {ui("ui.Add this secret to your authenticator app, then enter the generated 6-digit code:")}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <code
                          style={{
                            flex: 1,
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: 12,
                            wordBreak: 'break-all',
                          }}
                        >
                          {tfaSetup.secret}
                        </code>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void navigator.clipboard?.writeText(tfaSetup.secret)}
                        >
                          <Copy size={13} />
                          {ui("ui.Copy")}
                        </button>
                      </div>
                      <form onSubmit={handleEnable2fa} style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="text"
                          className="input"
                          value={tfaCode}
                          onChange={(e) => setTfaCode(e.target.value)}
                          placeholder={ui("ui.6-digit code")}
                        />
                        <button type="submit" className="btn btn-primary btn-sm">
                          {ui("ui.Enable 2FA")}
                        </button>
                      </form>
                    </div>
                  )}

                  {recoveryCodes && recoveryCodes.length > 0 && (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-input)',
                        border: '1px solid var(--teal-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 12.5, color: 'var(--teal)' }}>
                          {ui("ui.One-time recovery codes (")}{recoveryCodes.length})
                        </strong>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void navigator.clipboard?.writeText(recoveryCodes.join('\n'))}
                        >
                          <Copy size={12} />
                          {ui("ui.Copy all")}
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
                        {recoveryCodes.map((rc) => (
                          <span key={rc}>{rc}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeAccount?.two_factor_enabled && (
                    <form onSubmit={handleDisable2fa} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                      <input
                        type="password"
                        className="input"
                        value={disablePw}
                        onChange={(e) => setDisablePw(e.target.value)}
                        placeholder={ui("ui.Password")}
                      />
                      <input
                        type="text"
                        className="input"
                        value={disableCode}
                        onChange={(e) => setDisableCode(e.target.value)}
                        placeholder={ui("ui.6-digit code")}
                      />
                      <button type="submit" className="btn btn-danger btn-sm">
                        {ui("ui.Disable 2FA")}
                      </button>
                    </form>
                  )}
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Active sessions")}</div>
                  {sessions.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{ui("ui.No active sessions reported.")}</div>
                  ) : (
                    sessions.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface)',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{s.id}</span>
                            {s.current && <span className="badge badge-teal">{ui("ui.Current")}</span>}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {ui("ui.Created")} {new Date(s.created_at).toLocaleDateString()} {ui("ui.· Expires")} {new Date(s.expires_at).toLocaleDateString()}
                          </div>
                        </div>
                        {!s.current && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={async () => {
                              try {
                                await client.revokeSession(s.id);
                                setSessions((prev) => prev.filter((item) => item.id !== s.id));
                                notifyOk('Session revoked.');
                              } catch (err) {
                                notifyErr(err);
                              }
                            }}
                          >
                            {ui("ui.Revoke")}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* 3. Privacy & Presence */}
            {tab === 'privacy' && (
              <>
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Game rich presence")}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {ui("ui.Show the game and console or emulator you are playing on your online status. Enabled for everyone by default — switch to Friends only or opt out below.")}
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      aria-label={ui("ui.Show current game in rich presence")}
                      checked={gameAudience !== 'nobody'}
                      onChange={async (e) => {
                        const next: GameAudience = e.target.checked ? 'community' : 'nobody';
                        try {
                          await setGameAudience(next);
                          notifyOk(
                            next === 'nobody'
                              ? 'Game rich presence opted out.'
                              : 'Game rich presence enabled for everyone.',
                          );
                        } catch (err) {
                          notifyErr(err);
                        }
                      }}
                    />
                    <span>{ui("ui.Show current game on my online status")}</span>
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'community', label: 'Everyone' },
                        { id: 'friends', label: 'Friends only' },
                        { id: 'nobody', label: 'Nobody (Opt out)' },
                      ] as Array<{ id: GameAudience; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`chip${gameAudience === opt.id ? ' is-active' : ''}`}
                        onClick={async () => {
                          try {
                            await setGameAudience(opt.id);
                            notifyOk(`Game presence set to ${opt.label}.`);
                          } catch (err) {
                            notifyErr(err);
                          }
                        }}
                      >
                        {gameAudience === opt.id && <Check size={12} />}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Blocked accounts (")}{blocked.length})</div>
                  {blocked.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{ui("ui.No blocked accounts.")}</div>
                  ) : (
                    blocked.map((b) => (
                      <div
                        key={b.account_id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <UserAvatar label={b.handle || b.account_id} url={b.avatar_url} size={26} />
                          <span style={{ fontSize: 13 }}>@{b.handle || b.display_name || b.account_id}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            try {
                              await client.unblockAccount(b.account_id);
                              await refreshFriends();
                              notifyOk(`Unblocked @${b.handle || b.account_id}.`);
                            } catch (err) {
                              notifyErr(err);
                            }
                          }}
                        >
                          {ui("ui.Unblock")}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* 4. Parental Controls */}
            {tab === 'parental' && !parentalHidden && (
              <>
                <div className="surface-card" role="note">
                  <strong>{ui("ui.Switch parental controls · Public alpha")}</strong>
                  <p>{ui("ui.OpenPak accounts require age 16 or older. Check settings on the Switch after syncing. Show alarm lets play continue. Choose Suspend software to pause play at the limit. These settings do not control Discord or Community chat.")}</p>
                  <button type="button" className="btn btn-sm" onClick={() => void platformBridge.openExternal('https://docs.openpak.org/players/privacy/')}>{ui("ui.Privacy and limits")}</button>
                </div>
                {!parentalUnlocked ? (
                  <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Lock size={15} style={{ color: 'var(--teal)' }} />
                      <strong style={{ fontSize: 13 }}>{ui("ui.Unlock Parental Controls")}</strong>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                       {isMobileApp() ? ui("ui.Use your device screen lock to continue.") : ui("ui.Confirm your account password to manage paired Nintendo Switch devices, PINs, and play activity.")}
                    </div>
                    <form onSubmit={handleUnlockParental} style={{ display: 'flex', gap: 8 }}>
                      {!isMobileApp() && <input
                        type="password"
                        className="input"
                        value={parentalPassword}
                        onChange={(e) => setParentalPassword(e.target.value)}
                        placeholder={ui("ui.Account password")}
                      />}
                      <button type="submit" className="btn btn-primary btn-sm">
                        {ui("ui.Unlock")}
                      </button>
                    </form>
                  </div>
                ) : (
                  <>
                    <button className="btn" type="button" onClick={lockParental}>{ui("ui.Lock parental controls")}</button>
                    {!isMobileApp() && parentalDevices.length > 0 && (
                      <label>{ui("ui.Confirm your password before viewing or changing a PIN")}
                        <input type="password" autoComplete="off" className="input" value={pinPassword}
                          onChange={e => setPinPassword(e.target.value)} />
                      </label>
                    )}
                    <div className="surface-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Pair a Switch console")}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ui("ui.Generate a temporary pairing code for Nintendo Switch Parental Controls.")}
                        </div>
                        {pairingInfo && (
                          <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="badge badge-teal" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>
                              {pairingInfo.pairing_code}
                            </span>
                            {pairingInfo.expires_at && (
                              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {ui("ui.Expires")} {new Date(pairingInfo.expires_at).toLocaleTimeString()}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          try {
                            const epoch = parentalEpoch.current;
                            const res = await client.createParentalPairing();
                            if (epoch !== parentalEpoch.current) return;
                            setPairingInfo(res);
                          } catch (err) {
                            notifyErr(err);
                          }
                        }}
                      >
                        {ui("ui.Mint pairing code")}
                      </button>
                    </div>

                    {parentalDevices.length === 0 ? (
                      <div className="surface-card" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {ui("ui.No paired consoles found.")}
                      </div>
                    ) : (
                      parentalDevices.map((dev) => (
                        <div key={dev.moon_id} className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{dev.nickname || dev.moon_id}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {dev.serial_number ? `Serial ${dev.serial_number}` : dev.moon_id}
                                {dev.firmware ? ` · FW ${dev.firmware}` : ''}
                                <div>{ui("ui.Last console sync ·")} {dev.synced_at ? new Date(dev.synced_at).toLocaleString() : ui("ui.No sync recorded")}</div>
                                {!!dev.players?.length && <div>{ui("ui.Players ·")} {dev.players.map(player => player.nickname).join(', ')}</div>}
                              </div>
                            </div>
                            {confirmRemoveMoon === dev.moon_id ? (
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button type="button" className="btn btn-sm" onClick={() => setConfirmRemoveMoon(null)}>
                                  {ui("ui.Cancel")}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={async () => {
                                    try {
                                      await client.removeParentalDevice(dev.moon_id);
                                      setConfirmRemoveMoon(null);
                                      await refreshParental();
                                      notifyOk('Device removed.');
                                    } catch (err) {
                                      notifyErr(err);
                                    }
                                  }}
                                >
                                  {ui("ui.Confirm remove")}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => setConfirmRemoveMoon(dev.moon_id)}
                              >
                                <Trash2 size={12} />
                                {ui("ui.Remove")}
                              </button>
                            )}
                          </div>

                          {/* Rename */}
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="text"
                              className="input"
                              value={renameDrafts[dev.moon_id] ?? dev.nickname ?? ''}
                              onChange={(e) =>
                                setRenameDrafts((prev) => ({ ...prev, [dev.moon_id]: e.target.value }))
                              }
                              placeholder={ui("ui.Device nickname")}
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                const name = (renameDrafts[dev.moon_id] ?? '').trim();
                                if (!name) return;
                                try {
                                  await client.renameParentalDevice(dev.moon_id, name);
                                  await refreshParental();
                                  notifyOk('Device renamed.');
                                } catch (err) {
                                  notifyErr(err);
                                }
                              }}
                            >
                              {ui("ui.Rename")}
                            </button>
                          </div>

                          {/* PIN view / set */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                try {
                                  const epoch = parentalEpoch.current;
                                  if (!(await verifyPinAccess())) return;
                                  const res = await client.getParentalPin(dev.moon_id);
                                  if (epoch !== parentalEpoch.current) return;
                                  setPinValues((prev) => ({ ...prev, [dev.moon_id]: res.unlock_code }));
                                } catch (err) {
                                  notifyErr(err);
                                }
                              }}
                            >
                              {ui("ui.View PIN")}
                            </button>
                            {pinValues[dev.moon_id] && (
                              <span className="badge badge-teal" style={{ fontFamily: 'ui-monospace, monospace' }}>
                                {ui("ui.PIN:")} {pinValues[dev.moon_id]}
                              </span>
                            )}
                            <input
                              type="password"
                              autoComplete="new-password"
                              inputMode="numeric"
                              className="input"
                              style={{ width: 120 }}
                              value={pinDrafts[dev.moon_id] ?? ''}
                              onChange={(e) =>
                                setPinDrafts((prev) => ({ ...prev, [dev.moon_id]: e.target.value }))
                              }
                              placeholder={ui("ui.New PIN")}
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                const pin = (pinDrafts[dev.moon_id] ?? '').trim();
                                if (!pin) return;
                                try {
                                  const epoch = parentalEpoch.current;
                                  if (!(await verifyPinAccess())) return;
                                  await client.setParentalPin(dev.moon_id, pin);
                                  if (epoch !== parentalEpoch.current) return;
                                  setPinValues((prev) => ({ ...prev, [dev.moon_id]: pin }));
                                  setPinDrafts((prev) => ({ ...prev, [dev.moon_id]: '' }));
                                  notifyOk('PIN updated.');
                                } catch (err) {
                                  notifyErr(err);
                                }
                              }}
                            >
                              {ui("ui.Set PIN")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                if (editingSettingMoon === dev.moon_id) {
                                  setEditingSettingMoon(null);
                                  return;
                                }
                                const doc = (dev.setting ?? {}) as Record<string, any>;
                                const cs = doc.customSettings ?? {};
                                setSettingDraft({
                                  schedule: doc.playTimerRegulations ?? {},
                                  level: doc.functionalRestrictionLevel ?? 'CUSTOM',
                                  rating: cs.ratingOrganization ?? '',
                                  restrictionMode:
                                    doc.playTimerRegulations?.restrictionMode === 'FORCED_TERMINATION'
                                      ? 'FORCED_TERMINATION'
                                      : 'ALARM',
                                  ageRestricted: cs.ageRestriction?.restriction === 'RESTRICTED',
                                  ratingAge: Number(cs.ageRestriction?.ratingAge ?? 12),
                                  ugcRestricted: cs.ugcRestriction?.restriction === 'RESTRICTED',
                                  snsRestricted: cs.snsPostRestriction === 'RESTRICTED',
                                  vrRestricted: cs.vrRestriction === 'RESTRICTED',
                                });
                                setEditingSettingMoon(dev.moon_id);
                              }}
                            >
                              {ui("ui.Restrictions")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ marginLeft: 'auto' }}
                              onClick={async () => {
                                try {
                                  const epoch = parentalEpoch.current;
                                  const res = await client.getParentalActivity(dev.moon_id, 7);
                                  if (epoch !== parentalEpoch.current) return;
                                  setActivityByDevice((prev) => ({ ...prev, [dev.moon_id]: res.days ?? [] }));
                                } catch (err) {
                                  notifyErr(err);
                                }
                              }}
                            >
                              {ui("ui.7-day activity")}
                            </button>
                          </div>

                          {editingSettingMoon === dev.moon_id && (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                                padding: 10,
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{ui("ui.Play time & restrictions")}</div>
                              <ParentalSchedule rules={settingDraft.schedule}
                                change={schedule => setSettingDraft(s => ({ ...s, schedule }))} />

                              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                                <span>{ui("ui.When time is up")}</span>
                                <select
                                  className="select"
                                  style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }}
                                  value={settingDraft.restrictionMode}
                                  onChange={(e) =>
                                    setSettingDraft((s) => ({
                                      ...s,
                                      restrictionMode: e.target.value as 'ALARM' | 'FORCED_TERMINATION',
                                    }))
                                  }
                                >
                                  <option value="ALARM">{ui("ui.Show alarm")}</option>
                                  <option value="FORCED_TERMINATION">{ui("ui.Suspend software")}</option>
                                </select>
                              </label>

                              <label>{ui("ui.Restriction level")}
                                <select className="input" value={settingDraft.level} onChange={e => setSettingDraft(s => ({...s,level:e.target.value}))}>
                                  <option value="NONE">{ui("ui.None")}</option>
                                  <option value="CHILDREN">{ui("ui.Children")}</option>
                                  <option value="YOUNG_TEENS">{ui("ui.Young teens")}</option>
                                  <option value="OLDER_TEENS">{ui("ui.Older teens")}</option>
                                  <option value="CUSTOM">{ui("ui.Custom")}</option>
                                </select>
                              </label>
                              {settingDraft.level === 'CUSTOM' && <>
                              <label>{ui("ui.Rating system")}
                                <select className="input" value={settingDraft.rating} onChange={e => setSettingDraft(s => ({...s,rating:e.target.value}))}>
                                  <option disabled value="">{ui("ui.Console default")}</option>
                                  {['CERO','GRAC_GCRB','GSRMR','ESRB','CLASS_IND','USK','PEGI','PEGI_PORTUGAL','PEGI_BBFC','RUSSIAN','ACB','OFLC','IARC_GENERIC','GMEDIA'].map(name =>
                                    <option key={name} value={name}>{name.replaceAll('_',' ')}</option>)}
                                </select>
                              </label>
                              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                                <span>{ui("ui.Age rating restriction")}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <input
                                    type="checkbox"
                                    checked={settingDraft.ageRestricted}
                                    onChange={(e) => setSettingDraft((s) => ({ ...s, ageRestricted: e.target.checked }))}
                                  />
                                  {settingDraft.ageRestricted && (
                                    <input
                                      type="number"
                                      min={0}
                                      max={21}
                                      className="input"
                                      style={{ width: 64, padding: '3px 6px', fontSize: 12 }}
                                      value={settingDraft.ratingAge}
                                      onChange={(e) =>
                                        setSettingDraft((s) => ({
                                          ...s,
                                          ratingAge: Math.max(0, Math.min(21, Number(e.target.value) || 0)),
                                        }))
                                      }
                                    />
                                  )}
                                </div>
                              </label>

                              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                                <span>{ui("ui.Restrict online communication")}</span>
                                <input
                                  type="checkbox"
                                  checked={settingDraft.ugcRestricted}
                                  onChange={(e) => setSettingDraft((s) => ({ ...s, ugcRestricted: e.target.checked }))}
                                />
                              </label>

                              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                                <span>{ui("ui.Restrict social posting")}</span>
                                <input
                                  type="checkbox"
                                  checked={settingDraft.snsRestricted}
                                  onChange={(e) => setSettingDraft((s) => ({ ...s, snsRestricted: e.target.checked }))}
                                />
                              </label>

                              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                                <span>{ui("ui.Restrict VR mode")}</span>
                                <input
                                  type="checkbox"
                                  checked={settingDraft.vrRestricted}
                                  onChange={(e) => setSettingDraft((s) => ({ ...s, vrRestricted: e.target.checked }))}
                                />
                              </label>

                              </>}
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
                                <button type="button" className="btn btn-sm" onClick={() => setEditingSettingMoon(null)}>
                                  {ui("ui.Cancel")}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={savingSetting}
                                  onClick={async () => {
                                    setSavingSetting(true);
                                    try {
                                      const base = cloneValue((dev.setting ?? {}) as Record<string, any>);
                                      base.playTimerRegulations = {
                                        ...settingDraft.schedule,
                                        restrictionMode: settingDraft.restrictionMode,
                                      };
                                      base.functionalRestrictionLevel = settingDraft.level;
                                      if (settingDraft.level === 'CUSTOM') base.customSettings = {
                                        ...(base.customSettings ?? {}),
                                        ...(settingDraft.rating ? { ratingOrganization: settingDraft.rating } : {}),
                                        ageRestriction: {
                                          ...(base.customSettings?.ageRestriction ?? {}),
                                          restriction: settingDraft.ageRestricted ? 'RESTRICTED' : 'UNRESTRICTED',
                                          ratingAge: settingDraft.ratingAge,
                                        },
                                        ugcRestriction: {
                                          ...(base.customSettings?.ugcRestriction ?? {}),
                                          restriction: settingDraft.ugcRestricted ? 'RESTRICTED' : 'UNRESTRICTED',
                                        },
                                        snsPostRestriction: settingDraft.snsRestricted ? 'RESTRICTED' : 'UNRESTRICTED',
                                        vrRestriction: settingDraft.vrRestricted ? 'RESTRICTED' : 'UNRESTRICTED',
                                      };
                                      await client.updateParentalSetting(dev.moon_id, base);
                                      await refreshParental();
                                      setEditingSettingMoon(null);
                                      notifyOk('Settings requested. Check the console for confirmation.');
                                    } catch (err) {
                                      notifyErr(err);
                                    } finally {
                                      setSavingSetting(false);
                                    }
                                  }}
                                >
                                  {ui("ui.Save restrictions")}
                                </button>
                              </div>
                            </div>
                          )}

                          {activityByDevice[dev.moon_id] && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
                              {activityByDevice[dev.moon_id].length === 0 ? (
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.No play activity in the last 7 days.")}</div>
                              ) : (
                                activityByDevice[dev.moon_id].map((day) => (
                                  <div
                                    key={day.date}
                                    style={{
                                      padding: '6px 8px',
                                      borderRadius: 'var(--radius-sm)',
                                      background: 'var(--bg-surface)',
                                      fontSize: 12,
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 550 }}>
                                      <span>{day.date}</span>
                                      <span>{day.total_minutes} {ui("ui.min")}</span>
                                    </div>
                                    {day.titles.length > 0 && (
                                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                        {day.titles.map((t) => `${t.name} (${t.minutes}m)`).join(' · ')}
                                      </div>
                                    )}
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </>
                )}
              </>
            )}

            {/* 5. Appearance & Notifications */}
            {tab === 'appearance' && (
              <>
                <fieldset className="surface-card reading-options">
                  <legend>{t('reading.title')}</legend>
                  <label>
                    {t('reading.size')}
                    <select className="input" value={prefs.messageSize ?? 'standard'}
                      onChange={(e) => updatePrefs({ messageSize: e.target.value as 'standard' | 'large' | 'largest' })}>
                      <option value="standard">100%</option>
                      <option value="large">120%</option>
                      <option value="largest">140%</option>
                    </select>
                  </label>
                  {(['compactMessages', 'highContrast', 'reduceMotion'] as const).map((key) => (
                    <label key={key}>
                      <input type="checkbox" checked={Boolean(prefs[key])}
                        onChange={(e) => updatePrefs({ [key]: e.target.checked })} />
                      {t(`reading.${key}`)}
                    </label>
                  ))}
                </fieldset>
                <DiagnosticsSetting />
                {!mobileCompanion() && (
                  <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.App theme")}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ui("ui.Switch between the default theme and any theme purchased in the Rewards shop.")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setPreferencesOpen(false);
                          setRoute({ kind: 'rewards', tab: 'shop', shopCategory: 'theme' });
                        }}
                      >
                        {ui("ui.Browse shop")}
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 160px', gap: 10 }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>{ui("ui.Theme")}</span>
                        <select
                          aria-label={ui("ui.App theme")}
                          className="input"
                          value={equippedTheme?.id ?? ''}
                          disabled={switchingTheme}
                          onChange={(e) => void handleSelectShopTheme(e.target.value)}
                        >
                          <option value="">{ui("ui.Default (OpenPak)")}</option>
                          {ownedThemes.map((th) => (
                            <option key={th.id} value={th.id}>
                              {th.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>{ui("ui.Color mode")}</span>
                        <select
                          aria-label={ui("ui.Color mode")}
                          className="input"
                          value={prefs.theme}
                          onChange={(e) => updatePrefs({ theme: e.target.value as 'dark' | 'light' })}
                        >
                          <option value="dark">{ui("ui.Dark")}</option>
                          <option value="light">{ui("ui.Light")}</option>
                        </select>
                      </label>
                    </div>
                    {ownedThemes.length === 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                        {ui("ui.Purchased shop themes automatically appear here.")}
                      </div>
                    )}
                  </div>
                )}

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{t('prefs.language')}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('prefs.languageHelp')}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`chip${(prefs.language ?? 'auto') === opt.value ? ' is-active' : ''}`}
                        onClick={() => updatePrefs({ language: opt.value as AppLanguage })}
                      >
                        {(prefs.language ?? 'auto') === opt.value && <Check size={12} />}
                        {opt.value === 'auto' ? t('prefs.systemDefault') : opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!mobileCompanion() && <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Layout defaults")}</div>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}>
                    <span>{ui("ui.Compact navigation rail")}</span>
                    <input
                      type="checkbox"
                      checked={prefs.navCollapsed}
                      onChange={(e) => updatePrefs({ navCollapsed: e.target.checked })}
                    />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}>
                    <span>{ui("ui.Show members sidebar")}</span>
                    <input
                      type="checkbox"
                      checked={prefs.membersOpen}
                      onChange={(e) => updatePrefs({ membersOpen: e.target.checked })}
                    />
                  </label>
                </div>}

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Notifications")}</div>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}>
                    <span>{platformBridge.isMobile() ? t('mobile.notifications') : ui("ui.Desktop notifications")}</span>
                    <input
                      type="checkbox"
                      checked={prefs.desktopNotifications}
                      onChange={(e) => updatePrefs({ desktopNotifications: e.target.checked })}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 5 }}>
                    <span>{ui("ui.Notification details")}</span>
                    <select className="select" value={prefs.notificationDetail ?? 'names'}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === 'type' || value === 'names' || value === 'preview') updatePrefs({ notificationDetail: value });
                      }}>
                      <option value="type">{ui("ui.Activity type only")}</option>
                      <option value="names">{ui("ui.Names and activity")}</option>
                      <option value="preview">{ui("ui.Names and message previews")}</option>
                    </select>
                    <small style={{ color: 'var(--text-muted)' }}>
                      {ui("ui.Applies to alerts from the running app. Names and previews may appear on your lock screen.")}
                    </small>
                  </label>
                  {prefs.desktopNotifications && !platformBridge.isElectron() && !platformBridge.isMobile() &&
                    typeof Notification !== 'undefined' && <BrowserNotificationPermission />}
                  {platformBridge.isMobile() && <MobilePushSetting />}
                  {!mobileCompanion() && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <div>{ui("ui.App-wide mute")}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ui("ui.Silence unread badges and channel alerts across all channels.")}
                      </div>
                    </div>
                    <button type="button" className={`btn btn-sm${appMuted ? ' btn-primary' : ''}`} onClick={() => void handleToggleAppMute()}>
                      {appMuted ? ui("ui.Muted") : ui("ui.Mute all")}
                    </button>
                  </div>}
                </div>
              </>
            )}

            {/* 6. Voice & Audio */}
            {tab === 'voice' && (
              <>
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Input device (microphone)")}</span>
                    <select
                      className="select"
                      value={prefs.audioInputId}
                      onChange={(e) => updatePrefs({ audioInputId: e.target.value })}
                    >
                      <option value="">{ui("ui.System default")}</option>
                      {audioInputs.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ui("ui.Output device (speakers / headset)")}</span>
                    <select
                      className="select"
                      value={prefs.audioOutputId}
                      onChange={(e) => updatePrefs({ audioOutputId: e.target.value })}
                    >
                      <option value="">{ui("ui.System default")}</option>
                      {audioOutputs.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Speaker ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>{ui("ui.Push-to-Talk key")}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(['', 'F6', 'F7', 'F8', 'F9'] as const).map((k) => (
                        <button
                          key={k || 'off'}
                          type="button"
                          className={`chip${prefs.pttKey === k ? ' is-active' : ''}`}
                          onClick={() => updatePrefs({ pttKey: k })}
                        >
                          {k || ui("ui.Off")}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{ui("ui.Local microphone check")}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {ui("ui.15-second local level meter — audio never leaves your device.")}
                      </div>
                    </div>
                    {micTesting ? (
                      <button type="button" className="btn btn-danger btn-sm" onClick={stopMicCheck}>
                        {ui("ui.Stop (")}{micSecondsLeft}s)
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void startMicCheck()}>
                        <Mic size={13} />
                        {ui("ui.Test microphone")}
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      height: 10,
                      borderRadius: 'var(--radius-pill)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      overflow: 'hidden',
                    }}
                    role="progressbar"
                    aria-label={ui("ui.Microphone input level")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={micLevel}
                  >
                    <div
                      style={{
                        width: `${micLevel}%`,
                        height: '100%',
                        background: micLevel > 82 ? 'var(--warn)' : 'var(--teal)',
                        transition: 'width 60ms linear',
                      }}
                    />
                  </div>
                </div>
              </>
            )}

            {/* 7. App Updates */}
            {tab === 'updates' && (
              <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {import.meta.env.VITE_FDROID === 'true' ? (
                  <p>{ui("ui.Manage updates in F-Droid. Install a UnifiedPush distributor such as ntfy for notifications.")}</p>
                ) : import.meta.env.VITE_APPLE_STORE === 'true' ? (
                  <p>{ui("ui.Updates are managed by the App Store or TestFlight. Enable automatic updates where you installed OpenPak.")}</p>
                ) : updateState?.installMode === 'play-store' ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                        {ui("ui.Version")} {updateState.currentVersion || platformBridge.version()}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {t('prefs.playManaged')}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        void platformBridge.openExternal(
                          updateState.releaseUrl || 'https://play.google.com/store/apps/details?id=org.openpak.companion',
                        )
                      }
                    >
                      {t('prefs.openPlayStore')}
                    </button>
                  </div>
                ) : (
                  <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {ui("ui.Version")} {updateState?.currentVersion || platformBridge.version()}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {updateState?.status === 'checking'
                        ? ui("ui.Checking for updates…")
                        : updateState?.status === 'downloading'
                          ? `Downloading v${updateState.availableVersion || ''}${typeof updateState.downloadProgress === 'number' ? ` (${updateState.downloadProgress}%)` : '…'}`
                          : updateState?.status === 'staged'
                            ? updateState.installMode === 'web-reload'
                              ? ui("ui.New web version ready to load")
                              : `v${updateState.availableVersion || ''} verified and ready to install`
                            : updateState?.status === 'available'
                              ? `Update available: v${updateState.availableVersion || ''}`
                              : updateState?.status === 'up-to-date'
                                ? ui("ui.You are up to date")
                                : updateState?.status === 'error'
                                  ? ui("ui.Update check failed")
                                  : ui("ui.Checks automatically in the background")}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={checkingUpdate || updateState?.status === 'downloading'}
                    onClick={async () => {
                      setCheckingUpdate(true);
                      try {
                        const next = await platformBridge.checkForUpdates();
                        setUpdateState(next);
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                  >
                    <RefreshCw size={13} className={checkingUpdate ? 'gm-spin' : ''} />
                    {checkingUpdate ? ui("ui.Checking…") : ui("ui.Check for updates")}
                  </button>
                </div>

                {updateState?.status === 'downloading' && (
                  <div
                    style={{
                      height: 6,
                      borderRadius: 'var(--radius-pill)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      overflow: 'hidden',
                    }}
                    role="progressbar"
                    aria-label={ui("ui.Update download progress")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={updateState.downloadProgress ?? 0}
                  >
                    <div
                      style={{
                        width: `${updateState.downloadProgress ?? 10}%`,
                        height: '100%',
                        background: 'var(--teal)',
                        transition: 'width 150ms ease',
                      }}
                    />
                  </div>
                )}

                {updateState?.error && (
                  <div style={{ fontSize: 12, color: 'var(--danger)' }}>{updateState.error}</div>
                )}

                {updateState?.releaseNotes && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface)',
                      fontSize: 12,
                      whiteSpace: 'pre-wrap',
                      color: 'var(--text-secondary)',
                      maxHeight: 220,
                      overflowY: 'auto',
                    }}
                  >
                    {updateState.releaseNotes}
                  </div>
                )}

                {updateState?.managed && (
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}>
                    <span>{ui("ui.Automatically download updates in the background")}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(updateState.autoDownload)}
                      onChange={async (e) => {
                        const next = await platformBridge.setAutoDownloadUpdates(e.target.checked);
                        setUpdateState(next);
                      }}
                    />
                  </label>
                )}

                {updateState?.status === 'available' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {updateState.installMode === 'ios-manual'
                        ? ui("ui.Download the latest .ipa and install it via AltStore, SideStore, or Sideloadly.")
                        : updateState.installMode === 'web-reload'
                          ? ui("ui.Reload the page to load the newest version.")
                          : 'A newer version is ready to download and verify.'}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        if (updateState.managed) {
                          void platformBridge.downloadUpdate();
                        } else {
                          void platformBridge.installStagedUpdate();
                        }
                      }}
                    >
                      {updateState.installMode === 'ios-manual'
                        ? ui("ui.Download .ipa")
                        : updateState.installMode === 'web-reload'
                          ? ui("ui.Reload to update")
                          : ui("ui.Download update")}
                    </button>
                  </div>
                )}

                {updateState?.status === 'staged' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ fontSize: 12, color: voice.room ? 'var(--warn)' : 'var(--text-secondary)' }}>
                      {voice.room
                        ? ui("ui.Leave your active voice call before restarting to install the update.")
                        : updateState.installMode === 'web-reload'
                          ? 'A newer web build is ready.'
                          : updateState.installMode === 'android-apk'
                            ? ui("ui.Verified APK downloaded and ready to install in place.")
                            : ui("ui.An update is verified and ready to install.")}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={Boolean(voice.room)}
                      onClick={() => void platformBridge.installStagedUpdate()}
                    >
                      {updateState.installMode === 'web-reload'
                        ? ui("ui.Reload to update")
                        : updateState.installMode === 'android-apk'
                          ? ui("ui.Install update")
                          : ui("ui.Restart to install")}
                    </button>
                  </div>
                )}
                  </>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)',
                    fontSize: 12,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void platformBridge.openExternal('https://openpak.org/privacy')}
                  >
                    {t('legal.privacy')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void platformBridge.openExternal('https://openpak.org/terms')}
                  >
                    {t('legal.terms')}
                  </button>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
