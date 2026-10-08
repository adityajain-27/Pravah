import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import '../../../core/database/app_database.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/connectivity_service.dart';
import '../../../core/storage/secure_storage.dart';
import '../../auth/state/auth_controller.dart';
import '../../../shared/models/field_report.dart';
import '../data/field_reports_repository.dart';
import '../data/offline_report_queue.dart';

final fieldReportsRepositoryProvider = Provider((ref) => FieldReportsRepository());
final offlineReportQueueProvider = Provider((ref) => OfflineReportQueue(ref.watch(fieldReportsRepositoryProvider)));

/// District-wide verification queue. NOT shown to Field Officers any more
/// (that lives on the web command center); kept only because
/// ReportDetailScreen still invalidates it.
final pendingReportsProvider = FutureProvider.autoDispose<List<FieldReport>>((ref) async {
  final repo = ref.watch(fieldReportsRepositoryProvider);
  final result = await repo.list(status: 'pending', limit: 50);
  return result.reports;
});

/// Reports submitted BY the logged-in user, newest first, with status.
final myReportsProvider = FutureProvider.autoDispose<List<FieldReport>>((ref) async {
  final repo = ref.watch(fieldReportsRepositoryProvider);
  final auth = ref.watch(authControllerProvider);
  final result = await repo.mine(limit: 50, userId: auth is AuthLoggedIn ? auth.user.id : null);
  return result.reports;
});

/// Reports saved on this phone that haven't reached the server yet.
final queuedReportsProvider = StreamProvider.autoDispose<List<QueuedFieldReport>>((ref) {
  return AppDatabase.instance.watchQueuedReports();
});

/// Live count of reports still sitting in the local offline queue —
/// drives the "N reports waiting to sync" banner on the report screen.
final queuedReportCountProvider = StreamProvider<int>((ref) {
  return AppDatabase.instance.watchQueuedReportCount();
});

