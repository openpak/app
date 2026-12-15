import 'dart:math';
import 'package:flutter/material.dart';
import 'api.dart';
import 'message_body.dart';
import 'staff_panel.dart';

final postLink = RegExp(r'(^|\n)openpak://post/([1-9][0-9]{0,18})$');

Future<String?> sharePost(
  BuildContext context,
  OpenPakApi api,
  String source,
  Map post,
  List<Map> channels,
) async {
  final rooms = channels
      .where(
        (c) =>
            c['write'] == true &&
            c['name'] != source &&
            !staffTools.contains(c['name']) &&
            !{'status', 'rules', 'updates', 'welcome'}.contains(c['name']),
      )
      .toList();
  String? dest;
  String note = '';
  bool busy = false, failed = false;
  final random = Random.secure();
  final nonce = List.generate(
    16,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  return showDialog<String>(
    context: context,
    useRootNavigator: false,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, update) => PopScope(
        canPop: !busy,
        child: AlertDialog(
          title: const Text('Share to channel'),
          content: SizedBox(
            width: 380,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('#$source', style: Theme.of(ctx).textTheme.labelLarge),
                  Text(
                    messagePreview(post['body']),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 14),
                  if (rooms.isEmpty)
                    const Text('No other writable channels.')
                  else
                    DropdownButton<String>(
                      value: dest,
                      hint: const Text('Choose channel'),
                      isExpanded: true,
                      onChanged: busy || failed
                          ? null
                          : (v) => update(() => dest = v),
                      items: [
                        for (final room in rooms)
                          DropdownMenuItem(
                            value: room['name'] as String,
                            child: Text("#${room['name']}"),
                          ),
                      ],
                    ),
                  const SizedBox(height: 12),
                  TextField(
                    enabled: !busy && !failed,
                    maxLength: 900,
                    onChanged: (v) => note = v,
                    decoration: const InputDecoration(
                      hintText: 'Add a note (optional)',
                    ),
                  ),
                  const Text(
                    'Only people with access to the original can read its preview.',
                    style: TextStyle(fontSize: 12),
                  ),
                  if (failed)
                    const Text(
                      'Delivery unconfirmed. Retry or check the destination.',
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: busy ? null : () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: dest == null || busy
                  ? null
                  : () async {
                      update(() => busy = true);
                      try {
                        await api.community({
                          'action': 'send',
                          'channel': dest!,
                          'body': [
                            if (note.trim().isNotEmpty) note.trim(),
                            "openpak://post/${post['id']}",
                          ].join('\n'),
                          'nonce': nonce,
                        });
                        if (ctx.mounted) {
                          Navigator.pop(ctx, dest);
                        }
                      } catch (_) {
                        if (ctx.mounted) {
                          update(() {
                            busy = false;
                            failed = true;
                          });
                        }
                      }
                    },
              child: Text(failed ? 'Retry' : 'Share'),
            ),
          ],
        ),
      ),
    ),
  );
}

class SharedPost extends StatelessWidget {
  const SharedPost({super.key, required this.preview, required this.open});
  final Map? preview;
  final VoidCallback open;
  @override
  Widget build(BuildContext context) {
    final item = preview;
    if (item == null) {
      return const Text('Original unavailable');
    }
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Material(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(10),
        child: ListTile(
          leading: const Icon(Icons.link),
          dense: true,
          title: Text("#${item['channel']} · Post #${item['id']}"),
          subtitle: Text(
            messagePreview(item['excerpt']),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          trailing: const Icon(Icons.arrow_forward, size: 17),
          onTap: open,
        ),
      ),
    );
  }
}
