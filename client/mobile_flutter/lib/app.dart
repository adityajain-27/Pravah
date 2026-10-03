import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/network/push_providers.dart';
import 'core/network/socket_providers.dart';
import 'core/router/app_router.dart';
import 'core/storage/secure_storage.dart';
import 'core/theme/app_theme.dart';
import 'features/reports/state/report_providers.dart';
import 'features/trips/state/gps_tracking_controller.dart';

class PravaahApp extends ConsumerStatefulWidget {
  const PravaahApp({super.key});

  @override
  ConsumerState<PravaahApp> createState() => _PravaahAppState();
}

class _PravaahAppState extends ConsumerState<PravaahApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Cheap insurance on top of the refresh-triggered reconnect in
    // socket_providers.dart: a phone backgrounded past the access token's
    // TTL (15 min) and then resumed should reconnect on a token that's
    // actually still valid, not whatever the socket was holding when it
    // went to the background. Reconnecting on resume costs nothing if
    // the token was still fine.
    if (state == AppLifecycleState.resumed) {
      SecureStorage.accessToken.then((token) {
        if (token != null) ref.read(socketServiceProvider).reconnectWithFreshToken(token);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final router = ref.watch(routerProvider);

    // Side-effect providers with no meaningful "value" to render — just
    // watching them here is what keeps them alive (and their internal
    // connectivity/socket listeners subscribed) for the whole app
    // session, independent of which screen is currently showing.
    ref.watch(gpsQueueFlusherProvider);
    ref.watch(reportQueueFlusherProvider);
    ref.watch(socketLifecycleProvider);
    ref.watch(pushNotificationLifecycleProvider);

    return MaterialApp.router(
      title: 'Pravaah',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: ThemeMode.light,
      scaffoldMessengerKey: scaffoldMessengerKey,
      routerConfig: router,
    );
  }
}