import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../state/auth_controller.dart';

/// POST /auth/password/forgot then POST /auth/password/reset — both real
/// endpoints (auth.routes.js). Deliberately does NOT log the user in on
/// success (auth.service.js#resetPassword revokes every existing session
/// on purpose) — it sends them back to the login screen to sign in fresh.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _identifierCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _newPasswordCtrl = TextEditingController();

  int _step = 0; // 0 = enter identifier, 1 = enter OTP + new password
  bool _busy = false;
  String? _error;
  String? _success;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _otpCtrl.dispose();
    _newPasswordCtrl.dispose();
    super.dispose();
  }

  Future<void> _requestOtp() async {
    final identifier = _identifierCtrl.text.trim();
    if (identifier.length < 3) {
      setState(() => _error = 'Enter your phone or email first.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final ok = await ref.read(authControllerProvider.notifier).requestPasswordReset(identifier);
    setState(() {
      _busy = false;
      if (ok) {
        _step = 1;
      } else {
        _error = 'Could not send the code. Check your connection and try again.';
      }
    });
  }

  Future<void> _resetPassword() async {
    if (_otpCtrl.text.trim().length != 6) {
      setState(() => _error = 'Enter the 6-digit code.');
      return;
    }
    if (_newPasswordCtrl.text.length < 8) {
      setState(() => _error = 'New password must be at least 8 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final err = await ref.read(authControllerProvider.notifier).resetPassword(
          identifier: _identifierCtrl.text.trim(),
          otp: _otpCtrl.text.trim(),
          newPassword: _newPasswordCtrl.text,
        );
    setState(() {
      _busy = false;
      if (err == null) {
        _success = 'Password reset. Sign in with your new password.';
      } else {
        _error = err;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Reset password')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_success != null) ...[
              const Icon(Icons.check_circle_rounded, color: AppColors.resolved, size: 40),
              const SizedBox(height: 16),
              Text(_success!, style: const TextStyle(fontSize: 14.5)),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () => context.pop(),
                  child: const Text('Back to sign in'),
                ),
              ),
            ] else if (_step == 0) ...[
              const Text(
                "Enter the phone or email on your account and we'll send a 6-digit code.",
                style: TextStyle(color: AppColors.neutral600, fontSize: 13.5),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _identifierCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(hintText: 'Phone or email'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: const TextStyle(color: AppColors.confirmed, fontSize: 13)),
              ],
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _busy ? null : _requestOtp,
                  child: _busy
                      ? const SizedBox(
                          height: 18,
                          width: 18,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Text('Send code'),
                ),
              ),
            ] else ...[
              Text(
                'Enter the code sent to ${_identifierCtrl.text.trim()} and your new password.',
                style: const TextStyle(color: AppColors.neutral600, fontSize: 13.5),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _otpCtrl,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: const InputDecoration(hintText: '6-digit code', counterText: ''),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _newPasswordCtrl,
                obscureText: true,
                decoration: const InputDecoration(hintText: 'New password (min. 8 characters)'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: const TextStyle(color: AppColors.confirmed, fontSize: 13)),
              ],
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _busy ? null : _resetPassword,
                  child: _busy
                      ? const SizedBox(
                          height: 18,
                          width: 18,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Text('Reset password'),
                ),
              ),
              TextButton(
                onPressed: _busy ? null : _requestOtp,
                child: const Text('Resend code'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
