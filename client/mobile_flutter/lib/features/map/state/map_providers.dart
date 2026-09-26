import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/socket_service.dart';
import '../../../shared/models/disruption.dart';
import '../data/disruption_repository.dart';

final disruptionRepositoryProvider = Provider((ref) => DisruptionRepository());

enum DisruptionStatusFilter { all, active, monitoring, resolved }

final disruptionStatusFilterProvider = StateProvider.autoDispose<DisruptionStatusFilter>(
  (ref) => DisruptionStatusFilter.active,
);

/// Live disruption feed for the map. Re-fetches whenever the socket reports
/// a fresh "alert:new" (every new alert is tied to a disruption or trip —
/// ws.emitter.js/alerts.service.js — so a new one likely means the map
/// changed too) and whenever the status filter changes.
final disruptionsProvider = FutureProvider.autoDispose<List<Disruption>>((ref) async {
  final filter = ref.watch(disruptionStatusFilterProvider);
  final socket = ref.watch(socketServiceProvider);
  final sub = socket.onAlert.listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);

  DisruptionLifecycle? status;
  switch (filter) {
    case DisruptionStatusFilter.active:
      status = DisruptionLifecycle.active;
      break;
    case DisruptionStatusFilter.monitoring:
      status = DisruptionLifecycle.monitoring;
      break;
    case DisruptionStatusFilter.resolved:
      status = DisruptionLifecycle.resolved;
      break;
    case DisruptionStatusFilter.all:
      status = null;
      break;
  }
  return ref.watch(disruptionRepositoryProvider).list(status: status);
});
