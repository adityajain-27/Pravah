import 'dart:convert';
import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// A durable, on-device, append-only queue backed by a single JSON file per
/// queue name — deliberately not a real database. This app only ever queues
/// two things (GPS pings, field reports) while offline, both bounded and
/// both already idempotent server-side (gps.validation.js batch cap 500;
/// field-report submit is idempotent on client_report_id), so a plain JSON
/// array read-modify-write is enough and needs no build_runner step.
///
/// NOT safe for high-frequency concurrent writers — this app only ever
/// writes from one isolate (the main one), sequentially, awaited.
class OfflineQueue {
  final String name;
  OfflineQueue(this.name);

  Future<File> _file() async {
    final dir = await getApplicationDocumentsDirectory();
    final queueDir = Directory(p.join(dir.path, 'pravah_offline_queue'));
    if (!await queueDir.exists()) await queueDir.create(recursive: true);
    return File(p.join(queueDir.path, '$name.json'));
  }

  Future<List<Map<String, dynamic>>> _readAll() async {
    final file = await _file();
    if (!await file.exists()) return [];
    try {
      final raw = await file.readAsString();
      if (raw.trim().isEmpty) return [];
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded.cast<Map<String, dynamic>>();
    } catch (_) {
      // Corrupt queue file (e.g. app killed mid-write) — better to drop the
      // queue than crash every screen that touches it on boot.
      return [];
    }
  }

  Future<void> _writeAll(List<Map<String, dynamic>> items) async {
    final file = await _file();
    await file.writeAsString(jsonEncode(items));
  }

  Future<void> enqueue(Map<String, dynamic> item) async {
    final items = await _readAll();
    items.add(item);
    await _writeAll(items);
  }

  Future<List<Map<String, dynamic>>> peekAll() => _readAll();

  Future<int> length() async => (await _readAll()).length;

  /// Removes exactly the given items (by reference equality on their
  /// content) after a successful flush — called after the caller has
  /// confirmed the server accepted them.
  Future<void> removeAll(List<Map<String, dynamic>> toRemove) async {
    final items = await _readAll();
    final remaining = items.where((item) => !toRemove.any((r) => _sameItem(r, item))).toList();
    await _writeAll(remaining);
  }

  Future<void> clear() async {
    final file = await _file();
    if (await file.exists()) await file.delete();
  }

  bool _sameItem(Map<String, dynamic> a, Map<String, dynamic> b) {
    return jsonEncode(a) == jsonEncode(b);
  }
}
