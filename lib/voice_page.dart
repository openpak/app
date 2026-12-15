import 'dart:async';
import 'package:flutter/material.dart';

import 'api.dart';
import 'camera_tile.dart';
import 'screen_share.dart';
import 'player_avatar.dart';
import 'l10n.dart';
import 'theme.dart';
import 'voice.dart';
import 'voice_devices.dart';
import 'voice_host.dart';
import 'widgets.dart';

/// "splatoon-2" -> "Splatoon 2": the title server's name for a game, readable.
String gameName(String title) =>
    title.split('-').where((w) => w.isNotEmpty).map((w) => '${w[0].toUpperCase()}${w.substring(1)}').join(' ');

/// Voice chat: the room of the game you are in, found by itself, or a room
/// joined by its code. VoiceHost keeps an active call alive between pages.
class VoicePage extends StatefulWidget {
  const VoicePage({super.key, required this.api, this.desktop = false, this.microphoneMuted, this.sessionFactory = VoiceSession.new});
  final OpenPakApi api;
  final bool desktop;
  final ValueNotifier<bool>? microphoneMuted;

  /// Tests replace the WebRTC session; the app never does.
  final VoiceSession Function(OpenPakApi api, String code) sessionFactory;

  @override
  State<VoicePage> createState() => _VoicePageState();
}

/// The theme's filled buttons span the width; beside something else they must not.
final _inline = FilledButton.styleFrom(minimumSize: const Size(0, 48));

