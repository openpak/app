part of 'verse_feed.dart';

class _VerseReport extends StatefulWidget {
  const _VerseReport({
    required this.api,
    required this.token,
    required this.destination,
    required this.post,
    required this.reply,
  });
  final OpenPakApi api;
  final String? token;
  final CatalogItem destination;
  final String post;
  final bool reply;

  @override
  State<_VerseReport> createState() => _VerseReportState();
}

class _VerseReportState extends State<_VerseReport> {
  // These IDs match OpenVerse's web report form.
  static const reasons = <int, String>{
    11: 'Bullying or harassment',
    12: 'Inappropriate content',
    13: 'Spam or advertising',
    15: 'Piracy',
    20: 'Personal information',
    23: 'Impersonation',
    9: 'Something else',
  };
  int? reason;
  String note = '';
  bool sending = false;
  String? error;

  Future<void> send() async {
    final selected = reason;
    if (sending || selected == null || note.runes.length > 280) return;
    if (widget.api.token != widget.token) {
      setState(
        () => error =
            'Your account changed. Close this report and reopen the conversation.',
      );
      return;
    }
    setState(() {
      sending = true;
      error = null;
    });
    try {
      final result = await widget.api
          .verse({
            ..._destination(widget.destination),
            'action': 'report',
            'post': widget.post,
            'reason': selected,
            'body': note.trim(),
          })
          .timeout(const Duration(seconds: 25));
      if (!mounted) return;
      if (result['reported'] != widget.post) throw const FormatException();
      Navigator.pop(context, true);
    } catch (_) {
      if (mounted) {
        setState(() {
          sending = false;
          error =
              'Report unconfirmed. Check your connection or access and try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final over = note.runes.length > 280;
    return PopScope(
      canPop: !sending,
      child: AlertDialog(
        insetPadding: const EdgeInsets.all(14),
        scrollable: true,
        title: Text(widget.reply ? 'Report this reply?' : 'Report this post?'),
        content: SizedBox(
          width: 380,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'OpenVerse moderators can review your report. Your note won’t appear in the discussion.',
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<int>(
                decoration: const InputDecoration(labelText: 'Reason'),
                isExpanded: true,
                items: [
                  for (final entry in reasons.entries)
                    DropdownMenuItem(
                      value: entry.key,
                      child: Text(
                        entry.value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: sending ? null : (v) => setState(() => reason = v),
              ),
              const SizedBox(height: 14),
              TextField(
                enabled: !sending,
                minLines: 2,
                maxLines: 5,
                maxLength: 280,
                decoration: InputDecoration(
                  labelText: 'Details (optional)',
                  alignLabelWithHint: true,
                  counterText: '${note.runes.length}/280',
                  errorText: over ? 'Shorten your note.' : null,
                ),
                onChanged: (v) => setState(() => note = v),
              ),
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: sending ? null : () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton.icon(
            onPressed: sending || reason == null || over ? null : send,
            icon: sending
                ? const SizedBox.square(
                    dimension: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.outlined_flag, size: 18),
            label: Text(sending ? 'Sending…' : 'Send report'),
          ),
        ],
      ),
    );
  }
}
