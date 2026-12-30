import { OpenPakClient, OpenPakError, type LoginResult } from './client';
import { cloneValue } from '../utils/compat';
import type {
  Account,
  AvatarChoice,
  BlockedAccount,
  CallHistoryEntry,
  CatalogueGame,
  CloudSaveGame,
  CommunityChannel,
  CommunityChannelPrefs,
  CommunityDM,
  CommunityMember,
  CommunityPost,
  CommunitySnapshot,
  CompanionCard,
  ConsolePasswordStatus,
  DirectMessage,
  DiscordLinkStatus,
  DmConversation,
  FindPlayersSnapshot,
  Friend,
  GameAudience,
  GameInvitation,
  GameReportOption,
  GifItem,
  GifSearchResponse,
  MentionItem,
  NetworkStatusData,
  ParentalDevice,
  PlayActivityData,
  PlayDay,
  PlayerCardData,
  PlayerTicket,
  PresenceMode,
  PresenceSnapshot,
  PrivateGroup,
  PrivateGroupHistory,
  RankedGame,
  RankingPageData,
  RewardsSnapshot,
  SaveStorageStatus,
  SaveUsage,
  StaffLogEvent,
  StaffModerationAction,
  StaffPlayerInspection,
  StaffTicketDetail,
  StaffTicketSummary,
  VerseFeed,
  VoiceRoom,
  WebSession,
} from './types';

export { isDemoMode } from './demoMode';

export class DemoOpenPakClient extends OpenPakClient {
  private presenceMode: PresenceMode = 'online';
  private gameAudience: GameAudience = 'community';
  private channelPrefs: CommunityChannelPrefs = {
    games: [29, 42],
    platforms: ['switch', 'wii-u'],
    saved: true,
  };
  private welcomeVisible = true;
  private nextPostId = 300;
  private nextDmId = 500;
  private nextGroupMsgId = 700;
  private nextTicketId = 1042;
  private remindedEvents = new Set<string>(['ev-cup-1']);
  private gameUnreads: Record<string, number> = { '42': 3 };
  private staffRolesByAccount: Record<string, string[]> = {
    'acc-tobagin': ['admin', 'moderator', 'developer'],
    'acc-marta': ['moderator'],
    'acc-kenji': ['developer'],
  };
  private staffModState: Record<
    string,
    {
      restricted: boolean;
      muted_until?: string;
      muted_reason?: string;
      banned: boolean;
      ban_reason?: string;
      actions: StaffModerationAction[];
    }
  > = {};

  private account: Account = {
    account_id: 'acc-tobagin',
    display_name: 'Thiago',
    handle: 'tobagin',
    email: 'pilot@openpak.test',
    email_verified: true,
    two_factor_enabled: true,
    country: 'IE',
    motto: 'Weekend Cup racer',
    bio: 'Building OpenPak across Switch, Wii U, 3DS, PS3, and Xbox.',
    friend_code: 'SW-4821-1904-3312',
    friend_codes: [
      { namespace: 'switch', code: 'SW-4821-1904-3312' },
      { namespace: '3ds', code: '4914-8820-1102' },
    ],
    linked_platforms: [
      { namespace: 'switch', link_id: 'nx-1', label: 'Nintendo Switch (OLED)', username: 'tobagin' },
      { namespace: 'wiiu', link_id: 'nn-1', label: 'Wii U (NNID)', username: 'tobagin_nn' },
      { namespace: 'ps3', link_id: 'np-1', label: 'PlayStation 3', username: 'tobagin_np' },
    ],
  };

  private friends: Friend[] = [
    {
      account_id: 'acc-marta',
      display_name: 'Marta',
      handle: 'marta',
      online: true,
      status: 'online',
      title_name: 'Mario Kart 8 Deluxe',
      namespace: 'switch',
      game_activity: 'lobby',
    },
    {
      account_id: 'acc-kenji',
      display_name: 'Kenji',
      handle: 'kenji',
      online: true,
      status: 'online',
      title_name: 'Splatoon 3',
      namespace: 'switch',
      game_activity: 'connected',
    },
    {
      account_id: 'acc-sofia',
      display_name: 'Sofia',
      handle: 'sofia',
      online: true,
      status: 'away',
    },
    {
      account_id: 'acc-lucas',
      display_name: 'Lucas',
      handle: 'lucas',
      online: true,
      status: 'dnd',
      title_name: 'Super Smash Bros. Ultimate',
      namespace: 'switch',
      game_activity: 'lobby',
    },
    {
      account_id: 'acc-claire',
      display_name: 'Claire',
      handle: 'claire',
      online: false,
      status: 'offline',
    },
  ];

  private incomingRequests: Friend[] = [
    { account_id: 'acc-ren', display_name: 'Ren', handle: 'ren_wiiu', online: true, status: 'online' },
  ];

  private outgoingRequests: Friend[] = [
    { account_id: 'acc-alex', display_name: 'Alex', handle: 'alex3ds', online: false, status: 'offline' },
  ];

  private blocked: BlockedAccount[] = [];

  private demoMemberChannelPrefs: Record<string, { games: number[]; platforms: string[] }> = {
    'acc-marta': { games: [42], platforms: ['switch'] },
    'acc-kenji': { games: [73], platforms: ['switch', 'ps3'] },
    'acc-lucas': { games: [42, 55], platforms: ['wii-u'] },
    'acc-nora': { games: [71], platforms: ['switch'] },
  };

  private members: CommunityMember[] = [
    {
      account_id: 'acc-tobagin',
      handle: 'tobagin',
      role: 'admin',
      status: 'online',
      game: 'Mario Kart 8 Deluxe',
      game_activity: 'lobby',
    },
    {
      account_id: 'acc-marta',
      handle: 'marta',
      role: 'moderator',
      status: 'online',
      game: 'Mario Kart 8 Deluxe',
      game_activity: 'lobby',
    },
    {
      account_id: 'acc-kenji',
      handle: 'kenji',
      role: 'developer',
      status: 'online',
      game: 'Splatoon 3',
      game_activity: 'connected',
    },
    {
      account_id: 'acc-sofia',
      handle: 'sofia',
      role: 'moderator',
      status: 'away',
    },
    {
      account_id: 'acc-lucas',
      handle: 'lucas',
      role: 'member',
      status: 'dnd',
      game: 'Super Smash Bros. Ultimate',
      game_activity: 'lobby',
    },
    {
      account_id: 'acc-nora',
      handle: 'nora',
      role: 'member',
      status: 'online',
      game: 'Animal Crossing: New Horizons',
      game_activity: 'connected',
    },
  ];

  private channels: CommunityChannel[] = [
    {
      name: 'updates',
      category: 'community',
      description: 'Official OpenPak announcements, releases, and live events from Pakka.',
      write: false,
      history: true,
      react: true,
      manage: true,
      following: true,
      unread: true,
      unread_count: 2,
    },
    {
      name: 'rules',
      category: 'community',
      description: 'Community guidelines synchronized by Pakka.',
      write: false,
      history: true,
      react: false,
      manage: true,
    },
    {
      name: 'general',
      category: 'community',
      description: 'General English community discussion.',
      write: true,
      history: true,
      react: true,
      manage: true,
      following: true,
      unread: true,
      unread_count: 4,
    },
    {
      name: 'espanol',
      category: 'community',
      description: 'Comunidad en español.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'portugues',
      category: 'community',
      description: 'Comunidade em português.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'switch',
      category: 'platforms',
      description: 'Nintendo Switch and Harbor emulator discussions.',
      write: true,
      group_write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'wii-u',
      category: 'platforms',
      description: 'Wii U and Quay emulator community.',
      write: true,
      group_write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: '3ds',
      category: 'platforms',
      description: 'Nintendo 3DS and Azahar community.',
      write: true,
      group_write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'ps3',
      category: 'platforms',
      description: 'PlayStation 3 online titles and setup.',
      write: true,
      group_write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'xbox360',
      category: 'platforms',
      description: 'Xbox 360 networking and multiplayer.',
      write: true,
      group_write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'help',
      category: 'troubleshooting',
      description: 'English setup help, connection checks, and troubleshooting.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'ayuda',
      category: 'troubleshooting',
      description: 'Ayuda técnica y configuración en español.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'ajuda',
      category: 'troubleshooting',
      description: 'Suporte técnico e configuração em português.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'development',
      category: 'development',
      description: 'OpenPak protocol, server & client development.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'suggestions',
      category: 'development',
      description: 'Community feature suggestions and ideas.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'bugs',
      category: 'development',
      description: 'Reproducible bug reports and triage.',
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'staff',
      category: 'staff',
      description: 'Private staff lounge for Admins and Moderators.',
      private: true,
      write: true,
      history: true,
      react: true,
      manage: true,
    },
    {
      name: 'tickets',
      category: 'staff',
      private: true,
      history: true,
      manage: true,
      pending: 2,
    },
    {
      name: 'alerts',
      category: 'staff',
      private: true,
      history: true,
      manage: true,
      reports: 1,
    },
    {
      name: 'logs',
      category: 'staff',
      private: true,
      history: true,
      manage: true,
      activity: true,
    },
    {
      name: 'moderation',
      category: 'staff',
      private: true,
      history: true,
      manage: true,
      reports: 1,
    },
  ];

  private catalogue: CatalogueGame[] = [
    {
      id: 29,
      name: 'Mario Kart 8 Deluxe',
      console: 'Switch',
      kind: 'title',
      art_url: '/titles/icon/0100152000022000',
      verse_url: 'https://verse.openpak.org/communities/29',
      status: 'live',
      mention_tag: 'mk8d',
      mention_aliases: ['mario-kart-8-deluxe', 'mk8dx'],
    },
    {
      id: 42,
      name: 'Splatoon 3',
      console: 'Switch',
      kind: 'title',
      art_url: '/titles/icon/0100C2500FC20000',
      verse_url: 'https://verse.openpak.org/communities/42',
      status: 'live',
      mention_tag: 's3',
      mention_aliases: ['splatoon-3', 'splat3'],
    },
    {
      id: 55,
      name: 'Super Smash Bros. Ultimate',
      console: 'Switch',
      kind: 'title',
      art_url: '/titles/icon/01006A800016E000',
      verse_url: 'https://verse.openpak.org/communities/55',
      status: 'live',
      mention_tag: 'ssbu',
      mention_aliases: ['super-smash-bros-ultimate', 'smash-ultimate'],
    },
    {
      id: 71,
      name: 'Animal Crossing: New Horizons',
      console: 'Switch',
      kind: 'title',
      art_url: '/titles/icon/01006F8002326000',
      verse_url: 'https://verse.openpak.org/communities/71',
      status: 'beta',
      mention_tag: 'acnh',
      mention_aliases: ['animal-crossing-new-horizons'],
    },
    {
      id: 88,
      name: 'Mario Kart 8',
      console: 'Wii U',
      kind: 'title',
      art_url: '/static/art/titles/wii-u-mario-kart-8.jpg',
      verse_url: 'https://verse.openpak.org/communities/88',
      status: 'live',
      mention_tag: 'mk8',
      mention_aliases: ['mario-kart-8'],
    },
    {
      id: 94,
      name: 'Splatoon',
      console: 'Wii U',
      kind: 'title',
      art_url: '/static/art/titles/wii-u-splatoon.jpg',
      verse_url: 'https://verse.openpak.org/communities/94',
      status: 'live',
      mention_tag: 's1',
      mention_aliases: ['splatoon', 'splat1'],
    },
    {
      id: 103,
      name: 'Super Mario Maker 2',
      console: 'Switch',
      kind: 'title',
      art_url: '/titles/icon/01009B90006DC000',
      verse_url: 'https://verse.openpak.org/communities/103',
      status: 'live',
    },
  ];

