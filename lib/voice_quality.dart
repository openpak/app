part of 'voice.dart';

/// Audio-only summaries. Never keep raw ICE reports or network addresses.
class VoiceQuality {
  const VoiceQuality({
    this.roundTripMs,
    this.jitterMs,
    this.lost,
    this.received,
  });
  final int? roundTripMs, jitterMs, lost, received;

  double? get lossPercent {
    final l = lost, r = received;
    if (l == null || r == null || l + r == 0) return null;
    return l * 100 / (l + r);
  }

  static VoiceQuality fromReports(List<StatsReport> reports) {
    num? number(dynamic value) {
      final n = value is num ? value : num.tryParse('$value');
      return n != null && n.isFinite && n >= 0 ? n : null;
    }

    int? ms(dynamic value) {
      final seconds = number(value);
      return seconds == null || seconds > 86400
          ? null
          : (seconds * 1000).round();
    }

    final audio = reports
        .where(
          (r) =>
              r.type == 'inbound-rtp' &&
              (r.values['kind'] ?? r.values['mediaType']) == 'audio',
        )
        .firstOrNull;
    final transport = reports
        .where(
          (r) =>
              r.type == 'transport' &&
              (audio?.values['transportId'] == null ||
                  r.id == audio!.values['transportId']),
        )
        .firstOrNull;
    final selected = transport?.values['selectedCandidatePairId'];
    final pairs = reports.where(
      (r) => r.type == 'candidate-pair' && r.values['state'] == 'succeeded',
    );
    final pair = selected != null
        ? pairs.where((r) => r.id == selected).firstOrNull
        : pairs.where((r) => r.values['nominated'] == true).firstOrNull;
    return VoiceQuality(
      roundTripMs: ms(pair?.values['currentRoundTripTime']),
      jitterMs: ms(audio?.values['jitter']),
      received: number(audio?.values['packetsReceived'])?.toInt(),
      lost: number(audio?.values['packetsLost'])?.toInt(),
    );
  }
}