/// Instantiated once from PravaahApp. Flushes the offline queue:
///  - right at app start,
///  - whenever connectivity changes to online,
///  - every 45s while the app is alive (covers "wifi but no internet" and
///    connectivity_plus reporting wrong values on some phones).
final reportQueueFlusherProvider = Provider<void>((ref) {
  final queue = ref.watch(offlineReportQueueProvider);

  // A report the server keeps rejecting must not be re-uploaded (photo and
  // all) every 45s forever — back off 45s, 90s, 3m, 6m, then every 10m.
  const backoffSecs = [45, 90, 180, 360, 600];
  var failures = 0;
  var nextAllowed = DateTime.fromMillisecondsSinceEpoch(0);

  Future<void> run({bool force = false}) async {
    if (!force && DateTime.now().isBefore(nextAllowed)) return;
    try {
      if (await SecureStorage.accessToken == null) return; // logged out
      final pending = await AppDatabase.instance.allQueuedReports();
      if (pending.isEmpty) {
        failures = 0;
        return;
      }
      final sent = await queue.flush();
      if (sent > 0) ref.invalidate(myReportsProvider);
      if (sent < pending.length) {
        final secs = backoffSecs[failures < backoffSecs.length ? failures : backoffSecs.length - 1];
        failures++;
        nextAllowed = DateTime.now().add(Duration(seconds: secs));
      } else {
        failures = 0;
      }
    } catch (_) {}
  }

  final sub = ConnectivityService.onStatusChange.listen((online) {
    if (online) run(force: true);
  });
  final timer = Timer.periodic(const Duration(seconds: 45), (_) => run());
  run(force: true);

  ref.onDispose(() {
    sub.cancel();
    timer.cancel();
  });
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
/// uploading photo → submitting → done/queued-offline/error.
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

/// Saved locally because the network genuinely failed (offline, timeout,
/// gateway down). [slowConnection] = we DID have a connection but it was
/// too slow / the server too slow to answer in time.
class SubmitQueuedOffline extends SubmitReportState {
  final bool slowConnection;
  const SubmitQueuedOffline({this.slowConnection = false});
}

class SubmitFailure extends SubmitReportState {
  final String message;
  const SubmitFailure(this.message);
}

class SubmitReportController extends StateNotifier<SubmitReportState> {
  SubmitReportController(this._repo, this._offlineQueue, {this.onSubmitted}) : super(const SubmitIdle());
  final FieldReportsRepository _repo;
  final OfflineReportQueue _offlineQueue;
  final void Function()? onSubmitted;
  static const _uuid = Uuid();

  /// One client_report_id per submission, reused across retries so a retry
  /// is idempotent server-side.
  String? _clientReportId;
  String get clientReportId => _clientReportId ??= _uuid.v4();

  void reset() {
    _clientReportId = null;
    state = const SubmitIdle();
  }

  /// Only genuine connectivity problems get queued. A real server
  /// rejection (400/401/403/500…) must be shown to the user, not hidden
  /// behind "saved, will sync".
  static bool _isNetworkProblem(Object err) {
    if (err is SocketException || err is TimeoutException) return true;
    if (err is ApiException) {
      if (err.code == 'OFFLINE' || err.code == 'TIMEOUT') return true;
      return const {502, 503, 504}.contains(err.statusCode);
    }
    return false;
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
    // Double-tap guard: set busy state synchronously, before any await.
    if (state is SubmitInFlight || state is SubmitUploadingPhoto) return;
    state = const SubmitInFlight();
    final capturedAt = DateTime.now();

    try {
      final photoKeys = <String>[];
      if (photo != null) {
        state = const SubmitUploadingPhoto();
        final lower = photo.path.toLowerCase();
        final contentType =
            lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        photoKeys.add(await _repo.uploadPhoto(photo, contentType: contentType));
      }

      if (!mounted) return;
      state = const SubmitInFlight();
      final result = await _repo.submit(
        clientReportId: clientReportId,
        lon: lon,
        lat: lat,
        type: type,
        severity: severity,
        capturedAt: capturedAt,
        gpsAccuracyM: gpsAccuracyM,
        photoKeys: photoKeys,
        note: note,
      );
      if (!mounted) return;
      state = SubmitSuccess(result.report, result.wasDuplicate);
      try {
        onSubmitted?.call();
      } catch (_) {}
    } catch (err) {
      if (!mounted) return;
      if (_isNetworkProblem(err)) {
        final slow = err is TimeoutException ||
            (err is ApiException && (err.code == 'TIMEOUT' || (err.statusCode ?? 0) >= 500));
        await _saveForLater(
          lon: lon,
          lat: lat,
          type: type,
          severity: severity,
          capturedAt: capturedAt,
          gpsAccuracyM: gpsAccuracyM,
          note: note,
          photo: photo,
          slow: slow,
        );
      } else {
        state = SubmitFailure(err is ApiException ? err.message : err.toString());
      }
    }
  }

  Future<void> _saveForLater({
    required double lon,
    required double lat,
    required String type,
    required String severity,
    required DateTime capturedAt,
    double? gpsAccuracyM,
    String? note,
    File? photo,
    required bool slow,
  }) async {
    try {
      await _offlineQueue.enqueue(
        clientReportId: clientReportId,
        lon: lon,
        lat: lat,
        type: type,
        severity: severity,
        capturedAt: capturedAt,
        gpsAccuracyM: gpsAccuracyM,
        note: note,
        photo: photo,
      );
      if (mounted) state = SubmitQueuedOffline(slowConnection: slow);
    } catch (e) {
      if (mounted) state = SubmitFailure("Couldn't save the report on this device. Please try again. ($e)");
    }
  }
}

final submitReportControllerProvider =
    StateNotifierProvider.autoDispose<SubmitReportController, SubmitReportState>((ref) {
  return SubmitReportController(
    ref.watch(fieldReportsRepositoryProvider),
    ref.watch(offlineReportQueueProvider),
    onSubmitted: () => ref.invalidate(myReportsProvider),
  );
});
