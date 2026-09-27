import 'package:connectivity_plus/connectivity_plus.dart';

/// Thin wrapper around connectivity_plus. As of v6 the package reports a
/// `List<ConnectivityResult>` (a device can be on wifi *and* cellular at
/// once) rather than a single value — this collapses that down to the
/// one boolean every offline-queue flush actually needs.
///
/// Note: "online" here means "the OS reports an active network
/// interface", not "the PRAVAH API is reachable" — a captive portal or a
/// dead backend still reads as online. The actual API calls this drives
/// (GPS/report flush) fail gracefully either way and just stay queued.
class ConnectivityService {
  ConnectivityService._();
  static final _connectivity = Connectivity();

  static Future<bool> get isOnline async {
    final results = await _connectivity.checkConnectivity();
    return _hasConnection(results);
  }

  static Stream<bool> get onStatusChange =>
      _connectivity.onConnectivityChanged.map(_hasConnection);

  static bool _hasConnection(List<ConnectivityResult> results) =>
      results.any((r) => r != ConnectivityResult.none);
}
