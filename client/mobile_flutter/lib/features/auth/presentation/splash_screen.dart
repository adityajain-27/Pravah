import 'package:flutter/material.dart';
import '../../../core/theme/app_colors.dart';

/// Shown only for the instant it takes app_router.dart's redirect logic to
/// read AuthController's state (session restore does one GET /auth/me call)
/// — router.refreshListenable pushes off this screen automatically the
/// moment that resolves, no timer or fixed delay here.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.neutral950,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(color: AppColors.teal500, borderRadius: BorderRadius.circular(20)),
              child: const Icon(Icons.alt_route_rounded, color: Colors.white, size: 36),
            ),
            const SizedBox(height: 20),
            const Text('PRAVAH', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: 1)),
            const SizedBox(height: 24),
            const SizedBox(
              width: 22, height: 22,
              child: CircularProgressIndicator(strokeWidth: 2.2, color: AppColors.teal400),
            ),
          ],
        ),
      ),
    );
  }
}
