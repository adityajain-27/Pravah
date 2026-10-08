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
import '../../features/trips/presentation/trip_navigation_screen.dart';
import 'page_transitions.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>();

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
    initialLocation: '/splash',
    refreshListenable: authListenable,
    redirect: (context, state) {
      final authState = ref.read(authControllerProvider);
      final loggedIn = authState is AuthLoggedIn;
      final loading = authState is AuthLoading;
      final loc = state.matchedLocation;
      final atAuthRoute = loc == '/login' || loc == '/forgot-password';

      if (loading) return loc == '/splash' ? null : '/splash';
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
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/forgot-password',
        pageBuilder: (context, state) =>
            buildFadeScalePage(context: context, state: state, child: const ForgotPasswordScreen()),
      ),
      GoRoute(
        path: '/report/:id',
        parentNavigatorKey: _rootNavigatorKey,
        pageBuilder: (context, state) => buildSlidePage(
          context: context,
          state: state,
          child: _parseId(state.pathParameters['id']) == null
              ? const _NotFoundScreen('Report not found')
              : ReportDetailScreen(reportId: _parseId(state.pathParameters['id'])!),
        ),
      ),
      GoRoute(
        path: '/trip/:id/navigate',
        parentNavigatorKey: _rootNavigatorKey,
        pageBuilder: (context, state) => buildSlidePage(
          context: context,
          state: state,
          child: _parseId(state.pathParameters['id']) == null
              ? const _NotFoundScreen('Trip not found')
              : TripNavigationScreen(tripId: _parseId(state.pathParameters['id'])!),
        ),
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

/// A malformed deep link (/report/abc) used to throw from int.parse and crash.
int? _parseId(String? raw) => int.tryParse(raw ?? '');

class _NotFoundScreen extends StatelessWidget {
  final String message;
  const _NotFoundScreen(this.message);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(),
        body: Center(child: Text(message)),
      );
}

/// Bridges Riverpod state changes into go_router's Listenable-based
/// refresh mechanism so login/logout re-runs the redirect logic.
class _AuthListenable extends ChangeNotifier {
  _AuthListenable(Ref ref) {
    ref.listen(authControllerProvider, (_, __) => notifyListeners());
  }
}