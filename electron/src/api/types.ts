export type PresenceMode = 'online' | 'away' | 'dnd' | 'invisible';
export type GameAudience = 'friends' | 'community' | 'nobody';
export type StaffRole = 'admin' | 'moderator' | 'developer' | 'member';

export interface LinkedPlatform {
  namespace: string;
  link_id?: string;
  label?: string;
  username?: string;
  friend_code?: string;
}

import type { AppLanguage } from '../i18n';

export interface Account {
  account_id: string;
  display_name: string;
  handle: string;
  email?: string;
  email_verified?: boolean;
  two_factor_enabled?: boolean;
  avatar_url?: string;
  country?: string;
  birthday?: string;
  motto?: string;
  bio?: string;
  friend_code?: string;
  friend_codes?: Array<{ namespace?: string; kind?: string; console?: string; label?: string; code: string }>;
  linked_platforms?: LinkedPlatform[];
}

export interface WebSession {
  id: string;
  created_at: string;
  expires_at: string;
  current: boolean;
}

export interface AvatarChoice {
  id: string;
  url: string;
  name?: string;
  kind?: 'preset' | 'profile_icon';
  equipped?: boolean;
}

export interface Friend {
  account_id: string;
  display_name?: string;
  handle?: string;
  online: boolean;
  status?: 'online' | 'away' | 'dnd' | 'invisible' | string;
  title_id?: string;
  title_name?: string;
  namespace?: string;
  platform?: string;
  client?: string;
  label?: string;
  since?: string;
  avatar_url?: string;
  game_activity?: 'connected' | 'lobby' | string;
  is_official?: boolean;
}

export interface BlockedAccount {
  account_id: string;
  display_name?: string;
  handle?: string;
  avatar_url?: string;
  blocked_at?: string;
}

export interface StaffModerationAction {
  at: string;
  action: string;
  hours?: number;
  reason?: string;
  actor?: string;
}

export interface StaffLinkedPlatform {
  namespace: string;
  link_id: string;
  public_code?: string;
  unit?: string;
}

export interface StaffPlayerInspection {
  viewer_role: 'admin' | 'moderator' | string;
  display_name?: string;
  email?: string;
  bio?: string;
  motto?: string;
  country?: string;
  birthday?: string;
  status: string;
  email_verified?: boolean;
  two_factor_enabled?: boolean;
  created_at?: string;
  erase_after?: string;
  ban_reason?: string;
  role?: string;
  roles?: string[];
  total_playtime_minutes?: number;
  presence?: {
    mode?: PresenceMode | string;
    status?: string;
    audience?: GameAudience | string;
    online?: boolean;
    platform?: string;
    client?: string;
    console?: string;
    game?: string;
    since?: string;
  };
  linked_platforms?: StaffLinkedPlatform[];
  rewards?: {
    balance?: number;
    frozen?: boolean;
    badge_count?: number;
    redemptions_count?: number;
    equipped_badge?: string;
  };
  community?: {
    account_id?: string;
    enrolled?: boolean;
    roles?: string[];
    restricted?: boolean;
    muted_until?: string;
    muted_reason?: string;
    warnings_count?: number;
    recent_actions?: StaffModerationAction[];
  };
  permissions?: {
    can_warn?: boolean;
    can_restrict?: boolean;
    can_restore_chat?: boolean;
    can_ban?: boolean;
    can_unban?: boolean;
    can_manage_roles?: boolean;
  };
}

export interface PlayerCardData {
  account_id?: string;
  handle: string;
  avatar_url?: string;
  relationship: 'self' | 'friends' | 'none' | 'incoming' | 'outgoing' | 'official' | 'blocked' | string;
  recent?: Array<{ game: string; network?: string; minutes: number }>;
  staff?: StaffPlayerInspection;
}

export interface CommunityMember {
  account_id: string;
  handle: string;
  avatar_url?: string;
  role: StaffRole | string;
  status: 'online' | 'away' | 'dnd' | 'invisible' | string;
  game?: string;
  game_activity?: 'connected' | 'lobby' | string;
  platform?: string;
  client?: string;
  console?: string;
  is_official?: boolean;
}

export interface PresenceSnapshot {
  mode: PresenceMode;
  status?: string;
  audience: GameAudience;
  members: CommunityMember[];
}

export interface CommunityChannel {
  name: string;
  category: string;
  description?: string;
  private?: boolean;
  write?: boolean;
  group_write?: boolean;
  history?: boolean;
  manage?: boolean;
  react?: boolean;
  following?: boolean;
  slow?: number;
  unread?: boolean;
  unread_count?: number;
  muted?: boolean;
  channel_muted?: boolean;
  category_muted?: boolean;
  app_muted?: boolean;
  notification_group?: string;
  pending?: number;
  reports?: number;
  appeals?: number;
  activity?: boolean;
  verse_url?: string;
}

