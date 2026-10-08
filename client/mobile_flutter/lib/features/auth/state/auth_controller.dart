import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/services/push_notification_service.dart';
import '../../../shared/models/user.dart';
import '../data/auth_repository.dart';

sealed class AuthState {
  const AuthState();
}

class AuthLoading extends AuthState {
  const AuthLoading();
}

class AuthLoggedOut extends AuthState {
  final String? error;

  const AuthLoggedOut({
    this.error,
  });
}

class AuthLoggedIn extends AuthState {
  final AppUser user;

  const AuthLoggedIn(this.user);
}

class AuthController extends StateNotifier<AuthState> {
  AuthController(this._repo) : super(const AuthLoading()) {
    ApiClient.instance.onSessionExpired = () {
      if (state is AuthLoggedIn) {
        state = const AuthLoggedOut(
          error: 'Your session ended. Please sign in again.',
        );
      }
    };

    _restore();
  }

  final AuthRepository _repo;

  String _friendlyError(Object err) {
    if (err is UnsupportedRoleException) {
      return err.toString();
    }

    if (err is PersonaMismatchException) {
      return err.toString();
    }

    if (err is ApiException) {
      return err.message;
    }

    return 'Something went wrong. Please try again.';
  }

  Future<void> _restore() async {
    // Splash kam se kam itni der dikhe, warna flash jaisa lagta hai
    final minSplash = Future.delayed(const Duration(milliseconds: 1600));
    AuthState next;
    try {
      final user = await _repo.restoreSession();
      next = user != null ? AuthLoggedIn(user) : const AuthLoggedOut();
    } catch (err) {
      // Startup auth kabhi AuthLoading me stuck nahi hona chahiye
      next = AuthLoggedOut(error: _friendlyError(err));
    }

    await minSplash; // agar auth pehle khatam hua to baaki wait
    if (!mounted) return;
    state = next;
  }

  Future<void> login(
    String identifier,
    String password,
    MobilePersona persona,
  ) async {
    state = const AuthLoading();

    try {
      final user = await _repo.login(
        identifier: identifier,
        password: password,
        persona: persona,
      );

      state = AuthLoggedIn(user);
    } catch (err) {
      state = AuthLoggedOut(
        error: _friendlyError(err),
      );
    }
  }

  Future<bool> requestOtp(String identifier) async {
    try {
      await _repo.requestOtp(identifier);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> verifyOtp({
    required String identifier,
    required String otp,
    required MobilePersona persona,
  }) async {
    state = const AuthLoading();

    try {
      final user = await _repo.verifyOtp(
        identifier: identifier,
        otp: otp,
        persona: persona,
      );

      state = AuthLoggedIn(user);
    } catch (err) {
      state = AuthLoggedOut(
        error: _friendlyError(err),
      );
    }
  }

  Future<bool> requestPasswordReset(String identifier) async {
    try {
      await _repo.requestPasswordReset(identifier);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<String?> resetPassword({
    required String identifier,
    required String otp,
    required String newPassword,
  }) async {
    try {
      await _repo.resetPassword(
        identifier: identifier,
        otp: otp,
        newPassword: newPassword,
      );

      return null;
    } catch (err) {
      return _friendlyError(err);
    }
  }

  void setUser(AppUser user) {
    if (state is AuthLoggedIn) {
      state = AuthLoggedIn(user);
    }
  }

  Future<void> logout() async {
    // Leave immediately — nothing here should make the person wait on a network call.
    state = const AuthLoggedOut();
    PushNotificationService.unregister();
    await _repo.logout();
  }

  Future<void> logoutAllDevices() async {
    try {
      await _repo.logoutAllDevices();
    } catch (_) {}

    state = const AuthLoggedOut();
    PushNotificationService.unregister();
  }
}

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepository(),
);

final authControllerProvider =
    StateNotifierProvider<AuthController, AuthState>((ref) {
  return AuthController(
    ref.read(authRepositoryProvider),
  );
});