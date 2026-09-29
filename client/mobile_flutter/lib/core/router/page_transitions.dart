import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// go_router's default `GoRoute` uses the platform's default page
/// transition (a flat cross-fade on most configs) for every push. This
/// wraps a builder in a `CustomTransitionPage` with a subtle
/// slide-up + fade — cheap to compute, but it's the single biggest
/// "does this feel designed or does it feel like a form" signal on a
/// screen push. Used for anything reached by pushing on top of the tab
/// shell (report detail, trip navigation, forgot-password), not for the
/// tab bar itself (IndexedStack switches those instantly, which is
/// correct — a bottom-nav tab shouldn't slide).
CustomTransitionPage<T> buildSlidePage<T>({
  required BuildContext context,
  required GoRouterState state,
  required Widget child,
}) {
  return CustomTransitionPage<T>(
    key: state.pageKey,
    child: child,
    transitionDuration: const Duration(milliseconds: 340),
    reverseTransitionDuration: const Duration(milliseconds: 260),
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(begin: const Offset(0, 0.06), end: Offset.zero).animate(curved),
          child: child,
        ),
      );
    },
  );
}

/// A softer variant for modal-feeling full-screen pushes (auth flows) —
/// pure fade + very slight scale, no directional slide, so it doesn't
/// compete with a form's own entrance animations.
CustomTransitionPage<T> buildFadeScalePage<T>({
  required BuildContext context,
  required GoRouterState state,
  required Widget child,
}) {
  return CustomTransitionPage<T>(
    key: state.pageKey,
    child: child,
    transitionDuration: const Duration(milliseconds: 300),
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      final curved = CurvedAnimation(parent: animation, curve: Curves.easeOut);
      return FadeTransition(
        opacity: curved,
        child: ScaleTransition(scale: Tween(begin: 0.98, end: 1.0).animate(curved), child: child),
      );
    },
  );
}