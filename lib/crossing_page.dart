import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import 'open_url.dart';
import 'theme.dart';
import 'widgets.dart';

/// Base URL of the public OpenCrossing JSON API.
const crossingBaseUrl = 'https://crossing.openpak.org';

class CrossingItem {
  const CrossingItem({
    required this.code,
    required this.displayCode,
    required this.category,
    required this.title,
    required this.creatorName,
    required this.creatorCodeFormatted,
    required this.landName,
    required this.subtitle,
    required this.pro,
    required this.official,
    required this.count,
    required this.imageUrl,
    required this.webUrl,
  });

  final String code;
  final String displayCode;
  final String category;
  final String title;
  final String creatorName;
  final String creatorCodeFormatted;
  final String landName;
  final String subtitle;
  final bool pro;
  final bool official;
  final int count;
  final String imageUrl;
  final String webUrl;

  factory CrossingItem.fromJson(Map<String, dynamic> j) => CrossingItem(
    code: (j['code'] as String?) ?? '',
    displayCode: (j['display_code'] as String?) ?? '',
    category: (j['category'] as String?) ?? '',
    title: (j['title'] as String?) ?? '',
    creatorName: (j['creator_name'] as String?) ?? 'Resident',
    creatorCodeFormatted: (j['creator_code_formatted'] as String?) ?? '',
    landName: (j['land_name'] as String?) ?? '',
    subtitle: (j['subtitle'] as String?) ?? '',
    pro: (j['pro'] as bool?) ?? false,
    official: (j['official'] as bool?) ?? false,
    count: (j['count'] as int?) ?? 0,
    imageUrl: (j['image_url'] as String?) ?? '',
    webUrl: (j['web_url'] as String?) ?? '$crossingBaseUrl/item/${j['code'] ?? ''}',
  );
}

/// In-app browser for OpenCrossing (ACNH Custom Designs, Dream Islands, HHN).
class CrossingBrowserPage extends StatefulWidget {
  const CrossingBrowserPage({
    super.key,
    this.initialCategory = 'design',
    this.baseUrl = crossingBaseUrl,
    this.client,
  });

  final String initialCategory;
  final String baseUrl;
  final http.Client? client;

  @override
  State<CrossingBrowserPage> createState() => _CrossingBrowserPageState();
}

class _CrossingBrowserPageState extends State<CrossingBrowserPage> {
  final _searchCtrl = TextEditingController();
  late String _category = widget.initialCategory;
  late Future<List<CrossingItem>> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<List<CrossingItem>> _load() async {
    final params = <String, String>{'limit': '40'};
    if (_category.isNotEmpty) params['type'] = _category;
    final q = _searchCtrl.text.trim();
    if (q.isNotEmpty) params['q'] = q;
    final uri = Uri.parse('${widget.baseUrl}/api/v1/items').replace(queryParameters: params);
    final client = widget.client ?? http.Client();
    try {
      final resp = await client.get(uri).timeout(const Duration(seconds: 10));
      if (resp.statusCode != 200) {
        throw Exception('HTTP ${resp.statusCode}');
      }
      final body = jsonDecode(resp.body) as Map<String, dynamic>;
      final raw = (body['items'] as List<dynamic>?) ?? const [];
      return raw.map((e) => CrossingItem.fromJson(e as Map<String, dynamic>)).toList();
    } finally {
      if (widget.client == null) client.close();
    }
  }

  void _reload() {
    setState(() {
      _future = _load();
    });
  }

  String _categoryLabel(String cat) => switch (cat) {
    'design' => 'Designs',
    'dream' => 'Dreams',
    'resort' => 'Happy Home',
    _ => 'All',
  };

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: glassAppBar(
        title: const Text('OpenCrossing'),
        actions: [
          IconButton(
            tooltip: 'Open in browser',
            icon: const Icon(Icons.open_in_new),
            onPressed: () => openExternalUrl(Uri.parse(widget.baseUrl)),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          final next = _load();
          setState(() => _future = next);
          await next;
        },
        child: ListView(
          padding: pagePadding(context, top: 12),
          children: [
            TextField(
              controller: _searchCtrl,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _reload(),
              decoration: InputDecoration(
                hintText: 'Search title, creator, island or code',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchCtrl.text.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.clear),
                        onPressed: () {
                          _searchCtrl.clear();
                          _reload();
                        },
                      ),
              ),
            ),
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final cat in const ['design', 'dream', 'resort', ''])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(_categoryLabel(cat)),
                        selected: _category == cat,
                        onSelected: (sel) {
                          if (!sel) return;
                          _category = cat;
                          _reload();
                        },
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            FutureBuilder<List<CrossingItem>>(
              future: _future,
              builder: (context, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 48),
                    child: Center(child: CircularProgressIndicator()),
                  );
                }
                if (snap.hasError) {
                  return Panel(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Could not load OpenCrossing',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            '${snap.error}',
                            style: TextStyle(color: t.muted),
                          ),
                          const SizedBox(height: 12),
                          FilledButton(onPressed: _reload, child: const Text('Retry')),
                        ],
                      ),
                    ),
                  );
                }
                final items = snap.data ?? const [];
                if (items.isEmpty) {
                  return Panel(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Text(
                        'No listings found yet. Share one in Animal Crossing: New Horizons to see it here.',
                        style: TextStyle(color: t.ink2),
                      ),
                    ),
                  );
                }
                return Column(
                  children: [
                    for (final it in items)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Panel(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (it.imageUrl.isNotEmpty) ...[
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: Image.network(
                                      it.imageUrl,
                                      height: it.category == 'design' ? 180 : 160,
                                      width: double.infinity,
                                      fit: it.category == 'design' ? BoxFit.contain : BoxFit.cover,
                                      errorBuilder: (_, _, _) => const SizedBox.shrink(),
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                ],
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        it.title,
                                        style: Theme.of(context).textTheme.titleMedium,
                                      ),
                                    ),
                                    if (it.official)
                                      Padding(
                                        padding: const EdgeInsets.only(left: 6),
                                        child: Text(
                                          'OFFICIAL',
                                          style: TextStyle(
                                            color: Theme.of(context).colorScheme.primary,
                                            fontWeight: FontWeight.w700,
                                            fontSize: 11,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'by ${it.creatorName}'
                                  '${it.landName.isNotEmpty && it.category != 'dream' ? ' · ${it.landName}' : ''}'
                                  '${it.subtitle.isNotEmpty ? ' · ${it.subtitle}' : ''}',
                                  style: TextStyle(color: t.ink2, fontSize: 13),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    SelectableText(
                                      it.displayCode,
                                      style: TextStyle(
                                        fontFamily: 'monospace',
                                        fontWeight: FontWeight.w700,
                                        color: Theme.of(context).colorScheme.onSurface,
                                      ),
                                    ),
                                    OutlinedButton.icon(
                                      onPressed: () {
                                        Clipboard.setData(ClipboardData(text: it.displayCode));
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          SnackBar(content: Text('Copied ${it.displayCode}')),
                                        );
                                      },
                                      icon: const Icon(Icons.copy, size: 16),
                                      label: const Text('Copy'),
                                    ),
                                    TextButton(
                                      onPressed: () => openExternalUrl(Uri.parse(it.webUrl)),
                                      child: const Text('Details'),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
