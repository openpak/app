// Run from desktop/ before flutter pub get. Only the API and native UI
// sources are shared. Mobile plugins are not part of this package.
import 'dart:io';

void main() {
  Directory('lib/shared/l10n').createSync(recursive: true);
  File(
    'lib/shared/file_drop.dart',
  ).writeAsStringSync("export '../file_drop.dart';\n");
  for (final name in [
    'api',
    'api_account',
    'api_play',
    'api_rewards',
    'community_page',
    'community_news',
    'staff_panel',
    'lobbies',
    'post_share',
    'network_status',
    'verse_feed',
    'verse_drafts',
    'verse_share',
    'verse_report',
    'mentions',
    'mention_picker',
    'message_body',
    'emoji_picker',
    'emoji_data',
    'clip_dialog',
    'chat_page',
    'inbox_search',
    'group_messages',
    'private_file',
    'photo_viewer',
    'private_calls',
    'call_history',
    'live',
    'player_avatar',
    'call_video',
    'camera_tile',
    'screen_share',
    'voice',
    'voice_quality',
    'voice_devices',
    'mic_check',
    'voice_page',
    'voice_host',
    'l10n',
    'widgets',
    'theme',
    'open_url',
    'open_sites',
    'pakka_page',
    'session',
    'support_page',
    'two_factor_page',
  ]) {
    File('../lib/$name.dart').copySync('lib/shared/$name.dart');
  }
  for (final f in Directory('../lib/l10n').listSync().whereType<File>()) {
    if (f.path.endsWith('.arb')) {
      f.copySync('lib/shared/l10n/${f.uri.pathSegments.last}');
    }
  }
  Directory('assets/fonts').createSync(recursive: true);
  for (final f in Directory('../assets/fonts').listSync().whereType<File>()) {
    f.copySync('assets/fonts/${f.uri.pathSegments.last}');
  }
  File('../assets/pakka.png').copySync('assets/pakka.png');
}
