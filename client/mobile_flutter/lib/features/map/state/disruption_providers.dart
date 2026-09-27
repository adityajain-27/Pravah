import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/models/disruption.dart';
import '../data/disruptions_repository.dart';

final disruptionsRepositoryProvider = Provider((ref) => DisruptionsRepository());

class DisruptionsQuery {
  final String? status;
  final int? zoneId;
  const DisruptionsQuery({this.status, this.zoneId});

  @override
  bool operator ==(Object other) =>
      other is DisruptionsQuery && other.status == status && other.zoneId == zoneId;

  @override
  int get hashCode => Object.hash(status, zoneId);
}

/// Powers both the live map (no filter — every disruption, colour-coded
/// by status) and the officer dashboard's "active disruptions" stat
/// (status: 'active').
final disruptionsListProvider =
    FutureProvider.autoDispose.family<List<Disruption>, DisruptionsQuery>((ref, query) async {
  final repo = ref.watch(disruptionsRepositoryProvider);
  final result = await repo.list(limit: 100, status: query.status, zoneId: query.zoneId);
  return result.disruptions;
});
