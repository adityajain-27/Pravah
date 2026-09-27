import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import '../../../core/database/app_database.dart';
import '../../../core/services/connectivity_service.dart';
import '../../../shared/models/field_report.dart';
import '../data/field_reports_repository.dart';
import '../data/offline_report_queue.dart';

final fieldReportsRepositoryProvider = Provider((ref) => FieldReportsRepository());
final offlineReportQueueProvider = Provider((ref) => OfflineReportQueue(ref.watch(fieldReportsRepositoryProvider)));

/// Field Officer's verification queue — pending reports only, newest
/// first (server default ordering). REPORT_VERIFIERS-gated server-side;
/// only ever watched from officer screens.
final pendingReportsProvider = FutureProvider.autoDispose<List<FieldReport>>((ref) async {
  final repo = ref.watch(fieldReportsRepositoryProvider);
  final result = await repo.list(status: 'pending', limit: 50);
  return result.reports;
});

/// Live count of reports still sitting in the local offline queue —
/// drives the "N reports waiting to sync" banner on the report screen.
final queuedReportCountProvider = StreamProvider<int>((ref) {
  return AppDatabase.instance.watchQueuedReportCount();
});

/// Instantiated once from PravaahApp: whenever connectivity returns,
/// attempt to flush the whole offline report queue, then refresh
/// whatever's currently watching pendingReportsProvider so a newly-synced
/// report shows up in the officer's queue without a manual pull-to-refresh.
final reportQueueFlusherProvider = Provider<void>((ref) {
  final queue = ref.watch(offlineReportQueueProvider);
  final sub = ConnectivityService.onStatusChange.listen((online) async {
    if (!online) return;
    final sent = await queue.flush();
    if (sent > 0) ref.invalidate(pendingReportsProvider);
  });
  ref.onDispose(sub.cancel);
});

class ReportActionController extends StateNotifier<AsyncValue<void>> {
  ReportActionController(this._repo) : super(const AsyncData(null));
  final FieldReportsRepository _repo;

  Future<FieldReport?> setStatus(int id, String status) async {
    state = const AsyncLoading();
    try {
      final updated = await _repo.updateStatus(id, status);
      state = const AsyncData(null);
      return updated;
    } catch (err, st) {
      state = AsyncError(err, st);
      return null;
    }
  }
}

final reportActionControllerProvider =
    StateNotifierProvider.autoDispose<ReportActionController, AsyncValue<void>>((ref) {
  return ReportActionController(ref.watch(fieldReportsRepositoryProvider));
});

/// Drives the report-submission screen's state machine: idle → (optional)
/// uploading photo → submitting → done/queued-offline/error. Kept as one
/// controller so the screen only ever renders one state instead of
/// juggling several separate futures.
sealed class SubmitReportState {
  const SubmitReportState();
}

class SubmitIdle extends SubmitReportState {
  const SubmitIdle();
}

class SubmitUploadingPhoto extends SubmitReportState {
  const SubmitUploadingPhoto();
}

class SubmitInFlight extends SubmitReportState {
  const SubmitInFlight();
}

class SubmitSuccess extends SubmitReportState {
  final FieldReport report;
  final bool wasDuplicate;
  const SubmitSuccess(this.report, this.wasDuplicate);
}

/// The device had no connectivity (checked up front) or the request
/// itself failed mid-flight — either way the report is now durably saved
/// in the local Drift queue and will go out automatically once
/// connectivity returns (see reportQueueFlusherProvider), or the person
/// can trigger it manually from the queue banner.
class SubmitQueuedOffline extends SubmitReportState {
  const SubmitQueuedOffline();
}

class SubmitFailure extends SubmitReportState {
  final String message;
  const SubmitFailure(this.message);
}

class SubmitReportController extends StateNotifier<SubmitReportState> {
  SubmitReportController(this._repo, this._offlineQueue) : super(const SubmitIdle());
  final FieldReportsRepository _repo;
  final OfflineReportQueue _offlineQueue;
  static const _uuid = Uuid();

  /// One client_report_id per submission attempt — generated once and
  /// reused across retries so a retried submit after a dropped connection
  /// is idempotent server-side (field-report.service.js#submitReport
  /// dedupes on this exact field).
  String? _clientReportId;
  String get clientReportId => _clientReportId ??= _uuid.v4();

  void reset() {
    _clientReportId = null;
    state = const SubmitIdle();
  }

  Future<void> submit({
    required double lon,
    required double lat,
    required String type,
    required String severity,
    File? photo,
    double? gpsAccuracyM,
    String? note,
  }) async {
    final online = await ConnectivityService.isOnline;
    if (!online) {
      await _offlineQueue.enqueue(
        clientReportId: clientReportId,
        lon: lon,
        lat: lat,
        type: type,
        severity: severity,
        capturedAt: DateTime.now(),
        gpsAccuracyM: gpsAccuracyM,
        note: note,
        photo: photo,
      );
      state = const SubmitQueuedOffline();
      return;
    }

    try {
      final photoKeys = <String>[];
      if (photo != null) {
        state = const SubmitUploadingPhoto();
        final lower = photo.path.toLowerCase();
        final contentType =
            lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        final key = await _repo.uploadPhoto(photo, contentType: contentType);
        photoKeys.add(key);
      }

      state = const SubmitInFlight();
      final result = await _repo.submit(
        clientReportId: clientReportId,
        lon: lon,
        lat: lat,
        type: type,
        severity: severity,
        capturedAt: DateTime.now(),
        gpsAccuracyM: gpsAccuracyM,
        photoKeys: photoKeys,
        note: note,
      );
      state = SubmitSuccess(result.report, result.wasDuplicate);
    } catch (err) {
      // The connectivity check up front passed, but the request itself
      // still failed mid-flight (dropped signal, server hiccup) — queue
      // it rather than losing the report the person already captured.
      try {
        await _offlineQueue.enqueue(
          clientReportId: clientReportId,
          lon: lon,
          lat: lat,
          type: type,
          severity: severity,
          capturedAt: DateTime.now(),
          gpsAccuracyM: gpsAccuracyM,
          note: note,
          photo: photo,
        );
        state = const SubmitQueuedOffline();
      } catch (_) {
        state = SubmitFailure(err.toString());
      }
    }
  }
}

final submitReportControllerProvider =
    StateNotifierProvider.autoDispose<SubmitReportController, SubmitReportState>((ref) {
  return SubmitReportController(
    ref.watch(fieldReportsRepositoryProvider),
    ref.watch(offlineReportQueueProvider),
  );
});