export interface CommunityPost {
  id: number;
  channel?: string;
  author: string;
  handle?: string;
  avatar_url?: string;
  own?: boolean;
  official?: boolean;
  body: string;
  created?: string;
  at?: string;
  reply_to?: number;
  pinned?: boolean;
  likes?: number;
  liked?: boolean;
  filename?: string;
  size?: number;
  reported?: boolean;
  pending?: boolean;
  report_count?: number;
  review?: string;
  removed?: boolean;
  event?: string;
}

export interface CommunityAnnouncement {
  key?: string;
  revision?: number;
  title: string;
  body: string;
  date?: string;
  image?: string;
  images?: string[];
  source?: string;
  cancelled?: boolean;
}

export interface CalendarEvent {
  id: string;
  game: string;
  title: string;
  detail?: string;
  code?: string;
  channel?: string;
  start: string;
  end: string;
  remind?: boolean;
}

export interface CommunityNotice {
  id: number;
  rule?: string;
  reason?: string;
  expires?: string;
  appealed?: boolean;
  status?: string;
}

export interface CommunityAppeal {
  id: number;
  post: number;
  author?: string;
  post_body?: string;
  category?: string;
  issued?: string;
  count?: number;
  reason?: string;
  status?: string;
  created?: string;
}

export interface CommunitySnapshot {
  channel?: string;
  roles: string[];
  channels: CommunityChannel[];
  game_unreads?: Record<string, number>;
  posts: CommunityPost[];
  previews?: Record<string, CommunityPost>;
  announcements?: CommunityAnnouncement[];
  events?: CalendarEvent[];
  offline?: string[];
  notices?: CommunityNotice[];
  appeals?: CommunityAppeal[];
  older?: number;
  welcome?: boolean;
  audit?: Array<{ at: string; actor: string; action: string; detail: string }>;
  activity?: StaffLogEvent[];
  activity_scopes?: string[];
}

export interface DirectMessage {
  id: number;
  from_account: string;
  kind?: string;
  body: string;
  sent_at_unix: number;
  filename?: string;
  pinned?: boolean;
  reply_to?: number;
  unread?: boolean;
  edited?: boolean;
  deleted?: boolean;
  sender_reactions?: string[];
  recipient_reactions?: string[];
  sender_reaction?: string;
  recipient_reaction?: string;
  revision?: number;
}

export interface DmConversation {
  peer: string;
  handle?: string;
  display_name?: string;
  peer_avatar_url?: string;
  unread: number;
  newest?: DirectMessage;
}

export interface PrivateGroup {
  id: string;
  title: string;
  owner: string;
  mine: boolean;
  joined: boolean;
  muted: boolean;
  unavailable?: boolean;
  unread: number;
  latest?: {
    id: number;
    author?: string;
    body?: string;
    at?: string;
    deleted?: boolean;
  };
}

export interface PrivateGroupMessage {
  id: number;
  author: string;
  handle?: string;
  body: string;
  at: string;
  edited?: boolean;
  deleted?: boolean;
  pinned?: boolean;
  reply_to?: number;
  preview?: string;
  filename?: string;
  reactions?: Record<string, number>;
  mine?: string[];
}

export interface PrivateGroupHistory {
  owner: string;
  title: string;
  members: string[];
  pending: string[];
  messages: PrivateGroupMessage[];
  older?: number;
}

export interface MentionItem {
  post: string;
  source: 'dm' | 'group' | 'verse' | 'channel' | 'announcement' | string;
  author: string;
  official?: boolean;
  target?: string;
  name?: string;
  preview: string;
  spoiler?: boolean;
  seen: boolean;
  created: string;
  peer?: string;
  room?: string;
  message?: number;
  channel?: string;
  game?: number;
  url?: string;
  root?: string;
}

export interface VersePost {
  id: string;
  author: string;
  avatar?: string;
  official?: boolean;
  created: string;
  body: string;
  spoiler?: boolean;
  attachment?: boolean | string;
  video?: boolean | string;
  drawing?: string;
  image?: string;
  yeahs: number;
  yeahed: boolean;
  reactions?: Record<string, number>;
  myReactions?: Record<string, boolean>;
  replies?: number;
  canDelete?: boolean;
  canReport?: boolean;
}

