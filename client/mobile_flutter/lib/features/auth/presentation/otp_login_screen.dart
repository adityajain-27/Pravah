import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_colors.dart';
import '../data/auth_repository.dart';
import '../state/auth_controller.dart';

/// POST /auth/otp/request then POST /auth/otp/verify — useful for a driver
/// standing at a loading dock with muddy hands who doesn't want to type a
/// password, or a field officer who forgot theirs.
class OtpLoginScreen extends ConsumerStatefulWidget {
  const OtpLoginScreen({super.key});

  @override
  ConsumerState<OtpLoginScreen> createState() => _OtpLoginScreenState();
}

class _OtpLoginScreenState extends ConsumerState<OtpLoginScreen> {
  final _identifierCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  bool _otpSent = false;
  bool _sending = false;
  String? _error;

  Future<void> _requestOtp() async {
    final identifier = _identifierCtrl.text.trim();
    if (identifier.length < 3) {
      setState(() => _error = 'Enter your phone or email');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).requestOtp(identifier);
      setState(() => _otpSent = true);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      setState(() => _sending = false);
    }
  }

  void _verify() {
    if (_otpCtrl.text.trim().length != 6) {
      setState(() => _error = 'Enter the 6-digit code');
      return;
    }
    ref.read(authControllerProvider.notifier).loginWithOtp(
          identifier: _identifierCtrl.text.trim(),
          otp: _otpCtrl.text.trim(),
        );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final isLoading = authState is AuthLoading || _sending;

    ref.listen<AuthState>(authControllerProvider, (previous, next) {
      if (next is AuthError) setState(() => _error = next.message);
      if (next is AuthAuthenticated) Navigator.of(context).popUntil((r) => r.isFirst);
    });

    return Scaffold(
      appBar: AppBar(title: const Text('Log in with OTP')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _identifierCtrl,
                enabled: !_otpSent,
                decoration: const InputDecoration(labelText: 'Phone or email', prefixIcon: Icon(Icons.person_outline_rounded)),
              ),
              const SizedBox(height: AppSpace.md),
              if (_otpSent) ...[
                TextField(
                  controller: _otpCtrl,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  decoration: const InputDecoration(labelText: '6-digit code', prefixIcon: Icon(Icons.pin_outlined)),
                ),
                TextButton(onPressed: isLoading ? null : _requestOtp, child: const Text('Resend code')),
              ],
              if (_error != null) ...[
                Text(_error!, style: const TextStyle(color: AppColors.confirmed)),
                const SizedBox(height: AppSpace.sm),
              ],
              const SizedBox(height: AppSpace.md),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: isLoading ? null : (_otpSent ? _verify : _requestOtp),
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.teal600,
                    padding: const EdgeInsets.symmetric(vertical: 18),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.pill)),
                  ),
                  child: isLoading
                      ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white))
                      : Text(_otpSent ? 'Verify & log in' : 'Send code'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
