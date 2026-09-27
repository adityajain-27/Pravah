import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/models/user.dart';

/// GET /users/:id, PATCH /users/:id — user.routes.js. Self-update only
/// accepts name/preferred_language/fcm_token from a non-admin caller
/// (user.validation.js#updateSelfSchema); district_id is stripped
/// server-side for anyone but an admin, so this repository never sends it.
class UsersRepository {
  final _dio = ApiClient.instance.dio;

  Future<AppUser> updateSelf(
    String userId, {
    String? name,
    PreferredLanguage? preferredLanguage,
    String? fcmToken,
  }) {
    return apiCall(() async {
      final res = await _dio.patch('/users/$userId', data: {
        if (name != null) 'name': name,
        if (preferredLanguage != null) 'preferred_language': preferredLanguage.apiValue,
        if (fcmToken != null) 'fcm_token': fcmToken,
      });
      return AppUser.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }

  /// Used by a Field Officer opening a report to show who filed it.
  /// user.service.js#canViewOther admits officer-type roles viewing
  /// anyone in their scope; a driver calling this for someone else would
  /// get a 403 — this app never does that (drivers don't open reports).
  Future<AppUser> getById(String userId) {
    return apiCall(() async {
      final res = await _dio.get('/users/$userId');
      return AppUser.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }

  Future<({double reliability, int reportsConfirmed, int reportsRejected})> getReliability(String userId) {
    return apiCall(() async {
      final res = await _dio.get('/users/$userId/reliability');
      final data = res.data['data'] as Map<String, dynamic>;
      return (
        reliability: (data['reliability'] as num).toDouble(),
        reportsConfirmed: data['reports_confirmed'] as int,
        reportsRejected: data['reports_rejected'] as int,
      );
    });
  }
}

final usersRepositoryProvider = Provider((ref) => UsersRepository());
