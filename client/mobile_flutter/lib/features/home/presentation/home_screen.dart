import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_controller.dart';
import '../../../shared/models/user.dart';
import 'driver_home_screen.dart';
import 'officer_home_screen.dart';

/// Same dashboard shell, different content per role — this app has
/// exactly two logins (see MobilePersona in shared/models/user.dart), so
/// there are only ever two branches here.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    if (auth is! AuthLoggedIn) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    final role = auth.user.role;
    if (role.isDriver) return DriverHomeScreen(user: auth.user);
    if (role.isFieldOfficer) return OfficerHomeScreen(user: auth.user);

    // Unreachable in practice — AuthRepository rejects any other role
    // before a session is ever persisted (see isMobileRole) — but a
    // dead end is safer than silently rendering the wrong dashboard if
    // that guarantee is ever loosened later.
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('${role.label} accounts aren\'t supported in this app.'),
            const SizedBox(height: 12),
            TextButton(
              onPressed: () => ref.read(authControllerProvider.notifier).logout(),
              child: const Text('Sign out'),
            ),
          ],
        ),
      ),
    );
  }
}
