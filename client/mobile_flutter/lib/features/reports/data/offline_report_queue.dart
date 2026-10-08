import 'dart:io';

import 'package:drift/drift.dart' show Value;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import '../../../core/database/app_database.dart';
import 'field_reports_repository.dart';

/// Durable local queue for a field report submitted with no signal. The
/// photo (if any) is copied off the camera plugin's temp file into this
/// app's own documents directory first — that temp file isn't guaranteed
/// to survive until connectivity returns and the queue gets flushed.
class OfflineReportQueue {
  OfflineReportQueue(this._repo);
  final FieldReportsRepository _repo;

  bool _flushing = false;

  Future<void> enqueue({
    required String clientReportId,
    required double lon,
    required double lat,
    required String type,
    required String severity,
    required DateTime capturedAt,
    double? gpsAccuracyM,
    String? note,
    File? photo,
  }) async {
    String? storedPath;
    if (photo != null) {
      final dir = await getApplicationDocumentsDirectory();
      final queueDir = Directory(p.join(dir.path, 'queued_reports'));
      if (!await queueDir.exists()) await queueDir.create(recursive: true);
      final dest = p.join(queueDir.path, '$clientReportId${p.extension(photo.path)}');
      storedPath = (await photo.copy(dest)).path;
    }

    await AppDatabase.instance.enqueueReport(
      PendingFieldReportsCompanion.insert(
        clientReportId: clientReportId,
        lon: lon,
        lat: lat,
        type: type,
        severity: severity,
        capturedAt: capturedAt,
        gpsAccuracyM: Value(gpsAccuracyM),
        note: Value(note),
        photoPath: Value(storedPath),
      ),
    );
  }

  /// Tries every queued report, oldest first. A single report's failure
  /// (still offline, or a real server rejection) is recorded on that row
  /// and skipped so it never blocks the rest of the queue from being
  /// attempted. Guarded so overlapping triggers (timer + connectivity
  /// change) don't run two flushes at once.
  Future<int> flush() async {
    if (_flushing) return 0;
    _flushing = true;
    try {
      final queued = await AppDatabase.instance.allQueuedReports();
      var sent = 0;
      for (final q in queued) {
        try {
          final photoKeys = <String>[];
          if (q.photoPath != null) {
            final file = File(q.photoPath!);
            if (file.existsSync()) {
              final lower = file.path.toLowerCase();
              final contentType =
                  lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
              photoKeys.add(await _repo.uploadPhoto(file, contentType: contentType));
            }
          }
          await _repo.submit(
            clientReportId: q.clientReportId,
            lon: q.lon,
            lat: q.lat,
            type: q.type,
            severity: q.severity,
            capturedAt: q.capturedAt,
            gpsAccuracyM: q.gpsAccuracyM,
            photoKeys: photoKeys,
            note: q.note,
          );
          await AppDatabase.instance.deleteReport(q.clientReportId);
          if (q.photoPath != null) {
            final f = File(q.photoPath!);
            if (f.existsSync()) await f.delete();
          }
          sent++;
        } catch (err) {
          await AppDatabase.instance.markReportError(q.clientReportId, err.toString());
        }
      }
      return sent;
    } finally {
      _flushing = false;
    }
  }
}