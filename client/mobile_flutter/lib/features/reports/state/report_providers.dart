import 'dart:io';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:uuid/uuid.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/offline_queue.dart';
import '../../../shared/models/field_report.dart';
import '../data/field_report_repository.dart';
import '../data/my_reports_store.dart';

final fieldReportRepositoryProvider = Provider((ref) => FieldReportRepository());
final myReportsStoreProvider = Provider((ref) => MyReportsStore());
final _fieldReportQueueProvider = Provider((ref) => OfflineQueue('field_reports'));

const _uuid = Uuid();

sealed class SubmitState {
  const SubmitState();
}
class SubmitIdle extends SubmitState { const SubmitIdle(); }
class SubmitInProgress extends SubmitState {
  final String stage;
  const SubmitInProgress(this.stage);
}
class SubmitSucceeded extends SubmitState {
  final FieldReport report;
  const SubmitSucceeded(this.report);
}
class SubmitQueuedOffline extends SubmitState {
  const SubmitQueuedOffline();
}
class SubmitFailed extends SubmitState {
  final String message;
  const SubmitFailed(this.message);
}

/// Owns the full submit pipeline: get a GPS fix -> (optionally) upload a
/// photo -> POST /field-reports, with an offline fallback that queues the
/// submission (never the photo bytes themselves — only an already-uploaded
/// key, or no photo, since a multi-MB photo sitting in a JSON queue file
/// isn't reasonable) for automatic retry once connectivity returns.
class ReportSubmissionController extends StateNotifier<SubmitState> {
  final FieldReportRepository _repo;
  final MyReportsStore _store;
  final OfflineQueue _queue;

  ReportSubmissionController(this._repo, this._store, this._queue) : super(const SubmitIdle());