  private channelPosts: Record<string, CommunityPost[]> = {
    bugs: [
      {
        id: 201,
        channel: 'bugs',
        author: 'acc-kenji',
        handle: 'kenji',
        body: 'Verified Switch NEX room occupancy feed recovers cleanly after a brief network drop. Ready for desktop testing.',
        created: new Date(Date.now() - 42 * 60000).toISOString(),
        likes: 4,
        liked: true,
        pinned: true,
      },
      {
        id: 202,
        channel: 'bugs',
        author: 'acc-marta',
        handle: 'marta',
        body: 'Confirmed on Linux Wayland and macOS — the **Find players** filter now keeps private friend rooms separate from public vacancies.',
        created: new Date(Date.now() - 18 * 60000).toISOString(),
        reply_to: 201,
        likes: 2,
      },
    ],
    'dev-core': [
      {
        id: 210,
        channel: 'dev-core',
        author: 'acc-tobagin',
        handle: 'tobagin',
        own: true,
        body: 'Desktop + shared Web SPA shell is live on `community-pilot-468`. Context isolation and sandbox enabled across Electron renderer windows.',
        created: new Date(Date.now() - 25 * 60000).toISOString(),
        likes: 3,
      },
    ],
    staff: [
      {
        id: 220,
        channel: 'staff',
        author: 'acc-sofia',
        handle: 'sofia',
        body: 'Weekend Cup schedule is confirmed for Saturday 18:00 UTC. Pakka reminders and OpenKart standings are linked.',
        created: new Date(Date.now() - 65 * 60000).toISOString(),
        likes: 3,
        pinned: true,
      },
    ],
    general: [
      {
        id: 190,
        channel: 'general',
        author: 'acc-nora',
        handle: 'nora',
        body: 'Earlier chat archive snapshot before OpenVerse discussion sync.',
        created: new Date(Date.now() - 86400000 * 3).toISOString(),
      },
    ],
  };

  private dms: Record<string, DirectMessage[]> = {
    'acc-marta': [
      {
        id: 401,
        from_account: 'acc-marta',
        body: 'Hey! Room is up for Mario Kart 8 Deluxe — 6/8 seats filled right now.',
        sent_at_unix: Math.floor((Date.now() - 15 * 60000) / 1000),
        unread: true,
        sender_reactions: ['🏎️'],
      },
      {
        id: 402,
        from_account: 'acc-tobagin',
        body: 'Awesome, jumping in right after I check the Weekend Cup code!',
        sent_at_unix: Math.floor((Date.now() - 12 * 60000) / 1000),
        reply_to: 401,
        recipient_reactions: ['👍'],
      },
      {
        id: 403,
        from_account: 'acc-marta',
        body: 'No rush! Also tested the new ||secret shortcut on Rainbow Road|| earlier.',
        sent_at_unix: Math.floor((Date.now() - 4 * 60000) / 1000),
        unread: true,
      },
    ],
    'acc-kenji': [
      {
        id: 410,
        from_account: 'acc-kenji',
        body: 'Turf War rotation switches in 20 minutes — want to join voice?',
        sent_at_unix: Math.floor((Date.now() - 55 * 60000) / 1000),
      },
    ],
  };

  private groups: PrivateGroup[] = [
    {
      id: 'grp-weekend-cup',
      title: 'Weekend Cup Squad',
      owner: 'acc-tobagin',
      mine: true,
      joined: true,
      muted: false,
      unread: 1,
      latest: {
        id: 602,
        author: 'acc-marta',
        body: 'See everyone in the 18:00 lobby!',
        at: new Date(Date.now() - 9 * 60000).toISOString(),
      },
    },
  ];

  private groupMessages: Record<string, PrivateGroupHistory> = {
    'grp-weekend-cup': {
      owner: 'acc-tobagin',
      title: 'Weekend Cup Squad',
      members: ['acc-tobagin', 'acc-marta', 'acc-kenji', 'acc-lucas'],
      pending: ['acc-sofia'],
      messages: [
        {
          id: 601,
          author: 'acc-kenji',
          handle: 'kenji',
          body: 'Are we running 150cc or 200cc for warmups?',
          at: new Date(Date.now() - 35 * 60000).toISOString(),
          reactions: { '🔥': 2 },
          mine: ['🔥'],
        },
        {
          id: 602,
          author: 'acc-marta',
          handle: 'marta',
          body: 'See everyone in the 18:00 lobby! Starting with 150cc.',
          at: new Date(Date.now() - 9 * 60000).toISOString(),
          reply_to: 601,
          pinned: true,
        },
      ],
    },
  };

  private verseFeeds: Record<string, VerseFeed> = {
    'game:29': {
      name: 'Mario Kart 8 Deluxe',
      writable: true,
      canReact: true,
      canReactEmoji: true,
      rules: 'Keep race recaps spoiler-tagged when discussing new tournament circuits.',
      posts: [
        {
          id: 'vp-101',
          author: 'marta',
          created: new Date(Date.now() - 95 * 60000).toISOString(),
          body: 'Saturday Weekend Cup registration is open! Who is bringing Daisy + Teddy Buggy this week? https://kart.openpak.org/cups/weekend-48',
          yeahs: 14,
          yeahed: true,
          reactions: { '🏎️': 6, '🔥': 4 },
          myReactions: { '🏎️': true },
          replies: 3,
          canReport: true,
        },
        {
          id: 'vp-102',
          author: 'tobagin',
          created: new Date(Date.now() - 30 * 60000).toISOString(),
          body: 'Tested 8-player public room matching on Switch + Harbor Linux — zero disconnects across 12 races.',
          yeahs: 9,
          yeahed: false,
          reactions: { '👍': 5, '🎉': 3 },
          myReactions: {},
          replies: 1,
          canDelete: true,
        },
      ],
    },
    'channel:general': {
      name: 'General',
      writable: true,
      canReact: true,
      canReactEmoji: true,
      posts: [
        {
          id: 'vp-201',
          author: 'Pakka',
          official: true,
          created: new Date(Date.now() - 180 * 60000).toISOString(),
          body: 'Welcome to OpenPak Community! Pick your games and consoles from the sidebar + buttons to follow discussions and live events.',
          yeahs: 28,
          yeahed: true,
          reactions: { '🎉': 12 },
          myReactions: { '🎉': true },
          replies: 5,
        },
        {
          id: 'vp-202',
          author: 'nora',
          created: new Date(Date.now() - 40 * 60000).toISOString(),
          body: 'Anyone up for some Splatoon 3 Salmon Run or Mario Kart tonight? Check Find players for open seats!',
          yeahs: 5,
          yeahed: false,
          reactions: { '🎮': 3 },
          myReactions: {},
          replies: 2,
          canReport: true,
        },
      ],
    },
  };

  private gameReports: GameReportOption[] = [
    { game: 29, name: 'Mario Kart 8 Deluxe', console: 'Switch', verse: 'https://verse.openpak.org/communities/29', art_url: '/titles/icon/0100152000022000', client: 'Original hardware', os: 'Switch', works: 84, broken: 2, mine: 'works' },
    { game: 29, name: 'Mario Kart 8 Deluxe', console: 'Switch', verse: 'https://verse.openpak.org/communities/29', art_url: '/titles/icon/0100152000022000', client: 'Harbor', os: 'Linux', works: 31, broken: 3, mine: null },
    { game: 42, name: 'Splatoon 3', console: 'Switch', verse: 'https://verse.openpak.org/communities/42', art_url: '/titles/icon/0100C2500FC20000', client: 'Original hardware', os: 'Switch', works: 67, broken: 4, mine: null },
    { game: 55, name: 'Super Smash Bros. Ultimate', console: 'Switch', verse: 'https://verse.openpak.org/communities/55', art_url: '/titles/icon/01006A800016E000', client: 'Original hardware', os: 'Switch', works: 52, broken: 5, mine: null },
    { game: 88, name: 'Mario Kart 8', console: 'Wii U', verse: 'https://verse.openpak.org/communities/88', art_url: '/static/art/titles/wii-u-mario-kart-8.jpg', client: 'Original hardware', os: 'Wii U', works: 45, broken: 1, mine: 'works' },
    { game: 94, name: 'Splatoon', console: 'Wii U', verse: 'https://verse.openpak.org/communities/94', art_url: '/static/art/titles/wii-u-splatoon.jpg', client: 'Quay', os: 'Linux', works: 19, broken: 2, mine: null },
  ];

  private staffTicketMap: Record<number, StaffTicketDetail> = {
    1041: {
      ticket: {
        id: 1041,
        subject: 'Wii U Mario Kart 8 connection drops on NAT type D',
        category: 'Connection',
        status: 'open',
        updated_at: new Date(Date.now() - 22 * 60000).toISOString(),
        creator: { handle: 'nora' },
      },
      messages: [
        {
          id: 1,
          from: 'player',
          body: 'When joining a 6-player room on Wii U, I get error 118-0516 after about 10 seconds. Switch works fine on the same router.',
          created_at: new Date(Date.now() - 48 * 60000).toISOString(),
          attachment: {
            name: 'error-118-0516.png',
            url: '/api/v1/me/community/staff/tickets/1041/attachments/1',
            size: 43,
            content_type: 'image/png',
          },
        },
        {
          id: 2,
          from: 'staff',
          internal: true,
          body: 'Checked nn-nncs metrics: player is behind symmetric CGNAT; TURN relay path looks healthy.',
          created_at: new Date(Date.now() - 30 * 60000).toISOString(),
          attachment: {
            name: 'internal-cgnat-trace.log',
            url: '/api/v1/me/community/staff/tickets/1041/attachments/2',
            size: 128,
            content_type: 'text/plain',
          },
        },
        {
          id: 3,
          from: 'staff',
          body: 'Hi! Could you run the OpenPak network test from Wii U Settings and confirm if UPnP is enabled on your router?',
          created_at: new Date(Date.now() - 22 * 60000).toISOString(),
        },
      ],
    },
    1040: {
      ticket: {
        id: 1040,
        subject: 'Recovery code confirmation for 2FA device move',
        category: 'Account',
        status: 'waiting',
        updated_at: new Date(Date.now() - 210 * 60000).toISOString(),
        creator: { handle: 'lucas' },
      },
      messages: [
        {
          id: 1,
          from: 'player',
          body: 'Switched phones and used a recovery code successfully. Can I regenerate my 10 codes under Security?',
          created_at: new Date(Date.now() - 240 * 60000).toISOString(),
        },
      ],
    },
  };

