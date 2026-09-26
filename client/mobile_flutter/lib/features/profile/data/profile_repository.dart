import '../../../core/network/api_client.dart';
import '../../../shared/models/user.dart';

class ReliabilitySummary {
  final double reliability;
  final int reportsConfirmed;
  final int reportsRejected;
  const ReliabilitySummary(this.reliability, this.reportsConfirmed, this.reportsRejected);

  factory ReliabilitySummary.fromJson(Map<String, dynamic> json) => ReliabilitySummary(
        (json['reliability'] as num?)?.toDouble() ?? 0,
        (json['reports_confirmed'] as num?)?.toInt() ?? 0,
        (json['reports_rejected'] as num?)?.toInt() ?? 0,
      );
}

/// GET /users/:id/reliability + self-only PATCH /users/:id. Field officers'
/// (citizens') reliability score is a first-class, backend-computed concept
/// (schema.prisma's reliability_alpha/beta Beta-distribution prior) that
/// directly affects how much weight their future reports carry in the
/// confidence engine — showing it here isn't cosmetic, it's the one number
/// that tells a field officer whether the system trusts their reporting.
class ProfileRepository {
  final _api = ApiClient.instance;

  Future<ReliabilitySummary> getReliability(String userId) {
    return _api.get<ReliabilitySummary>(
      '/users/$userId/reliability',
      parse: (data) => ReliabilitySummary.fromJson(data as Map<String, dynamic>),
    );
  }

  /// user.validation.js#updateSelfSchema — only name / preferred_language /
  /// fcm_token are accepted for a self-edit (role and district_id are
  /// admin-only, rejected server-side even if sent).
  Future<AppUser> updateSelf(
    String userId, {
    String? name,
    PreferredLanguage? preferredLanguage,
  }) {
    return _api.patch<AppUser>(
      '/users/$userId',
      data: {
        if (name != null && name.isNotEmpty) 'name': name,
        if (preferredLanguage != null) 'preferred_language': preferredLanguage.apiValue,
      },
      parse: (data) => AppUser.fromJson(data as Map<String, dynamic>),
    );
  }
}
