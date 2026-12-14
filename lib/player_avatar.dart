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
    this.lookup,
    this.changed,
    this.avatarUrl,
    this.online,
    this.contextLabel = 'Community member',
    this.self = false,
    this.inConversation = false,
  });
  final OpenPakApi api;
  final String name, contextLabel;
  final String? peer, avatarUrl;
  final Future<Map<String, dynamic>> Function()? lookup;
  final VoidCallback? changed;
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
    String? id = peer;
    final card =
        lookup?.call() ??
        (id != null && id.isNotEmpty && !self ? api.playerCard(id) : null);
    bool busy = false;
    String? error;
    final message = await showDialog<String>(
      context: context,
      useRootNavigator: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, update) => Dialog(
          clipBehavior: Clip.antiAlias,
          alignment: pane.size.width < 480
              ? Alignment.center
              : Alignment(
                  (2 * center.dx / pane.size.width - 1).clamp(-.85, .85),
                  (2 * center.dy / pane.size.height - 1).clamp(-.9, .9),
                ),
          insetPadding: const EdgeInsets.all(14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          child: SizedBox(
            width: 306,
            child: SingleChildScrollView(
              child: FutureBuilder<Map<String, dynamic>>(
                future: card,
                builder: (_, state) {
                  final data = state.data;
                  id = data?['account_id'] as String? ?? peer;
                  final handle = (data?['handle'] as String? ?? '')
                      .replaceFirst(RegExp('^@'), '');
                  final relation =
                      data?['relationship'] ??
                      (self
                          ? 'self'
                          : data == null
                          ? 'unknown'
                          : 'friends');
                  final photo = data?['avatar_url'] as String? ?? '';
                  final url = photo.startsWith('/media/avatars/')
                      ? api.absolute(photo)
                      : avatarUrl;
                  final recent = data?['recent'] as List?;
                  final title = handle.isNotEmpty
                      ? '@$handle'
                      : relation == 'self'
                      ? 'Your profile'
                      : contextLabel;
                  Future<void> run(String action) async {
                    if (busy) return;
                    if (action == 'Unfriend') {
                      final confirm = await showDialog<bool>(
                        context: ctx,
                        useRootNavigator: false,
                        builder: (c) => AlertDialog(
                          title: Text('Remove $title from friends?'),
                          content: const Text(
                            'You will no longer be able to message each other.',
                          ),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(c),
                              child: const Text('Cancel'),
                            ),
                            FilledButton(
                              onPressed: () => Navigator.pop(c, true),
                              child: const Text('Unfriend'),
                            ),
                          ],
                        ),
                      );
                      if (confirm != true || !ctx.mounted) return;
                    }
                    update(() {
                      busy = true;
                      error = null;
                    });
                    try {
                      switch (action) {
                        case 'Add friend':
                          await api.addFriend(handle, kind: 'handle');
                        case 'Accept':
                          await api.acceptFriend(id!);
                        case 'Decline':
                          await api.declineFriend(id!);
                        case 'Cancel request':
                        case 'Unfriend':
                          await api.removeFriend(id!);
                      }
                      if (!ctx.mounted) return;
                      Navigator.pop(ctx);
                      changed?.call();
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(switch (action) {
                              'Add friend' => 'Friend request sent',
                              'Accept' => 'Friend added',
                              'Decline' => 'Request declined',
                              'Cancel request' => 'Request canceled',
                              _ => 'Friend removed',
                            }),
                          ),
                        );
                      }
                    } catch (_) {
                      if (ctx.mounted) {
                        update(() {
                          busy = false;
                          error =
                              'Could not update this friendship. Reopen the profile and try again.';
                        });
                      }
                    }
                  }

                  Widget button(String text, IconData icon) => TextButton.icon(
                    onPressed: busy ? null : () => run(text),
                    icon: Icon(icon, size: 17),
                    label: Text(text),
                  );
                  const fallback = Icon(Icons.person_outline, size: 36);
                  return Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        height: 100,
                        child: Stack(
                          children: [
                            Container(
                              height: 66,
                              decoration: const BoxDecoration(
                                gradient: LinearGradient(
                                  colors: [
                                    Color(0xff236978),
                                    Color(0xff385580),
                                  ],
                                ),
                              ),
                            ),
                            Positioned(
                              left: 14,
                              bottom: 0,
                              child: Container(
                                padding: const EdgeInsets.all(4),
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Theme.of(ctx).colorScheme.surface,
                                ),
                                child: CircleAvatar(
                                  radius: 34,
                                  child: url == null || url.isEmpty
                                      ? fallback
                                      : ClipOval(
                                          child: Image.network(
                                            url,
                                            width: 68,
                                            height: 68,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, _, _) => fallback,
                                          ),
                                        ),
                                ),
                              ),
                            ),
                            Positioned(
                              top: 8,
                              right: 8,
                              child: IconButton(
                                tooltip: 'Close',
                                onPressed: () => Navigator.pop(ctx),
                                icon: const Icon(
                                  Icons.close,
                                  color: Colors.white,
                                  size: 18,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(18, 8, 18, 16),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              title,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 18,
                              ),
                            ),
                            const SizedBox(height: 6),
                            if (state.connectionState ==
                                ConnectionState.waiting)
                              const LinearProgressIndicator()
                            else if (relation == 'friends') ...[
                              Text(
                                online == null
                                    ? 'Friends'
                                    : online!
                                    ? 'Online'
                                    : 'Offline',
                                style: TextStyle(
                                  color: Theme.of(ctx).colorScheme.primary,
                                ),
                              ),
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
                                          style: Theme.of(
                                            ctx,
                                          ).textTheme.bodySmall,
                                        ),
                                      ],
                                    ),
                                  ),
                              ],
                              const SizedBox(height: 12),
                              if (!inConversation)
                                FilledButton.icon(
                                  onPressed: busy
                                      ? null
                                      : () => Navigator.pop(ctx, title),
                                  icon: const Icon(
                                    Icons.chat_bubble_outline,
                                    size: 17,
                                  ),
                                  label: const Text('Message'),
                                ),
                              button('Unfriend', Icons.person_remove_outlined),
                            ] else if (relation == 'none' &&
                                handle.isNotEmpty) ...[
                              const Text('Gameplay history is private.'),
                              button(
                                'Add friend',
                                Icons.person_add_alt_1_outlined,
                              ),
                            ] else if (relation == 'incoming') ...[
                              const Text('Sent you a friend request'),
                              Wrap(
                                children: [
                                  button('Accept', Icons.check),
                                  button('Decline', Icons.close),
                                ],
                              ),
                            ] else if (relation == 'outgoing') ...[
                              const Text('Friend request pending'),
                              button('Cancel request', Icons.close),
                            ] else if (relation == 'official')
                              const Text('Official OpenPak account')
                            else if (relation != 'self')
                              const Text('Profile unavailable.'),
                            if (busy) const LinearProgressIndicator(),
                            if (error != null) Text(error!),
                          ],
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
    if (message != null && id != null && context.mounted) {
      await nav.push(
        MaterialPageRoute<void>(
          builder: (_) => ChatPage(api: api, peer: id!, name: message),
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