  private playerTickets: PlayerTicket[] = [
    {
      id: 1039,
      subject: 'Harbor Linux controller rumble question',
      category: 'Setup',
      status: 'open',
      updated_at: new Date(Date.now() - 3600000).toISOString(),
      thread: [
        {
          id: 1,
          from: 'player',
          body: 'Does Harbor support HD Rumble over Bluetooth on Linux?',
          created_at: new Date(Date.now() - 7200000).toISOString(),
          attachment: {
            name: 'harbor-input.log',
            url: '/api/v1/me/tickets/1039/attachments/1',
            size: 142,
            content_type: 'text/plain',
          },
        },
        {
          id: 2,
          from: 'staff',
          body: 'Yes — ensure your user has hidraw udev permissions installed for Pro Controllers and Joy-Con.',
          created_at: new Date(Date.now() - 3600000).toISOString(),
        },
      ],
    },
  ];

  private publicVoiceRooms: VoiceRoom[] = [
    { code: 'MK8CUP', kind: 'public', title: 'Weekend Cup Pit Lane', max_members: 8, count: 3, capacity: 8 },
    { code: 'SPLAT3', kind: 'public', title: 'Salmon Run Squad', max_members: 8, count: 2, capacity: 8 },
  ];

  private callHistory: CallHistoryEntry[] = [
    { target: 'acc-marta', name: '@marta', started: new Date(Date.now() - 5400000).toISOString(), seconds: 842, outcome: 'incoming' },
    { target: 'grp-weekend-cup', name: 'Weekend Cup Squad', group: true, started: new Date(Date.now() - 86400000).toISOString(), seconds: 2310, outcome: 'outgoing' },
  ];

  private mentions: MentionItem[] = [
    {
      post: 'm-1',
      source: 'verse',
      author: 'marta',
      name: 'Mario Kart 8 Deluxe',
      preview: '@tobagin Ready for the Saturday Weekend Cup qualifiers?',
      seen: false,
      created: new Date(Date.now() - 28 * 60000).toISOString(),
      game: 29,
      root: 'vp-101',
    },
    {
      post: 'm-3',
      source: 'announcement',
      author: '@pakka',
      official: true,
      target: '@mk8d',
      channel: 'updates',
      name: '#updates',
      preview: '@mk8d Weekend Cup 150cc practice rooms are open now!',
      seen: false,
      created: new Date(Date.now() - 15 * 60000).toISOString(),
      root: 'mk-cup-48',
    },
    {
      post: 'm-2',
      source: 'group',
      author: 'kenji',
      name: 'Weekend Cup Squad',
      preview: '@tobagin 150cc or 200cc warmups tonight?',
      seen: true,
      created: new Date(Date.now() - 35 * 60000).toISOString(),
      room: 'grp-weekend-cup',
      message: 601,
    },
  ];

  private parentalDevices: ParentalDevice[] = [
    {
      moon_id: 'moon-sw-01',
      paired: true,
      has_setting: true,
      nickname: 'Living Room Switch',
      serial_number: 'XAW100482910',
      firmware: '19.0.1',
      synced_at: new Date(Date.now() - 1800000).toISOString(),
      players: [{ id: 'p1', nickname: 'Player 1' }],
      setting: { daily_limit_minutes: 90, bedtime_alarm: '21:00', restriction_level: 'Child' },
    },
  ];

  constructor() {
    super({ baseUrl: 'https://openpak.org' });
    this.token = 'demo-token-468';
  }

  override async login(email: string, password: string): Promise<LoginResult> {
    if (!email || !password) throw new Error('Enter your email and password.');
    if (email.includes('2fa')) return { kind: '2fa', challenge: 'demo-2fa-challenge' };
    this.token = 'demo-token-468';
    return { kind: 'token', token: this.token };
  }

  override async verifyTwoFactor(_challenge: string, input: string): Promise<{ token: string }> {
    if (!input.trim()) throw new Error('Enter a valid code.');
    this.token = 'demo-token-468';
    return { token: this.token };
  }

  override async logout() {
    this.token = null;
  }

  override async deleteAccount(password: string, code?: string): Promise<void> {
    if (!password) {
      throw new OpenPakError(400, 'wrong_password', 'wrong password');
    }
    if (this.account.two_factor_enabled && (!code || !code.trim())) {
      throw new OpenPakError(400, 'wrong_code', 'wrong code');
    }
    this.token = null;
  }

  override async getMe(): Promise<Account> {
    return { ...this.account };
  }

  override async updateProfile(payload: {
    display_name?: string;
    country?: string;
    birthday?: string;
    motto?: string;
    bio?: string;
  }) {
    this.account = { ...this.account, ...payload };
    return { ok: true };
  }

  private setDemoAccountAvatar(avatarUrl?: string) {
    this.account = { ...this.account, avatar_url: avatarUrl };
    this.members = this.members.map((m) =>
      m.account_id === this.account.account_id ? { ...m, avatar_url: avatarUrl } : m,
    );
  }

  private syncEquippedSlot(slot: string, itemId: string) {
    let matched: { id: string; name: string; img: string; kind_label?: string } | null = null;
    for (const grp of this.demoRewards.mine) {
      for (const it of grp.items ?? []) {
        if (it.kind !== slot) continue;
        it.equipped = Boolean(itemId) && it.id === itemId;
        if (it.equipped) matched = it;
      }
    }
    for (const grp of this.demoRewards.shop) {
      for (const it of grp.items ?? []) {
        if (it.kind !== slot) continue;
        it.equipped = Boolean(itemId) && it.id === itemId;
        if (!matched && it.equipped) matched = it;
      }
    }
    const slots = this.demoRewards.slots.filter((s) => s.kind !== slot);
    if (matched) {
      slots.push({
        kind: slot,
        label: matched.kind_label || (slot === 'profile_icon' ? 'Profile icon' : slot),
        id: matched.id,
        name: matched.name,
        img: matched.img,
      });
    }
    this.demoRewards.slots = slots;
    return matched;
  }

  override async getAvatarPresets(): Promise<{ avatars: AvatarChoice[] }> {
    const presets: AvatarChoice[] = [
      { id: 'teal', name: 'Teal', url: '/media/avatars/preset/teal', kind: 'preset' },
      { id: 'cobalt', name: 'Cobalt', url: '/media/avatars/preset/cobalt', kind: 'preset' },
      { id: 'amber', name: 'Amber', url: '/media/avatars/preset/amber', kind: 'preset' },
    ];
    const icons: AvatarChoice[] = [];
    for (const grp of this.demoRewards.mine) {
      for (const it of grp.items ?? []) {
        if (it.kind !== 'profile_icon') continue;
        icons.push({
          id: it.id,
          name: it.name,
          url: it.img || `/account/rewards/preview/${encodeURIComponent(it.id)}`,
          kind: 'profile_icon',
          equipped: Boolean(it.equipped),
        });
      }
    }
    return { avatars: [...presets, ...icons] };
  }

  override async setAvatarPreset(preset: string, kind: 'preset' | 'profile_icon' = 'preset') {
    if (kind === 'profile_icon') {
      const matched = this.syncEquippedSlot('profile_icon', preset);
      this.setDemoAccountAvatar(matched?.img || `/account/rewards/preview/${encodeURIComponent(preset)}`);
    } else {
      this.syncEquippedSlot('profile_icon', '');
      this.setDemoAccountAvatar(`/media/avatars/preset/${encodeURIComponent(preset)}`);
    }
    return { saved: true };
  }

  override async getSessions(): Promise<{ sessions: WebSession[] }> {
    return {
      sessions: [
        { id: 'sess-current', created_at: new Date(Date.now() - 3600000 * 4).toISOString(), expires_at: new Date(Date.now() + 86400000 * 29).toISOString(), current: true },
        { id: 'sess-phone', created_at: new Date(Date.now() - 86400000 * 3).toISOString(), expires_at: new Date(Date.now() + 86400000 * 27).toISOString(), current: false },
      ],
    };
  }

  override async getParentalControls(): Promise<{ devices: ParentalDevice[] }> {
    return { devices: this.parentalDevices };
  }

  override async unlockParentalControls(_password: string) {
    return { ok: true };
  }

  override async createParentalPairing() {
    return { pairing_code: '4829-1903', expires_at: new Date(Date.now() + 600000).toISOString() };
  }

  override async getParentalPin(_moonId: string) {
    return { unlock_code: '1234' };
  }

  override async getParentalActivity(_moonId: string): Promise<{ days: PlayDay[] }> {
    return {
      days: [
        { date: new Date().toISOString().slice(0, 10), total_minutes: 55, titles: [{ name: 'Mario Kart 8 Deluxe', minutes: 35 }, { name: 'Splatoon 3', minutes: 20 }] },
        { date: new Date(Date.now() - 86400000).toISOString().slice(0, 10), total_minutes: 70, titles: [{ name: 'Super Smash Bros. Ultimate', minutes: 70 }] },
      ],
    };
  }

  override async getFriends(): Promise<{ friends: Friend[] }> {
    return { friends: [...this.friends] };
  }

  override async getFriendRequests() {
    return { incoming: [...this.incomingRequests], outgoing: [...this.outgoingRequests] };
  }

  override async sendFriendRequest(friend_code: string) {
    const clean = friend_code.replace(/^@/, '').trim();
    if (!clean) throw new Error('Enter a handle or friend code.');
    this.outgoingRequests.push({
      account_id: `acc-${clean}`,
      handle: clean,
      display_name: clean,
      online: false,
    });
    return { ok: true };
  }

  override async acceptFriendRequest(account_id: string) {
    const idx = this.incomingRequests.findIndex((f) => f.account_id === account_id);
    if (idx >= 0) {
      const [item] = this.incomingRequests.splice(idx, 1);
      this.friends.unshift(item);
    }
    return { ok: true };
  }

  override async declineFriendRequest(account_id: string) {
    this.incomingRequests = this.incomingRequests.filter((f) => f.account_id !== account_id);
    this.outgoingRequests = this.outgoingRequests.filter((f) => f.account_id !== account_id);
    return { ok: true };
  }

  override async removeFriend(account_id: string) {
    this.friends = this.friends.filter((f) => f.account_id !== account_id);
    return { ok: true };
  }

  override async getBlocked(): Promise<{ blocked: BlockedAccount[] }> {
    return { blocked: [...this.blocked] };
  }

  override async blockAccount(account_id: string) {
    const found = this.friends.find((f) => f.account_id === account_id);
    this.friends = this.friends.filter((f) => f.account_id !== account_id);
    this.blocked.push({
      account_id,
      handle: found?.handle || account_id,
      display_name: found?.display_name || found?.handle || account_id,
      blocked_at: new Date().toISOString(),
    });
    return { ok: true };
  }

  override async unblockAccount(account_id: string) {
    this.blocked = this.blocked.filter((b) => b.account_id !== account_id);
    return { ok: true };
  }