class _VoicePageState extends State<VoicePage> {
  late Future<VoiceRoom?> _current;
  late Future<List<Map>> _rooms;
  late Timer _timer;
  final _code = TextEditingController();
  VoiceController? _controller;
  bool _owns = false;
  VoiceSession? get _session => _controller?.session;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_controller != null) return;
    final host = VoiceHost.of(context);
    _owns = host == null;
    _controller = host ?? VoiceController(muted: widget.microphoneMuted);
    _controller!.addListener(_changed);
    if (_session == null) _reload();
  }

  WatchTarget? _focused;
  void _changed() {
    if (!mounted) return;
    if (_focused?.available(_session) != true) _focused = null;
    if (_session == null) {
      _reload();
    } else {
      setState(() {});
    }
  }

  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _timer=Timer.periodic(const Duration(seconds:20),(_){
      if(_session==null&&!_busy&&ModalRoute.of(context)?.isCurrent==true&&WidgetsBinding.instance.lifecycleState==AppLifecycleState.resumed)_reload();
    });
  }

  void _reload() => setState(() {
    _current = widget.api.voiceCurrent();
    _rooms=widget.api.voiceDirectory();
  });

  @override
  void dispose() {
    _controller?.removeListener(_changed);
    if (_owns) _controller?.dispose();
    _timer.cancel();
    _code.dispose();
    super.dispose();
  }

  Future<void> _join(String code) =>
      _controller!.join(widget.sessionFactory(widget.api, code));
  Future<void> _leave() => _controller!.leave();

  /// A typed code is checked first, so a typo is told as such rather than as
  /// a dropped connection.
  Future<void> _joinTyped() async {
    final code = _code.text.toUpperCase().replaceAll(RegExp(r'[\s-]'), '');
    if (code.isEmpty || _busy) return;
    setState(() => _busy = true);
    try {
      final room = await widget.api.voiceRoom(code);
      if(mounted)await _join(room.code);
    } on ApiException catch (e) {
      if (mounted) showToast(context, apiErrorText(context.l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create({bool listed=false}) async {
    if(listed){
      final confirmed=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(title:const Text('Start public voice chat?'),content:const Text('Anyone in Community can join while this room is active. Your microphone starts when you join. Use a private code room for invited friends.'),actions:[TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('Cancel')),FilledButton(style:_inline,onPressed:()=>Navigator.pop(ctx,true),child:const Text('Start room'))]));
      if(!mounted||confirmed!=true)return;
    }
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final room = await widget.api.createVoiceRoom(listed:listed);
      if(mounted)await _join(room.code);
    } on ApiException catch (e) {
      if (mounted) showToast(context, apiErrorText(context.l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final s = _session;
    final target = _focused;
    if (s != null && target != null && target.available(s)) {
      return ExpandedVideo(
        key: ValueKey(target),
        session: s,
        target: target,
        select: (next) => setState(() => _focused = next),
        leave: _leave,
      );
    }
    return Scaffold(
        extendBodyBehindAppBar: true,
        appBar: glassAppBar(title: Text(l.voiceTitle), actions: [
          if (widget.desktop || s==null)
            IconButton(
              tooltip: widget.desktop?'Voice devices':'Test microphone',
              icon: Icon(widget.desktop ? Icons.tune : Icons.mic_none),
              onPressed: s != null && !s.connected && s.failure == null ? null : () {
                final controller = _controller!;
                showDialog<void>(
                  context: context,
                  builder: (_) => VoiceDevicePicker(
                    devices: controller.devices,
                    testOnly: !widget.desktop,
                    canTest: () => controller.session == null,
                    live: () => controller.session?.connected == true,
                  ),
                );
              },
            ),
          if (widget.desktop)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: PopupMenuButton<String>(
                tooltip: 'Voice input mode',
                initialValue: _controller!.talkKey ?? 'open',
                onSelected: (mode) async {
                  final calls = _controller!;
                  if (mode != 'global') {
                    calls.selectTalkKey(mode == 'open' ? null : mode);
                    return;
                  }
                  await calls.toggleGlobalTalk();
                  if (!context.mounted) return;
                  if (calls.globalTalk && calls.trigger == 'system shortcut') {
                    showToast(context, 'Assign OpenPak push to talk in your desktop shortcut settings.');
                  } else if (calls.shortcutFailed) {
                    showToast(context, 'System shortcut unavailable. Hold the key with OpenPak focused.');
                  }
                },
                itemBuilder: (_) => [
                  const PopupMenuItem(value: 'open',child: Text('Open microphone')),
                  for (final key in VoiceController.talkKeys)
                    PopupMenuItem(value: key, child: Text('Push to talk · $key')),
                  if (_controller!.shortcutFactory != null && _controller!.talkKey != null)
                    PopupMenuItem(
                      value: 'global',
                      enabled: s?.connected == true && s?.failure == null,
                      child: Text(_controller!.binding ? 'Cancel shortcut setup'
                        : _controller!.globalTalk ? 'Use only in OpenPak'
                        : s?.connected == true ? 'Use during games for this call' : 'Join a call to use during games'),
                    ),
                  PopupMenuItem(enabled: false,child: Text(_controller!.globalTalk
                    ? 'System shortcut · ${_controller!.trigger}'
                    : 'Hold the key while OpenPak has focus.')),
                ],
                child: Row(mainAxisSize: MainAxisSize.min,children: [
                  Icon(_controller!.globalTalk ? Icons.public : Icons.keyboard_outlined,size: 18),
                  const SizedBox(width: 6),
                  Text(_controller!.talkKey ?? 'Open mic'),
                  const Icon(Icons.expand_more,size: 18),
                ]),
              ),
            ),
        ]),
        // A Builder, so the body's context sees the header it scrolls under.
        body: Builder(builder: (context) => s == null ? _lobby(context) : _call(context, s)),
    );
  }

  Widget _lobby(BuildContext context) {
    final t = tokensOf(context);
    final l = context.l10n;
    return RefreshIndicator(
      edgeOffset: glassTop(context),
      onRefresh: () async {
        _reload();
        await _current.catchError((_) => null);
      },
      child: ListView(
        padding: pagePadding(context),
        children: [
          Text(
            widget.desktop
                ? "Join your game or share a room code. Your microphone starts when you join or create a room."
                : l.voiceIntro,
            style: TextStyle(color: t.muted),
          ),
          const SizedBox(height: 8),
          SectionLabel(l.voiceYourGame),
          FutureBuilder(
            future: _current,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator()),
                );
              }
              if (snap.hasError) {
                return Panel(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(LoadFailure.reasonOf(l, snap.error), style: TextStyle(color: t.muted)),
                  ),
                );
              }
              final room = snap.data;
              if (room == null) {
                return Panel(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(l.voiceNoGame, style: TextStyle(color: t.muted)),
                  ),
                );
              }
              return Panel(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ListTile(
                      title: Text(l.voiceGameRoom(gameName(room.title), room.code)),
                      trailing: IconButton(
                        tooltip: l.voiceCopyCode,
                        icon: const Icon(Icons.copy),
                        onPressed: () => copyToClipboard(context, room.code, l.voiceCodeCopied),
                      ),
                    ),
                    for (final m in room.members)
                      ListTile(
                        dense: true,
                        leading: PlayerAvatar(
                          api: widget.api, peer: m.accountId, contextLabel: 'Voice participant',
                          name: m.displayName,
                          online: m.inVoice,
                          avatarUrl: m.avatarUrl != null ? widget.api.absolute(m.avatarUrl!) : null,
                        ),
                        title: Text(m.displayName),
                        subtitle: Text(m.inVoice ? l.voiceInVoice : l.voiceNotInVoice),
                      ),
                    Padding(
                      padding: const EdgeInsets.all(12),
                      child: FilledButton.icon(
                        icon: const Icon(Icons.headset_mic),
                        label: Text(l.voiceJoin),
                        onPressed: () => _join(room.code),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
          const SizedBox(height: 8),
          FutureBuilder<List<Map>>(future:_rooms,builder:(_,state){
            final rooms=state.data??[];
            if(state.error is ApiException&&(state.error as ApiException).statusCode==403)return const SizedBox.shrink();
            return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
              Row(children:[
                Expanded(child:Text('Public voice rooms (${rooms.length})',style:const TextStyle(fontWeight:FontWeight.bold,fontSize:15))),
                IconButton(tooltip:'Refresh rooms',onPressed:_reload,icon:const Icon(Icons.refresh,size:19)),
                if(!state.hasError)IconButton(tooltip:'Start public room',onPressed:_busy?null:()=>_create(listed:true),icon:const Icon(Icons.add,size:20)),
              ]),
              if(state.hasError)const Text('Unable to load public rooms.')
              else if(!state.hasData)const LinearProgressIndicator()
              else if(rooms.isEmpty)Padding(padding:const EdgeInsets.only(bottom:12),child:Text('No active public rooms. Use + to start one.',style:TextStyle(color:t.muted)))
              else for(final r in rooms)Card(margin:const EdgeInsets.only(bottom:8),child:ListTile(
                leading:const Icon(Icons.spatial_audio_off_outlined),title:Text("Room ${r['code']}"),
                subtitle:Text("${r['count']} / ${r['capacity']} in voice"),
                trailing:TextButton(onPressed:_busy||r['count']>=r['capacity']?null:()=>_join(r['code']),child:Text(r['count']>=r['capacity']?'Full':'Join room')))),
            ]);
          }),
          SectionLabel(l.voiceByCode),
          Panel(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _code,
                          textCapitalization: TextCapitalization.characters,
                          autocorrect: false,
                          decoration: const InputDecoration(hintText: 'ABC234'),
                          onSubmitted: (_) => _joinTyped(),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(style: _inline, onPressed: _busy ? null : _joinTyped, child: Text(l.voiceJoinCode)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(l.voiceCodeHelp, style: TextStyle(color: t.muted, fontSize: 12)),
                  const SizedBox(height: 4),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      icon: const Icon(Icons.add),
                      label: Text(l.voiceCreate),
                      onPressed: _busy ? null : _create,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _call(BuildContext context, VoiceSession s) {
    final t = tokensOf(context);
    final l = context.l10n;
    if (s.failure != null) {
      final why = switch (s.failure) {
        'call_declined' => 'Call declined',
        'microphone' => l.voiceFailedMicrophone,
        'audio_device' => 'Audio device unavailable. Choose a replacement in Voice devices before rejoining.',
        'voice_room_full' => l.errorVoiceRoomFull,
        'voice_room_unknown' => l.errorVoiceRoomUnknown,
        _ => l.voiceFailedDisconnected,
      };
      return ListView(
        padding: EdgeInsets.fromLTRB(24, 72 + glassTop(context), 24, 24),
        children: [
          Text(
            why,
            textAlign: TextAlign.center,
            style: TextStyle(color: t.muted),
          ),
          const SizedBox(height: 16),
          Center(
            child: Wrap(
              spacing: 8,
              children: [
                if(s.failure!='call_declined'&&!s.answeringInvitation) FilledButton(
                  style: _inline,
                  onPressed: () {
                    final code = s.code;
                    _leave().then((_) => _join(code));
                  },
                  child: Text(l.voiceRejoin),
                ),
                OutlinedButton(onPressed: _leave, child: Text(l.voiceLeave)),
              ],
            ),
          ),
        ],
      );
    }
    final room = s.roster.room;
    if (!s.connected || room == null) {
      return const Center(child: CircularProgressIndicator());
    }
    final peers = s.roster.peers.values.toList()..sort((a, b) => a.name.compareTo(b.name));
    final me = VoicePeer(id: s.roster.self ?? '', name: s.roster.selfName, muted: s.muted, speaking: s.speaking)
      ..linked = true;
    return Padding(
      // Clear of the glass header; the call does not scroll under it.
      padding: EdgeInsets.only(top: glassTop(context)),
      child: Column(
        children: [
          ListTile(
            title: Text(room.kind=='conversation'?(room.title=='dm'?'Private call':'Group call'):room.kind=='public'?'Public room ${room.code}':room.isGame ? l.voiceGameRoom(gameName(room.title), room.code) : l.voiceCodeRoom(room.code)),
            subtitle: Text(l.voiceCount(peers.length + 1, room.maxMembers)),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              if (widget.desktop) ScreenShareButton(session: s),
              CameraButton(session: s),
              if(room.kind!='conversation') IconButton(
              tooltip: l.voiceCopyCode,
              icon: const Icon(Icons.copy),
              onPressed: () => copyToClipboard(context, room.code, l.voiceCodeCopied),
              ),
            ]),
          ),
          const Divider(height: 1),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 8),
              children: [
                _PeerTile(api: widget.api, peer: me, self: true, session: s),
                CameraTile(session: s, screen: true, expand: () => setState(() => _focused = (peer: null, screen: true))),
                CameraTile(session: s, expand: () => setState(() => _focused = (peer: null, screen: false))),
                for (final p in peers) ...[
                  _PeerTile(key: ValueKey(p.id), api: widget.api, peer: p, session: s),
                  CameraTile(key: ValueKey('screen:${p.id}'), session: s, peer: p, screen: true, expand: () => setState(() => _focused = (peer: p.id, screen: true))),
                  CameraTile(key: ValueKey('video:${p.id}'), session: s, peer: p, expand: () => setState(() => _focused = (peer: p.id, screen: false))),
                ],
                if (peers.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      room.kind=='conversation'?'Waiting for someone to join…':l.voiceAlone(room.code),
                      textAlign: TextAlign.center,
                      style: TextStyle(color: t.muted),
                    ),
                  ),
              ],
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Row(
                children: [
                  if (!widget.desktop)
                    IconButton.filledTonal(
                      tooltip: l.voiceSpeaker,
                      isSelected: s.speaker,
                      icon: const Icon(Icons.volume_down),
                      selectedIcon: const Icon(Icons.volume_up),
                      onPressed: s.toggleSpeaker,
                    ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton.icon(
                      // A plain backgroundBuilder, or the theme's gradient paints over the red.
                      style: s.microphoneMuted
                          ? FilledButton.styleFrom(
                              backgroundColor: t.bad,
                            ).copyWith(backgroundBuilder: (_, _, child) => child!)
                          : null,
                      icon: Icon(s.microphoneMuted ? Icons.mic_off : Icons.mic),
                      label: Text(s.deafened ? 'Unmute both' : s.microphoneMuted ? l.voiceUnmute : l.voiceMute, maxLines: 1, overflow: TextOverflow.ellipsis),
                      onPressed: s.toggleMute,
                    ),
                  ),
                  const SizedBox(width: 12),
                  OutlinedButton.icon(icon: const Icon(Icons.call_end), label: Text(l.voiceLeave), onPressed: _leave),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One person in the call. The ring around the avatar is the speaking light.
class _PeerTile extends StatefulWidget {
  final OpenPakApi api;
  const _PeerTile({super.key, required this.api, required this.peer, required this.session, this.self = false});
  final VoiceSession session;
  final VoicePeer peer;
  final bool self;
  @override
  State<_PeerTile> createState() => _PeerTileState();
}

class _PeerTileState extends State<_PeerTile> {
  bool expanded = false;

  @override
  Widget build(BuildContext context) {
    final peer = widget.peer;
    final self = widget.self;
    final api = widget.api;
    final session = widget.session;
    final volume = session.playback.volume(peer.id);
    final percent = '${(volume * 100).round()}%';
    final silent = session.playback.silenced(peer.id);
    final t = tokensOf(context);
    final l = context.l10n;
    final talking = peer.speaking && !peer.muted && (self || (peer.linked && !session.deafened && !silent && volume > 0));
    final status = self && session.deafened
        ? 'Deafened'
        : !self && (silent || volume == 0)
        ? 'Muted for you'
        : peer.muted
        ? l.voiceMuted
        : talking
        ? l.voiceSpeaking
        : !peer.linked
        ? l.voiceConnecting
        : null;
    return Column(children: [
    ListTile(
      leading: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: talking ? t.ok : Colors.transparent, width: 3),
        ),
        child: PlayerAvatar(api: api, peer: peer.id, self: self, name: peer.name, contextLabel: 'Voice participant'),
      ),
      title: Text(self ? l.voiceYou(peer.name) : peer.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: status == null ? null : Text(status, style: TextStyle(color: talking ? t.ok : t.muted)),
      trailing: self
          ? IconButton(
              tooltip: session.deafened ? 'Undeafen' : 'Deafen',
              icon: Icon(session.deafened ? Icons.headset_off_outlined : Icons.headphones_outlined,
                  color: session.deafened ? t.bad : null),
              onPressed: session.toggleDeafen,
            )
          : IconButton(
              tooltip: 'Listening controls for ${peer.name}',
              icon: Icon(silent || volume == 0 ? Icons.volume_off_outlined : Icons.tune),
              onPressed: () => setState(() => expanded = !expanded),
            ),
    ),
    if (expanded && !self)
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(children: [
          IconButton(
            tooltip: silent ? 'Unmute for me' : 'Mute for me',
            onPressed: () => session.adjustPeer(peer.id, silence: !silent),
            icon: Icon(silent ? Icons.volume_off : Icons.volume_up),
          ),
          Expanded(child: Semantics(
            label: 'Volume for ${peer.name}',
            child: Slider(
              value: volume,
              max: 2,
              divisions: 40,
              label: percent,
              semanticFormatterCallback: (v) => '${(v * 100).round()}%',
              onChanged: (v) => session.adjustPeer(peer.id, level: v),
            ),
          )),
          Text(percent),
          IconButton(
            tooltip: 'Reset listening controls',
            icon: const Icon(Icons.restart_alt),
            onPressed: () => session.adjustPeer(peer.id, silence: false, level: 1),
          ),
        ]),
      ),
    if (expanded && !self && peer.linked)
      _QualityLine(key: ObjectKey(peer), session:session, peer:peer.id),
    ]);

  }
}

class _QualityLine extends StatefulWidget {
  const _QualityLine({super.key,required this.session,required this.peer});
  final VoiceSession session;
  final String peer;
  @override
  State<_QualityLine> createState()=>_QualityLineState();
}

class _QualityLineState extends State<_QualityLine>{
  VoiceQuality? sample;
  bool waiting=true;
  Timer? timer;
  @override
  void initState(){
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) { if(mounted) refresh(); });
  }
  Future<void> refresh()async{
    if(ModalRoute.of(context)?.isCurrent!=false){
      final value=await widget.session.audioQuality(widget.peer);
      if(!mounted)return;
      setState((){sample=value;waiting=false;});
    }
    timer=Timer(const Duration(seconds:2),refresh);
  }
  @override
  void dispose(){
    timer?.cancel();
    super.dispose();
  }
  @override
  Widget build(BuildContext context){
    final rtt=sample?.roundTripMs;
    final jitter=sample?.jitterMs;
    final loss=sample?.lossPercent;
    final readings=[
      if(rtt!=null)'Ping $rtt ms',
      if(jitter!=null)'Jitter $jitter ms',
      if(loss!=null)'Loss ${loss.toStringAsFixed(1)}%',
    ];
    return Padding(padding:const EdgeInsets.only(bottom:10,left:12,right:12),
      child:Tooltip(message:'Round-trip delay, variation in audio arrival time and incoming packet loss since this stream started.',
        child:Text(waiting?'Checking audio connection…':readings.isEmpty?'Audio statistics unavailable':readings.join('  ·  '),textAlign:TextAlign.center,style:Theme.of(context).textTheme.labelSmall)));
  }
}
