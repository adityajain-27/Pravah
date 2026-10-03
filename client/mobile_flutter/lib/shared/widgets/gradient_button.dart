import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/haptics.dart';

class GradientButton extends StatefulWidget {
  final VoidCallback? onPressed;
  final Widget child;
  final Gradient? gradient;
  final double height;
  final double radius;

  const GradientButton({
    super.key,
    required this.onPressed,
    required this.child,
    this.gradient,
    this.height = 54,
    this.radius = AppRadius.pill,
  });

  @override
  State<GradientButton> createState() => _GradientButtonState();
}

class _GradientButtonState extends State<GradientButton> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onPressed != null;
    final gradient = widget.gradient ?? AppColors.brandGradient;
    final radius = BorderRadius.circular(widget.radius);

    return AnimatedScale(
      scale: _pressed ? 0.97 : 1,
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        height: widget.height,
        width: double.infinity,
        decoration: BoxDecoration(
          gradient: enabled ? gradient : null,
          color: enabled ? null : AppColors.neutral200,
          borderRadius: radius,
          boxShadow: enabled
              ? [
                  BoxShadow(
                    color: gradient.colors.last.withValues(alpha: 0.35),
                    blurRadius: 20,
                    offset: const Offset(0, 8),
                  ),
                ]
              : null,
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            borderRadius: radius,
            splashColor: Colors.white24,
            highlightColor: Colors.white10,
            onTapDown: enabled
                ? (_) => setState(() => _pressed = true)
                : null,
            onTapCancel: enabled
                ? () => setState(() => _pressed = false)
                : null,
            onTap: enabled
                ? () {
                    setState(() => _pressed = false);
                    AppHaptics.press();
                    widget.onPressed!();
                  }
                : null,
            child: Center(
              child: DefaultTextStyle(
                style: TextStyle(
                  color: enabled ? Colors.white : AppColors.neutral400,
                  fontWeight: FontWeight.w700,
                  fontSize: 15,
                ),
                child: IconTheme(
                  data: IconThemeData(
                    color: enabled ? Colors.white : AppColors.neutral400,
                  ),
                  child: widget.child,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