  override async getPlayerCard(peer: string, opts?: { staffView?: boolean }): Promise<PlayerCardData> {
    if (peer.trim().toLowerCase() === 'pakka') {
      return { account_id: 'pakka', handle: 'Pakka', relationship: 'official', recent: [] };
    }
    const member = this.members.find((m) => m.account_id === peer);
    const friend = this.friends.find((f) => f.account_id === peer);
    const isSelf = peer === this.account.account_id;
    const isBlocked = this.blocked.some((b) => b.account_id === peer);
    const isIncoming = this.incomingRequests.some((f) => f.account_id === peer);
    const isOutgoing = this.outgoingRequests.some((f) => f.account_id === peer);
    const relationship = isSelf
      ? 'self'
      : isBlocked
        ? 'blocked'
        : friend
          ? 'friends'
          : isIncoming
            ? 'incoming'
            : isOutgoing
              ? 'outgoing'
              : 'none';
    const handle = isSelf
      ? this.account.handle
      : friend?.handle || friend?.display_name || member?.handle || peer.replace(/^acc-/, '');
    const recent =
      friend || isSelf || opts?.staffView
        ? [
            { game: friend?.title_name || member?.game || 'Mario Kart 8 Deluxe', network: 'switch', minutes: 145 },
            { game: 'Splatoon 3', network: 'switch', minutes: 80 },
          ]
        : [];
    const viewerRoles = this.staffRolesByAccount[this.account.account_id] ?? [];
    const isAdmin = viewerRoles.includes('admin');
    const isMod = viewerRoles.includes('moderator');
    const card: PlayerCardData = {
      account_id: peer,
      handle,
      relationship,
      recent,
    };
    if (opts?.staffView && (isAdmin || isMod)) {
      const targetRoles = [
        ...(this.staffRolesByAccount[peer] ?? (member?.role && member.role !== 'online' ? [member.role] : [])),
      ];
      const mod = this.staffModState[peer] ?? { restricted: false, banned: false, actions: [] };
      const targetIsAdmin = targetRoles.includes('admin');
      const targetIsMod = targetRoles.includes('moderator');
      const canAct = !isSelf && !targetIsAdmin && (isAdmin || !targetIsMod);
      const staff: StaffPlayerInspection = {
        viewer_role: isAdmin ? 'admin' : 'moderator',
        display_name: friend?.display_name || handle.charAt(0).toUpperCase() + handle.slice(1),
        email: isSelf ? this.account.email : `${handle}@openpak.test`,
        bio: isSelf ? this.account.bio : 'Nintendo online player in OpenPak community.',
        motto: isSelf ? this.account.motto : 'See you on track',
        country: isSelf ? this.account.country : 'ES',
        status: mod.banned ? 'banned' : 'active',
        email_verified: true,
        two_factor_enabled: handle === 'marta' || isSelf,
        created_at: '2026-09-01T12:00:00Z',
        ban_reason: mod.ban_reason,
        role: targetRoles[0] || 'member',
        roles: targetRoles,
        total_playtime_minutes: recent.reduce((acc, g) => acc + g.minutes, 0),
        presence: {
          mode: isSelf ? this.presenceMode : member?.status || 'online',
          status: member?.status || (friend?.online ? 'online' : 'offline'),
          audience: isSelf ? this.gameAudience : 'friends',
          online: Boolean(friend?.online || (member && member.status !== 'offline')),
          platform: member?.platform || friend?.namespace || 'switch',
          console: member?.console || 'Switch',
          game: member?.game || friend?.title_name,
        },
        linked_platforms: [
          { namespace: member?.platform || 'switch', link_id: `nx-${handle}`, public_code: 'SW-1024-8810-4412' },
        ],
        rewards: {
          balance: 180,
          frozen: false,
          badge_count: 6,
          redemptions_count: 8,
          equipped_badge: 'badge-pioneer-switch',
        },
        community: {
          account_id: peer,
          enrolled: true,
          roles: targetRoles,
          restricted: mod.restricted,
          muted_until: mod.muted_until,
          muted_reason: mod.muted_reason,
          warnings_count: mod.actions.filter((a) => a.action === 'warn').length,
          recent_actions: mod.actions,
        },
        permissions: {
          can_warn: canAct,
          can_restrict: canAct,
          can_restore_chat: canAct && mod.restricted,
          can_ban: canAct && !mod.banned,
          can_unban: canAct && mod.banned,
          can_manage_roles: isAdmin && !isSelf && !targetIsAdmin,
        },
      };
      card.staff = staff;
    }
    return card;
  }

  override async moderatePlayer(
    peer: string,
    payload: { action: 'warn' | 'restrict' | 'restore' | 'ban' | 'unban'; reason?: string; hours?: number },
  ): Promise<PlayerCardData & { ok?: boolean; action?: string }> {
    const state = (this.staffModState[peer] ||= { restricted: false, banned: false, actions: [] });
    const reason = (payload.reason || '').trim();
    if (payload.action === 'restrict') {
      const hours = payload.hours && payload.hours > 0 ? payload.hours : 24;
      state.restricted = true;
      state.muted_until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      state.muted_reason = reason || 'Muted by staff';
    } else if (payload.action === 'restore') {
      state.restricted = false;
      state.muted_until = undefined;
      state.muted_reason = undefined;
    } else if (payload.action === 'ban') {
      state.banned = true;
      state.ban_reason = reason || 'Banned by staff';
    } else if (payload.action === 'unban') {
      state.banned = false;
      state.ban_reason = undefined;
    }
    state.actions = [
      {
        at: new Date().toISOString(),
        action: payload.action,
        hours: payload.hours,
        reason,
        actor: this.account.account_id,
      },
      ...state.actions,
    ].slice(0, 12);
    const updated = await this.getPlayerCard(peer, { staffView: true });
    return { ...updated, ok: true, action: payload.action };
  }

  override async updatePresence(payload: {
    idle: boolean;
    roster: boolean;
    mode?: PresenceMode;
    audience?: GameAudience;
  }): Promise<PresenceSnapshot> {
    if (payload.mode) this.presenceMode = payload.mode;
    if (payload.audience) this.gameAudience = payload.audience;
    const effectiveStatus = this.presenceMode === 'online' && payload.idle ? 'away' : this.presenceMode;
    this.members = this.members.map((m) =>
      m.account_id === this.account.account_id ? { ...m, status: effectiveStatus } : m,
    );
    return {
      mode: this.presenceMode,
      status: effectiveStatus,
      audience: this.gameAudience,
      members: payload.roster ? this.members.filter((m) => m.status !== 'invisible') : [],
    };
  }

  private buildEvents() {
    const now = Date.now();
    const day = 86400000;
    return [
      {
        id: 'ev-cup-1',
        game: 'Mario Kart 8 Deluxe · Switch',
        title: 'OpenKart Weekend Cup #48',
        detail: '150cc · Normal items · 12 races · Standings post automatically to OpenVerse after the final lap.',
        code: '4821-9034-1122',
        channel: 'switch',
        start: new Date(now + 2 * 3600000).toISOString(),
        end: new Date(now + 6 * 3600000).toISOString(),
        remind: this.remindedEvents.has('ev-cup-1'),
      },
      {
        id: 'ev-splat-1',
        game: 'Splatoon 3',
        title: 'Big Run — Wahoo World',
        detail: 'MODE: Salmon Run | RULE: Big Run | STAGES: Wahoo World',
        channel: 'switch',
        start: new Date(now + day).toISOString(),
        end: new Date(now + 3 * day).toISOString(),
        remind: this.remindedEvents.has('ev-splat-1'),
      },
      {
        id: 'ev-wiiu-1',
        game: 'Mario Kart 8 · Wii U',
        title: 'Retro Wii U Circuit Night',
        detail: 'Classic Wii U 150cc tournament hosted with OpenKart leaderboards.',
        code: '7712-4401-8890',
        channel: 'wiiu',
        start: new Date(now + 4 * day).toISOString(),
        end: new Date(now + 4 * day + 4 * 3600000).toISOString(),
        remind: this.remindedEvents.has('ev-wiiu-1'),
      },
    ];
  }

  override async getChannelPrefs(): Promise<CommunityChannelPrefs> {
    return {
      games: [...this.channelPrefs.games],
      platforms: [...this.channelPrefs.platforms],
      saved: this.channelPrefs.saved,
      updated_at: this.channelPrefs.updated_at,
    };
  }

  override async saveChannelPrefs(payload: {
    games: number[];
    platforms: string[];
  }): Promise<CommunityChannelPrefs> {
    const games: number[] = [];
    for (const id of payload.games ?? []) {
      if (Number.isInteger(id) && id > 0 && !games.includes(id)) {
        games.push(id);
      }
    }
    const platforms: string[] = [];
    for (const raw of payload.platforms ?? []) {
      const slug = raw === 'wiiu' ? 'wii-u' : raw === 'xbox360' || raw === 'x360' ? 'xbox-360' : raw.trim().toLowerCase();
      if (slug && !platforms.includes(slug)) {
        platforms.push(slug);
      }
    }
    this.channelPrefs = {
      games,
      platforms,
      saved: true,
      updated_at: new Date().toISOString(),
    };
    return this.getChannelPrefs();
  }

  override async getChannelSubscribers(scope: { game?: number; platform?: string }): Promise<{ account_ids: string[] }> {
    const normPlat = (raw?: string) => {
      const s = (raw || '').trim().toLowerCase();
      if (s === 'wiiu') return 'wii-u';
      if (s === 'xbox360' || s === 'x360') return 'xbox-360';
      return s;
    };
    const ids = new Set<string>();
    const targetGame = typeof scope.game === 'number' && scope.game > 0 ? scope.game : null;
    const targetPlatform = scope.platform ? normPlat(scope.platform) : '';

    const check = (acctId: string, games: number[], platforms: string[]) => {
      if (targetGame !== null && games.includes(targetGame)) ids.add(acctId);
      if (targetPlatform && platforms.map(normPlat).includes(targetPlatform)) ids.add(acctId);
    };

    check(this.account.account_id, this.channelPrefs.games, this.channelPrefs.platforms);
    for (const [acctId, prefs] of Object.entries(this.demoMemberChannelPrefs)) {
      if (acctId !== this.account.account_id) {
        check(acctId, prefs.games, prefs.platforms);
      }
    }
    return { account_ids: Array.from(ids).sort() };
  }

