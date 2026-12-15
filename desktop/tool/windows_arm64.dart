// Run after prepare.dart. Build in an isolated directory so normal desktop
// manifests, generated plugin registrants and the native runner stay intact.
import 'dart:io';

void copyTree(String source, String target) {
  Directory(target).createSync(recursive: true);
  for (final entry in Directory(source).listSync(followLinks: false)) {
    final name = entry.path.split(Platform.pathSeparator).last;
    if (name == 'ephemeral' || name == '.dart_tool' || name == 'build') {
      continue;
    }
    if (entry is File) {
      entry.copySync('$target/$name');
    } else if (entry is Directory) {
      copyTree(entry.path, '$target/$name');
    }
  }
}

void main() {
  const target = 'build/windows_arm64';
  if (!File('lib/shared/clip_dialog.dart').existsSync()) {
    throw StateError('Run dart tool/prepare.dart from desktop first.');
  }
  for (final dir in ['lib', 'windows', 'assets']) {
    copyTree(dir, '$target/$dir');
  }
  for (final file in ['l10n.yaml', '.metadata', 'analysis_options.yaml']) {
    File(file).copySync('$target/$file');
  }
  final spec = File('pubspec.yaml')
      .readAsLinesSync()
      .where((line) => !line.trimLeft().startsWith('media_kit'))
      .join('\n');
  if (!spec.contains('\ndev_dependencies:')) {
    throw StateError('Missing dev dependencies');
  }
  File('$target/pubspec.yaml').writeAsStringSync(
    '${spec.replaceFirst('\ndev_dependencies:', '\n  video_player_win: 3.3.2\ndev_dependencies:')}\n',
  );
  final lock = File('tool/windows_arm64.lock');
  if (lock.existsSync()) lock.copySync('$target/pubspec.lock');
  File(
    'tool/windows_clip.dart.template',
  ).copySync('$target/lib/shared/clip_dialog.dart');
}
