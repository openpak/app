import 'package:flutter/material.dart';
import 'shared/theme.dart' show SectionSurface;
import 'package:file_picker/file_picker.dart';
import 'shared/api.dart';
import 'shared/widgets.dart';

String handleFor(Account user) => user.handle.isEmpty
    ? 'OpenPak account'
    : '@${user.handle.replaceFirst(RegExp(r'^@'), '')}';

class ProfileEditor extends StatefulWidget {
  const ProfileEditor({
    super.key,
    required this.api,
    required this.user,
    required this.saved,
    this.embedded = false,
  });
  final OpenPakApi api;
  final Account user;
  final ValueChanged<Account> saved;
  final bool embedded;
  @override
  State<ProfileEditor> createState() => _ProfileEditorState();
}

class _ProfileEditorState extends State<ProfileEditor> {
  late final name = TextEditingController(text: widget.user.displayName);
  late Account user = widget.user;
  bool busy = false;
  String? message;
  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Future<void> save(bool image) async {
    if (busy) return;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      if (image) {
        final result = await FilePicker.platform.pickFiles(
          type: FileType.custom,
          allowedExtensions: ['jpg', 'jpeg', 'png'],
        );
        if (!mounted || result == null) return;
        final file = result.files.single;
        if (file.size > 4194304) {
          setState(() => message = 'Choose a PNG or JPEG up to 4 MiB.');
          return;
        }
        final bytes = await file.xFile.readAsBytes();
        if (!mounted) return;
        await widget.api.uploadAvatar(bytes, file.name);
      } else {
        if (name.text.trim().isEmpty) {
          setState(() => message = 'Enter a display name.');
          return;
        }
        await widget.api.updateProfile(displayName: name.text.trim());
      }
      if (!mounted) return;
      final updated = await widget.api.me();
      if (!mounted) return;
      widget.saved(updated);
      setState(() {
        user = updated;
        message = image ? 'Avatar updated.' : 'Display name saved.';
      });
    } catch (_) {
      if (mounted) {
        setState(
          () => message =
              'Could not confirm the change. Check your profile and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: widget.embedded
        ? null
        : AppBar(
            flexibleSpace: const SectionSurface(),
            title: const Text('Edit profile'),
          ),
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(18),
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 480),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: AccountAvatar(api: widget.api, account: user, size: 78),
              ),
              const SizedBox(height: 8),
              Center(child: Text(handleFor(user))),
              TextButton.icon(
                icon: const Icon(Icons.photo_camera_outlined, size: 17),
                onPressed: busy ? null : () => save(true),
                label: const Text('Change avatar'),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: name,
                readOnly: busy,
                decoration: const InputDecoration(labelText: 'Display name'),
                onSubmitted: (_) => save(false),
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: busy ? null : () => save(false),
                child: const Text('Save changes'),
              ),
              if (busy) const LinearProgressIndicator(),
              if (message != null)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(message!),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}