  override async community(cmd: Record<string, unknown>): Promise<CommunitySnapshot> {
    const action = String(cmd.action || 'list');
    const channel = String(cmd.channel || 'updates');

    if (action === 'dismiss_welcome') this.welcomeVisible = false;
    if (action === 'remind' && typeof cmd.event === 'string') this.remindedEvents.add(cmd.event);
    if (action === 'forget' && typeof cmd.event === 'string') this.remindedEvents.delete(cmd.event);
    if (action === 'read') {
      const ch = this.channels.find((c) => c.name === channel);
      if (ch) {
        ch.unread = false;
        ch.unread_count = 0;
      }
    }
    if (action === 'read_all') {
      for (const ch of this.channels) {
        ch.unread = false;
        ch.unread_count = 0;
      }
      this.gameUnreads = {};
    }
    if (action === 'mute' || action === 'unmute') {
      const muted = action === 'mute';
      const scope = String(cmd.scope || 'channel');
      for (const ch of this.channels) {
        if (scope === 'app') ch.app_muted = muted;
        else if (scope === 'category' && ch.category === cmd.target) ch.category_muted = muted;
        else if (scope === 'channel' && ch.name === channel) ch.channel_muted = muted;
        ch.muted = Boolean(ch.channel_muted || ch.category_muted || ch.app_muted);
      }
    }
    if (action === 'send') {
      const list = (this.channelPosts[channel] ||= []);
      list.push({
        id: ++this.nextPostId,
        channel,
        author: this.account.account_id,
        handle: this.account.handle,
        own: true,
        body: String(cmd.body || ''),
        created: new Date().toISOString(),
        reply_to: Number(cmd.post || 0) || undefined,
        filename: typeof cmd.filename === 'string' ? cmd.filename : undefined,
      });
    }
    if (action === 'like' || action === 'unlike') {
      const post = (this.channelPosts[channel] ?? []).find((p) => p.id === Number(cmd.post));
      if (post) {
        post.liked = action === 'like';
        post.likes = Math.max(0, (post.likes ?? 0) + (action === 'like' ? 1 : -1));
      }
    }
    if (action === 'pin' || action === 'unpin') {
      const post = (this.channelPosts[channel] ?? []).find((p) => p.id === Number(cmd.post));
      if (post) post.pinned = action === 'pin';
    }
    if (action === 'remove') {
      this.channelPosts[channel] = (this.channelPosts[channel] ?? []).filter((p) => p.id !== Number(cmd.post));
    }
    if ((action === 'grant' || action === 'revoke') && typeof cmd.target === 'string' && typeof cmd.role === 'string') {
      const targetId = cmd.target;
      const role = cmd.role.toLowerCase();
      const existing = this.staffRolesByAccount[targetId] ?? [];
      if (action === 'grant' && !existing.includes(role)) {
        this.staffRolesByAccount[targetId] = [...existing, role];
      } else if (action === 'revoke') {
        this.staffRolesByAccount[targetId] = existing.filter((r) => r !== role);
      }
      const nextPrimary = ['admin', 'moderator', 'developer'].find((r) =>
        (this.staffRolesByAccount[targetId] ?? []).includes(r),
      );
      this.members = this.members.map((m) =>
        m.account_id === targetId ? { ...m, role: nextPrimary || 'online' } : m,
      );
    }

    return {
      channel,
      roles: ['admin', 'moderator', 'developer', 'member'],
      channels: this.channels.map((c) => ({ ...c })),
      game_unreads: { ...this.gameUnreads },
      posts: [...(this.channelPosts[channel] ?? [])],
      announcements: [
        {
          key: 'ann-v038',
          revision: 1,
          title: 'OpenPak Community Desktop & Web Preview',
          body: 'Native desktop builds for Linux, macOS, and Windows now share one fast React frontend with real-time rooms, OpenVerse communities, and Find players.',
          date: new Date(Date.now() - 3 * 3600000).toISOString(),
          source: 'Pakka Editorial',
        },
        {
          key: 'ann-cup48',
          revision: 2,
          title: 'Weekend Cup #48 — Mario Kart 8 Deluxe & Wii U',
          body: 'Join the live tournament room via Find players or open the Calendar to copy the room code and set a reminder.',
          date: new Date(Date.now() - 26 * 3600000).toISOString(),
          source: 'OpenKart',
        },
      ],
      events: this.buildEvents(),
      offline: [],
      welcome: this.welcomeVisible,
      notices: [],
      appeals: [
        {
          id: 91,
          post: 202,
          author: 'guest_racer',
          reason: 'Automated spam filter false positive on room code',
          status: 'pending',
          created: new Date(Date.now() - 50 * 60000).toISOString(),
        },
      ],
      audit: [
        {
          at: new Date(Date.now() - 120 * 60000).toISOString(),
          actor: '@tobagin',
          action: 'allow_role',
          detail: 'Granted developer view & send on #dev-core',
        },
      ],
    };
  }

  override async getNews() {
    return {
      items: [
        {
          key: 'news-eshop-1',
          title: 'eShop Catalogue Update — December Homebrew Releases',
          body: 'Added updated Wii U and 3DS homebrew releases with verified checksums. Browse listings directly from OpenPak.',
          date: new Date(Date.now() - 48 * 3600000).toISOString(),
        },
      ],
      rules: {
        title: 'OpenPak Community Rules',
        body: '1. Treat every player with respect across all consoles and languages.\n2. Keep bug reports reproducible and share account details only in private support tickets.\n3. Never share pirated ROMs, keys, or console certificates.\n4. Respect spoiler tags in OpenVerse game communities.\n5. Pakka moderates public rooms automatically; every automated action can be appealed to human moderators.',
        date: new Date(Date.now() - 7 * 86400000).toISOString(),
      },
    };
  }

  override async getMentions() {
    return { mentions: [...this.mentions], more: false };
  }

  override async markMentionsRead(posts: string[]) {
    for (const m of this.mentions) {
      if (posts.includes(m.post)) m.seen = true;
    }
    return { ok: true };
  }

  override async getLobbies(): Promise<FindPlayersSnapshot> {
    return {
      online: 142,
      networks: {
        switch: 74,
        wiiu: 29,
        '3ds': 18,
        ps3: 12,
        wii: 9,
      },
      playing: [
        { title: 'Mario Kart 8 Deluxe', console: 'Switch', network: 'switch', players: 34 },
        { title: 'Splatoon 3', console: 'Switch', network: 'switch', players: 22 },
        { title: 'Super Smash Bros. Ultimate', console: 'Switch', network: 'switch', players: 18 },
        { title: 'Mario Kart 8', console: 'Wii U', network: 'wiiu', players: 19 },
        { title: 'Splatoon', console: 'Wii U', network: 'wiiu', players: 10 },
      ],
      games: [
        {
          title: 'Mario Kart 8 Deluxe',
          available: true,
          rooms: [
            { capacity: 8, players: ['self', 'acc-marta', '', '', '', ''] },
            { private: true, capacity: 8, players: ['acc-marta', '', '', ''] },
          ],
        },
        {
          title: 'Splatoon 3',
          available: true,
          rooms: [{ capacity: 8, players: ['acc-kenji', '', '', '', ''] }],
        },
        {
          title: 'Super Smash Bros. Ultimate',
          available: true,
          rooms: [{ capacity: 4, players: ['acc-lucas', '', ''] }],
        },
      ],
    };
  }

  override async getCatalogue(): Promise<{ items: CatalogueGame[] }> {
    return { items: [...this.catalogue] };
  }

  override async getGameReports(vote?: { game: number; client: string; os: string; works: boolean }) {
    if (vote) {
      const target = this.gameReports.find(
        (r) => r.game === vote.game && r.client === vote.client && r.os === vote.os,
      );
      if (target) {
        if (target.mine === 'works') target.works = Math.max(0, target.works - 1);
        if (target.mine === 'broken') target.broken = Math.max(0, target.broken - 1);
        if (vote.works) {
          target.works += 1;
          target.mine = 'works';
        } else {
          target.broken += 1;
          target.mine = 'broken';
        }
      }
    }
    return { options: this.gameReports.map((r) => ({ ...r })) };
  }

  override async getNetworkStatus(): Promise<NetworkStatusData> {
    const now = new Date().toISOString();
    return {
      Headline: 'All core networks operational',
      Generated: now,
      Total: 24,
      Down: 0,
      Networks: [
        {
          ID: 'core',
          Title: 'OpenPak Core',
          State: 'up',
          Label: 'Operational',
          Up: 6,
          Total: 6,
          Cats: [
            {
              Title: 'Services',
              Rows: [
                { Name: 'Account & 2FA', Up: true, Checked: now, Latency: '18 ms' },
                { Name: 'Chat & Live Gateway', Up: true, Checked: now, Latency: '21 ms' },
                { Name: 'OpenVerse', Up: true, Checked: now, Latency: '29 ms' },
                { Name: 'Pakka Service', Up: true, Checked: now, Latency: '24 ms' },
                { Name: 'Voice & TURN Relay', Up: true, Checked: now, Latency: '15 ms' },
                { Name: 'Cloud Saves', Up: true, Checked: now, Latency: '31 ms' },
              ],
            },
          ],
        },
        {
          ID: 'switch',
          Title: 'Nintendo Switch',
          State: 'up',
          Label: 'Operational',
          Up: 5,
          Total: 5,
          Cats: [
            {
              Title: 'Infrastructure',
              Rows: [
                { Name: 'nx-baas Auth', Up: true, Checked: now, Latency: '22 ms' },
                { Name: 'Switch NEX Matchmaking', Up: true, Checked: now, Latency: '19 ms' },
                { Name: 'NPLN Gateway', Up: true, Checked: now, Latency: '26 ms' },
                { Name: 'nx-penne Push', Up: true, Checked: now, Latency: '14 ms' },
                { Name: 'nx-shop', Up: true, Checked: now, Latency: '35 ms' },
              ],
            },
          ],
        },
        {
          ID: 'wiiu-3ds',
          Title: 'Wii U & 3DS',
          State: 'up',
          Label: 'Operational',
          Up: 4,
          Total: 4,
          Cats: [
            {
              Title: 'Infrastructure',
              Rows: [
                { Name: 'nn-account', Up: true, Checked: now, Latency: '24 ms' },
                { Name: 'nn-friends', Up: true, Checked: now, Latency: '20 ms' },
                { Name: 'NEX Game Servers', Up: true, Checked: now, Latency: '23 ms' },
                { Name: 'nn-nncs NAT Check', Up: true, Checked: now, Latency: '16 ms' },
              ],
            },
          ],
        },
      ],
    };
  }

  private sharedHistory = new Map<string, CommunityDM[]>();

  override async communityThreads() {
    const conversations = Array.from(this.sharedHistory, ([peer, rows]) => ({
      peer,
      last: rows[0].id,
      unread: false,
    }));
    return { conversations };
  }

  override async communityHistory(peer: string, before?: string) {
    const rows = this.sharedHistory.get(peer) ?? [];
    const start = before ? rows.findIndex((m) => m.id === before) + 1 : 0;
    return { messages: rows.slice(start, start + 30) };
  }

  override async sendCommunityDM(peer: string, body: string, _nonce: string) {
    const message = {
      id: String(++this.nextDmId),
      body,
      timestamp: new Date().toISOString(),
      mine: true,
      attachment: false,
    };
    this.sharedHistory.set(peer, [message, ...(this.sharedHistory.get(peer) ?? [])]);
    return { message };
  }

  override async readCommunityDM(_peer: string, _through: string) {
    // All shared demo messages originate on this device.
    return {};
  }

  override async getDmConversations(): Promise<{ conversations: DmConversation[] }> {
    const conversations: DmConversation[] = Object.entries(this.dms).map(([peer, msgs]) => {
      const friend = this.friends.find((f) => f.account_id === peer);
      const unread = msgs.filter((m) => m.from_account === peer && m.unread).length;
      return {
        peer,
        handle: friend?.handle,
        display_name: friend?.display_name,
        unread,
        newest: msgs[msgs.length - 1],
      };
    });
    return { conversations };
  }

  override async getDmMessages(peer: string) {
    return { messages: [...(this.dms[peer] ?? [])] };
  }

  override async sendDm(peer: string, payload: { body: string; reply_to?: number; filename?: string }) {
    const list = (this.dms[peer] ||= []);
    const msg: DirectMessage = {
      id: ++this.nextDmId,
      from_account: this.account.account_id,
      body: payload.body,
      sent_at_unix: Math.floor(Date.now() / 1000),
      reply_to: payload.reply_to,
      filename: payload.filename,
    };
    list.push(msg);
    return { message: msg };
  }

