import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_images.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/models/user.dart';
import '../../../shared/widgets/ambient_background.dart';
import '../../../shared/widgets/gradient_button.dart';
import '../state/auth_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _obscure = true;
  MobilePersona _persona = MobilePersona.driver;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  void _submit() {
    FocusScope.of(context).unfocus();
    ref
        .read(authControllerProvider.notifier)
        .login(_identifierCtrl.text.trim(), _passwordCtrl.text, _persona);
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final isLoading = authState is AuthLoading;
    final error = authState is AuthLoggedOut ? authState.error : null;

    return Scaffold(
      backgroundColor: AppColors.deepNavy,
      body: AmbientBackground(
        backgroundImage: AppImages.heroValley,
        backgroundVideo: 'assets/videos/login.mp4',
        child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 32),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 12),
              ShaderMask(
                shaderCallback: (bounds) => LinearGradient(
                  colors: [Colors.white, AppColors.teal300],
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                ).createShader(bounds),
                child: const Text(
                  'प्रवाह',
                  style: TextStyle(
                    fontFamily: 'Devanagari',
                    fontSize: 52,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    height: 1,
                  ),
                ),
              ).animate().fadeIn(duration: 500.ms).slideY(begin: 0.15, end: 0, curve: Curves.easeOutCubic),
              const SizedBox(height: 10),
              Text(
                'Sign in to keep the road ahead moving.',
                style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Colors.white70),
              ).animate().fadeIn(delay: 120.ms, duration: 500.ms),
              const SizedBox(height: 28),

              // Persona selector — a purely client-side tab (see
              // MobilePersona in shared/models/user.dart); the server has
              // no such field, this just decides which role we expect
              // back and which dashboard to render.
              _PersonaSelector(
                selected: _persona,
                onChanged: (p) => setState(() => _persona = p),
              ).animate().fadeIn(delay: 160.ms, duration: 450.ms),

              const SizedBox(height: 28),
              _FieldLabel('Phone or email'),
              const SizedBox(height: 8),
              _DarkField(
                controller: _identifierCtrl,
                hint: 'you@pravah-ner.tech',
                keyboardType: TextInputType.emailAddress,
              ),
              const SizedBox(height: 20),

              _FieldLabel('Password'),
              const SizedBox(height: 8),
              _DarkField(
                controller: _passwordCtrl,
                hint: '••••••••',
                obscure: _obscure,
                onSubmitted: (_) => _submit(),
                trailing: IconButton(
                  icon: Icon(
                    _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    color: Colors.white54,
                    size: 20,
                  ),
                  onPressed: () => setState(() => _obscure = !_obscure),
                ),
              ),

              if (error != null) ...[
                const SizedBox(height: 16),
                Text(
                  error,
                  style: const TextStyle(color: AppColors.confirmed, fontSize: 13),
                ).animate().shake(duration: 400.ms),
              ],

              const SizedBox(height: 28),
              GradientButton(
                onPressed: isLoading ? null : _submit,
                child: isLoading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                      )
                    : Text('Sign in as ${_persona.label}'),
              ).animate().fadeIn(delay: 200.ms, duration: 500.ms).scale(
                    begin: const Offset(0.96, 0.96),
                    end: const Offset(1, 1),
                  ),

              const SizedBox(height: 16),
              Center(
                child: TextButton(
                  onPressed: isLoading ? null : () => context.push('/forgot-password'),
                  child: const Text(
                    'Forgot password?',
                    style: TextStyle(color: Colors.white54, fontSize: 12.5),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      ),
    );
  }
}

class _PersonaSelector extends StatelessWidget {
  final MobilePersona selected;
  final ValueChanged<MobilePersona> onChanged;
  const _PersonaSelector({required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: MobilePersona.values.map((p) {
        final isSelected = p == selected;
        return Expanded(
          child: Padding(
            padding: EdgeInsets.only(right: p == MobilePersona.driver ? 10 : 0),
            child: GestureDetector(
              onTap: () {
                AppHaptics.tap();
                onChanged(p);
              },
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
                decoration: BoxDecoration(
                  color: isSelected ? AppColors.teal600 : Colors.white.withValues(alpha: 0.06),
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  border: Border.all(
                    color: isSelected ? AppColors.teal400 : Colors.white.withValues(alpha: 0.1),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      p == MobilePersona.driver ? Icons.local_shipping_rounded : Icons.shield_outlined,
                      color: Colors.white,
                      size: 22,
                    ),
                    const SizedBox(height: 10),
                    Text(
                      p.label,
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  final String text;
  const _FieldLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(color: Colors.white70, fontSize: 12.5, fontWeight: FontWeight.w600, letterSpacing: 0.3),
    );
  }
}

class _DarkField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final bool obscure;
  final TextInputType? keyboardType;
  final Widget? trailing;
  final ValueChanged<String>? onSubmitted;

  const _DarkField({
    required this.controller,
    required this.hint,
    this.obscure = false,
    this.keyboardType,
    this.trailing,
    this.onSubmitted,
  });

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      obscureText: obscure,
      keyboardType: keyboardType,
      onSubmitted: onSubmitted,
      style: const TextStyle(color: Colors.white, fontSize: 15),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: Colors.white38),
        filled: true,
        fillColor: Colors.white.withValues(alpha: 0.06),
        suffixIcon: trailing,
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.1)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.1)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: AppColors.teal400, width: 1.5),
        ),
      ),
    );
  }
}