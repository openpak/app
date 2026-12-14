import 'package:flutter/material.dart';
import 'theme.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'l10n.dart';

String? consoleCode(String? raw) {
  final value = raw?.trim().toUpperCase() ?? '';
  if (RegExp(
    r'^(?:2[4-9][0-9]{3}|[0-9]{6}|[A-Z0-9]{4}-?[A-Z0-9]{4})$',
  ).hasMatch(value)) {
    return value;
  }
  return null;
}

class ConsoleScan extends StatefulWidget {
  const ConsoleScan({super.key});
  @override
  State<ConsoleScan> createState() => _ConsoleScanState();
}

class _ConsoleScanState extends State<ConsoleScan> {
  bool done = false;
  bool invalid = false;
  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      appBar: AppBar(flexibleSpace: const SectionSurface(), title: Text(l.scanConsole)),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: MobileScanner(
                errorBuilder: (_, _) => Center(child: Text(l.cameraFailed)),
                onDetect: (capture) {
                  if (done) return;
                  for (final barcode in capture.barcodes) {
                    if (barcode.format != BarcodeFormat.qrCode) continue;
                    final code = consoleCode(barcode.rawValue);
                    if (code != null) {
                      done = true;
                      Navigator.pop(context, code);
                      return;
                    }
                  }
                  if (!invalid) setState(() => invalid = true);
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(invalid ? l.scanInvalid : l.accountLinkWfcField),
            ),
          ],
        ),
      ),
    );
  }
}