export interface VerseFeed {
  name?: string;
  writable?: boolean;
  canReact?: boolean;
  canReactEmoji?: boolean;
  rules?: string;
  more?: boolean;
  unavailable?: number | boolean;
  posts: VersePost[];
}

export interface TitleFeature {
  label: string;
  supported: boolean;
}

export interface CatalogueGame {
  id: number;
  name: string;
  console: string;
  kind: 'title';
  art_url: string;
  verse_url: string;
  mention_tag?: string;
  mention_aliases?: string[];
  status?: string;
  backend?: string;
  category?: string;
  notes?: string;
  title_id?: string;
  title_ids?: string[];
  votable?: boolean;
  features?: TitleFeature[];
  features_done?: number;
  features_total?: number;
  progress?: number;
  last_updated?: string;
  votes?: number;
  voted?: boolean;
}

export interface FindPlayersRoomMember {
  account_id: string;
  handle?: string;
  avatar_url?: string | null;
  is_host?: boolean;
}

export interface FindPlayersRoom {
  gid?: number;
  host?: string;
  open?: boolean;
  code?: string;
  has_password?: boolean;
  password?: string;
  game_mode?: number;
  policy?: number;
  description?: string;
  members?: FindPlayersRoomMember[];
  private?: boolean;
  capacity: number;
  players: string[];
}

export interface StatusTitleEntry {
  title_id: string;
  namespace: string;
  players: number;
  name?: string;
}

export interface FindPlayersActivePlayer {
  account_id: string;
  handle?: string;
  avatar_url?: string | null;
  namespace: string;
  title_id?: string;
  title?: string;
  client?: string;
  os?: string;
  node_id?: string;
  idle?: boolean;
  since_unix?: number;
}

export interface FindPlayersSnapshot {
  staff_view?: boolean;
  games: Array<{ title: string; available: boolean; rooms: FindPlayersRoom[] }>;
  playing?: Array<{ title: string; console: string; network: string; players: number }>;
  status_titles?: StatusTitleEntry[];
  active_players?: FindPlayersActivePlayer[];
  networks?: Record<string, number>;
  online?: number;
}

export interface GameReportOption {
  game: number;
  name: string;
  console: string;
  verse?: string;
  art_url?: string;
  client: string;
  os: string;
  works: number;
  broken: number;
  mine?: 'works' | 'broken' | null;
}

export interface NetworkStatusData {
  Headline: string;
  Generated: string;
  Total: number;
  Down: number;
  Networks: Array<{
    ID: string;
    Title: string;
    State: string;
    Label: string;
    Up: number;
    Total: number;
    Cats: Array<{
      Title: string;
      Rows: Array<{
        Name: string;
        Up: boolean;
        Checked: string;
        Latency?: string;
      }>;
    }>;
  }>;
}

export interface VoiceRoom {
  code: string;
  kind: 'public' | 'private' | 'game' | 'conversation' | string;
  title?: string;
  max_members: number;
  members?: number;
  count?: number;
  capacity?: number;
}

export interface VoicePeer {
  id: string;
  name: string;
  muted: boolean;
  speaking: boolean;
}

export interface CallHistoryEntry {
  target: string;
  name: string;
  group?: boolean;
  started: string;
  seconds: number;
  outcome: 'missed' | 'declined' | 'incoming' | 'unanswered' | 'outgoing' | string;
}

export interface StaffTicketT3Info {
  opened: boolean;
  report_id?: string;
  thread_id?: string;
  thread_url?: string;
  delivery_id?: string;
}

export interface GifItem {
  id: string;
  title: string;
  preview_url: string;
  gif_url: string;
  width: number;
  height: number;
  size: number;
}

export interface GifSearchResponse {
  configured: boolean;
  items: GifItem[];
  next_page: number;
}

export interface StaffTicketSummary {
  id: number;
  subject: string;
  category: string;
  status: 'open' | 'waiting' | 'closed' | string;
  messages?: number;
  created_at?: string;
  updated_at: string;
  t3?: StaffTicketT3Info;
}

export interface TicketAttachment {
  name: string;
  url?: string;
  size?: number;
  content_type?: string;
}

export interface StaffTicketMessage {
  sender?: string;
  id: number;
  from: 'player' | 'staff' | string;
  internal?: boolean;
  body: string;
  created_at: string;
  attachment?: TicketAttachment | null;
}

export interface StaffTicketDetail {
  ticket: StaffTicketSummary & {
    creator?: { handle: string; avatar_url?: string };
  };
  messages: StaffTicketMessage[];
}

export interface StaffLogDetailField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface StaffLogDetails {
  category?: string;
  action?: string;
  source?: string;
  actor?: string;
  subject?: string;
  account_id?: string;
  delta?: number;
  fields?: StaffLogDetailField[];
  hint?: string;
}

