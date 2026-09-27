import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/auth/presentation/forgot_password_screen.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/splash_screen.dart';
import '../../features/auth/state/auth_controller.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/home/presentation/home_shell.dart';
import '../../features/map/presentation/live_map_screen.dart';
import '../../features/notifications/presentation/notifications_screen.dart';
import '../../features/profile/presentation/profile_screen.dart';
import '../../features/reports/presentation/report_detail_screen.dart';
import '../../features/reports/presentation/report_disruption_screen.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>();

/// A smooth fade+slide-up transition (the same family used by
/// Instagram/WhatsApp for pushed screens) instead of go_router's default
/// platform transition, applied to the stack-pushed screens below. The
/// bottom-nav tabs deliberately do NOT get this — StatefulShellRoute's
/// IndexedStack swap is instant by design, matching how every major app
/// switches bottom-tab content (no slide between Home/Map/Alerts/Profile).
CustomTransitionPage<void> _fadeSlidePage(Widget child) {
  return CustomTransitionPage<void>(
    child: child,
    transitionDuration: const Duration(milliseconds: 320),
    reverseTransitionDuration: const Duration(milliseconds: 260),
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic);
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(begin: const Offset(0, 0.04), end: Offset.zero).animate(curved),
          child: child,
        ),
      );
    },
  );
}

final routerProvider = Provider<GoRouter>((ref) {
  // read (not watch) — the GoRouter instance itself must stay stable across
  // auth changes, or every login/logout would rebuild the whole router and
  // drop the navigation stack. refreshListenable below is what makes
  // `redirect` re-run on each auth change; it just reads the fresh value
  // via ref.read each time rather than the provider rebuilding.
  final authListenable = _AuthListenable(ref);
  ref.onDispose(authListenable.dispose);

  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: '/login',
    refreshListenable: authListenable,
    redirect: (context, state) {
      final authState = ref.read(authControllerProvider);
      final loggedIn = authState is AuthLoggedIn;
      final loading = authState is AuthLoading;
      final loc = state.matchedLocation;
      final atAuthRoute = loc == '/login' || loc == '/forgot-password';

      if (loading) return '/splash';
      if (!loggedIn && !atAuthRoute) return '/login';
      if (loggedIn && (loc == '/login' || loc == '/splash')) return '/home';

      // /report and /report/:id are Field-Officer-only (drivers report
      // through dispatch, not this app — see the implementation plan).
      // A driver hitting either URL directly (deep link, restored tab
      // state) gets bounced to /home rather than a 403-shaped screen.
      if (authState is AuthLoggedIn && loc.startsWith('/report') && !authState.user.role.isFieldOfficer) {
        return '/home';
      }
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (context, state) => const SplashScreen()),
      GoRoute(path: '/login', pageBuilder: (context, state) => _fadeSlidePage(const LoginScreen())),
      GoRoute(
        path: '/forgot-password',
        pageBuilder: (context, state) => _fadeSlidePage(const ForgotPasswordScreen()),
      ),
      GoRoute(
        path: '/report/:id',
        parentNavigatorKey: _rootNavigatorKey,
        pageBuilder: (context, state) =>
            _fadeSlidePage(ReportDetailScreen(reportId: int.parse(state.pathParameters['id']!))),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) => HomeShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/home', builder: (context, state) => const HomeScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/map', builder: (context, state) => const LiveMapScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/report', builder: (context, state) => const ReportDisruptionScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/alerts', builder: (context, state) => const NotificationsScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen()),
          ]),
        ],
      ),
    ],
  );
});

/// Bridges Riverpod state changes into go_router's Listenable-based
/// refresh mechanism so login/logout re-runs the redirect logic.
class _AuthListenable extends ChangeNotifier {
  _AuthListenable(Ref ref) {
    ref.listen(authControllerProvider, (_, __) => notifyListeners());
  }
}
