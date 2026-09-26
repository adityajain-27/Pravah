/// Mirrors server/src/prisma/schema.prisma's UserRoleType enum in full —
/// the app must be able to *parse* any role the server returns (e.g. from
/// a stale token belonging to someone whose role an admin changed) even
/// though only two of them are allowed to actually use this app.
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
        return UserRole.citizen;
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

  /// This app has exactly two logins: Truck/Convoy Driver (the `driver`
  /// role) and Field Officer (the `citizen` role — self-registration always
  /// forces role="citizen" server-side; there is no separate field_officer
  /// role in the schema, so "Field Officer" is this app's name for it).
  /// Every other role belongs to the web Command Center only — the backend
  /// itself draws this line (deliveries.routes.js, field-report.routes.js,
  /// gps.routes.js all gate dispatch/verification actions to the officer
  /// roles and leave only driver+citizen able to act as a field user).
  bool get isSupportedOnMobile => this == UserRole.driver || this == UserRole.citizen;

  bool get isDriver => this == UserRole.driver;
  bool get isFieldOfficer => this == UserRole.citizen;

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
        return 'Truck / Convoy Driver';
      case UserRole.citizen:
        return 'Field Officer';
    }
  }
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
        return 'हिन्दी (Hindi)';
      case PreferredLanguage.as_:
        return 'অসমীয়া (Assamese)';
    }
  }
}

class AppUser {
  final String id;
  final String name;
  final String? phone;
  final String? email;
  final UserRole role;
  final int? districtId;
  final PreferredLanguage preferredLanguage;
  final bool isVerified;
  final double reliability; // alpha / (alpha + beta) — /auth/me computes this server-side
  final int reportsConfirmed;
  final int reportsRejected;

  const AppUser({
    required this.id,
    required this.name,
    required this.role,
    this.phone,
    this.email,
    this.districtId,
    this.preferredLanguage = PreferredLanguage.en,
    this.isVerified = false,
    this.reliability = 0,
    this.reportsConfirmed = 0,
    this.reportsRejected = 0,
  });

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: json['user_id'].toString(),
      name: (json['name'] as String?) ?? 'PRAVAH user',
      phone: json['phone'] as String?,
      email: json['email'] as String?,
      role: UserRole.fromApi(json['role'] as String? ?? 'citizen'),
      districtId: (json['district_id'] as num?)?.toInt(),
      preferredLanguage: PreferredLanguage.fromApi(json['preferred_language'] as String?),
      isVerified: (json['is_verified'] as bool?) ?? false,
      reliability: (json['reliability'] as num?)?.toDouble() ?? 0,
      reportsConfirmed: (json['reports_confirmed'] as num?)?.toInt() ?? 0,
      reportsRejected: (json['reports_rejected'] as num?)?.toInt() ?? 0,
    );
  }

  AppUser copyWith({String? name, PreferredLanguage? preferredLanguage}) => AppUser(
        id: id,
        name: name ?? this.name,
        role: role,
        phone: phone,
        email: email,
        districtId: districtId,
        preferredLanguage: preferredLanguage ?? this.preferredLanguage,
        isVerified: isVerified,
        reliability: reliability,
        reportsConfirmed: reportsConfirmed,
        reportsRejected: reportsRejected,
      );
}
