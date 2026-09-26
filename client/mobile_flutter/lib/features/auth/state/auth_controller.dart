import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/push/push_service.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../shared/models/user.dart';
import '../data/auth_repository.dart';

sealed class AuthState {
  const AuthState();
}

class AuthInitial extends AuthState {
  const AuthInitial();
}

class AuthLoading extends AuthState {
  const AuthLoading();
}

class AuthAuthenticated extends AuthState {
  final AppUser user;
  const AuthAuthenticated(this.user);
}

class AuthUnauthenticated extends AuthState {
  const AuthUnauthenticated();
}

/// The mobile role-gate lands here: a real, valid PRAVAH account that isn't
/// a driver or citizen (e.g. a district officer typing their web console
/// credentials into this app by habit) authenticates fine at the API level
/// — the backend has no concept of "this token is web-only" — but this app
/// refuses to hand them a dashboard, since none of the officer/admin screens
/// exist here by design (see UserRole.isSupportedOnMobile).
class AuthRoleUnsupported extends AuthState {
  final AppUser user;
  const AuthRoleUnsupported(this.user);
}

class AuthError extends AuthState {
  final String message;
  const AuthError(this.message);
}

class AuthController extends StateNotifier<AuthState> {
  final AuthRepository _repo;
  final SocketService _socket;

  AuthController(this._repo, this._socket) : super(const AuthInitial()) {
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    final token = await SecureStorage.accessToken;
    if (token == null) {
      state = const AuthUnauthenticated();
      return;
    }
    state = const AuthLoading();
    try {
      final user = await _repo.me();
      _afterAuthenticated(user, token);
    } on ApiException {
      await SecureStorage.clear();
      state = const AuthUnauthenticated();
    }
  }

  void _afterAuthenticated(AppUser user, String accessToken) {
    if (!user.role.isSupportedOnMobile) {
      state = AuthRoleUnsupported(user);
      return;
    }
    _socket.connect(accessToken);
    PushService.registerTokenForUser(user.id);
    state = AuthAuthenticated(user);
  }

  Future<void> login({required String identifier, required String password}) async {
    state = const AuthLoading();
    try {
      final result = await _repo.login(identifier: identifier, password: password);
      await _persistAndEnter(result);
    } on ApiException catch (e) {
      state = AuthError(e.message);
    }
  }

  Future<void> loginWithOtp({required String identifier, required String otp}) async {
    state = const AuthLoading();
    try {
      final result = await _repo.verifyOtp(identifier: identifier, otp: otp);
      await _persistAndEnter(result);
    } on ApiException catch (e) {
      state = AuthError(e.message);
    }
  }

  /// Field Officer self-registration — role is forced to citizen server-side
  /// regardless of anything sent here (auth.validation.js).
  Future<void> register({
    required String name,
    String? phone,
    String? email,
    required String password,
    PreferredLanguage preferredLanguage = PreferredLanguage.en,
    int? districtId,
  }) async {
    state = const AuthLoading();
    try {
      final result = await _repo.register(
        name: name,
        phone: phone,
        email: email,
        password: password,
        preferredLanguage: preferredLanguage,
        districtId: districtId,
      );
      await _persistAndEnter(result);
    } on ApiException catch (e) {
      state = AuthError(e.message);
    }
  }

  Future<void> _persistAndEnter(AuthResult result) async {
    // Persist tokens only for supported roles — an unsupported role
    // shouldn't leave a live session sitting in secure storage that
    // silently re-authenticates next launch.
    if (!result.user.role.isSupportedOnMobile) {
      state = AuthRoleUnsupported(result.user);
      return;
    }
    await SecureStorage.saveSession(
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      role: result.user.role.apiValue,
      userId: result.user.id,
    );
    _afterAuthenticated(result.user, result.accessToken);
  }

  Future<void> logout() async {
    await _repo.logout();
    await SecureStorage.clear();
    _socket.disconnect();
    state = const AuthUnauthenticated();
  }

  /// Used after AuthRoleUnsupported — clears whatever the failed attempt
  /// left behind and returns to the login screen.
  Future<void> discardUnsupportedSession() async {
    await SecureStorage.clear();
    state = const AuthUnauthenticated();
  }

  void clearError() {
    if (state is AuthError) state = const AuthUnauthenticated();
  }
}

final authRepositoryProvider = Provider<AuthRepository>((ref) => AuthRepository());

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>((ref) {
  final controller = AuthController(ref.watch(authRepositoryProvider), ref.watch(socketServiceProvider));
  ApiClient.instance.onSessionExpired(() => controller.logout());
  return controller;
});