export interface StaffLogEvent {
  at: string;
  kind: 'rewards' | 'error' | 'account' | 'service' | 'moderation' | string;
  message: string;
  details?: StaffLogDetails;
}

export interface PlayerTicket {
  id: number;
  subject: string;
  category: string;
  status: string;
  updated_at: string;
  thread?: Array<{
    sender?: string;
    id: number;
    from: string;
    body: string;
    created_at: string;
    attachment?: TicketAttachment | null;
  }>;
}

export interface ParentalDevice {
  moon_id: string;
  paired: boolean;
  pairing_code?: string;
  expires_at?: string;
  has_setting?: boolean;
  nickname?: string;
  serial_number?: string;
  firmware?: string;
  synced_at?: string;
  setting?: Record<string, unknown>;
  players?: Array<{ id: string; nickname: string }>;
  wrong_pin_attempts?: Array<{ at: string }>;
}

export interface PlayDay {
  date: string;
  total_minutes: number;
  titles: Array<{ name: string; minutes: number }>;
}

// ── Original OpenPak App Features (Invitations, Saves, Rewards, Activity, Trophies, Rankings) ──

export interface GameInvitation {
  invitation_id: string;
  from: string;
  from_avatar_url?: string | null;
  title_id: string;
  namespace?: string;
  expires_at?: string;
}

export interface SaveVersion {
  id: number;
  number: number;
  base?: number;
  conflict?: boolean;
  pinned?: boolean;
  size: number;
  sha256?: string;
  console?: string;
  backend: string;
  parts: number;
  saved_at?: string;
  created_at: string;
}

export interface CloudSaveGame {
  platform: string;
  title_id: string;
  name: string;
  icon?: string;
  versions: SaveVersion[];
}

export interface SaveUsage {
  allowance_used: number;
  allowance: number;
  total: number;
}

export interface SaveStorageStatus {
  connected: boolean;
  kind: string;
  endpoint?: string;
  region?: string;
  bucket?: string;
  prefix?: string;
  access_key?: string;
  path_style?: boolean;
  insecure?: boolean;
  url?: string;
  username?: string;
  account?: string;
  switching_from?: string;
  last_test_at?: string | null;
  last_test_ok?: boolean | null;
  last_error?: string;
  move_state?: string;
  usage: SaveUsage;
}

export interface RewardsTier {
  finish: string;
  img: string;
  target: string;
  points: string;
  state: string;
  ready: boolean;
}

export interface RewardsTile {
  key: string;
  name: string;
  label: string;
  description: string;
  img: string;
  state: 'progress' | 'ready' | 'earned' | 'done' | string;
  percent: number;
  progress: string;
  reward: string;
  claim_text: string;
  mission_id: string;
  period: string;
  pips?: boolean[];
  earned?: number;
  tiers?: RewardsTier[];
  single?: boolean;
  equipped?: boolean;
  equip_item?: string;
  complete?: boolean;
}

export interface RewardsItem {
  id: string;
  kind: string;
  kind_label: string;
  name: string;
  description: string;
  img: string;
  wide?: boolean;
  price?: number | null;
  need?: number;
  after?: number;
  affordable?: boolean;
  owned?: boolean;
  equipped?: boolean;
  limited?: boolean;
  where?: string;
  pack_slug?: string;
  pack?: string;
  slot?: string;
  rarity?: string;
  soon?: boolean;
  when?: string;
}

export interface RewardsGroup {
  kind: string;
  label: string;
  wide?: boolean;
  game?: string;
  game_img?: string;
  tiles?: RewardsTile[];
  items?: RewardsItem[];
}

export interface RewardsSlot {
  kind: string;
  label: string;
  id: string;
  name: string;
  img: string;
}

export interface RewardsEntry {
  img: string;
  title: string;
  sub: string;
  delta: number;
  points: string;
}

export interface ShopThemeTokens {
  id: string;
  name: string;
  light: Record<string, string>;
  dark: Record<string, string>;
}

export interface RewardsSnapshot {
  balance: number;
  frozen?: boolean;
  paused?: boolean;
  showcase_public?: boolean;
  today_points: number;
  today_cap: number;
  today_percent: number;
  cap_reached?: boolean;
  more?: number;
  play_time?: string;
  owned: number;
  ready: number;
  affordable: number;
  next_kind?: string;
  next_text?: string;
  badge?: RewardsSlot | null;
  slots: RewardsSlot[];
  ready_tiles: RewardsTile[];
  tiles: RewardsTile[];
  done: RewardsTile[];
  ledger: RewardsEntry[];
  shop: RewardsGroup[];
  subcat_art?: Record<string, string>;
  upcoming: RewardsItem[];
  mine: RewardsGroup[];
}

