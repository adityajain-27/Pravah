import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/splash_screen.dart';
import '../../features/auth/state/auth_controller.dart';
import '../../features/home/presentation/home_shell.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/map/presentation/live_map_screen.dart';
import '../../features/notifications/presentation/notifications_screen.dart';
import '../../features/profile/presentation/profile_screen.dart';
import '../../features/reports/presentation/report_disruption_screen.dart';
import '../../features/trips/presentation/trip_list_screen.dart';
import '../../features/trips/presentation/trip_detail_screen.dart';

/// Bridges AuthController's Riverpod state into something GoRouter's
/// `refreshListenable` understands, so a login/logout re-evaluates
/// `redirect` immediately instead of waiting for the next navigation.
class _AuthRefreshNotifier extends ChangeNotifier {
  _AuthRefreshNotifier(Ref ref) {
    ref.listen<AuthState>(authControllerProvider, (_, __) => notifyListeners());
  }
}

final _rootNavigatorKey = GlobalKey<NavigatorState>();
final _shellNavigatorKey = GlobalKey<NavigatorState>();

final routerProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _AuthRefreshNotifier(ref);
  ref.onDispose(refreshNotifier.dispose);

  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: '/splash',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final authState = ref.read(authControllerProvider);
      final isGoingToLogin = state.matchedLocation == '/login';
      final isSplash = state.matchedLocation == '/splash';

      switch (authState) {
        case AuthInitial():
        case AuthLoading():
          return isSplash ? null : '/splash';
        case AuthUnauthenticated():
        case AuthError():
        case AuthRoleUnsupported():
          return isGoingToLogin ? null : '/login';
        case AuthAuthenticated():
          if (isGoingToLogin || isSplash) return '/home';
          return null;
      }
    },
    routes: [
      GoRoute(path: '/splash', builder: (context, state) => const SplashScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),

      // Trip detail and the full trip list open full-screen above the
      // bottom-nav shell, not as a tab — a driver drills into one trip from
      // Home, they don't live on a permanent "Trips" tab.
      GoRoute(
        path: '/trips',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => const TripListScreen(),
      ),
      GoRoute(
        path: '/trips/:id',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => TripDetailScreen(tripId: int.parse(state.pathParameters['id']!)),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) => HomeShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(
            navigatorKey: _shellNavigatorKey,
            routes: [GoRoute(path: '/home', builder: (context, state) => const HomeScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/map', builder: (context, state) => const LiveMapScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/report', builder: (context, state) => const ReportDisruptionScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/alerts', builder: (context, state) => const NotificationsScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen())],
          ),
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(
      body: Center(child: Text('Route not found: ${state.uri}')),
    ),
  );
});
