import 'package:flutter/material.dart';

/// Counts up from 0 to [value] whenever [value] changes — the small
/// motion detail that makes a stat chip feel alive instead of a static
/// number swap. No network/data implication: purely a display animation
/// over whatever real integer the caller passes in.
class AnimatedCounter extends StatelessWidget {
  final int value;
  final TextStyle? style;
  final Duration duration;

  const AnimatedCounter({
    super.key,
    required this.value,
    this.style,
    this.duration = const Duration(milliseconds: 700),
  });

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: value.toDouble()),
      duration: duration,
      curve: Curves.easeOutCubic,
      builder: (context, animatedValue, _) => Text(animatedValue.round().toString(), style: style),
    );
  }
}
