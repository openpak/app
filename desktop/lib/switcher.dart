import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class Destination {
  const Destination(this.label, this.group, this.icon, this.open);
  final String label, group;
  final IconData icon;
  final VoidCallback open;
}

class QuickSwitcher extends StatefulWidget {
  const QuickSwitcher({
    super.key,
    required this.items,
    required this.games,
    required this.contacts,
  });
  final List<Destination> items;
  final Future<List<Destination>> games, contacts;
  @override
  State<QuickSwitcher> createState() => _QuickSwitcherState();
}

class _QuickSwitcherState extends State<QuickSwitcher> {
  final scroll = ScrollController();
  final loaded = <Destination>[];
  int pending = 2;
  @override
  void initState() {
    super.initState();
    // Append as sources finish so an arrow-key selection never shifts.
    for (final source in [widget.games, widget.contacts]) {
      source.catchError((Object _) => <Destination>[]).then((rows) {
        if (mounted) {
          setState(() {
            loaded.addAll(rows);
            pending--;
          });
        }
      });
    }
  }

  String query = '';
  int selected = 0;
  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(14),
    child: SizedBox(
      width: 480,
      height: 392,
      child: Builder(
        builder: (context) {
          final privateOnly = query.startsWith('@');
          final words = (privateOnly ? query.substring(1) : query).split(
            RegExp(r'\s+'),
          );
          final rows = [...widget.items, ...loaded].where((d) {
            if (privateOnly && d.group != 'DM' && d.group != 'Group') {
              return false;
            }
            final text = '${d.label} ${d.group}'.toLowerCase();
            return words.every(text.contains);
          }).toList();
          void move(int delta) {
            if (rows.isEmpty) return;
            setState(() => selected = (selected + delta) % rows.length);
            final p = scroll.position;
            final y = selected * 48.0;
            if (y < p.pixels) scroll.jumpTo(y);
            if (y + 48 > p.pixels + p.viewportDimension) {
              scroll.jumpTo(y + 48 - p.viewportDimension);
            }
          }

          void choose(int i) {
            if (i < rows.length) Navigator.pop(context, rows[i]);
          }

          return Column(
            children: [
              Focus(
                onKeyEvent: (_, event) {
                  if (event is KeyUpEvent) return KeyEventResult.ignored;
                  if (event.logicalKey == LogicalKeyboardKey.enter ||
                      event.logicalKey == LogicalKeyboardKey.numpadEnter) {
                    if (event is KeyDownEvent) choose(selected);
                  } else if (event.logicalKey == LogicalKeyboardKey.arrowDown) {
                    move(1);
                  } else if (event.logicalKey == LogicalKeyboardKey.arrowUp) {
                    move(-1);
                  } else {
                    return KeyEventResult.ignored;
                  }
                  return KeyEventResult.handled;
                },
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: TextField(
                    autofocus: true,
                    decoration: InputDecoration(
                      prefixIcon: const Icon(Icons.search),
                      hintText: 'Jump to a page, channel, game or @chat',
                      suffixIcon: IconButton(
                        tooltip: 'Close switcher',
                        icon: const Icon(Icons.close),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ),
                    onChanged: (value) {
                      if (scroll.hasClients) scroll.jumpTo(0);
                      setState(() {
                        query = value.trim().toLowerCase().replaceFirst(
                          RegExp(r'^#\s*'),
                          '',
                        );
                        selected = 0;
                      });
                    },
                    onEditingComplete: () => choose(selected),
                  ),
                ),
              ),
              if (pending > 0) const LinearProgressIndicator(minHeight: 2),
              Expanded(
                child: rows.isEmpty
                    ? Center(
                        child: Text(pending > 0 ? 'Searching…' : 'No matches'),
                      )
                    : ListView.builder(
                        controller: scroll,
                        itemExtent: 48,
                        itemCount: rows.length,
                        itemBuilder: (context, i) {
                          final d = rows[i];
                          return ListTile(
                            dense: true,
                            selected: i == selected,
                            selectedTileColor: Theme.of(
                              context,
                            ).colorScheme.primary.withValues(alpha: .1),
                            leading: Icon(d.icon, size: 18),
                            title: Text(
                              d.label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            trailing: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 112),
                              child: Text(
                                d.group,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ),
                            onTap: () => choose(i),
                          );
                        },
                      ),
              ),
              const Divider(height: 1),
              const Padding(
                padding: EdgeInsets.all(10),
                child: Text(
                  '↑ ↓  Navigate      Enter  Open      Esc  Close',
                  style: TextStyle(fontSize: 12),
                ),
              ),
            ],
          );
        },
      ),
    ),
  );
}
