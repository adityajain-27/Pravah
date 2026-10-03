/// Mirrors server/src/prisma/schema.prisma's `UserRoleType` enum exactly
/// (7 values) so a token minted for any role decodes cleanly — but this
/// app only ever *admits* citizen/driver at login (see AuthRepository).
/// The other five are Central Authority roles that live on the web
/// console (server/src/modules/*.routes.js consistently gates dispatch,
/// verification and admin actions to admin/state_officer/
/// district_officer/pwd_engineer/logistician — never citizen or driver).
enum UserRole {
  admin,
  stateOfficer,
  districtOfficer,
  pwdEngineer,
  logistician,
  driver,
  citizen;

  static UserRole fromApi(String value) {
    switch (value) {
      case 'admin':
        return UserRole.admin;
      case 'state_officer':
        return UserRole.stateOfficer;
      case 'district_officer':
        return UserRole.districtOfficer;
      case 'pwd_engineer':
        return UserRole.pwdEngineer;
      case 'logistician':
        return UserRole.logistician;
      case 'driver':
        return UserRole.driver;
      case 'citizen':
        return UserRole.citizen;
      default:
        throw ArgumentError('Unknown role from API: $value');
    }
  }

  String get apiValue {
    switch (this) {
      case UserRole.admin:
        return 'admin';
      case UserRole.stateOfficer:
        return 'state_officer';
      case UserRole.districtOfficer:
        return 'district_officer';
      case UserRole.pwdEngineer:
        return 'pwd_engineer';
      case UserRole.logistician:
        return 'logistician';
      case UserRole.driver:
        return 'driver';
      case UserRole.citizen:
        return 'citizen';
    }
  }

  /// This app has exactly two login personas — Driver, and Field Officer
  /// (which is `district_officer` only). The implementation plan's "Field
  /// Officer = pwd_engineer + district_officer" turned out not to match
  /// the backend's actual permission model: field-report.routes.js's
  /// REPORT_VERIFIERS (the verification-queue endpoints this whole
  /// persona's dashboard is built around) is
  /// `[admin, state_officer, district_officer]` — pwd_engineer is
  /// deliberately excluded there. pwd_engineer's real scope (road/bridge
  /// condition data — infrastructure/roads, infrastructure/bridges — and
  /// incidents.routes.js's DISRUPTION_MANAGERS) is a different job than
  /// "review citizen/driver field reports", so it's left as a web-console
  /// role for now rather than shipped here half-working.
  bool get isMobileRole => this == UserRole.driver || this == UserRole.districtOfficer;

  bool get isFieldOfficer => this == UserRole.districtOfficer;
  bool get isDriver => this == UserRole.driver;

  String get label {
    switch (this) {
      case UserRole.admin:
        return 'Admin';
      case UserRole.stateOfficer:
        return 'State Officer';
      case UserRole.districtOfficer:
        return 'District Officer';
      case UserRole.pwdEngineer:
        return 'PWD Engineer';
      case UserRole.logistician:
        return 'Logistician';
      case UserRole.driver:
        return 'Driver';
      case UserRole.citizen:
        return 'Citizen';
    }
  }
}

/// The two login surfaces this app actually exposes. Not a server concept
/// — `district_officer` and `pwd_engineer` are two different values of
/// the same `role` column, unified into one "Field Officer" persona only
/// on this client because they use the same dashboard and permissions
/// here (report verification + disruption oversight).
enum MobilePersona {
  driver,
  fieldOfficer;

  String get label => this == MobilePersona.driver ? 'Truck / Convoy Driver' : 'Field Officer';

  String get subtitle => this == MobilePersona.driver
      ? 'Manage assigned trips and report road conditions'
      : 'Verify field reports and monitor disruptions';

  bool matches(UserRole role) =>
      this == MobilePersona.driver ? role.isDriver : role.isFieldOfficer;
}

enum PreferredLanguage {
  en,
  hi,
  as_;

  static PreferredLanguage fromApi(String? value) {
    switch (value) {
      case 'hi':
        return PreferredLanguage.hi;
      case 'as':
        return PreferredLanguage.as_;
      default:
        return PreferredLanguage.en;
    }
  }

  String get apiValue => this == PreferredLanguage.as_ ? 'as' : name;

  String get label {
    switch (this) {
      case PreferredLanguage.en:
        return 'English';
      case PreferredLanguage.hi:
        return 'हिन्दी';
      case PreferredLanguage.as_:
        return 'অসমীয়া';
    }
  }
}

/// Shaped exactly like the public user object auth.service.js#toPublicUser
/// returns (the User row minus password_hash/otp_code_hash) plus the
/// `reliability` field GET /auth/me adds — every field below is something
/// the server actually sends, nothing invented on the client.
class AppUser {
  final String id;
  final String name;
  final String? phone;
  final String? email;
  final UserRole role;
  final int? districtId;
  final PreferredLanguage preferredLanguage;
  final bool isVerified;
  final int reportsConfirmed;
  final int reportsRejected;
  final double? reliability; // alpha / (alpha + beta) — present on /auth/me
  final DateTime? lastSeenAt;

  const AppUser({
    required this.id,
    required this.name,
    required this.role,
    required this.preferredLanguage,
    required this.isVerified,
    required this.reportsConfirmed,
    required this.reportsRejected,
    this.phone,
    this.email,
    this.districtId,
    this.reliability,
    this.lastSeenAt,
  });

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: json['user_id'] as String,
      name: json['name'] as String? ?? '',
      phone: json['phone'] as String?,
      email: json['email'] as String?,
      role: UserRole.fromApi(json['role'] as String),
      districtId: json['district_id'] as int?,
      preferredLanguage: PreferredLanguage.fromApi(json['preferred_language'] as String?),
      isVerified: json['is_verified'] as bool? ?? false,
      reportsConfirmed: json['reports_confirmed'] as int? ?? 0,
      reportsRejected: json['reports_rejected'] as int? ?? 0,
      reliability: (json['reliability'] as num?)?.toDouble(),
      lastSeenAt: json['last_seen_at'] != null
          ? DateTime.tryParse(json['last_seen_at'] as String)
          : null,
    );
  }

  AppUser copyWith({
    String? name,
    PreferredLanguage? preferredLanguage,
    double? reliability,
    int? reportsConfirmed,
    int? reportsRejected,
  }) {
    return AppUser(
      id: id,
      name: name ?? this.name,
      phone: phone,
      email: email,
      role: role,
      districtId: districtId,
      preferredLanguage: preferredLanguage ?? this.preferredLanguage,
      isVerified: isVerified,
      reportsConfirmed: reportsConfirmed ?? this.reportsConfirmed,
      reportsRejected: reportsRejected ?? this.reportsRejected,
      reliability: reliability ?? this.reliability,
      lastSeenAt: lastSeenAt,
    );
  }
}
