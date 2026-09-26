import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_controller.dart';
import 'driver_home_screen.dart';
import 'field_officer_home_screen.dart';

/// Routes to the right dashboard by the account's actual role — never a
/// user-facing toggle. AuthRoleUnsupported is already intercepted before
/// the router ever reaches /home (see app_router.dart's redirect), so by
/// the time this widget builds, `user.role` is guaranteed to be driver or
/// citizen.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authControllerProvider);
    if (authState is! AuthAuthenticated) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return authState.user.role.isDriver ? const DriverHomeScreen() : const FieldOfficerHomeScreen();
  }
}
