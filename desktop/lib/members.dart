import 'package:flutter/material.dart';
import 'shared/api.dart';
import 'shared/community_page.dart';
import 'shared/player_avatar.dart';

class MemberPanel extends StatelessWidget {
  const MemberPanel({
    super.key,
    required this.api,
    required this.me,
    required this.members,
    required this.close,
  });
  final OpenPakApi api;
  final String? me;
  final List<Map>? members;
  final VoidCallback close;
  static const roles = {
    'admin': 'Admins',
    'moderator': 'Moderators',
    'developer': 'Developers',
    'member': 'Members',
  };
  static const statuses = {
    'online': ('Online', Icons.circle, Color(0xff54d9a0)),
    'away': ('Away', Icons.nightlight_round, Color(0xffffc15a)),
    'dnd': ('Do Not Disturb', Icons.remove_circle, Color(0xffff8282)),
  };
  @override
  Widget build(BuildContext context) {
    final groups = {for (final role in roles.keys) role: <Map>[]};
    for (final m in members ?? const <Map>[]) {
      if (!statuses.containsKey(m['status']) || m['handle'] is! String) {
        continue;
      }
      (groups[m['role']] ?? groups['member']!).add(m);
    }
    for (final list in groups.values) {
      list.sort(
        (a, b) =>
            a['handle'].toLowerCase().compareTo(b['handle'].toLowerCase()),
      );
    }
    final count = groups.values.fold<int>(0, (n, g) => n + g.length);
    return Material(
      color: const Color(0xff0d151e),
      child: Column(
        children: [
          CommunityHeader(
            key: const ValueKey('members-header'),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 0, 8, 0),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Members',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (members != null)
                    Text(
                      '$count',
                      style: const TextStyle(
                        color: Color(0xff9cabb9),
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  IconButton(
                    tooltip: 'Close member list',
                    icon: const Icon(Icons.view_sidebar_outlined, size: 18),
                    onPressed: close,
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: DecoratedBox(
              decoration: BoxDecoration(
                border: Border(
                  left: BorderSide(color: Theme.of(context).dividerColor),
                ),
              ),
              child: count == 0
                  ? Center(
                      child: Text(
                        members == null
                            ? 'Member list unavailable'
                            : 'No one online',
                      ),
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(12, 4, 12, 16),
                      children: [
                        for (final g in groups.entries)
                          if (g.value.isNotEmpty) ...[
                            Padding(
                              padding: const EdgeInsets.only(
                                top: 16,
                                bottom: 6,
                              ),
                              child: Text(
                                '${roles[g.key]!.toUpperCase()}  ·  ${g.value.length}',
                                style: const TextStyle(
                                  letterSpacing: 1.1,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xff9aaebe),
                                  fontSize: 10,
                                ),
                              ),
                            ),
                            for (final m in g.value) member(m),
                          ],
                      ],
                    ),
            ),
          ),
        ],
      ),
    );
  }

  Widget member(Map m) {
    final status = statuses[m['status']]!;
    final game = m['status'] == 'online' ? m['game'] as String? : null;
    final handle =
        '@${(m['handle'] as String).replaceFirst(RegExp(r"^@"), "")}';
    final activity = m['game_activity'] == 'lobby' ? 'In lobby' : 'Connected';
    final detail = game == null ? status.$1 : '$activity · $game';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          SizedBox.square(
            dimension: 32,
            child: FittedBox(
              child: PlayerAvatar(
                api: api,
                name: handle.substring(1),
                peer: m['account_id'],
                self: m['account_id'] == me,
                avatarUrl:
                    (m['avatar_url'] as String? ?? '').startsWith(
                      '/media/avatars/',
                    )
                    ? api.absolute(m['avatar_url'])
                    : null,
              ),
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Tooltip(
                  message: handle,
                  child: Text(
                    handle,
                    overflow: TextOverflow.ellipsis,
                    maxLines: 1,
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                ),
                const SizedBox(height: 3),
                Row(
                  children: [
                    Icon(
                      game == null ? status.$2 : Icons.sports_esports_outlined,
                      size: game == null ? 10 : 14,
                      color: status.$3,
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Tooltip(
                        message: detail,
                        child: Text(
                          detail,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            color: game == null
                                ? const Color(0xffa6b8c5)
                                : const Color(0xff70e5d3),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