export interface ActivityTitle {
  network: string;
  title_id: string;
  title: string;
  sessions: number;
  seconds: number;
  last_played?: string;
}

export interface PlayActivityData {
  titles: ActivityTitle[];
  total_seconds: number;
  sessions: number;
}

export interface CompanionCardStat {
  key: string;
  value: string;
  n?: number;
}

export interface CompanionCardRow {
  title: string;
  sub?: string;
  value?: string;
  percent?: number;
}

export interface CompanionCard {
  heading?: string;
  stats: CompanionCardStat[];
  rows: CompanionCardRow[];
  linked: boolean;
}

export interface RankedGame {
  slug: string;
  name: string;
  console: string;
  boards: number;
  has_scores?: boolean;
  board_names?: string[];
}

export interface RankBoard {
  id: string;
  label: string;
  unit?: string;
  season?: string;
  no_scores?: boolean;
}

export interface RankEntry {
  rank: number;
  name: string;
  value: number;
  display: string;
  region?: string;
  note?: string;
  me?: boolean;
  avatar?: string | null;
}

export interface RankingPageData {
  boards: RankBoard[];
  board: string;
  label: string;
  entries: RankEntry[];
  around?: RankEntry[];
  total: number;
  offset: number;
  limit: number;
  no_scores?: boolean;
}

export interface DiscordLinkStatus {
  configured: boolean;
  linked: boolean;
  username?: string;
}

export interface ConsolePasswordStatus {
  nnid: string;
  mode: 'sync' | 'custom' | 'incompatible' | '' | string;
  min?: number;
  max?: number;
}

export type AppRoute =
  | { kind: 'companion'; page: 'home' | 'titles' | 'account' | 'achievements'; gameId?: number }
  | { kind: 'friends'; tab?: 'invitations' | 'pending' | 'online' | 'blocked' | 'all' }
  | { kind: 'updates' }
  | { kind: 'dms'; peer?: string; groupId?: string; legacy?: boolean }
  | { kind: 'calendar' }
  | { kind: 'events'; id?: string }
  | { kind: 'reports' }
  | { kind: 'find-players'; title?: string; network?: string; gameId?: number }
  | { kind: 'rules' }
  | { kind: 'status' }
  | { kind: 'saves' }
  | { kind: 'rewards'; tab?: 'missions' | 'shop' | 'mine' | 'activity' | 'trophies'; shopCategory?: string }
  | { kind: 'mentions' }
  | { kind: 'support' }
  | { kind: 'guides'; slug?: string }
  | { kind: 'voice' }
  | { kind: 'channel'; channel: string; postId?: number }
  | { kind: 'game'; gameId: number }
  | { kind: 'staff'; tool: 'staff-chat' | 'tickets' | 'alerts' | 'logs' | 'moderation' | 'roles' };

export interface LayoutPreferences {
  companion?: boolean;
  companionSystem?: string;
  companionFriendsTab?: 'pending' | 'online' | 'blocked' | 'all';
  theme: 'dark' | 'light';
  language?: AppLanguage;
  navCollapsed: boolean;
  membersOpen: boolean;
  shortcutsCollapsed: boolean;
  collapsedSections?: Record<string, boolean>;
  subscribedGames: number[];
  subscribedPlatforms: string[];
  pinnedRailGames?: number[];
  pinnedRailPlatforms?: string[];
  subscribedChannels?: string[];
  desktopNotifications: boolean;
  notificationDetail?: 'type' | 'names' | 'preview';
  pttKey: '' | 'F6' | 'F7' | 'F8' | 'F9';
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  messageSize?: 'standard' | 'large' | 'largest';
  compactMessages?: boolean;
  highContrast?: boolean;
  reduceMotion?: boolean;
  gameAlerts?: number[];
  audioInputId: string;
  audioOutputId: string;
}

export interface CommunityChannelPrefs {
  games: number[];
  platforms: string[];
  saved: boolean;
  updated_at?: string;
}

export interface AchievementGame {
  name: string;
  network: string;
  title_ids: string[];
  items: Array<{
    name?: string;
    description?: string;
    grade?: string;
    progress: number;
    unlocked_at?: string;
  }>;
}

export interface CommunityThread { peer: string; last: string; unread: boolean }
export interface CommunityDM {
  id: string;
  body: string;
  mine: boolean;
  timestamp: string;
  attachment: boolean;
}
