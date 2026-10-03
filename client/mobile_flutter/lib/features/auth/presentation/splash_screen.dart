import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_images.dart';
import '../../../shared/widgets/ambient_background.dart';

class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.deepNavy,
      body: AmbientBackground(
        backgroundImage: AppImages.heroValleyPoster,
        backgroundVideo: 'assets/videos/splash.mp4',
        child: SafeArea(
          child: Column(
            children: [
              const Spacer(flex: 5),
              ShaderMask(
                shaderCallback: (bounds) => LinearGradient(
                  colors: [Colors.white, AppColors.teal300],
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                ).createShader(bounds),
                child: const Text(
                  'प्रवाह',
                  style: TextStyle(fontFamily: 'Devanagari', fontSize: 76, fontWeight: FontWeight.w700, color: Colors.white, height: 1),
                ),
              )
                  .animate()
                  .fadeIn(duration: 900.ms)
                  .scale(begin: const Offset(0.85, 0.85), end: const Offset(1, 1), duration: 1100.ms, curve: Curves.easeOutBack)
                  .then(delay: 300.ms)
                  .shimmer(duration: 1600.ms, color: AppColors.teal300),
              const SizedBox(height: 14),
              const Text(
                'Keep essential supplies moving',
                style: TextStyle(color: Colors.white70, fontSize: 14, letterSpacing: 0.6),
              ).animate().fadeIn(delay: 700.ms, duration: 800.ms).slideY(begin: 0.4, end: 0),
              const Spacer(flex: 4),
              SizedBox(
                width: 120,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    minHeight: 3,
                    color: AppColors.teal400,
                    backgroundColor: Colors.white12,
                  ),
                ),
              ).animate().fadeIn(delay: 900.ms),
              const SizedBox(height: 48),
            ],
          ),
        ),
      ),
    );
  }
}