  override async mutateDm(
    peer: string,
    messageId: number,
    action: 'edit' | 'delete' | 'pin' | 'unpin' | 'react_add' | 'react_remove',
    value = '',
  ) {
    const msg = (this.dms[peer] ?? []).find((m) => m.id === messageId);
    if (!msg) throw new Error('Message not found');
    if (action === 'edit') {
      msg.body = value;
      msg.edited = true;
    } else if (action === 'delete') {
      msg.deleted = true;
      msg.body = '';
    } else if (action === 'pin') msg.pinned = true;
    else if (action === 'unpin') msg.pinned = false;
    else if (action === 'react_add') {
      msg.sender_reactions = Array.from(new Set([...(msg.sender_reactions ?? []), value]));
    } else if (action === 'react_remove') {
      msg.sender_reactions = (msg.sender_reactions ?? []).filter((e) => e !== value);
    }
    return { message: { ...msg } };
  }

  override async markDmRead(peer: string, through: number) {
    for (const m of this.dms[peer] ?? []) {
      if (m.id <= through) m.unread = false;
    }
  }

  override async sendTyping(_peer: string) {
    return undefined;
  }

  override async chatGroups<T = any>(cmd: Record<string, unknown>): Promise<T> {
    const action = String(cmd.action || 'list');
    const room = String(cmd.room || '');
    if (action === 'list') return { groups: this.groups.map((g) => ({ ...g })) } as T;
    if (action === 'create') {
      const id = `grp-${Date.now()}`;
      const title = String(cmd.title || 'New Group');
      const invite = Array.isArray(cmd.invite) ? cmd.invite.map(String) : [];
      this.groups.unshift({ id, title, owner: this.account.account_id, mine: true, joined: true, muted: false, unread: 0 });
      this.groupMessages[id] = {
        owner: this.account.account_id,
        title,
        members: [this.account.account_id],
        pending: invite,
        messages: [],
      };
      return { id } as T;
    }
    if (action === 'history') {
      const h = this.groupMessages[room] ?? { owner: this.account.account_id, title: 'Group', members: [], pending: [], messages: [] };
      let msgs = [...h.messages];
      if (cmd.pins) msgs = msgs.filter((m) => m.pinned);
      if (typeof cmd.query === 'string' && cmd.query.trim()) {
        const q = cmd.query.trim().toLowerCase();
        msgs = msgs.filter((m) => m.body.toLowerCase().includes(q));
      }
      return { ...h, messages: msgs } as T;
    }
    if (action === 'send') {
      const h = this.groupMessages[room];
      if (h) {
        const msg = {
          id: ++this.nextGroupMsgId,
          author: this.account.account_id,
          handle: this.account.handle,
          body: String(cmd.body || ''),
          at: new Date().toISOString(),
          reply_to: Number(cmd.reply_to || 0) || undefined,
          filename: typeof cmd.filename === 'string' ? cmd.filename : undefined,
        };
        h.messages.push(msg);
      }
      return { ok: true } as T;
    }
    if (action === 'read') {
      const g = this.groups.find((x) => x.id === room);
      if (g) g.unread = 0;
      return { ok: true } as T;
    }
    if (action === 'mute') {
      const g = this.groups.find((x) => x.id === room);
      if (g) g.muted = Boolean(cmd.muted);
      return { ok: true } as T;
    }
    if (action === 'rename') {
      const title = String(cmd.title || '').trim();
      const g = this.groups.find((x) => x.id === room);
      if (g && title) g.title = title;
      if (this.groupMessages[room] && title) this.groupMessages[room].title = title;
      return { ok: true } as T;
    }
    if (action === 'leave' || action === 'close') {
      this.groups = this.groups.filter((x) => x.id !== room);
      return { ok: true } as T;
    }
    return { ok: true } as T;
  }

  override async verse(cmd: Record<string, unknown>) {
    const key = cmd.game ? `game:${cmd.game}` : `channel:${cmd.channel}`;
    const action = String(cmd.action || 'fresh');
    if ((action === 'fresh' || action === 'popular' || action === 'thread') && Number(cmd.page || 1) <= 1) {
      if (cmd.game) {
        delete this.gameUnreads[String(cmd.game)];
      }
      if (cmd.channel) {
        const ch = this.channels.find((c) => c.name === String(cmd.channel));
        if (ch) {
          ch.unread = false;
          ch.unread_count = 0;
        }
      }
    }
    if (!this.verseFeeds[key]) {
      const game = this.catalogue.find((g) => g.id === Number(cmd.game));
      this.verseFeeds[key] = {
        name: game?.name || String(cmd.channel || 'OpenVerse'),
        writable: true,
        canReact: true,
        canReactEmoji: true,
        posts: [
          {
            id: `vp-seed-${key}`,
            author: 'Pakka',
            official: true,
            created: new Date(Date.now() - 7200000).toISOString(),
            body: `Official OpenVerse discussion feed for ${game?.name || cmd.channel}.`,
            yeahs: 6,
            yeahed: false,
            reactions: { '🎮': 2 },
            myReactions: {},
            replies: 0,
          },
        ],
      };
    }
    const feed = this.verseFeeds[key];
    if (action === 'post' || action === 'reply') {
      feed.posts.unshift({
        id: `vp-${Date.now()}`,
        author: this.account.handle,
        created: new Date().toISOString(),
        body: String(cmd.body || ''),
        spoiler: Boolean(cmd.spoiler),
        yeahs: 0,
        yeahed: false,
        reactions: {},
        myReactions: {},
        replies: 0,
        canDelete: true,
      });
    } else if (action === 'yeah' || action === 'unyeah') {
      const p = feed.posts.find((x) => x.id === String(cmd.post));
      if (p) {
        p.yeahed = action === 'yeah';
        p.yeahs = Math.max(0, p.yeahs + (action === 'yeah' ? 1 : -1));
      }
    } else if (action === 'react' || action === 'unreact') {
      const p = feed.posts.find((x) => x.id === String(cmd.post));
      const emoji = String(cmd.emoji || '');
      if (p && emoji) {
        p.reactions ||= {};
        p.myReactions ||= {};
        if (action === 'react') {
          p.reactions[emoji] = (p.reactions[emoji] ?? 0) + 1;
          p.myReactions[emoji] = true;
        } else {
          p.reactions[emoji] = Math.max(0, (p.reactions[emoji] ?? 1) - 1);
          if (p.reactions[emoji] === 0) delete p.reactions[emoji];
          delete p.myReactions[emoji];
        }
      }
    } else if (action === 'delete') {
      feed.posts = feed.posts.filter((x) => x.id !== String(cmd.post));
      return { deleted: String(cmd.post) };
    } else if (action === 'report') {
      return { reported: String(cmd.post) };
    } else if (action === 'profile') {
      const p = feed.posts.find((x) => x.id === String(cmd.post));
      return { handle: p?.author || 'member', relationship: 'none', recent: [] };
    }
    return { ...feed, posts: feed.posts.map((p) => ({ ...p })) };
  }

  override async getCurrentGameVoice() {
    return {
      room: { code: 'NX8912', kind: 'game', title: 'Mario Kart 8 Deluxe (Switch Gathering)', max_members: 8, count: 2 },
      max_members: 8,
    };
  }

  override async getPublicVoiceRooms() {
    return { rooms: [...this.publicVoiceRooms] };
  }

  override async createVoiceRoom(listed = false) {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const room: VoiceRoom = {
      code,
      kind: listed ? 'public' : 'private',
      title: listed ? 'Community Voice Room' : 'Private Code Room',
      max_members: 8,
      count: 1,
      capacity: 8,
    };
    if (listed) this.publicVoiceRooms.unshift(room);
    return { room };
  }

  override async getCallHistory() {
    return { calls: [...this.callHistory] };
  }

  override async clearCallHistory() {
    this.callHistory = [];
    return { cleared: true };
  }

  override async getPlayerTickets() {
    return { tickets: [...this.playerTickets], categories: ['Setup', 'Connection', 'Account', 'Bug report'], attachments: true };
  }

  override async getPlayerTicket(id: number) {
    const found = this.playerTickets.find((t) => t.id === id);
    if (!found) throw new Error('Ticket not found');
    return { ...found };
  }

  override async suggestTicket() {
    return {answer: '', guide: ''};
  }

  override async createPlayerTicket(payload: { subject: string; category: string; message: string }) {
    const t: PlayerTicket = {
      id: ++this.nextTicketId,
      subject: payload.subject,
      category: payload.category,
      status: 'open',
      updated_at: new Date().toISOString(),
      thread: [{ id: 1, from: 'player', body: payload.message, created_at: new Date().toISOString() }],
    };
    this.playerTickets.unshift(t);
    return t;
  }

  override async replyPlayerTicket(id: number, message: string) {
    const found = this.playerTickets.find((t) => t.id === id);
    if (found) {
      found.status = 'open';
      found.thread ||= [];
      found.thread.push({ id: found.thread.length + 1, from: 'player', body: message, created_at: new Date().toISOString() });
      found.updated_at = new Date().toISOString();
    }
    return { ok: true };
  }

  override async searchGifs(query = '', _page = 1): Promise<GifSearchResponse> {
    const q = query.trim().toLowerCase();
    const demo: GifItem[] = [
      { id: 'demo-wave', title: 'Pakka Wave', preview_url: './stickers/pakka-wave.png', gif_url: './stickers/pakka-wave.png', width: 256, height: 256, size: 68000 },
      { id: 'demo-hype', title: 'Pakka Hype', preview_url: './stickers/pakka-hype.png', gif_url: './stickers/pakka-hype.png', width: 256, height: 256, size: 66000 },
      { id: 'demo-gg', title: 'Pakka GG', preview_url: './stickers/pakka-gg.png', gif_url: './stickers/pakka-gg.png', width: 256, height: 256, size: 73000 },
      { id: 'demo-race', title: 'Pakka Race', preview_url: './stickers/pakka-race.png', gif_url: './stickers/pakka-race.png', width: 256, height: 256, size: 70000 },
    ];
    const items = q ? demo.filter((i) => i.title.toLowerCase().includes(q)) : demo;
    return { configured: true, items, next_page: 0 };
  }

