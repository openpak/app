import 'package:flutter/material.dart';
import 'api.dart';
import 'chat_page.dart' show ChatPage;
import 'widgets.dart';

/// The feed's identity is not proof of friendship. Fetch a fresh projection
/// on each tap, exclusively by account ID, never by display name.
class PlayerAvatar extends StatelessWidget {
  const PlayerAvatar({
    super.key,
    required this.api,
    required this.name,
    this.peer,
    this.avatarUrl,
    this.online,
    this.contextLabel = 'Community member',
    this.self = false,
    this.inConversation = false,
  });
  final OpenPakApi api;
  final String name, contextLabel;
  final String? peer, avatarUrl;
  final bool? online;
  final bool self, inConversation;

  Future<void> open(BuildContext context) async {
    final nav = Navigator.of(context);
    final box = context.findRenderObject() as RenderBox;
    final pane = nav.context.findRenderObject() as RenderBox;
    final center = box.localToGlobal(
      box.size.center(Offset.zero),
      ancestor: pane,
    );
    final id = peer;
    final lookup = id != null && id.isNotEmpty && !self
        ? api.friendProfile(id)
        : null;
    final message = await showDialog<String>(
      context: context,
      useRootNavigator: false,
      builder: (ctx) => Dialog(
        alignment: pane.size.width < 480
            ? Alignment.center
            : Alignment(
                (2 * center.dx / pane.size.width - 1).clamp(-.85, .85),
                (2 * center.dy / pane.size.height - 1).clamp(-.9, .9),
              ),
        insetPadding: const EdgeInsets.all(14),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        child: SizedBox(
          width: 306,
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: FutureBuilder<Map<String, dynamic>>(
              future: lookup,
              builder: (_, state) {
                final data = state.data;
                final handle = data?['handle'] as String? ?? '';
                final photo = data?['avatar_url'] as String? ?? '';
                final url = photo.startsWith('/media/avatars/')
                    ? api.absolute(photo)
                    : avatarUrl;
                final recent = data?['recent'] as List?;
                const fallback = Icon(Icons.person_outline, size: 30);
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 25,
                          child: url == null || url.isEmpty
                              ? fallback
                              : ClipOval(
                                  child: Image.network(
                                    url,
                                    width: 50,
                                    height: 50,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, _, _) => fallback,
                                  ),
                                ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                handle.isEmpty
                                    ? self
                                          ? 'Your profile'
                                          : data == null
                                          ? contextLabel
                                          : 'Friend'
                                    : handle.startsWith('@')
                                    ? handle
                                    : '@$handle',
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              if (data != null)
                                Text(
                                  online == null
                                      ? 'Friend'
                                      : online!
                                      ? 'Online'
                                      : 'Offline',
                                  style: TextStyle(
                                    color: Theme.of(ctx).colorScheme.primary,
                                  ),
                                ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Close',
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(Icons.close, size: 18),
                        ),
                      ],
                    ),
                    if (state.connectionState == ConnectionState.waiting)
                      const Padding(
                        padding: EdgeInsets.only(top: 12),
                        child: LinearProgressIndicator(),
                      )
                    else if (data != null) ...[
                      if (recent != null) ...[
                        const Divider(height: 26),
                        const Text(
                          'Recently played',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                        if (recent.isEmpty)
                          const Text('No recorded games yet.'),
                        for (final game in recent)
                          Padding(
                            padding: const EdgeInsets.only(top: 10),
                            child: Row(
                              children: [
                                const Icon(
                                  Icons.sports_esports_outlined,
                                  size: 17,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    game['game'],
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  duration(game['minutes'] as int),
                                  style: Theme.of(ctx).textTheme.bodySmall,
                                ),
                              ],
                            ),
                          ),
                      ],
                      if (!inConversation) ...[
                        const SizedBox(height: 16),
                        FilledButton.icon(
                          onPressed: () => Navigator.pop(
                            ctx,
                            handle.isEmpty
                                ? 'Friend'
                                : '@${handle.replaceFirst(RegExp(r'^@'), '')}',
                          ),
                          icon: const Icon(Icons.chat_bubble_outline, size: 17),
                          label: const Text('Message'),
                        ),
                      ],
                    ] else if (!self)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: Text(
                          state.error != null &&
                                  !(state.error is ApiException &&
                                      (state.error as ApiException)
                                              .statusCode ==
                                          404)
                              ? 'Profile unavailable.'
                              : 'Handles and recent games are visible to friends only.',
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
    if (message != null && id != null && context.mounted) {
      await nav.push(
        MaterialPageRoute<void>(
          builder: (_) => ChatPage(api: api, peer: id, name: message),
        ),
      );
    }
  }

  String duration(int minutes) => minutes < 1
      ? '<1 min'
      : minutes < 60
      ? '$minutes min'
      : '${minutes ~/ 60} h ${minutes % 60} min';
  @override
  Widget build(BuildContext context) => Tooltip(
    message: 'View profile',
    child: InkWell(
      customBorder: const CircleBorder(),
      onTap: () => open(context),
      child: Avatar(name: name, online: online ?? false, avatarUrl: avatarUrl),
    ),
  );
}