  Future<Position> _capturePosition() async {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      throw const ApiException(
        code: 'LOCATION_PERMISSION_DENIED',
        message: 'Location access is required to attach an accurate position to this report.',
      );
    }
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw const ApiException(code: 'LOCATION_DISABLED', message: 'Turn on device location to submit a report.');
    }
    return Geolocator.getCurrentPosition(
      desiredAccuracy: LocationAccuracy.high,
      timeLimit: const Duration(seconds: 20),
    );
  }

  Future<void> submit({
    required FieldReportType type,
    required ReportSeverity severity,
    File? photoFile,
    String? photoContentType,
    String? note,
  }) async {
    state = const SubmitInProgress('Getting your location…');
    final capturedAt = DateTime.now();
    final clientReportId = _uuid.v4();

    late final Position position;
    try {
      position = await _capturePosition();
    } on ApiException catch (e) {
      state = SubmitFailed(e.message);
      return;
    } catch (_) {
      state = const SubmitFailed('Could not get a GPS fix. Move to an open area and try again.');
      return;
    }

    var photoKeys = <String>[];
    if (photoFile != null && photoContentType != null) {
      state = const SubmitInProgress('Uploading photo…');
      try {
        final key = await _repo.uploadPhoto(photoFile, contentType: photoContentType);
        photoKeys = [key];
      } on ApiException catch (e) {
        // A photo is a nice-to-have on a report, not a blocker — if the
        // upload fails (usually no signal), continue and submit the report
        // without it rather than losing the whole report.
        if (!e.isNetworkError) rethrow;
      }
    }

    await _store.add(LocalReportRecord(
      clientReportId: clientReportId,
      typeLabel: type.label,
      severityLabel: severity.label,
      createdAt: capturedAt,
      queued: true,
    ));

    state = const SubmitInProgress('Sending report…');
    try {
      final report = await _repo.submit(
        clientReportId: clientReportId,
        lon: position.longitude,
        lat: position.latitude,
        gpsAccuracyM: position.accuracy,
        type: type,
        severity: severity,
        photoKeys: photoKeys,
        note: note,
        capturedAt: capturedAt,
      );
      await _store.updateByClientReportId(clientReportId, reportId: report.id, queued: false);
      state = SubmitSucceeded(report);
    } on ApiException catch (e) {
      if (e.isNetworkError) {
        await _queue.enqueue({
          'client_report_id': clientReportId,
          'lon': position.longitude,
          'lat': position.latitude,
          'gps_accuracy_m': position.accuracy,
          'type': type.apiValue,
          'severity': severity.apiValue,
          'photo_keys': photoKeys,
          if (note != null && note.isNotEmpty) 'note': note,
          'captured_at': capturedAt.toUtc().toIso8601String(),
        });
        state = const SubmitQueuedOffline();
      } else {
        state = SubmitFailed(e.message);
      }
    }
  }

  void reset() => state = const SubmitIdle();

  /// Attempts to send every queued report — call on app start and whenever
  /// connectivity comes back (see main.dart's ConnectivityPlus listener).
  Future<int> flushQueue() async {
    final pending = await _queue.peekAll();
    var sent = 0;
    for (final item in pending) {
      try {
        final report = await _repo.submit(
          clientReportId: item['client_report_id'] as String,
          lon: (item['lon'] as num).toDouble(),
          lat: (item['lat'] as num).toDouble(),
          gpsAccuracyM: (item['gps_accuracy_m'] as num?)?.toDouble(),
          type: FieldReportType.fromApi(item['type'] as String),
          severity: ReportSeverity.fromApi(item['severity'] as String?),
          photoKeys: (item['photo_keys'] as List?)?.cast<String>() ?? const [],
          note: item['note'] as String?,
          capturedAt: DateTime.tryParse(item['captured_at'] as String? ?? '') ?? DateTime.now(),
        );
        await _store.updateByClientReportId(item['client_report_id'] as String, reportId: report.id, queued: false);
        await _queue.removeAll([item]);
        sent++;
      } on ApiException catch (e) {
        if (!e.isNetworkError) {
          // Server rejected it outright (e.g. captured_at now outside the
          // 7-day window) — stop retrying this one forever; drop it rather
          // than let it jam every future flush attempt.
          await _queue.removeAll([item]);
        }
        // Network errors: leave queued, try again next flush.
      }
    }
    return sent;
  }
}

final reportSubmissionControllerProvider =
    StateNotifierProvider.autoDispose<ReportSubmissionController, SubmitState>((ref) {
  return ReportSubmissionController(
    ref.watch(fieldReportRepositoryProvider),
    ref.watch(myReportsStoreProvider),
    ref.watch(_fieldReportQueueProvider),
  );
});

/// "My reports" list — local history, each entry re-fetched live for its
/// current status (pending/confirmed/rejected) whenever this provider is
/// (re)read.
final myReportsProvider = FutureProvider.autoDispose<List<_MyReportView>>((ref) async {
  final store = ref.watch(myReportsStoreProvider);
  final repo = ref.watch(fieldReportRepositoryProvider);
  final records = await store.all();
  final views = <_MyReportView>[];
  for (final record in records) {
    if (record.queued || record.reportId == null) {
      views.add(_MyReportView.local(record));
      continue;
    }
    try {
      final report = await repo.getById(record.reportId!);
      views.add(_MyReportView.live(record, report));
    } catch (_) {
      views.add(_MyReportView.local(record));
    }
  }
  return views;
});

class _MyReportView {
  final LocalReportRecord record;
  final FieldReport? live;
  const _MyReportView.local(this.record) : live = null;
  const _MyReportView.live(this.record, this.live);

  bool get isQueued => record.queued;
  String get typeLabel => live?.type.label ?? record.typeLabel;
  String get severityLabel => live?.severity.label ?? record.severityLabel;
  String get statusLabel => isQueued ? 'Waiting to send' : (live?.status.label ?? 'Submitted');
  DateTime get createdAt => live?.createdAt ?? record.createdAt;
}