  override async fetchGifAsFile(item: GifItem): Promise<File> {
    // Valid 1x1 transparent GIF bytes for demo mode
    const tinyGif = new Uint8Array([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
      0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00,
      0x00, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02,
      0x44, 0x01, 0x00, 0x3b,
    ]);
    const safeSlug = (item.id || 'demo').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48);
    return new File([tinyGif], `gif-${safeSlug}.gif`, { type: 'image/gif' });
  }

  override async fetchAuthorizedBlob(pathOrUrl: string): Promise<{ blob: Blob; contentType: string }> {
    if (/\/attachments\/1(?:\?|$)/.test(pathOrUrl) && /\/staff\/tickets\/1041\//.test(pathOrUrl)) {
      const tinyGif = new Uint8Array([
        0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
        0x14, 0xb8, 0xa6, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00,
        0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
      ]);
      return { blob: new Blob([tinyGif], { type: 'image/gif' }), contentType: 'image/gif' };
    }
    const text = `[mock] Attachment content for ${pathOrUrl}\nNAT check: symmetric CGNAT detected\nRelay path: ok\n`;
    return { blob: new Blob([text], { type: 'text/plain' }), contentType: 'text/plain' };
  }

  override async staffTickets<T = any>(cmd: {
    action: 'list' | 'view' | 'reply' | 'personal_reply' | 'note' | 'close' | 'reopen' | 'draft' | 't3' | 't3_status';
    status?: string;
    id?: number;
    message?: string;
    note?: string;
  }): Promise<T> {
    if (cmd.action === 'list') {
      const list: StaffTicketSummary[] = Object.values(this.staffTicketMap)
        .map((d) => d.ticket)
        .filter((t) => !cmd.status || t.status === cmd.status);
      return { tickets: list } as T;
    }
    const detail = cmd.id ? this.staffTicketMap[cmd.id] : undefined;
    if (!detail) throw new Error('Ticket not found');
    if (cmd.action === 'view') return { ...detail, ticket: { ...detail.ticket }, messages: [...detail.messages] } as T;
    if (cmd.action === 'reply' || cmd.action === 'personal_reply' || cmd.action === 'note') {
      detail.messages.push({
        id: detail.messages.length + 1,
        from: 'staff',
        internal: cmd.action === 'note',
        sender: cmd.action === 'personal_reply' ? '@demo' : 'Pakka',
        body: String(cmd.message || ''),
        created_at: new Date().toISOString(),
      });
      detail.ticket.updated_at = new Date().toISOString();
      return { ok: true } as T;
    }
    if (cmd.action === 'close') detail.ticket.status = 'closed';
    if (cmd.action === 'reopen') detail.ticket.status = 'open';
    if (cmd.action === 'draft') {
      return {
        result:
          'Hi! Based on error 118-0516, your Wii U is likely behind symmetric NAT. Please check our Wii U NAT troubleshooting guide and confirm if UPnP or DMZ is enabled for your console.',
      } as T;
    }
    if (cmd.action === 't3_status') {
      const t3 = detail.ticket.t3;
      if (t3?.opened) {
        return {
          opened: true,
          status: 'opened',
          report_id: t3.report_id,
          t3_thread_id: t3.thread_id,
          t3_thread_url: t3.thread_url,
          t3_delivery_id: t3.delivery_id,
        } as T;
      }
      return { opened: false, status: 'none' } as T;
    }
    if (cmd.action === 't3') {
      const existing = detail.ticket.t3;
      const reportId = existing?.report_id || `bug-ticket-${detail.ticket.id}`;
      const threadId = existing?.thread_id || `t3-ticket-${detail.ticket.id}`;
      const threadUrl = existing?.thread_url || `t3code://threads/${threadId}`;
      const isFollowup = Boolean(existing?.opened);
      detail.ticket.t3 = {
        opened: true,
        report_id: reportId,
        thread_id: threadId,
        thread_url: threadUrl,
        delivery_id: `del-${detail.ticket.id}`,
      };
      return {
        result: isFollowup
          ? `Sent follow-up to T3 Code thread for ticket #${detail.ticket.id} (${reportId}).`
          : `Opened a new T3 Code thread for ticket #${detail.ticket.id} (${reportId}).`,
        status: isFollowup ? 'followup' : 'opened',
        report_id: reportId,
        t3_thread_id: threadId,
        t3_thread_url: threadUrl,
        t3_delivery_id: `del-${detail.ticket.id}`,
      } as T;
    }
    return { ok: true } as T;
  }

  override async getStaffLogs(): Promise<{ events: StaffLogEvent[]; unavailable?: string[] }> {
    return {
      events: [
        {
          at: new Date(Date.now() - 4 * 60000).toISOString(),
          kind: 'rewards',
          message: '@marta spent 150 pts on Tabby Icon',
          details: {
            category: 'Points Spent',
            action: 'rewards.spend.redeem',
            source: 'rewards',
            actor: '@marta',
            subject: '@marta',
            account_id: 'acct-marta',
            delta: -150,
            fields: [
              { label: 'Points Change', value: '-150 pts', mono: true },
              { label: 'Current Balance', value: '420 pts', mono: true },
              { label: 'Transaction', value: 'spend' },
              { label: 'Source', value: 'Shop redemption' },
              { label: 'Item / Mission', value: 'Tabby Icon' },
              { label: 'Reference', value: 'icon-tabby', mono: true },
              { label: 'Wallet Status', value: 'Active' },
              { label: 'Ledger ID', value: '#4821', mono: true },
            ],
            hint: 'Check Owned Items / Equipped slots on the player card if the user reports a missing item or theme.',
          },
        },
        {
          at: new Date(Date.now() - 8 * 60000).toISOString(),
          kind: 'rewards',
          message: '@kenji earned +25 pts (Mission claim · First Online Match)',
          details: {
            category: 'Points Earned',
            action: 'rewards.earn.mission',
            source: 'rewards',
            actor: '@kenji',
            subject: '@kenji',
            account_id: 'acct-kenji',
            delta: 25,
            fields: [
              { label: 'Points Change', value: '+25 pts', mono: true },
              { label: 'Current Balance', value: '295 pts', mono: true },
              { label: 'Transaction', value: 'earn' },
              { label: 'Source', value: 'Mission claim' },
              { label: 'Item / Mission', value: 'First Online Match' },
              { label: 'Reference', value: 'first-online:once', mono: true },
              { label: 'Wallet Status', value: 'Active' },
              { label: 'Ledger ID', value: '#4820', mono: true },
            ],
            hint: 'Points are credited idempotently per event. If a user expected more points, check daily caps or whether rewards are paused/frozen on their player card.',
          },
        },
        {
          at: new Date(Date.now() - 14 * 60000).toISOString(),
          kind: 'service',
          message: 'nx-baas health check recovered in 14 ms',
          details: {
            category: 'Service Operation',
            action: 'service.restart',
            source: 'admin_audit',
            subject: 'nx-baas',
            fields: [
              { label: 'Service', value: 'nx-baas', mono: true },
              { label: 'Operation', value: 'restart' },
              { label: 'Outcome', value: 'Succeeded' },
            ],
            hint: 'Check Admin -> Services or Admin -> Service Logs if the unit failed to restart cleanly.',
          },
        },
        {
          at: new Date(Date.now() - 24 * 60000).toISOString(),
          kind: 'moderation',
          message: 'Post removed in #general',
          details: {
            category: 'Channel Moderation',
            action: 'moderation.remove',
            source: 'chat',
            actor: '@tobagin',
            subject: '@sora',
            account_id: 'acct-sora',
            fields: [
              { label: 'Channel', value: '#general', mono: true },
              { label: 'Action', value: 'Post removed' },
              { label: 'Post ID', value: '#9142', mono: true },
            ],
            hint: 'Open Staff -> Roles & Permissions channel audit or the channel moderation queue for full context.',
          },
        },
        {
          at: new Date(Date.now() - 52 * 60000).toISOString(),
          kind: 'account',
          message: '@marta failed to link Wii/DS console (unknown or expired code)',
          details: {
            category: 'Console Link',
            action: 'account.link.wfc.failed',
            source: 'website',
            actor: '@marta',
            subject: '@marta',
            account_id: 'acct-marta',
            fields: [
              { label: 'Namespace', value: 'wfc', mono: true },
              { label: 'Reason', value: 'unknown_or_expired_code', mono: true },
            ],
            hint: 'WFC pairing codes expire quickly; conflicts mean the console is already linked to another account or the account hit its console limit.',
          },
        },
        {
          at: new Date(Date.now() - 95 * 60000).toISOString(),
          kind: 'error',
          message: 'Harbor crash report (E-VK-LOST) · 0100152000022000',
          details: {
            category: 'Crash Report',
            action: 'crash.reported',
            source: 'crashes',
            subject: '@kenji',
            account_id: 'acct-kenji',
            fields: [
              { label: 'Crash ID', value: '#312', mono: true },
              { label: 'Source', value: 'Harbor' },
              { label: 'Status', value: 'Open' },
              { label: 'Version', value: '0.9.4', mono: true },
              { label: 'OS', value: 'linux' },
              { label: 'Title ID', value: '0100152000022000', mono: true },
              { label: 'Error Code', value: 'E-VK-LOST', mono: true },
            ],
            hint: 'Group matching signatures in Admin -> Crashes to see affected versions and frequency.',
          },
        },
      ],
      unavailable: [],
    };
  }

  private demoInvitations: GameInvitation[] = [
    {
      invitation_id: 'inv-mk8-1',
      from: 'marta',
      title_id: '0100152000022000',
      namespace: 'switch',
      expires_at: new Date(Date.now() + 25 * 60000).toISOString(),
    },
  ];

  private demoSaves: CloudSaveGame[] = [
    {
      platform: 'switch',
      title_id: '0100152000022000',
      name: 'Mario Kart 8 Deluxe',
      icon: '/titles/icon/0100152000022000',
      versions: [
        {
          id: 501,
          number: 4,
          size: 2457600,
          console: 'Harbor',
          backend: 'gdrive',
          parts: 1,
          created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
        },
        {
          id: 500,
          number: 3,
          size: 2412000,
          console: 'Switch',
          backend: 'gdrive',
          parts: 1,
          created_at: new Date(Date.now() - 36 * 3600000).toISOString(),
        },
      ],
    },
    {
      platform: 'switch',
      title_id: '0100C2500FC20000',
      name: 'Splatoon 3',
      icon: '/titles/icon/0100C2500FC20000',
      versions: [
        {
          id: 502,
          number: 2,
          size: 5120000,
          console: 'Switch',
          backend: 'gdrive',
          parts: 1,
          created_at: new Date(Date.now() - 18 * 3600000).toISOString(),
        },
      ],
    },
  ];

  private demoStorage: SaveStorageStatus = {
    connected: true,
    kind: 'gdrive',
    account: 'tobagin@openpak.test',
    move_state: 'idle',
    usage: { allowance_used: 7577600, allowance: 26214400, total: 7577600 },
  };

  private demoRewards: RewardsSnapshot = {
    balance: 1450,
    today_points: 180,
    today_cap: 300,
    today_percent: 60,
    play_time: '2 h 15 min',
    owned: 4,
    ready: 1,
    affordable: 2,
    slots: [
      { kind: 'badge', label: 'Badge', id: 'bdg-pioneer', name: 'OpenPak Pioneer', img: '' },
      { kind: 'theme', label: 'Theme', id: 'thm-teal', name: 'Deep Teal', img: '' },
    ],
    ready_tiles: [
      {
        key: 'daily-race',
        name: 'Daily Track Warmup',
        label: 'Play 3 online matches',
        description: 'Complete 3 online races or matches on any supported console.',
        img: '',
        state: 'ready',
        percent: 100,
        progress: '3 / 3',
        reward: '+120 pts',
        claim_text: 'Claim 120 pts',
        mission_id: 'daily-race',
        period: '2026-12-16',
      },
    ],
    tiles: [
      {
        key: 'weekly-coop',
        name: 'Team Player',
        label: 'Play with friends',
        description: 'Join 5 multiplayer rooms alongside friends.',
        img: '',
        state: 'progress',
        percent: 60,
        progress: '3 / 5',
        reward: '+250 pts',
        claim_text: '',
        mission_id: 'weekly-coop',
        period: '2026-W51',
      },
    ],
    done: [],
    ledger: [
      { img: '', title: 'Online play session', sub: 'Mario Kart 8 Deluxe · 45 min', delta: 90, points: '+90' },
      { img: '', title: 'Mission claimed', sub: 'First Login Streak', delta: 150, points: '+150' },
    ],
    shop: [
      {
        kind: 'badge',
        label: 'Profile Badges',
        items: [
          {
            id: 'bdg-turbo',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'Turbo Drift',
            description: 'Earned or redeemed by Mario Kart racers.',
            img: '',
            price: 600,
            need: 0,
            after: 850,
            affordable: true,
            owned: false,
            equipped: false,
          },
          {
            id: 'bdg-pioneer',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'OpenPak Pioneer',
            description: 'Early community tester emblem.',
            img: '',
            price: 400,
            need: 0,
            after: 1050,
            affordable: true,
            owned: true,
            equipped: true,
          },
        ],
      },
      {
        kind: 'profile_icon',
        label: 'Profile Icons',
        items: [
          {
            id: 'ico-pak-pixel',
            kind: 'profile_icon',
            kind_label: 'Profile icon',
            name: 'Pixel Pak',
            description: 'Retro pixel Pak mascot icon for your community profile.',
            img: '/account/rewards/preview/ico-pak-pixel',
            price: 300,
            need: 0,
            after: 1150,
            affordable: true,
            owned: true,
            equipped: false,
          },
          {
            id: 'ico-star-pilot',
            kind: 'profile_icon',
            kind_label: 'Profile icon',
            name: 'Star Pilot',
            description: 'Celestial racer emblem for your community avatar.',
            img: '/account/rewards/preview/ico-star-pilot',
            price: 450,
            need: 0,
            after: 1000,
            affordable: true,
            owned: true,
            equipped: false,
          },
          {
            id: 'ico-crown',
            kind: 'profile_icon',
            kind_label: 'Profile icon',
            name: 'Weekend Cup Crown',
            description: 'Gold trophy icon unlocked from the Rewards Shop.',
            img: '/account/rewards/preview/ico-crown',
            price: 600,
            need: 0,
            after: 850,
            affordable: true,
            owned: false,
            equipped: false,
          },
        ],
      },
    ],
    upcoming: [],
    mine: [
      {
        kind: 'badge',
        label: 'Profile Badges',
        items: [
          {
            id: 'bdg-pioneer',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'OpenPak Pioneer',
            description: 'Early community tester emblem.',
            img: '',
            owned: true,
            equipped: true,
          },
        ],
      },
      {
        kind: 'profile_icon',
        label: 'Profile Icons',
        items: [
          {
            id: 'ico-pak-pixel',
            kind: 'profile_icon',
            kind_label: 'Profile icon',
            name: 'Pixel Pak',
            description: 'Retro pixel Pak mascot icon for your community profile.',
            img: '/account/rewards/preview/ico-pak-pixel',
            owned: true,
            equipped: false,
          },
          {
            id: 'ico-star-pilot',
            kind: 'profile_icon',
            kind_label: 'Profile icon',
            name: 'Star Pilot',
            description: 'Celestial racer emblem for your community avatar.',
            img: '/account/rewards/preview/ico-star-pilot',
            owned: true,
            equipped: false,
          },
        ],
      },
    ],
  };

  override async voteRequest(id: number): Promise<{ id: number; votes: number; voted: boolean }> {
    const g = this.catalogue.find((x) => x.id === id);
    if (!g) throw new Error('Unknown title');
    g.voted = !g.voted;
    g.votes = Math.max(0, (g.votes ?? 0) + (g.voted ? 1 : -1));
    return { id, votes: g.votes, voted: g.voted };
  }

  override async getInvitations(): Promise<{ invitations: GameInvitation[] }> {
    return { invitations: [...this.demoInvitations] };
  }

  override async declineInvitation(invitationId: string): Promise<{ declined: boolean }> {
    this.demoInvitations = this.demoInvitations.filter((i) => i.invitation_id !== invitationId);
    return { declined: true };
  }

  override async getSaves(): Promise<{ saves: CloudSaveGame[]; usage: SaveUsage }> {
    return { saves: this.demoSaves.map((s) => ({ ...s, versions: [...s.versions] })), usage: { ...this.demoStorage.usage } };
  }

  override async downloadSaveVersion(): Promise<Blob> {
    return new Blob([new Uint8Array([79, 80, 75, 83])], { type: 'application/octet-stream' });
  }

  override async restoreSaveVersion(): Promise<void> {}

  override async deleteSaveVersion(id: number): Promise<void> {
    this.demoSaves = this.demoSaves
      .map((s) => ({ ...s, versions: s.versions.filter((v) => v.id !== id) }))
      .filter((s) => s.versions.length > 0);
  }

  override async deleteSaveTitle(platform: string, titleId: string): Promise<{ deleted: number }> {
    const before = this.demoSaves.find((s) => s.platform === platform && s.title_id === titleId)?.versions.length ?? 0;
    this.demoSaves = this.demoSaves.filter((s) => !(s.platform === platform && s.title_id === titleId));
    return { deleted: before };
  }

  override async getSavesStorage(): Promise<SaveStorageStatus> {
    return { ...this.demoStorage };
  }

  override async getSavesStorageKinds(): Promise<Record<string, boolean>> {
    return { gdrive: true, onedrive: true, dropbox: true, pcloud: true, nextcloud: true, webdav: true, s3: true };
  }

  override async getSavesStorageOAuthUrl(provider: string): Promise<{ url: string }> {
    return { url: `https://openpak.org/account/saves?connect=${encodeURIComponent(provider)}` };
  }

  override async disconnectSavesStorage(): Promise<void> {
    this.demoStorage = { ...this.demoStorage, connected: false, kind: '', account: '' };
  }

  override async moveSavesStorage(): Promise<{ move_state: string }> {
    this.demoStorage = { ...this.demoStorage, move_state: 'moving' };
    return { move_state: 'moving' };
  }

  override async getRewards(): Promise<RewardsSnapshot> {
    return cloneValue(this.demoRewards);
  }

  override async claimReward(mission: string): Promise<{ points: number }> {
    const idx = this.demoRewards.ready_tiles.findIndex((t) => t.mission_id === mission);
    if (idx >= 0) {
      const [claimed] = this.demoRewards.ready_tiles.splice(idx, 1);
      this.demoRewards.done.push({ ...claimed, state: 'done' });
      this.demoRewards.balance += 120;
      this.demoRewards.ready = this.demoRewards.ready_tiles.length;
    }
    return { points: 120 };
  }

  override async redeemReward(item: string): Promise<void> {
    for (const grp of this.demoRewards.shop) {
      const found = grp.items?.find((i) => i.id === item);
      if (found && !found.owned && typeof found.price === 'number') {
        found.owned = true;
        this.demoRewards.balance = Math.max(0, this.demoRewards.balance - found.price);
        this.demoRewards.owned += 1;
        let mineGrp = this.demoRewards.mine.find((g) => g.kind === found.kind);
        if (!mineGrp) {
          mineGrp = { kind: found.kind, label: grp.label, items: [] };
          this.demoRewards.mine.push(mineGrp);
        }
        mineGrp.items = mineGrp.items ?? [];
        if (!mineGrp.items.some((m) => m.id === found.id)) {
          mineGrp.items.push({ ...found, owned: true, equipped: false });
        }
      }
    }
  }

  override async equipReward(slot: string, item: string): Promise<void> {
    const matched = this.syncEquippedSlot(slot, item);
    if (slot === 'profile_icon') {
      this.setDemoAccountAvatar(
        item ? matched?.img || `/account/rewards/preview/${encodeURIComponent(item)}` : undefined,
      );
    }
  }

  override async getEquippedTheme(): Promise<import('./types').ShopThemeTokens | null> {
    return null;
  }

  override async getShopTheme(_id: string): Promise<import('./types').ShopThemeTokens | null> {
    return null;
  }

  override async saveRewardsSettings(payload: { showcase: boolean; paused: boolean }): Promise<void> {
    this.demoRewards.showcase_public = payload.showcase;
    this.demoRewards.paused = payload.paused;
  }

  override async getPlayActivity(): Promise<PlayActivityData> {
    return {
      total_seconds: 64200,
      sessions: 42,
      titles: [
        {
          network: 'switch',
          title_id: '0100152000022000',
          title: 'Mario Kart 8 Deluxe',
          sessions: 24,
          seconds: 38400,
          last_played: new Date(Date.now() - 2 * 3600000).toISOString(),
        },
        {
          network: 'switch',
          title_id: '0100C2500FC20000',
          title: 'Splatoon 3',
          sessions: 12,
          seconds: 18600,
          last_played: new Date(Date.now() - 26 * 3600000).toISOString(),
        },
        {
          network: 'wiiu',
          title_id: '000500001010EC00',
          title: 'Mario Kart 8',
          sessions: 6,
          seconds: 7200,
          last_played: new Date(Date.now() - 96 * 3600000).toISOString(),
        },
      ],
    };
  }

  override async getAchievements() {
    return { games: [{ name: "Mario Kart 8 Deluxe", network: "switch", title_ids: ["0100152000022000"], items: [
      {name: "First finish", progress: 100, unlocked_at: "2026-03-15T12:00:00Z"},
      {name: "Weekend racer", progress: 60},
    ] }] };
  }

  override async getTrophies(): Promise<CompanionCard> {
    return {
      linked: true,
      heading: 'tobagin_psn',
      stats: [
        { key: 'trophies.total', value: '84', n: 84 },
        { key: 'trophies.platinum', value: '2', n: 2 },
        { key: 'trophies.games', value: '6', n: 6 },
      ],
      rows: [
        { title: 'Demon’s Souls', sub: '14 / 38 trophies', value: '37%', percent: 37 },
        { title: 'WipEout HD', sub: '28 / 38 trophies', value: '74%', percent: 74 },
      ],
    };
  }

  override async getRankedGames(): Promise<{ games: RankedGame[] }> {
    return {
      games: [
        { slug: 'mario-kart-8-deluxe', name: 'Mario Kart 8 Deluxe', console: 'Switch', boards: 2, has_scores: true, board_names: ['VR Overall', 'Time Trials'] },
        { slug: 'splatoon-3', name: 'Splatoon 3', console: 'Switch', boards: 1, has_scores: true, board_names: ['X Power'] },
      ],
    };
  }

  override async getRankings(slug: string, board?: string): Promise<RankingPageData> {
    return {
      boards: [
        { id: 'overall', label: 'Overall Rating', unit: 'pts' },
        { id: 'season', label: 'Season 4', unit: 'pts' },
      ],
      board: board || 'overall',
      label: slug === 'splatoon-3' ? 'X Power' : 'Overall Rating',
      total: 3,
      offset: 0,
      limit: 25,
      entries: [
        { rank: 1, name: '@marta', value: 14820, display: '14,820 VR', region: 'EU' },
        { rank: 2, name: '@tobagin', value: 13950, display: '13,950 VR', region: 'IE', me: true },
        { rank: 3, name: '@nora', value: 12710, display: '12,710 VR', region: 'US' },
      ],
    };
  }

  override async getDiscordLink(): Promise<DiscordLinkStatus> {
    return { configured: true, linked: true, username: 'tobagin' };
  }

  override async unlinkDiscord(): Promise<void> {}

  override async getConsolePassword(): Promise<ConsolePasswordStatus> {
    return { nnid: 'tobagin', mode: 'sync', min: 6, max: 16 };
  }

  override async setConsolePassword(): Promise<ConsolePasswordStatus> {
    return { nnid: 'tobagin', mode: 'custom', min: 6, max: 16 };
  }
}
