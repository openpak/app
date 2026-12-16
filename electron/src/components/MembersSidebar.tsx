import { useMemo } from 'react';
import { Gamepad2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { CommunityMember } from '../api/types';
import { UserAvatar } from './BrandIcons';

type RoleGroupKey = 'admin' | 'moderator' | 'developer' | 'member';

const ROLE_ORDER: Array<{ key: RoleGroupKey; label: string; colorVar: string }> = [
  { key: 'admin', label: 'Admin', colorVar: 'var(--role-admin)' },
  { key: 'moderator', label: 'Moderator', colorVar: 'var(--role-moderator)' },
  { key: 'developer', label: 'Developer', colorVar: 'var(--role-developer)' },
  { key: 'member', label: 'Member', colorVar: 'var(--role-member)' },
];

function normalizeRole(role?: string): RoleGroupKey {
  const lower = (role || '').toLowerCase();
  if (lower === 'admin') return 'admin';
  if (lower === 'moderator' || lower === 'mod') return 'moderator';
  if (lower === 'developer' || lower === 'dev') return 'developer';
  return 'member';
}

export function MembersSidebar() {
  const { members, setProfilePopover } = useApp();

  const grouped = useMemo(() => {
    const buckets: Record<RoleGroupKey, CommunityMember[]> = {
      admin: [],
      moderator: [],
      developer: [],
      member: [],
    };
    for (const m of members) {
      if (m.status === 'invisible') continue;
      buckets[normalizeRole(m.role)].push(m);
    }
    for (const key of Object.keys(buckets) as RoleGroupKey[]) {
      buckets[key].sort((a, b) => a.handle.localeCompare(b.handle));
    }
    return buckets;
  }, [members]);

  return (
    <aside className="app-members" aria-label="Online members">
      {members.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 12px' }}>
          <strong>No active members</strong>
          <p>Online community members will appear here.</p>
        </div>
      ) : (
        ROLE_ORDER.map(({ key, label, colorVar }) => {
          const list = grouped[key];
          if (list.length === 0) return null;
          return (
            <div key={key}>
              <div className="app-members-group-title">
                {label} — {list.length}
              </div>
              {list.map((m) => {
                const activityLabel =
                  m.game_activity === 'lobby'
                    ? 'In lobby'
                    : m.game_activity === 'connected'
                      ? 'Connected'
                      : null;
                return (
                  <button
                    key={m.account_id}
                    type="button"
                    className="app-member-row"
                    onClick={() =>
                      setProfilePopover({
                        accountId: m.account_id,
                        fallbackHandle: m.handle,
                        fallbackAvatarUrl: m.avatar_url,
                        role: m.role,
                        status: m.status,
                        game: m.game,
                      })
                    }
                  >
                    <UserAvatar
                      label={m.handle}
                      url={m.avatar_url}
                      size={28}
                      status={m.status}
                    />
                    <span className="app-member-info">
                      <span
                        className="app-member-name"
                        style={{ color: key === 'member' ? 'var(--text-primary)' : colorVar }}
                      >
                        @{m.handle}
                      </span>
                      {m.game && (
                        <span className="app-member-game" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Gamepad2 size={11} style={{ flexShrink: 0, opacity: 0.8 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.game}
                          </span>
                          {activityLabel && (
                            <span
                              className={`badge ${m.game_activity === 'lobby' ? 'badge-teal' : ''}`}
                              style={{ padding: '0 4px', fontSize: 10, flexShrink: 0 }}
                            >
                              {activityLabel}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })
      )}
    </aside>
  );
}
